-- 054_journal_responsibilities.sql
-- Personal responsibilities / action items born from /diario (or created directly / via Colibri),
-- organized by horizon (today, week, month, season) and projected into /calendario with strict per-user RLS.

create table if not exists public.journal_responsibilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text not null default '' check (char_length(notes) <= 1500),
  horizon text not null default 'season'
    check (horizon in ('today', 'week', 'month', 'season')),
  due_date date,
  target_week_start date,
  target_month text
    check (target_month is null or target_month ~ '^\d{4}-\d{2}$'),
  category text not null default 'personal'
    check (category in ('empresa', 'personal', 'salud', 'espiritual', 'finanzas', 'enfoque')),
  status text not null default 'pending'
    check (status in ('pending', 'done', 'archived')),
  source_journal_id uuid references public.journal_entries(id) on delete set null,
  source_journal_date date,
  source_journal_block text not null default ''
    check (source_journal_block in ('', 'all', 'gracias', 'verdad', 'manana_hare', 'reflection', 'weekly_notes')),
  source text not null default 'MANUAL'
    check (source in ('MANUAL', 'DIARIO', 'AGENT')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.journal_responsibilities is
  'User responsibilities and to-dos born from /diario, managed across /diario, /calendario (dated items + season panel), and Colibri AI.';

-- Active & chronological due-date queries per user (Calendar overlay + Colibri hydration)
create index if not exists idx_journal_responsibilities_user_status_due
  on public.journal_responsibilities (user_id, status, due_date asc nulls last);

-- Horizon listing for pending items (/diario -> Por hacer & Colibri)
create index if not exists idx_journal_responsibilities_user_horizon_pending
  on public.journal_responsibilities (user_id, horizon, created_at desc)
  where status = 'pending';

-- Journal provenance lookups (/diario marginalia rail & timeline badges)
create index if not exists idx_journal_responsibilities_user_journal_date
  on public.journal_responsibilities (user_id, source_journal_date desc)
  where source_journal_date is not null;

create index if not exists idx_journal_responsibilities_source_journal_id
  on public.journal_responsibilities (source_journal_id)
  where source_journal_id is not null;

create or replace function public.set_journal_responsibilities_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_journal_responsibilities_updated_at on public.journal_responsibilities;
create trigger trg_journal_responsibilities_updated_at
  before update on public.journal_responsibilities
  for each row execute function public.set_journal_responsibilities_updated_at();

alter table public.journal_responsibilities enable row level security;

revoke all on table public.journal_responsibilities from anon;
grant select, insert, update, delete on table public.journal_responsibilities to authenticated;

drop policy if exists "journal_responsibilities_select_own" on public.journal_responsibilities;
create policy "journal_responsibilities_select_own"
  on public.journal_responsibilities
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "journal_responsibilities_insert_own" on public.journal_responsibilities;
create policy "journal_responsibilities_insert_own"
  on public.journal_responsibilities
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "journal_responsibilities_update_own" on public.journal_responsibilities;
create policy "journal_responsibilities_update_own"
  on public.journal_responsibilities
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "journal_responsibilities_delete_own" on public.journal_responsibilities;
create policy "journal_responsibilities_delete_own"
  on public.journal_responsibilities
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
