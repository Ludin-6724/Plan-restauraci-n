-- 035_asset_action_plans.sql
-- Lightweight Asset Action Plan tracker inside /software for building revenue-generating
-- digital assets step by step (commercial vs. technical balance, weekly focus cap, and
-- phase-completion blueprint unlocks such as Entrega B).

create or replace function public.set_action_plan_updated_at()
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

-- 1) Per-user asset action plans (e.g. SaaS Finanzas Guatemala or any future product/business)
create table if not exists public.asset_action_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null check (char_length(trim(slug)) between 1 and 80),
  title text not null check (char_length(trim(title)) between 1 and 140),
  description text not null default '' check (char_length(description) <= 500),
  target_price_gtq numeric(10,2) check (target_price_gtq is null or target_price_gtq >= 0),
  target_clients integer check (target_clients is null or target_clients >= 0),
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

comment on table public.asset_action_plans is
  'User-owned action plans for launching and growing revenue-generating assets (SaaS, services, digital products).';

create index if not exists idx_asset_action_plans_user_status
  on public.asset_action_plans (user_id, status, created_at desc);

drop trigger if exists trg_asset_action_plans_updated_at on public.asset_action_plans;
create trigger trg_asset_action_plans_updated_at
  before update on public.asset_action_plans
  for each row execute function public.set_action_plan_updated_at();

alter table public.asset_action_plans enable row level security;
revoke all on table public.asset_action_plans from anon;
grant select, insert, update, delete on table public.asset_action_plans to authenticated;

drop policy if exists "asset_action_plans_select_own" on public.asset_action_plans;
create policy "asset_action_plans_select_own"
  on public.asset_action_plans
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "asset_action_plans_insert_own" on public.asset_action_plans;
create policy "asset_action_plans_insert_own"
  on public.asset_action_plans
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "asset_action_plans_update_own" on public.asset_action_plans;
create policy "asset_action_plans_update_own"
  on public.asset_action_plans
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "asset_action_plans_delete_own" on public.asset_action_plans;
create policy "asset_action_plans_delete_own"
  on public.asset_action_plans
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 2) Ordered phase steps belonging to an asset action plan
create table if not exists public.asset_action_steps (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.asset_action_plans(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  phase_number smallint not null default 0 check (phase_number between 0 and 20),
  phase_label text not null check (char_length(trim(phase_label)) between 1 and 100),
  title text not null check (char_length(trim(title)) between 1 and 200),
  hint text not null default '' check (char_length(hint) <= 500),
  category text not null default 'commercial'
    check (category in ('commercial', 'technical', 'content', 'finance')),
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'done', 'skipped')),
  is_weekly_focus boolean not null default false,
  unlock_blueprint_key text
    check (unlock_blueprint_key is null or char_length(trim(unlock_blueprint_key)) between 1 and 64),
  evidence_note text not null default '' check (char_length(evidence_note) <= 600),
  sort_order smallint not null default 0 check (sort_order >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.asset_action_steps is
  'Concrete executable actions grouped by phase inside an asset action plan, tracking commercial vs technical execution and blueprint unlocks.';

create index if not exists idx_asset_action_steps_plan_order
  on public.asset_action_steps (plan_id, phase_number, sort_order);

create index if not exists idx_asset_action_steps_user_plan
  on public.asset_action_steps (user_id, plan_id);

create index if not exists idx_asset_action_steps_user_focus
  on public.asset_action_steps (user_id, is_weekly_focus)
  where is_weekly_focus = true;

drop trigger if exists trg_asset_action_steps_updated_at on public.asset_action_steps;
create trigger trg_asset_action_steps_updated_at
  before update on public.asset_action_steps
  for each row execute function public.set_action_plan_updated_at();

alter table public.asset_action_steps enable row level security;
revoke all on table public.asset_action_steps from anon;
grant select, insert, update, delete on table public.asset_action_steps to authenticated;

drop policy if exists "asset_action_steps_select_own" on public.asset_action_steps;
create policy "asset_action_steps_select_own"
  on public.asset_action_steps
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "asset_action_steps_insert_own" on public.asset_action_steps;
create policy "asset_action_steps_insert_own"
  on public.asset_action_steps
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.asset_action_plans p
      where p.id = plan_id
        and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "asset_action_steps_update_own" on public.asset_action_steps;
create policy "asset_action_steps_update_own"
  on public.asset_action_steps
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.asset_action_plans p
      where p.id = plan_id
        and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "asset_action_steps_delete_own" on public.asset_action_steps;
create policy "asset_action_steps_delete_own"
  on public.asset_action_steps
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
