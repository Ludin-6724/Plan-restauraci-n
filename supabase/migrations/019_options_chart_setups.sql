-- 019_options_chart_setups.sql
-- Cardona chart analysis: observable chart facts (AI + user-confirmed), deterministic
-- setup evaluations, and the combined chart x chain verdict that gates new tickets.

create table if not exists public.options_chart_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  images jsonb not null default '[]'::jsonb,          -- [{slot, storage_path, sha256}]
  vision_models jsonb not null default '[]'::jsonb,   -- [{slot, model, used_fallback}]
  facts_ai jsonb not null,                            -- raw AI ChartFacts[] (audit trail)
  facts_confirmed jsonb,                              -- user-corrected ChartFacts[]
  user_inputs jsonb not null default '{}'::jsonb,     -- {signalCandleClosed, eventWithinOptionLife}
  setup_analysis jsonb not null,                      -- ChartSetupAnalysis
  best_setup_id text,
  best_setup_grade text not null default 'NO_SETUP'
    check (best_setup_grade in ('A', 'B', 'C', 'NO_SETUP')),
  playbook_version text not null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_options_chart_analyses_user_created
  on public.options_chart_analyses (user_id, created_at desc);

drop trigger if exists trg_options_chart_analyses_updated_at on public.options_chart_analyses;
create trigger trg_options_chart_analyses_updated_at
  before update on public.options_chart_analyses
  for each row execute function public.set_options_updated_at();

alter table public.options_chain_analyses
  add column if not exists chart_analysis_id uuid
    references public.options_chart_analyses(id) on delete set null,
  add column if not exists combined_verdict jsonb;

create index if not exists idx_options_analyses_chart
  on public.options_chain_analyses (chart_analysis_id)
  where chart_analysis_id is not null;

alter table public.options_trades
  add column if not exists setup_id text,
  add column if not exists setup_grade text
    check (setup_grade is null or setup_grade in ('A', 'B', 'C', 'NO_SETUP')),
  add column if not exists chart_analysis_id uuid
    references public.options_chart_analyses(id) on delete set null;

create index if not exists idx_options_trades_user_setup
  on public.options_trades (user_id, setup_id)
  where setup_id is not null;

create index if not exists idx_options_trades_chart
  on public.options_trades (chart_analysis_id)
  where chart_analysis_id is not null;

alter table public.options_chart_analyses enable row level security;

revoke all on table public.options_chart_analyses from anon;
grant select, insert, update, delete on table public.options_chart_analyses to authenticated;

drop policy if exists "options_chart_analyses_select_own" on public.options_chart_analyses;
create policy "options_chart_analyses_select_own"
  on public.options_chart_analyses
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "options_chart_analyses_insert_own" on public.options_chart_analyses;
create policy "options_chart_analyses_insert_own"
  on public.options_chart_analyses
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "options_chart_analyses_update_own" on public.options_chart_analyses;
create policy "options_chart_analyses_update_own"
  on public.options_chart_analyses
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "options_chart_analyses_delete_own" on public.options_chart_analyses;
create policy "options_chart_analyses_delete_own"
  on public.options_chart_analyses
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);
