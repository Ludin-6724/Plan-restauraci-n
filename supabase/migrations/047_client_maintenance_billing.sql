-- 047_client_maintenance_billing.sql
-- Client maintenance recurring billing contracts and idempotent webhook event ledger.
-- Supports external client apps paying recurring maintenance fees (default Q250 every 30 days)
-- via Recurrente hosted checkouts, automatically collecting finance_receivables,
-- recording income in the owner's Recurrente holding account, and scheduling the next cycle.

create table if not exists public.client_maintenance_contracts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null check (char_length(trim(client_name)) between 1 and 120),
  project_name text not null check (char_length(trim(project_name)) between 1 and 160),
  client_email text not null default '' check (char_length(client_email) <= 254),
  amount numeric(12,2) not null default 250.00 check (amount > 0),
  billing_interval_days smallint not null default 30
    check (billing_interval_days between 7 and 365),
  currency text not null default 'GTQ' check (currency in ('GTQ', 'USD')),
  status text not null default 'pending_activation'
    check (status in ('pending_activation', 'active', 'past_due', 'cancelled')),
  is_invoiced boolean not null default true,
  next_due_date date not null,
  current_receivable_id uuid references public.finance_receivables(id) on delete set null,
  provider_subscription_id text not null default '' check (char_length(provider_subscription_id) <= 160),
  provider_customer_id text not null default '' check (char_length(provider_customer_id) <= 160),
  allowed_return_origin text not null default '' check (char_length(allowed_return_origin) <= 255),
  public_token_hash text not null unique check (char_length(public_token_hash) = 64),
  last_payment_at timestamptz,
  last_payment_amount numeric(12,2) check (last_payment_amount is null or last_payment_amount > 0),
  consecutive_failures smallint not null default 0 check (consecutive_failures >= 0),
  notes text not null default '' check (char_length(notes) <= 1000),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.client_maintenance_contracts is
  'Recurring maintenance billing contracts for external client projects paid via Recurrente. Service-role only.';

create index if not exists idx_client_maint_contracts_owner_status_due
  on public.client_maintenance_contracts (owner_user_id, status, next_due_date asc);

create index if not exists idx_client_maint_contracts_current_receivable
  on public.client_maintenance_contracts (current_receivable_id)
  where current_receivable_id is not null;

create unique index if not exists uq_client_maint_contracts_subscription
  on public.client_maintenance_contracts (provider_subscription_id)
  where provider_subscription_id <> '';

create index if not exists idx_client_maint_contracts_email_lower
  on public.client_maintenance_contracts (lower(client_email))
  where client_email <> '';

drop trigger if exists trg_client_maint_contracts_updated_at on public.client_maintenance_contracts;
create trigger trg_client_maint_contracts_updated_at
  before update on public.client_maintenance_contracts
  for each row execute function public.set_finance_saas_updated_at();

alter table public.client_maintenance_contracts enable row level security;
revoke all on table public.client_maintenance_contracts from anon;
revoke all on table public.client_maintenance_contracts from authenticated;

create table if not exists public.client_maintenance_events (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid references public.client_maintenance_contracts(id) on delete set null,
  provider_event_id text not null unique check (char_length(trim(provider_event_id)) between 1 and 200),
  provider_intent_id text not null default '' check (char_length(provider_intent_id) <= 160),
  event_type text not null check (char_length(trim(event_type)) between 1 and 120),
  kind text not null
    check (kind in ('payment_succeeded', 'payment_failed', 'subscription_created', 'subscription_cancelled', 'ignored')),
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'failed')),
  amount numeric(12,2),
  currency text not null default 'GTQ' check (char_length(trim(currency)) = 3),
  transaction_id uuid references public.finance_transactions(id) on delete set null,
  receivable_id uuid references public.finance_receivables(id) on delete set null,
  invoice_url text not null default '' check (char_length(invoice_url) <= 1000),
  error_message text not null default '' check (char_length(error_message) <= 1000),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

comment on table public.client_maintenance_events is
  'Idempotent ledger of verified Recurrente webhook events routed to client maintenance contracts. Service-role only.';

create index if not exists idx_client_maint_events_contract_created
  on public.client_maintenance_events (contract_id, created_at desc)
  where contract_id is not null;

create index if not exists idx_client_maint_events_tx
  on public.client_maintenance_events (transaction_id)
  where transaction_id is not null;

create index if not exists idx_client_maint_events_receivable
  on public.client_maintenance_events (receivable_id)
  where receivable_id is not null;

-- Guarantees at most one processed income per underlying payment intent,
-- even if Recurrente delivers both checkout.completed and payment_intent.succeeded.
create unique index if not exists uq_client_maint_events_intent_success
  on public.client_maintenance_events (provider_intent_id)
  where kind = 'payment_succeeded' and provider_intent_id <> '' and status = 'processed';

alter table public.client_maintenance_events enable row level security;
revoke all on table public.client_maintenance_events from anon;
revoke all on table public.client_maintenance_events from authenticated;
