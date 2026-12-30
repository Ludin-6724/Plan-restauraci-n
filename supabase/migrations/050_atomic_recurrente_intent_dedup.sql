-- 050_atomic_recurrente_intent_dedup.sql
-- Prevents concurrent dual-delivery Recurrente webhooks (legacy payment_intent.* + unified intent.*)
-- from racing past deduplication in both client maintenance and Colibrí Finanzas SaaS.
-- Locking on status IN ('received', 'processed') enforces atomicity at claim time (INSERT)
-- while keeping 'failed' and 'ignored' rows outside the partial unique index so retries still work.

drop index if exists public.uq_client_maint_events_intent_success;

create unique index if not exists uq_client_maint_events_intent_active
  on public.client_maintenance_events (provider_intent_id, kind)
  where kind in ('payment_succeeded', 'payment_failed')
    and provider_intent_id <> ''
    and status in ('received', 'processed');

create unique index if not exists uq_finance_billing_events_intent_success_active
  on public.finance_billing_events (provider, provider_intent_id)
  where provider_intent_id <> ''
    and event_type in (
      'payment_intent.succeeded',
      'intent.succeeded',
      'subscription.payment_succeeded',
      'checkout.completed'
    )
    and status in ('received', 'processed', 'unclaimed', 'claimed');

create unique index if not exists uq_finance_billing_events_intent_failed_active
  on public.finance_billing_events (provider, provider_intent_id)
  where provider_intent_id <> ''
    and event_type in (
      'payment_intent.failed',
      'intent.failed',
      'subscription.payment_failed',
      'subscription.past_due'
    )
    and status in ('received', 'processed');
