-- 043_saas_cancellation_feedback.sql
-- Adds membership cancellation tracking & structured exit-feedback analytics:
-- 1) Adds `cancelled_at` and `last_cancel_reason` on `public.finance_subscriptions`.
-- 2) Creates `public.finance_cancellation_feedback` to capture structured exit reasons,
--    optional customer comments, return intent, server-captured usage snapshots, and
--    owner follow-up status (SELECT-only RLS for authenticated users; writes via service role).

-- 1) Subscription cancellation metadata
alter table public.finance_subscriptions
  add column if not exists cancelled_at timestamptz,
  add column if not exists last_cancel_reason text not null default '';

-- 2) Cancellation & exit feedback log
create table if not exists public.finance_cancellation_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_kind text not null
    check (event_kind in ('card_cancel', 'transfer_non_renewal', 'trial_exit', 'webhook_cancel', 'admin_cancel')),
  reason_code text not null default 'skipped'
    check (
      reason_code in (
        'too_expensive',
        'not_using_enough',
        'missing_feature',
        'hard_to_use',
        'technical_issue',
        'prefer_manual_or_other_app',
        'temporary_pause',
        'other',
        'skipped'
      )
    ),
  reason_detail text not null default '' check (char_length(reason_detail) <= 1000),
  would_return text not null default '' check (would_return in ('', 'yes', 'maybe', 'no')),

  -- Server-captured context snapshot at exit time (distinguishes onboarding drop-off vs. retention churn)
  plan_code text not null default 'trial',
  effective_tier text not null default 'trial',
  billing_method text not null default 'trial'
    check (billing_method in ('card', 'transfer', 'trial', 'courtesy', 'other')),
  price_gtq numeric(10,2) not null default 0 check (price_gtq >= 0),
  tenure_days integer not null default 0 check (tenure_days >= 0),
  accounts_count integer not null default 0 check (accounts_count >= 0),
  transactions_count integer not null default 0 check (transactions_count >= 0),
  monthly_chat_used integer not null default 0 check (monthly_chat_used >= 0),
  monthly_ocr_used integer not null default 0 check (monthly_ocr_used >= 0),
  monthly_coach_used integer not null default 0 check (monthly_coach_used >= 0),
  access_until timestamptz,

  -- Founder follow-up tracking
  owner_followup_status text not null default 'new'
    check (owner_followup_status in ('new', 'contacted', 'recovered', 'closed')),
  owner_followup_note text not null default '' check (char_length(owner_followup_note) <= 500),
  owner_followed_up_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.finance_cancellation_feedback is
  'Structured cancellation & exit-survey feedback for Colibri Finanzas SaaS with automatic server-side behavioral snapshots. End users have SELECT-only RLS access to their own rows; all writes happen through authenticated server routes.';

create index if not exists idx_finance_cancel_feedback_created
  on public.finance_cancellation_feedback (created_at desc);

create index if not exists idx_finance_cancel_feedback_user_created
  on public.finance_cancellation_feedback (user_id, created_at desc);

create index if not exists idx_finance_cancel_feedback_followup_new
  on public.finance_cancellation_feedback (created_at desc)
  where owner_followup_status = 'new';

drop trigger if exists trg_finance_cancellation_feedback_updated_at on public.finance_cancellation_feedback;
create trigger trg_finance_cancellation_feedback_updated_at
  before update on public.finance_cancellation_feedback
  for each row execute function public.set_finance_saas_updated_at();

alter table public.finance_cancellation_feedback enable row level security;
revoke all on table public.finance_cancellation_feedback from anon;
revoke all on table public.finance_cancellation_feedback from authenticated;
grant select on table public.finance_cancellation_feedback to authenticated;

drop policy if exists "finance_cancellation_feedback_select_own" on public.finance_cancellation_feedback;
create policy "finance_cancellation_feedback_select_own"
  on public.finance_cancellation_feedback
  for select
  to authenticated
  using ((select auth.uid()) = user_id);
