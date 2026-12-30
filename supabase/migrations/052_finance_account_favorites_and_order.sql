-- 052_finance_account_favorites_and_order.sql
-- Adds multi-favorite pinning (`is_favorite`) and explicit ordering (`sort_order`)
-- to `public.finance_accounts` so users can star favorite bank/savings/cash accounts
-- and credit cards, keep them surfaced at the top of Cuentas and Home Capital actual,
-- and preserve custom ordering across devices.

alter table public.finance_accounts
  add column if not exists is_favorite boolean not null default false,
  add column if not exists sort_order integer not null default 0
    check (sort_order >= 0);

comment on column public.finance_accounts.is_favorite is
  'Whether the user pinned this account or credit card as a favorite for quick access in Home and Cuentas.';

comment on column public.finance_accounts.sort_order is
  'Non-negative user-defined display ordering weight (lower numbers appear first within the same favorite tier).';

create index if not exists idx_finance_accounts_user_favorite_order
  on public.finance_accounts (user_id, is_favorite desc, sort_order asc, created_at asc)
  where is_active = true;
