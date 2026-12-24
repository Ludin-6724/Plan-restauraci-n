-- 024_finance_bimonetary_cards_and_cycle_tracking.sql
-- Adds bimonetary (GTQ + USD) statement/balance columns and cycle capture tracking
-- (`last_paid_min_cycle_key`, `last_statement_captured_at`) to `public.finance_accounts`,
-- and registers `finance_statement_ocr` in `public.ai_usage_logs`.

alter table public.finance_accounts
  add column if not exists secondary_currency text
    check (secondary_currency is null or char_length(trim(secondary_currency)) = 3),
  add column if not exists secondary_balance numeric(14,2) not null default 0.00,
  add column if not exists secondary_statement_balance numeric(14,2)
    check (secondary_statement_balance is null or secondary_statement_balance >= 0),
  add column if not exists secondary_minimum_payment numeric(14,2)
    check (secondary_minimum_payment is null or secondary_minimum_payment >= 0),
  add column if not exists last_paid_min_cycle_key text not null default '',
  add column if not exists last_statement_captured_at timestamptz;

comment on column public.finance_accounts.secondary_currency is
  'Optional second billing currency on bimonetary credit cards (e.g. USD alongside GTQ).';

comment on column public.finance_accounts.last_paid_min_cycle_key is
  'Cycle key (YYYY-MM) where at least the minimum payment was covered to avoid late fees.';

comment on column public.finance_accounts.last_statement_captured_at is
  'Timestamp of the latest statement screenshot OCR capture or manual statement sync.';

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.ai_usage_logs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%feature_source%'
  loop
    execute format('alter table public.ai_usage_logs drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.ai_usage_logs
  add constraint ai_usage_logs_feature_source_check
  check (
    feature_source in (
      'colibri_chat',
      'options_chain_ocr',
      'options_fill_ocr',
      'options_health_advisor',
      'finance_statement_ocr'
    )
  );
