-- 018_colibri_threads_and_memory.sql
-- Cross-device Colibri conversation persistence (agent_threads) and compact,
-- user-inspectable durable personal facts (agent_memory_facts) with strict RLS.

create table if not exists public.agent_threads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.agent_threads enable row level security;

revoke all on table public.agent_threads from anon;
grant select, insert, update, delete on table public.agent_threads to authenticated;

drop policy if exists "agent_threads_select_own" on public.agent_threads;
create policy "agent_threads_select_own"
  on public.agent_threads
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "agent_threads_insert_own" on public.agent_threads;
create policy "agent_threads_insert_own"
  on public.agent_threads
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "agent_threads_update_own" on public.agent_threads;
create policy "agent_threads_update_own"
  on public.agent_threads
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "agent_threads_delete_own" on public.agent_threads;
create policy "agent_threads_delete_own"
  on public.agent_threads
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.agent_memory_facts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'general'
    check (category in ('person', 'preference', 'goal', 'routine', 'business', 'general')),
  fact_key text not null check (char_length(trim(fact_key)) between 1 and 80),
  content text not null check (char_length(trim(content)) between 1 and 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, fact_key)
);

create index if not exists idx_agent_memory_facts_user_updated
  on public.agent_memory_facts (user_id, updated_at desc);

alter table public.agent_memory_facts enable row level security;

revoke all on table public.agent_memory_facts from anon;
grant select, insert, update, delete on table public.agent_memory_facts to authenticated;

drop policy if exists "agent_memory_facts_select_own" on public.agent_memory_facts;
create policy "agent_memory_facts_select_own"
  on public.agent_memory_facts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "agent_memory_facts_insert_own" on public.agent_memory_facts;
create policy "agent_memory_facts_insert_own"
  on public.agent_memory_facts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "agent_memory_facts_update_own" on public.agent_memory_facts;
create policy "agent_memory_facts_update_own"
  on public.agent_memory_facts
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "agent_memory_facts_delete_own" on public.agent_memory_facts;
create policy "agent_memory_facts_delete_own"
  on public.agent_memory_facts
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
