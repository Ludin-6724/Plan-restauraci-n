-- 027_finance_balance_adjustment.sql
-- Adds auditable 'balance_adjustment' transaction type for authorized Cash Reconciliation ("Arqueo de caja").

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
      'investment_yield'
    )
  );
