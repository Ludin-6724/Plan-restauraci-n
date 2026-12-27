-- 038_saas_billing_and_receipt_storage.sql
-- Phase 1 & 2 SaaS Billing Infrastructure:
-- 1) Private Supabase Storage bucket `saas-payment-proofs` for visual receipt verification.
-- 2) Receipt storage path, destination hint, and amount mismatch flag on `finance_payment_proofs`.
-- 3) Multi-provider recurring billing columns on `finance_subscriptions` (Recurrente / Stripe / Bank Transfer / Manual).
-- 4) Idempotent `finance_billing_events` ledger (service-role only) for verified webhooks.
-- 5) Extend `finance_reminder_log.target_kind` for SaaS renewal reminders and pending-proof SLA alerts.

-- 1) Private storage bucket for transfer receipt screenshots (5 MB max, strict image MIME types)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'saas-payment-proofs',
  'saas-payment-proofs',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "saas_payment_proofs_select_own" on storage.objects;
create policy "saas_payment_proofs_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'saas-payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "saas_payment_proofs_insert_own" on storage.objects;
create policy "saas_payment_proofs_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'saas-payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "saas_payment_proofs_delete_own" on storage.objects;
create policy "saas_payment_proofs_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'saas-payment-proofs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- 2) Visual evidence & validation metadata on payment proofs
alter table public.finance_payment_proofs
  add column if not exists receipt_storage_path text not null default '',
  add column if not exists destination_hint text not null default '',
  add column if not exists amount_mismatch boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'finance_payment_proofs_receipt_storage_path_check'
  ) then
    alter table public.finance_payment_proofs
      add constraint finance_payment_proofs_receipt_storage_path_check
      check (char_length(receipt_storage_path) <= 400);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'finance_payment_proofs_destination_hint_check'
  ) then
    alter table public.finance_payment_proofs
      add constraint finance_payment_proofs_destination_hint_check
      check (char_length(destination_hint) <= 160);
  end if;
end $$;

-- 3) Multi-provider billing metadata & admin notes on subscriptions
alter table public.finance_subscriptions
  add column if not exists billing_provider text not null default 'bank_transfer',
  add column if not exists provider_customer_id text not null default '',
  add column if not exists provider_subscription_id text not null default '',
  add column if not exists auto_renew boolean not null default false,
  add column if not exists last_payment_at timestamptz,
  add column if not exists last_payment_method text not null default '',
  add column if not exists admin_notes text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'finance_subscriptions_billing_provider_check'
  ) then
    alter table public.finance_subscriptions
      add constraint finance_subscriptions_billing_provider_check
      check (billing_provider in ('bank_transfer', 'recurrente', 'stripe', 'manual'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'finance_subscriptions_admin_notes_check'
  ) then
    alter table public.finance_subscriptions
      add constraint finance_subscriptions_admin_notes_check
      check (char_length(admin_notes) <= 600);
  end if;
end $$;

create index if not exists idx_finance_subscriptions_provider_sub
  on public.finance_subscriptions (provider_subscription_id)
  where provider_subscription_id <> '';

create index if not exists idx_finance_subscriptions_auto_renew
  on public.finance_subscriptions (billing_provider, auto_renew, current_period_end);

-- Optional card price override on owner preferences (0 = use saas_founder_price_gtq)
alter table public.finance_preferences
  add column if not exists saas_card_price_gtq numeric(10,2) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'finance_preferences_saas_card_price_gtq_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_saas_card_price_gtq_check
      check (saas_card_price_gtq >= 0);
  end if;
end $$;

-- 4) Idempotent webhook event ledger (strictly service-role only)
create table if not exists public.finance_billing_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('recurrente', 'stripe')),
  provider_event_id text not null check (char_length(trim(provider_event_id)) between 1 and 200),
  event_type text not null check (char_length(trim(event_type)) between 1 and 120),
  user_id uuid references auth.users(id) on delete set null,
  amount_gtq numeric(12,2),
  currency text not null default 'GTQ',
  status text not null default 'processed'
    check (status in ('received', 'processed', 'ignored', 'failed')),
  payload jsonb not null default '{}'::jsonb,
  error_message text not null default '',
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

comment on table public.finance_billing_events is
  'Idempotent log of verified external billing webhook events (Recurrente / Stripe). Service-role only.';

create index if not exists idx_finance_billing_events_user_created
  on public.finance_billing_events (user_id, created_at desc)
  where user_id is not null;

alter table public.finance_billing_events enable row level security;
revoke all on table public.finance_billing_events from anon;
revoke all on table public.finance_billing_events from authenticated;

-- 5) Extend finance_reminder_log.target_kind for SaaS renewal and pending-proof SLA reminders
do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_reminder_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%target_kind%'
  loop
    execute format('alter table public.finance_reminder_log drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_reminder_log
  add constraint finance_reminder_log_target_kind_check
  check (
    target_kind in (
      'card_payment',
      'card_cutoff',
      'card_overlimit_pre_cutoff',
      'recurring_due',
      'debt_due',
      'weekly_recurring_digest',
      'receivable_due',
      'saas_renewal_reminder',
      'saas_pending_proof_sla'
    )
  );
