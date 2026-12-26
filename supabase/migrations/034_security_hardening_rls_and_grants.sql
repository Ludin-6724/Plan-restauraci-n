-- 034_security_hardening_rls_and_grants.sql
-- Hardens database access control without affecting any existing UI/API flow:
-- 1) C-2: Prevents forged partnerships via direct PostgREST INSERT/UPDATE on routine_invitations
--    (all invitation mutations already run server-side via /api/routines/invitations/*).
-- 2) H-4: Locks down public.handle_new_user() (Supabase Advisor 0028/0029) with empty search_path
--    and revokes EXECUTE from PUBLIC/anon/authenticated.
-- 3) H-4: Revokes anon privileges and scopes RLS policies explicitly TO authenticated using
--    cached (select auth.uid()) across all existing legacy tables from migrations 001..005.
-- 4) M-1: Revokes direct authenticated INSERT on ai_usage_logs (server-only append telemetry).

-- 1) Lock down routine_invitations client writes (preserve authenticated SELECT + RLS)
do $$
begin
  if to_regclass('public.routine_invitations') is not null then
    revoke insert, update, delete on table public.routine_invitations from authenticated;
    drop policy if exists "routine_invitations_insert_owner" on public.routine_invitations;
    drop policy if exists "routine_invitations_update_owner" on public.routine_invitations;
    drop policy if exists "routine_invitations_delete_owner" on public.routine_invitations;
  end if;
end;
$$;

-- 2) Harden auth signup trigger function (fixes Supabase Advisor 0028 & 0029)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3) Revoke anon access and tighten RLS policies TO authenticated + (select auth.uid())
do $$
declare
  rec record;
begin
  -- profiles (owner column is id)
  if to_regclass('public.profiles') is not null then
    revoke all on table public.profiles from anon;
    grant select, insert, update, delete on table public.profiles to authenticated;
    drop policy if exists "profiles_own" on public.profiles;
    create policy "profiles_own" on public.profiles
      for all to authenticated
      using ((select auth.uid()) = id)
      with check ((select auth.uid()) = id);
  end if;

  -- Legacy user_id tables with single FOR ALL policy
  for rec in
    select * from (values
      ('truths', 'truths_own'),
      ('truth_sessions', 'truth_sessions_own'),
      ('scripture_logs', 'scripture_own'),
      ('panic_episodes', 'panic_own'),
      ('journal_entries', 'journal_own'),
      ('holiness_lines', 'holiness_lines_own'),
      ('holiness_logs', 'holiness_logs_own'),
      ('exercise_logs', 'exercise_own'),
      ('software_sessions', 'software_own'),
      ('software_weekly', 'software_weekly_own'),
      ('trading_rules', 'trading_rules_own'),
      ('trading_entries', 'trading_entries_own'),
      ('reading_progress', 'reading_own'),
      ('weekly_board', 'board_own'),
      ('phase_milestones', 'milestones_own'),
      ('app_snapshots', 'app_snapshots_own'),
      ('books', 'books_own'),
      ('reading_logs', 'reading_logs_own'),
      ('daily_scores', 'daily_scores_own'),
      ('book_notes', 'book_notes_own')
    ) as t(tbl, pol)
  loop
    if to_regclass('public.' || rec.tbl) is not null then
      execute format('revoke all on table public.%I from anon', rec.tbl);
      execute format('grant select, insert, update, delete on table public.%I to authenticated', rec.tbl);
      execute format('drop policy if exists %I on public.%I', rec.pol, rec.tbl);
      execute format(
        'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
        rec.pol,
        rec.tbl
      );
    end if;
  end loop;

  -- Optional ai_insights table (migration 005)
  if to_regclass('public.ai_insights') is not null then
    revoke all on table public.ai_insights from anon;
    grant select, insert, delete on table public.ai_insights to authenticated;
    drop policy if exists "ai_insights_select_own" on public.ai_insights;
    create policy "ai_insights_select_own" on public.ai_insights
      for select to authenticated
      using ((select auth.uid()) = user_id);
    drop policy if exists "ai_insights_insert_own" on public.ai_insights;
    create policy "ai_insights_insert_own" on public.ai_insights
      for insert to authenticated
      with check ((select auth.uid()) = user_id);
    drop policy if exists "ai_insights_delete_own" on public.ai_insights;
    create policy "ai_insights_delete_own" on public.ai_insights
      for delete to authenticated
      using ((select auth.uid()) = user_id);
  end if;

  -- 4) Prevent client-side forged telemetry inserts into ai_usage_logs
  if to_regclass('public.ai_usage_logs') is not null then
    revoke insert on table public.ai_usage_logs from authenticated;
    drop policy if exists "ai_usage_logs_insert_own" on public.ai_usage_logs;
  end if;
end;
$$;
