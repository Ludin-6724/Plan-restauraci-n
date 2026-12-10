-- Scheduled Web Push reminder preferences and idempotency delivery log

create table if not exists public.push_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'America/Mexico_City',
  morning_enabled boolean not null default true,
  morning_time text not null default '06:30',
  night_enabled boolean not null default true,
  night_time text not null default '21:30',
  partner_rescue_enabled boolean not null default true,
  partner_rescue_time text not null default '11:30',
  updated_at timestamptz not null default now()
);

alter table public.push_preferences enable row level security;

revoke all on table public.push_preferences from anon;
grant select, insert, update, delete on table public.push_preferences to authenticated;

drop policy if exists "push_preferences_select_own" on public.push_preferences;
create policy "push_preferences_select_own"
  on public.push_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "push_preferences_insert_own" on public.push_preferences;
create policy "push_preferences_insert_own"
  on public.push_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "push_preferences_update_own" on public.push_preferences;
create policy "push_preferences_update_own"
  on public.push_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "push_preferences_delete_own" on public.push_preferences;
create policy "push_preferences_delete_own"
  on public.push_preferences
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Server-only idempotency log so scheduled reminders are never delivered twice per day
create table if not exists public.push_delivery_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('morning_reminder', 'night_sanctuary', 'partner_rescue')),
  local_date date not null,
  subject_user_id uuid not null,
  execution_id text not null default '',
  sent_at timestamptz not null default now(),
  unique (user_id, kind, local_date, subject_user_id)
);

create index if not exists push_delivery_log_date_idx
  on public.push_delivery_log (local_date desc);

alter table public.push_delivery_log enable row level security;

revoke all on table public.push_delivery_log from public, anon, authenticated;
