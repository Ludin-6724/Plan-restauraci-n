-- 026_finance_stewardship_coach.sql
-- Adds stewardship configuration columns to `public.finance_preferences`,
-- creates `public.finance_coach_reports` for scheduled & on-demand AI briefings,
-- and registers `finance_stewardship_coach` in `public.ai_usage_logs`.

alter table public.finance_preferences
  add column if not exists monthly_essential_expenses numeric(14,2) not null default 2500.00
    check (monthly_essential_expenses >= 0),
  add column if not exists emergency_fund_months integer not null default 3
    check (emergency_fund_months between 1 and 24),
  add column if not exists giving_pct numeric(5,2) not null default 10.00
    check (giving_pct >= 0 and giving_pct <= 50),
  add column if not exists stewardship_enabled boolean not null default true;

create table if not exists public.finance_coach_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trigger_kind text not null
    check (trigger_kind in ('scheduled', 'manual', 'income_event')),
  stage_code text not null,
  execution_id text,
  snapshot_json jsonb not null default '{}'::jsonb,
  briefing_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists finance_coach_reports_user_created_idx
  on public.finance_coach_reports (user_id, created_at desc);

create unique index if not exists finance_coach_reports_user_execution_uidx
  on public.finance_coach_reports (user_id, execution_id)
  where execution_id is not null;

alter table public.finance_coach_reports enable row level security;

drop policy if exists "finance_coach_reports_select_own" on public.finance_coach_reports;
create policy "finance_coach_reports_select_own"
  on public.finance_coach_reports
  for select
  using ((select auth.uid()) = user_id);

drop policy if exists "finance_coach_reports_insert_own" on public.finance_coach_reports;
create policy "finance_coach_reports_insert_own"
  on public.finance_coach_reports
  for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "finance_coach_reports_delete_own" on public.finance_coach_reports;
create policy "finance_coach_reports_delete_own"
  on public.finance_coach_reports
  for delete
  using ((select auth.uid()) = user_id);

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_usage_logs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%feature_source%'
  loop
    execute format('alter table public.ai_usage_logs drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_feature_source_check
  check (
    feature_source in (
      'colibri_chat',
      'options_chain_ocr',
      'options_fill_ocr',
      'options_health_advisor',
      'finance_statement_ocr',
      'finance_stewardship_coach'
    )
  );
