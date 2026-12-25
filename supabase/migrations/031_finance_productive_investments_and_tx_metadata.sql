-- 031_finance_productive_investments_and_tx_metadata.sql
-- 1) Adds operating_expenses and 'equipment' asset_type to finance_investments for real productive assets
--    (machines, equipment, businesses, real estate) with net profit and payback tracking.
-- 2) Adds metadata jsonb and 'investment_expense' tx_type to finance_transactions for exact
--    profit-first withdrawal splits and reversible double-entry accounting.

alter table public.finance_investments
  add column if not exists operating_expenses numeric(14,2) not null default 0.00;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_investments'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%asset_type%'
        or conname = 'finance_investments_operating_expenses_check'
      )
  loop
    execute format('alter table public.finance_investments drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_investments
  add constraint finance_investments_operating_expenses_check
  check (operating_expenses >= 0);

alter table public.finance_investments
  add constraint finance_investments_asset_type_check
  check (
    asset_type in (
      'stock',
      'etf',
      'crypto',
      'fixed_income',
      'real_estate',
      'business',
      'equipment',
      'fund',
      'other'
    )
  );

alter table public.finance_transactions
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tx_type%'
  loop
    execute format('alter table public.finance_transactions drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_transactions
  add constraint finance_transactions_tx_type_check
  check (
    tx_type in (
      'expense',
      'income',
      'transfer',
      'card_payment',
      'debt_payment',
      'balance_adjustment',
      'investment_buy',
      'investment_sell',
      'investment_yield',
      'investment_loss',
      'investment_expense'
    )
  );
