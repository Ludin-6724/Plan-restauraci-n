-- 011_options_vision_module.sql
-- Options Chain Visual Analyzer & Trading Discipline Module
-- Non-destructive: legacy trading_rules / trading_entries remain untouched for historical archive.

-- 1) Updated-at trigger helper (SECURITY INVOKER, pinned search_path)
create or replace function public.set_options_updated_at()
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

-- 2) Per-user risk limits and server-enforced daily Circuit Breaker state
create table if not exists public.options_risk_config (
  user_id uuid primary key references auth.users(id) on delete cascade,
  account_equity_usd numeric(14,2) not null default 10000.00 check (account_equity_usd >= 0),
  max_risk_per_trade_usd numeric(12,2) not null default 200.00 check (max_risk_per_trade_usd > 0),
  max_daily_loss_usd numeric(12,2) not null default 400.00 check (max_daily_loss_usd >= 0),
  max_weekly_loss_usd numeric(12,2) not null default 1000.00 check (max_weekly_loss_usd >= 0),
  max_losing_trades_per_day smallint not null default 2 check (max_losing_trades_per_day between 1 and 10),
  cool_off_hours smallint not null default 24 check (cool_off_hours between 1 and 168),
  sizing_mode text not null default 'stop_estimated'
    check (sizing_mode in ('stop_estimated', 'full_premium')),
  max_contracts_hard_limit smallint not null default 10 check (max_contracts_hard_limit between 1 and 500),
  panic_lock_enabled boolean not null default false,
  market_timezone text not null default 'America/New_York',
  cool_off_until timestamptz,
  cool_off_reason text not null default '',
  rules_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_options_risk_config_updated_at on public.options_risk_config;
create trigger trg_options_risk_config_updated_at
  before update on public.options_risk_config
  for each row execute function public.set_options_updated_at();

-- 3) Visual options chain analyses (extracted header + deterministic engine verdict)
create table if not exists public.options_chain_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  direction text not null check (direction in ('BULLISH', 'BEARISH')),
  horizon text not null check (horizon in ('INTRADAY', 'SHORT', 'SWING')),
  image_storage_path text not null default '',
  image_sha256 text not null default '',
  vision_model_used text not null,
  used_fallback_model boolean not null default false,
  extraction_confidence text not null default 'high'
    check (extraction_confidence in ('high', 'medium', 'low')),
  extraction_warnings jsonb not null default '[]'::jsonb,
  raw_extracted_json jsonb not null,
  symbol text not null,
  underlying_price numeric(14,4) not null check (underlying_price > 0),
  vwap numeric(14,4),
  expiration_label text not null default '',
  expiration_date date,
  dte_days integer not null check (dte_days >= 0),
  iv_general_pct numeric(8,3),
  iv_series_pct numeric(8,3),
  iv_rank_52w numeric(8,3),
  iv_percentile_52w numeric(8,3),
  verdict text not null check (verdict in ('RED', 'AMBER', 'GREEN')),
  verdict_reasons jsonb not null default '[]'::jsonb,
  execution_warnings jsonb not null default '[]'::jsonb,
  recommended_strategy text not null
    check (recommended_strategy in ('BLOCKED', 'LONG_CALL', 'LONG_PUT', 'BULL_CALL_SPREAD', 'BEAR_PUT_SPREAD')),
  optimal_contract_json jsonb,
  vertical_spread_json jsonb,
  engine_version text not null default '1.1.0',
  created_at timestamptz not null default now()
);

create index if not exists idx_options_analyses_user_created
  on public.options_chain_analyses (user_id, created_at desc);

create index if not exists idx_options_analyses_user_symbol
  on public.options_chain_analyses (user_id, symbol, created_at desc);

-- 4) Individual extracted + deterministically calculated option contracts
create table if not exists public.options_chain_contracts (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.options_chain_analyses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  option_type text not null check (option_type in ('CALL', 'PUT')),
  strike numeric(14,4) not null check (strike > 0),
  bid numeric(12,4) not null check (bid >= 0),
  ask numeric(12,4) not null check (ask >= 0),
  last_price numeric(12,4),
  delta numeric(8,5) not null,
  theta numeric(10,5) not null,
  gamma numeric(10,5),
  vega numeric(10,5),
  mid_price numeric(12,4) not null,
  spread_abs numeric(12,4) not null,
  spread_pct numeric(10,4) not null,
  theta_delta_ratio_raw numeric(10,5) not null,
  theta_delta_norm_100 numeric(10,5) not null,
  daily_theta_burn_pct numeric(10,4) not null,
  breakeven_price numeric(14,4) not null,
  breakeven_move_pct numeric(10,4) not null,
  is_optimal boolean not null default false,
  spread_role text check (spread_role in ('LONG_LEG', 'SHORT_LEG')),
  unique (analysis_id, option_type, strike)
);

create index if not exists idx_options_contracts_analysis
  on public.options_chain_contracts (analysis_id);

create index if not exists idx_options_contracts_user
  on public.options_chain_contracts (user_id);

-- 5) Mandatory trade journal & discipline audit log (OPEN / CLOSED / DISCARDED)
create table if not exists public.options_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid not null references public.options_chain_analyses(id) on delete restrict,
  status text not null check (status in ('OPEN', 'CLOSED', 'DISCARDED')),
  strategy_type text not null
    check (strategy_type in ('LONG_CALL', 'LONG_PUT', 'BULL_CALL_SPREAD', 'BEAR_PUT_SPREAD')),
  direction text not null check (direction in ('BULLISH', 'BEARISH')),
  horizon text not null check (horizon in ('INTRADAY', 'SHORT', 'SWING')),
  symbol text not null,
  expiration_date date,
  dte_at_decision integer not null check (dte_at_decision >= 0),
  long_strike numeric(14,4) not null,
  short_strike numeric(14,4),
  entry_limit_mid numeric(12,4) not null check (entry_limit_mid > 0),
  entry_fill_price numeric(12,4),
  contracts_recommended integer not null default 0 check (contracts_recommended >= 0),
  contracts_opened integer not null default 0 check (contracts_opened >= 0),
  underlying_price_at_entry numeric(14,4) not null check (underlying_price_at_entry > 0),
  invalidation_underlying_price numeric(14,4),
  max_risk_usd numeric(12,2) not null check (max_risk_usd > 0),
  estimated_risk_per_contract_usd numeric(12,2) not null check (estimated_risk_per_contract_usd >= 0),
  total_planned_risk_usd numeric(12,2) not null default 0 check (total_planned_risk_usd >= 0),
  partial_target_price_40 numeric(12,4),
  partial_target_price_50 numeric(12,4),
  partial_taken_at timestamptz,
  partial_contracts_closed integer not null default 0 check (partial_contracts_closed >= 0),
  partial_exit_price numeric(12,4),
  stop_moved_to_breakeven boolean not null default false,
  opened_at timestamptz,
  closed_at timestamptz,
  exit_price numeric(12,4),
  realized_pnl_usd numeric(14,2),
  close_reason text not null default '',
  discard_reason text not null default '',
  discard_audited_at timestamptz,
  discard_eod_option_price numeric(12,4),
  discard_money_saved_usd numeric(14,2),
  thesis_notes text not null default '',
  lesson_notes text not null default '',
  emotion_score smallint check (emotion_score between 1 and 10),
  verdict_at_entry text not null check (verdict_at_entry in ('RED', 'AMBER', 'GREEN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_open_requires_discipline_gate check (
    status <> 'OPEN' or (
      invalidation_underlying_price is not null
      and invalidation_underlying_price > 0
      and contracts_opened >= 1
      and opened_at is not null
    )
  ),
  constraint chk_vertical_spread_requires_short_strike check (
    strategy_type in ('LONG_CALL', 'LONG_PUT') or short_strike is not null
  ),
  constraint chk_closed_requires_pnl check (
    status <> 'CLOSED' or (closed_at is not null and realized_pnl_usd is not null)
  )
);

drop trigger if exists trg_options_trades_updated_at on public.options_trades;
create trigger trg_options_trades_updated_at
  before update on public.options_trades
  for each row execute function public.set_options_updated_at();

create index if not exists idx_options_trades_user_status_created
  on public.options_trades (user_id, status, created_at desc);

create index if not exists idx_options_trades_analysis
  on public.options_trades (analysis_id);

create index if not exists idx_options_trades_closed_losses
  on public.options_trades (user_id, closed_at desc)
  where status = 'CLOSED' and realized_pnl_usd < 0;

create index if not exists idx_options_trades_discarded_unaudited
  on public.options_trades (user_id, created_at desc)
  where status = 'DISCARDED' and discard_audited_at is null;

-- 6) Scheduled reminders outbox (swept by single Vercel Schedule during NY market hours)
create table if not exists public.options_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trade_id uuid not null references public.options_trades(id) on delete cascade,
  alert_type text not null check (
    alert_type in (
      'ANTI_THETA_30PCT',
      'PARTIAL_TAKE_PROFIT',
      'GAMMA_THETA_RED_ZONE',
      'DISCARDED_EOD_AUDIT'
    )
  ),
  status text not null default 'PENDING' check (
    status in ('PENDING', 'PROCESSING', 'SENT', 'ACKNOWLEDGED', 'DISMISSED', 'CANCELLED', 'FAILED')
  ),
  scheduled_for timestamptz not null,
  title text not null,
  body text not null,
  action_url text not null default '/trading',
  metadata jsonb not null default '{}'::jsonb,
  execution_id text not null default '',
  attempts smallint not null default 0,
  last_error text not null default '',
  sent_at timestamptz,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trade_id, alert_type)
);

drop trigger if exists trg_options_alerts_updated_at on public.options_alerts;
create trigger trg_options_alerts_updated_at
  before update on public.options_alerts
  for each row execute function public.set_options_updated_at();

create index if not exists idx_options_alerts_due_pending
  on public.options_alerts (scheduled_for asc)
  where status = 'PENDING';

create index if not exists idx_options_alerts_user_status
  on public.options_alerts (user_id, status, scheduled_for desc);

-- 7) Row-Level Security (RLS)
alter table public.options_risk_config enable row level security;
alter table public.options_chain_analyses enable row level security;
alter table public.options_chain_contracts enable row level security;
alter table public.options_trades enable row level security;
alter table public.options_alerts enable row level security;

revoke all on table public.options_risk_config from anon;
revoke all on table public.options_chain_analyses from anon;
revoke all on table public.options_chain_contracts from anon;
revoke all on table public.options_trades from anon;
revoke all on table public.options_alerts from anon;

grant select, insert, update, delete on table public.options_risk_config to authenticated;
grant select, insert, update, delete on table public.options_chain_analyses to authenticated;
grant select, insert, update, delete on table public.options_chain_contracts to authenticated;
grant select, insert, update, delete on table public.options_trades to authenticated;
grant select, insert, update, delete on table public.options_alerts to authenticated;

drop policy if exists "options_risk_config_select_own" on public.options_risk_config;
create policy "options_risk_config_select_own" on public.options_risk_config
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "options_risk_config_insert_own" on public.options_risk_config;
create policy "options_risk_config_insert_own" on public.options_risk_config
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "options_risk_config_update_own" on public.options_risk_config;
create policy "options_risk_config_update_own" on public.options_risk_config
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "options_analyses_select_own" on public.options_chain_analyses;
create policy "options_analyses_select_own" on public.options_chain_analyses
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "options_analyses_insert_own" on public.options_chain_analyses;
create policy "options_analyses_insert_own" on public.options_chain_analyses
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "options_analyses_delete_own" on public.options_chain_analyses;
create policy "options_analyses_delete_own" on public.options_chain_analyses
  for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "options_contracts_select_own" on public.options_chain_contracts;
create policy "options_contracts_select_own" on public.options_chain_contracts
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "options_contracts_insert_own" on public.options_chain_contracts;
create policy "options_contracts_insert_own" on public.options_chain_contracts
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "options_trades_select_own" on public.options_trades;
create policy "options_trades_select_own" on public.options_trades
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "options_trades_insert_own" on public.options_trades;
create policy "options_trades_insert_own" on public.options_trades
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "options_trades_update_own" on public.options_trades;
create policy "options_trades_update_own" on public.options_trades
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "options_alerts_select_own" on public.options_alerts;
create policy "options_alerts_select_own" on public.options_alerts
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "options_alerts_update_own" on public.options_alerts;
create policy "options_alerts_update_own" on public.options_alerts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 8) Private Supabase Storage bucket for TWS / IBKR screenshots (max 5 MB, owner-only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'options-captures',
  'options-captures',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "options_captures_select_own" on storage.objects;
create policy "options_captures_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'options-captures'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "options_captures_insert_own" on storage.objects;
create policy "options_captures_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'options-captures'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "options_captures_update_own" on storage.objects;
create policy "options_captures_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'options-captures'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'options-captures'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "options_captures_delete_own" on storage.objects;
create policy "options_captures_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'options-captures'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
