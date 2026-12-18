-- 013_ai_agent_usage_tracking.sql
-- Append-only AI Assistant token/cache/cost telemetry + per-user credit budget settings.

-- 1) Append-only per-request AI usage telemetry
create table if not exists public.ai_usage_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text not null check (char_length(trim(model)) >= 1),
  used_fallback boolean not null default false,
  status text not null check (status in ('ok', 'error', 'timeout', 'parse_error')),
  conversation_action text,
  operations_count smallint not null default 0 check (operations_count >= 0),
  prompt_tokens integer not null default 0 check (prompt_tokens >= 0),
  cached_tokens integer not null default 0 check (cached_tokens >= 0),
  candidates_tokens integer not null default 0 check (candidates_tokens >= 0),
  thoughts_tokens integer not null default 0 check (thoughts_tokens >= 0),
  total_tokens integer not null default 0 check (total_tokens >= 0),
  estimated_cost_usd numeric(12,6) not null default 0.000000 check (estimated_cost_usd >= 0),
  latency_ms integer not null default 0 check (latency_ms >= 0),
  has_image boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.ai_usage_logs is
  'Append-only per-request telemetry for conversational AI assistant calls (exact tokens, prompt cache hits, latency, estimated USD cost).';

create index if not exists idx_ai_usage_logs_user_created
  on public.ai_usage_logs (user_id, created_at desc);

create index if not exists idx_ai_usage_logs_created
  on public.ai_usage_logs (created_at desc);

alter table public.ai_usage_logs enable row level security;
revoke all on table public.ai_usage_logs from anon;
grant select, insert on table public.ai_usage_logs to authenticated;

drop policy if exists "ai_usage_logs_select_own" on public.ai_usage_logs;
create policy "ai_usage_logs_select_own" on public.ai_usage_logs
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "ai_usage_logs_insert_own" on public.ai_usage_logs;
create policy "ai_usage_logs_insert_own" on public.ai_usage_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- 2) Per-operator AI credit budget & display settings
create table if not exists public.ai_usage_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ai_credit_budget_usd numeric(10,2) default 100.00 check (ai_credit_budget_usd is null or ai_credit_budget_usd >= 0),
  ai_credit_budget_start_date date not null default current_date,
  ai_usd_to_local_rate numeric(8,4) not null default 1.0000 check (ai_usd_to_local_rate > 0),
  ai_local_currency_code text not null default 'USD' check (char_length(trim(ai_local_currency_code)) between 1 and 8),
  ai_billing_project_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_ai_usage_settings_updated_at()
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

drop trigger if exists trg_ai_usage_settings_updated_at on public.ai_usage_settings;
create trigger trg_ai_usage_settings_updated_at
  before update on public.ai_usage_settings
  for each row execute function public.set_ai_usage_settings_updated_at();

alter table public.ai_usage_settings enable row level security;
revoke all on table public.ai_usage_settings from anon;
grant select, insert, update on table public.ai_usage_settings to authenticated;

drop policy if exists "ai_usage_settings_select_own" on public.ai_usage_settings;
create policy "ai_usage_settings_select_own" on public.ai_usage_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "ai_usage_settings_insert_own" on public.ai_usage_settings;
create policy "ai_usage_settings_insert_own" on public.ai_usage_settings
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "ai_usage_settings_update_own" on public.ai_usage_settings;
create policy "ai_usage_settings_update_own" on public.ai_usage_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
