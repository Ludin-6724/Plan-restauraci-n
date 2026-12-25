-- 032_finance_card_apr_and_overlimit_alerts.sql
-- 1) Add optional monthly_interest_rate_pct (0..25%) on finance_accounts for credit cards.
-- 2) Extend finance_reminder_log.target_kind to include 'card_overlimit_pre_cutoff'.

alter table public.finance_accounts
  add column if not exists monthly_interest_rate_pct numeric(5,2) null;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_accounts'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%monthly_interest_rate_pct%'
  loop
    execute format('alter table public.finance_accounts drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_accounts
  add constraint finance_accounts_monthly_interest_rate_check
  check (
    monthly_interest_rate_pct is null
    or (monthly_interest_rate_pct >= 0 and monthly_interest_rate_pct <= 25)
  );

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
      'weekly_recurring_digest'
    )
  );
