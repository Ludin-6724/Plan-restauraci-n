-- 046_finance_onboarding_tour.sql
-- Persists per-user interactive welcome tour state, selected primary goal,
-- and one-time server-enforced onboarding AI capture exemptions on finance_preferences.
-- Covered by existing RLS policies on public.finance_preferences (022_personal_finance.sql).

alter table public.finance_preferences
  add column if not exists onboarding_tour_version smallint,
  add column if not exists onboarding_tour_completed_at timestamptz,
  add column if not exists onboarding_goal text,
  add column if not exists onboarding_free_chat_used_at timestamptz,
  add column if not exists onboarding_free_ocr_used_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_preferences_onboarding_goal_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_onboarding_goal_check
      check (
        onboarding_goal is null
        or onboarding_goal in ('spending', 'debt', 'grow', 'explore')
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_preferences_onboarding_tour_version_check'
  ) then
    alter table public.finance_preferences
      add constraint finance_preferences_onboarding_tour_version_check
      check (
        onboarding_tour_version is null
        or onboarding_tour_version >= 1
      );
  end if;
end
$$;

comment on column public.finance_preferences.onboarding_tour_version is
  'Completed welcome tour schema version (e.g. 1). Null until the user finishes or skips the welcome tour.';
comment on column public.finance_preferences.onboarding_tour_completed_at is
  'Timestamp when the user completed or dismissed the interactive welcome tour.';
comment on column public.finance_preferences.onboarding_goal is
  'Primary financial goal selected during welcome onboarding: spending | debt | grow | explore.';
comment on column public.finance_preferences.onboarding_free_chat_used_at is
  'Server-only timestamp claiming the one-time quota-free onboarding Colibrí chat/photo/voice turn.';
comment on column public.finance_preferences.onboarding_free_ocr_used_at is
  'Server-only timestamp claiming the one-time quota-free onboarding statement OCR scan.';
