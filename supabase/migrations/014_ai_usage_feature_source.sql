-- 014_ai_usage_feature_source.sql
-- Adds `feature_source` classification to `public.ai_usage_logs` so Colibrí chat
-- and all Options Trading Gemini Vision / Advisor calls report into one unified
-- spend ledger with per-feature attribution.

alter table public.ai_usage_logs
  add column if not exists feature_source text not null default 'colibri_chat';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ai_usage_logs_feature_source_check'
  ) then
    alter table public.ai_usage_logs
      add constraint ai_usage_logs_feature_source_check
      check (
        feature_source in (
          'colibri_chat',
          'options_chain_ocr',
          'options_fill_ocr',
          'options_health_advisor'
        )
      );
  end if;
end $$;

create index if not exists idx_ai_usage_logs_user_created_feature
  on public.ai_usage_logs (user_id, created_at desc, feature_source);
