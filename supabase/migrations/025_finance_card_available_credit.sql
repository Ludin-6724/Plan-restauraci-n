-- Track credit card available credit (signed: negative values indicate over-limit / no spending room)
ALTER TABLE public.finance_accounts
  ADD COLUMN IF NOT EXISTS available_credit numeric(14,2),
  ADD COLUMN IF NOT EXISTS secondary_available_credit numeric(14,2);
