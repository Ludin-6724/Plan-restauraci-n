-- 051_sat_declaration_payment_receipt.sql
-- Adds payment receipt file metadata columns to `public.finance_sat_declarations`
-- so users can upload and archive their monthly SAT payment proof / Declaraguate receipt
-- (PDF or image stored privately in the existing `sat-fel-invoices` bucket).

alter table public.finance_sat_declarations
  add column if not exists receipt_storage_path text not null default ''
    check (char_length(receipt_storage_path) <= 400),
  add column if not exists receipt_file_name text not null default ''
    check (char_length(receipt_file_name) <= 200),
  add column if not exists receipt_mime_type text not null default ''
    check (char_length(receipt_mime_type) <= 80),
  add column if not exists receipt_uploaded_at timestamptz;

comment on column public.finance_sat_declarations.receipt_storage_path is
  'Private storage object path inside bucket `sat-fel-invoices` for the uploaded SAT declaration payment receipt (PDF/PNG/JPEG/WEBP).';
