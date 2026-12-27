-- 040_saas_unclaimed_billing_and_card_self_service.sql
-- Hardens Recurrente SaaS billing lifecycle:
-- 1) Supports `unclaimed` & `claimed` states on `finance_billing_events` so payments from
--    static links (e.g. /s/viscode/finanzas-colibri) made before signup are safely auto-claimed on login.
-- 2) Tracks `cancel_at_period_end` on `finance_subscriptions` for transparent self-service cancellation.
-- 3) Extends `finance_reminder_log.target_kind` with `saas_auto_renew_notice` (3-day preventive charge reminder).

-- 1) Expand finance_billing_events for pre-signup unclaimed payments
alter table public.finance_billing_events
  add column if not exists customer_email text not null default '',
  add column if not exists provider_subscription_id text not null default '',
  add column if not exists provider_customer_id text not null default '',
  add column if not exists claimed_by_user_id uuid references auth.users(id) on delete set null,
  add column if not exists claimed_at timestamptz;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_billing_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.finance_billing_events drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_billing_events
  add constraint finance_billing_events_status_check
  check (status in ('received', 'processed', 'ignored', 'failed', 'unclaimed', 'claimed'));

create index if not exists idx_finance_billing_events_unclaimed_email
  on public.finance_billing_events (lower(customer_email), created_at desc)
  where status = 'unclaimed' and customer_email <> '';

-- 2) Self-service cancellation flag on subscriptions
alter table public.finance_subscriptions
  add column if not exists cancel_at_period_end boolean not null default false;

-- 3) Extend finance_reminder_log.target_kind for preventive 3-day auto-renew reminder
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
      'saas_pending_proof_sla',
      'saas_auto_renew_notice'
    )
  );
