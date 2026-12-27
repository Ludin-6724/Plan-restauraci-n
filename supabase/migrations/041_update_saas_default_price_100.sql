-- 041_update_saas_default_price_100.sql
-- Aligns official Colibrí Finanzas monthly price to Q100.00 across defaults,
-- owner transfer settings still on the initial Q49.00 placeholder, and active trial rows.

alter table public.finance_preferences
  alter column saas_founder_price_gtq set default 100.00;

alter table public.finance_subscriptions
  alter column price_gtq set default 100.00;

update public.finance_preferences
set saas_founder_price_gtq = 100.00
where saas_founder_price_gtq = 49.00;

update public.finance_subscriptions
set price_gtq = 100.00
where status = 'trialing'
  and price_gtq = 49.00;
