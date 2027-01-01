-- 055_ai_budget_quotas_studio_monitor_and_sat.sql
-- 1) Adds optional per-subscriber GTQ monthly AI cost budget override on `finance_subscriptions`
--    (null resolves to tier defaults: Q5.00 paid / Q1.50 provisional / Q1.00 trial).
-- 2) Extends `ai_usage_settings` for real-time Google AI Studio balance sync,
--    low-balance alert threshold, and top-up audit history.
-- 3) Extends `finance_reminder_log.target_kind` with owner AI quota & AI Studio alerts.
-- 4) Switches `finance_preferences.sat_reminder_days` default and untouched legacy rows
--    from `{25,28,31}` to `{31}` (last calendar day of each month).

-- 1) Optional per-subscriber monthly AI cost budget in GTQ
alter table public.finance_subscriptions
  add column if not exists monthly_ai_budget_gtq numeric(8,2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_subscriptions_monthly_ai_budget_gtq_check'
  ) then
    alter table public.finance_subscriptions
      add constraint finance_subscriptions_monthly_ai_budget_gtq_check
      check (
        monthly_ai_budget_gtq is null
        or (monthly_ai_budget_gtq >= 0.50 and monthly_ai_budget_gtq <= 500.00)
      );
  end if;
end $$;

comment on column public.finance_subscriptions.monthly_ai_budget_gtq is
  'Optional per-subscriber monthly Gemini AI cost budget cap in GTQ. NULL uses tier default (Q5.00 paid, Q1.50 provisional, Q1.00 trial).';

-- 2) Real-time Google AI Studio balance sync & low-balance threshold on ai_usage_settings
alter table public.ai_usage_settings
  add column if not exists ai_credit_balance_synced_at timestamptz,
  add column if not exists ai_low_balance_alert_usd numeric(10,2) not null default 2.00,
  add column if not exists ai_credit_topup_history jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_settings_low_balance_alert_usd_check'
  ) then
    alter table public.ai_usage_settings
      add constraint ai_usage_settings_low_balance_alert_usd_check
      check (ai_low_balance_alert_usd >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'ai_usage_settings_topup_history_array_check'
  ) then
    alter table public.ai_usage_settings
      add constraint ai_usage_settings_topup_history_array_check
      check (jsonb_typeof(ai_credit_topup_history) = 'array');
  end if;
end $$;

-- 3) Extend finance_reminder_log.target_kind with AI quota & Google AI Studio alerts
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
end $$;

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
      'saas_auto_renew_notice',
      'sat_tax_declaration',
      'sat_pending_fel',
      'saas_ai_quota_80',
      'ai_studio_low_balance',
      'ai_studio_api_error'
    )
  );

-- 4) Switch Guatemala SAT tax reminder default to last day of month ({31})
alter table public.finance_preferences
  alter column sat_reminder_days set default '{31}';

update public.finance_preferences
  set sat_reminder_days = '{31}'
  where sat_reminder_days = '{25,28,31}';
