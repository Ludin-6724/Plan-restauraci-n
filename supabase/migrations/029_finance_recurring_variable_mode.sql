-- 029_finance_recurring_variable_mode.sql
-- Adds support for fixed vs variable recurring expenses (reminder-only or estimated)
-- and stores last_paid_amount so variable bills (electricity, water, mobile, etc.)
-- can be tracked without forcing a static amount or unsafe auto-logging.

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_recurring_items'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%amount%'
        or conname in (
          'finance_recurring_amount_mode_check',
          'finance_recurring_variable_no_autolog'
        )
      )
  loop
    execute format('alter table public.finance_recurring_items drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_recurring_items
  alter column amount drop not null;

alter table public.finance_recurring_items
  add column if not exists amount_mode text not null default 'fixed';

alter table public.finance_recurring_items
  add column if not exists last_paid_amount numeric(14,2);

alter table public.finance_recurring_items
  add constraint finance_recurring_amount_mode_values
  check (amount_mode in ('fixed', 'variable'));

alter table public.finance_recurring_items
  add constraint finance_recurring_last_paid_amount_check
  check (last_paid_amount is null or last_paid_amount > 0);

alter table public.finance_recurring_items
  add constraint finance_recurring_amount_mode_check
  check (
    (amount_mode = 'fixed' and amount is not null and amount > 0)
    or
    (amount_mode = 'variable' and (amount is null or amount > 0))
  );

alter table public.finance_recurring_items
  add constraint finance_recurring_variable_no_autolog
  check (not (amount_mode = 'variable' and auto_log = true));
