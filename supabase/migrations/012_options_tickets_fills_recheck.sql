-- 012_options_tickets_fills_recheck.sql
-- Saved IBKR Tickets (PLANNED), Purchase Screenshot Executions,
-- Custom & Ticket Reminders, and Live Trade Profitability Check-ins.

-- 1) Extend public.options_trades with PLANNED lifecycle & execution metadata
do $$
declare
  c_name text;
begin
  select con.conname
  into c_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'options_trades'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%status%OPEN%CLOSED%DISCARDED%';

  if c_name is not null then
    execute format('alter table public.options_trades drop constraint %I', c_name);
  end if;
end;
$$;

alter table public.options_trades
  drop constraint if exists chk_options_trades_status;

alter table public.options_trades
  add constraint chk_options_trades_status
  check (status in ('PLANNED', 'OPEN', 'CLOSED', 'DISCARDED'));

alter table public.options_trades
  add column if not exists ticket_snapshot_json jsonb,
  add column if not exists entry_greeks_json jsonb,
  add column if not exists planned_expires_at timestamptz,
  add column if not exists commission_usd numeric(10,2) not null default 0 check (commission_usd >= 0),
  add column if not exists execution_capture_path text not null default '',
  add column if not exists cool_off_override_warning boolean not null default false,
  add column if not exists last_checkin_at timestamptz,
  add column if not exists last_checked_option_price numeric(12,4);

create index if not exists idx_options_trades_user_planned
  on public.options_trades (user_id, created_at desc)
  where status = 'PLANNED';

-- 2) Extend public.options_alerts for TICKET_FILL_CHECK & multi-instance CUSTOM_REMINDER
do $$
declare
  c_name text;
begin
  select con.conname
  into c_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'options_alerts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%alert_type%ANTI_THETA_30PCT%';

  if c_name is not null then
    execute format('alter table public.options_alerts drop constraint %I', c_name);
  end if;
end;
$$;

alter table public.options_alerts
  drop constraint if exists chk_options_alerts_type;

alter table public.options_alerts
  add constraint chk_options_alerts_type
  check (
    alert_type in (
      'TICKET_FILL_CHECK',
      'ANTI_THETA_30PCT',
      'PARTIAL_TAKE_PROFIT',
      'GAMMA_THETA_RED_ZONE',
      'DISCARDED_EOD_AUDIT',
      'CUSTOM_REMINDER'
    )
  );

-- Replace blanket unique(trade_id, alert_type) with partial unique index for singleton system alerts
alter table public.options_alerts
  drop constraint if exists options_alerts_trade_id_alert_type_key;

create unique index if not exists uq_options_alerts_singleton_per_trade
  on public.options_alerts (trade_id, alert_type)
  where alert_type <> 'CUSTOM_REMINDER';

drop policy if exists "options_alerts_insert_own" on public.options_alerts;
create policy "options_alerts_insert_own" on public.options_alerts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "options_alerts_delete_own" on public.options_alerts;
create policy "options_alerts_delete_own" on public.options_alerts
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- 3) Purchase / execution fill screenshots & OCR audit log
create table if not exists public.options_trade_executions (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.options_trades(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  execution_kind text not null default 'ENTRY_FILL'
    check (execution_kind in ('ENTRY_FILL', 'PARTIAL_EXIT', 'FULL_EXIT', 'PORTFOLIO_SYNC')),
  image_storage_path text not null default '',
  image_sha256 text not null default '',
  vision_model_used text not null default '',
  used_fallback_model boolean not null default false,
  extraction_confidence text not null default 'high'
    check (extraction_confidence in ('high', 'medium', 'low')),
  raw_extracted_json jsonb not null default '{}'::jsonb,
  extracted_symbol text not null default '',
  extracted_option_type text check (extracted_option_type is null or extracted_option_type in ('CALL', 'PUT')),
  extracted_strike numeric(14,4),
  extracted_short_strike numeric(14,4),
  extracted_expiration_date date,
  extracted_quantity integer check (extracted_quantity is null or extracted_quantity > 0),
  extracted_fill_price numeric(12,4) check (extracted_fill_price is null or extracted_fill_price >= 0),
  extracted_commission_usd numeric(10,2) check (extracted_commission_usd is null or extracted_commission_usd >= 0),
  slippage_vs_planned_usd numeric(12,4),
  reconciliation_warnings jsonb not null default '[]'::jsonb,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_options_executions_trade_created
  on public.options_trade_executions (trade_id, created_at desc);

create index if not exists idx_options_executions_user_created
  on public.options_trade_executions (user_id, created_at desc);

alter table public.options_trade_executions enable row level security;
revoke all on table public.options_trade_executions from anon;
grant select, insert, update, delete on table public.options_trade_executions to authenticated;

drop policy if exists "options_executions_select_own" on public.options_trade_executions;
create policy "options_executions_select_own" on public.options_trade_executions
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "options_executions_insert_own" on public.options_trade_executions;
create policy "options_executions_insert_own" on public.options_trade_executions
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "options_executions_update_own" on public.options_trade_executions;
create policy "options_executions_update_own" on public.options_trade_executions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "options_executions_delete_own" on public.options_trade_executions;
create policy "options_executions_delete_own" on public.options_trade_executions
  for delete to authenticated using (user_id = (select auth.uid()));

-- 4) Live profitability check-ins & AI advisor logs (agent-ready history)
create table if not exists public.options_trade_checkins (
  id uuid primary key default gen_random_uuid(),
  trade_id uuid not null references public.options_trades(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default 'MANUAL'
    check (source in ('MANUAL', 'SCREENSHOT_OCR', 'AGENT')),
  current_option_price numeric(12,4) not null check (current_option_price >= 0),
  current_underlying_price numeric(14,4) check (current_underlying_price is null or current_underlying_price > 0),
  current_bid numeric(12,4),
  current_ask numeric(12,4),
  current_delta numeric(8,5),
  current_theta numeric(10,5),
  current_iv_pct numeric(8,3),
  remaining_dte integer not null check (remaining_dte >= 0),
  unrealized_pnl_usd numeric(14,2) not null,
  unrealized_pnl_pct numeric(10,4) not null,
  deterministic_action text not null
    check (
      deterministic_action in (
        'EXIT_STOP_HIT',
        'EXIT_OR_ROLL_RED_ZONE',
        'EXIT_ANTI_THETA',
        'TAKE_PARTIAL_NOW',
        'TRAIL_OR_PROTECT',
        'HOLD_WITH_CAUTION',
        'HOLD_ON_PLAN'
      )
    ),
  deterministic_severity text not null check (deterministic_severity in ('RED', 'AMBER', 'GREEN')),
  metrics_json jsonb not null default '{}'::jsonb,
  ai_recommendation_json jsonb,
  ai_model_used text not null default '',
  user_note text not null default '',
  capture_storage_path text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_options_checkins_trade_created
  on public.options_trade_checkins (trade_id, created_at desc);

create index if not exists idx_options_checkins_user_created
  on public.options_trade_checkins (user_id, created_at desc);

alter table public.options_trade_checkins enable row level security;
revoke all on table public.options_trade_checkins from anon;
grant select, insert, update, delete on table public.options_trade_checkins to authenticated;

drop policy if exists "options_checkins_select_own" on public.options_trade_checkins;
create policy "options_checkins_select_own" on public.options_trade_checkins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "options_checkins_insert_own" on public.options_trade_checkins;
create policy "options_checkins_insert_own" on public.options_trade_checkins
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "options_checkins_delete_own" on public.options_trade_checkins;
create policy "options_checkins_delete_own" on public.options_trade_checkins
  for delete to authenticated using (user_id = (select auth.uid()));

-- 5) Enable Supabase Realtime on public.options_alerts for live NotificationBell updates
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'options_alerts'
  ) then
    alter publication supabase_realtime add table public.options_alerts;
  end if;
end;
$$;
