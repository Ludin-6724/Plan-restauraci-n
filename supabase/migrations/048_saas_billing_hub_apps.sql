-- 048_saas_billing_hub_apps.sql
-- Evolves client maintenance billing into a multi-tenant Central Billing Hub.
-- Each external SaaS app (e.g., Granja La Bendición) gets ONE App API key (`bapp_...`)
-- and provisions N independent tenant contracts identified by `(app_id, external_tenant_id)`.
-- Reuses the existing Recurrente webhook, receivable collection, and holding-account pipeline.

create table if not exists public.external_billing_apps (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  display_name text not null check (char_length(trim(display_name)) between 1 and 120),
  default_amount numeric(12,2) not null default 250.00 check (default_amount > 0),
  default_interval_days smallint not null default 30
    check (default_interval_days between 7 and 365),
  default_currency text not null default 'GTQ' check (default_currency in ('GTQ', 'USD')),
  trial_days smallint not null default 14 check (trial_days between 0 and 60),
  is_invoiced boolean not null default true,
  allowed_return_origin text not null check (char_length(trim(allowed_return_origin)) between 8 and 255),
  api_key_hash text not null unique check (char_length(api_key_hash) = 64),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.external_billing_apps is
  'External multi-tenant SaaS apps connected to Bosque as their central Recurrente billing hub. Service-role only.';

create index if not exists idx_external_billing_apps_owner_active
  on public.external_billing_apps (owner_user_id, active, created_at desc);

create trigger trg_external_billing_apps_updated_at
  before update on public.external_billing_apps
  for each row execute function public.set_finance_saas_updated_at();

alter table public.external_billing_apps enable row level security;
revoke all on table public.external_billing_apps from anon;
revoke all on table public.external_billing_apps from authenticated;

-- Extend client_maintenance_contracts to optionally belong to an external SaaS app + tenant
alter table public.client_maintenance_contracts
  add column if not exists app_id uuid references public.external_billing_apps(id) on delete set null,
  add column if not exists external_tenant_id text not null default ''
    check (char_length(external_tenant_id) <= 120),
  add column if not exists trial_ends_at timestamptz;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.client_maintenance_contracts'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%pending_activation%'
  loop
    execute format('alter table public.client_maintenance_contracts drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.client_maintenance_contracts
  add constraint client_maintenance_contracts_status_check
  check (status in ('trialing', 'pending_activation', 'active', 'past_due', 'cancelled'));

create unique index if not exists uq_client_maint_contracts_app_tenant
  on public.client_maintenance_contracts (app_id, external_tenant_id)
  where app_id is not null and external_tenant_id <> '';

create index if not exists idx_client_maint_contracts_app_id
  on public.client_maintenance_contracts (app_id)
  where app_id is not null;
