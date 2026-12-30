-- 053_finance_account_color_key.sql
-- Adds optional user-chosen palette key (`color_key`) to `public.finance_accounts`
-- so users can visually personalize bank, savings, cash accounts, and credit cards
-- across Cuentas, Inicio, and Movimientos with theme-safe presets.

alter table public.finance_accounts
  add column if not exists color_key text not null default ''
    check (
      color_key in (
        '',
        'emerald',
        'ocean',
        'crimson',
        'amber',
        'indigo',
        'teal',
        'plum',
        'slate'
      )
    );

comment on column public.finance_accounts.color_key is
  'Optional curated palette key (emerald, ocean, crimson, amber, indigo, teal, plum, slate, or empty for auto) for account/card visual personalization.';
