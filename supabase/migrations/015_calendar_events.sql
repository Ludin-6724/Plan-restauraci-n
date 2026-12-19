-- 015_calendar_events.sql
-- Personal & business calendar events living 100% inside Bosque de Restauracion,
-- with idempotent Web Push reminder scheduling and strict per-user RLS.

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  category text not null default 'empresa'
    check (category in ('empresa', 'personal', 'salud', 'espiritual', 'finanzas', 'enfoque')),
  location text not null default '',
  notes text not null default '',
  status text not null default 'CONFIRMED'
    check (status in ('CONFIRMED', 'COMPLETED', 'CANCELLED')),
  reminder_minutes_before integer
    check (reminder_minutes_before is null or reminder_minutes_before between 0 and 10080),
  remind_at timestamptz,
  reminder_status text not null default 'NONE'
    check (reminder_status in ('NONE', 'PENDING', 'PROCESSING', 'SENT', 'SKIPPED')),
  reminded_at timestamptz,
  reminder_execution_id text,
  recurrence_group_id uuid,
  source text not null default 'MANUAL'
    check (source in ('MANUAL', 'AGENT')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint calendar_events_valid_range check (ends_at >= starts_at)
);

comment on table public.calendar_events is
  'Personal and business calendar events managed manually or by Colibri AI agent, with Web Push reminder tracking.';

-- Primary chronological range queries per user
create index if not exists idx_calendar_events_user_starts
  on public.calendar_events (user_id, starts_at asc);

-- Compact partial index strictly for upcoming pending push reminders swept by Vercel Schedules
create index if not exists idx_calendar_events_due_reminders
  on public.calendar_events (remind_at asc)
  where status = 'CONFIRMED'
    and reminder_status = 'PENDING'
    and remind_at is not null;

create or replace function public.set_calendar_events_updated_at()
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

drop trigger if exists trg_calendar_events_updated_at on public.calendar_events;
create trigger trg_calendar_events_updated_at
  before update on public.calendar_events
  for each row execute function public.set_calendar_events_updated_at();

alter table public.calendar_events enable row level security;

revoke all on table public.calendar_events from anon;
grant select, insert, update, delete on table public.calendar_events to authenticated;

drop policy if exists "calendar_events_select_own" on public.calendar_events;
create policy "calendar_events_select_own"
  on public.calendar_events
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "calendar_events_insert_own" on public.calendar_events;
create policy "calendar_events_insert_own"
  on public.calendar_events
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "calendar_events_update_own" on public.calendar_events;
create policy "calendar_events_update_own"
  on public.calendar_events
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "calendar_events_delete_own" on public.calendar_events;
create policy "calendar_events_delete_own"
  on public.calendar_events
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
