-- 037_fitness_body_metrics_and_races.sql
-- Adds body_metrics (weight, optional body fat & waist tracking) and fitness_race_goals
-- (target MTB / physical competitions linked to calendar_events) with strict per-user RLS.

create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  weight_kg numeric(5,2) not null check (weight_kg between 25 and 300),
  body_fat_pct numeric(4,1) check (body_fat_pct is null or body_fat_pct between 3 and 60),
  waist_cm numeric(5,1) check (waist_cm is null or waist_cm between 40 and 200),
  notes text not null default '',
  created_at timestamptz not null default now()
);

comment on table public.body_metrics is
  'User body weight and optional body composition measurements normalized in kg.';

create index if not exists idx_body_metrics_user_date_desc
  on public.body_metrics (user_id, date desc);

alter table public.body_metrics enable row level security;

revoke all on table public.body_metrics from anon;
grant select, insert, update, delete on table public.body_metrics to authenticated;

drop policy if exists "body_metrics_select_own" on public.body_metrics;
create policy "body_metrics_select_own"
  on public.body_metrics
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_insert_own" on public.body_metrics;
create policy "body_metrics_insert_own"
  on public.body_metrics
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_update_own" on public.body_metrics;
create policy "body_metrics_update_own"
  on public.body_metrics
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "body_metrics_delete_own" on public.body_metrics;
create policy "body_metrics_delete_own"
  on public.body_metrics
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- ─── Fitness Race / Competition Goals ───────────────────────────────────────

create table if not exists public.fitness_race_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  race_date date not null,
  target_distance_km numeric(6,1) not null default 0 check (target_distance_km >= 0),
  target_elevation_m integer not null default 0 check (target_elevation_m >= 0),
  location text not null default '',
  notes text not null default '',
  calendar_event_id uuid references public.calendar_events(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.fitness_race_goals is
  'Target MTB races and physical goals linked to calendar_events for periodized training readiness.';

create index if not exists idx_fitness_race_goals_user_status_date
  on public.fitness_race_goals (user_id, status, race_date asc);

create or replace function public.set_fitness_race_goals_updated_at()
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

drop trigger if exists trg_fitness_race_goals_updated_at on public.fitness_race_goals;
create trigger trg_fitness_race_goals_updated_at
  before update on public.fitness_race_goals
  for each row execute function public.set_fitness_race_goals_updated_at();

alter table public.fitness_race_goals enable row level security;

revoke all on table public.fitness_race_goals from anon;
grant select, insert, update, delete on table public.fitness_race_goals to authenticated;

drop policy if exists "fitness_race_goals_select_own" on public.fitness_race_goals;
create policy "fitness_race_goals_select_own"
  on public.fitness_race_goals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "fitness_race_goals_insert_own" on public.fitness_race_goals;
create policy "fitness_race_goals_insert_own"
  on public.fitness_race_goals
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "fitness_race_goals_update_own" on public.fitness_race_goals;
create policy "fitness_race_goals_update_own"
  on public.fitness_race_goals
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "fitness_race_goals_delete_own" on public.fitness_race_goals;
create policy "fitness_race_goals_delete_own"
  on public.fitness_race_goals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
