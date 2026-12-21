-- 017_agent_domain_sync_and_realtime.sql
-- Normalizes sermon_ideas for /palabra <-> Colibri sync, adds optional source_ref
-- on calendar_events (for Morning Ritual Pillar 4 linkage), and enables Realtime
-- on calendar_events for live NotificationBell updates.

create table if not exists public.sermon_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  book_key text not null default '',
  chapter integer not null default 1 check (chapter >= 1),
  verse_start integer,
  verse_end integer,
  content text not null default '',
  status text not null default 'seed'
    check (status in ('seed', 'developing', 'ready', 'preached')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sermon_ideas_user_updated
  on public.sermon_ideas (user_id, updated_at desc);

alter table public.sermon_ideas enable row level security;

revoke all on table public.sermon_ideas from anon;
grant select, insert, update, delete on table public.sermon_ideas to authenticated;

drop policy if exists "sermon_ideas_select_own" on public.sermon_ideas;
create policy "sermon_ideas_select_own"
  on public.sermon_ideas
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "sermon_ideas_insert_own" on public.sermon_ideas;
create policy "sermon_ideas_insert_own"
  on public.sermon_ideas
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "sermon_ideas_update_own" on public.sermon_ideas;
create policy "sermon_ideas_update_own"
  on public.sermon_ideas
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "sermon_ideas_delete_own" on public.sermon_ideas;
create policy "sermon_ideas_delete_own"
  on public.sermon_ideas
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

alter table public.calendar_events
  add column if not exists source_ref text;

create index if not exists idx_calendar_events_user_source_ref
  on public.calendar_events (user_id, source_ref)
  where source_ref is not null;

do $$
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'calendar_events'
  ) then
    alter publication supabase_realtime add table public.calendar_events;
  end if;
end
$$;
