-- 030_finance_weekly_digest_and_1d_reminders.sql
-- 1) Switch default recurring reminder cadence to 1 day before + due day ({1,0}).
-- 2) Add weekly recurring digest preferences (default enabled, Monday = 1, optional Sunday = 0).
-- 3) Extend finance_reminder_log.target_kind to include 'weekly_recurring_digest'.

alter table public.finance_recurring_items
  alter column reminder_days_before set default '{1,0}'::smallint[];

update public.finance_recurring_items
set reminder_days_before = '{1,0}'::smallint[]
where reminder_days_before = '{2,0}'::smallint[];

alter table public.finance_preferences
  alter column default_sub_reminder_days set default '{1,0}'::smallint[];

update public.finance_preferences
set default_sub_reminder_days = '{1,0}'::smallint[]
where default_sub_reminder_days = '{2,0}'::smallint[];

alter table public.finance_preferences
  add column if not exists weekly_digest_enabled boolean not null default true;

alter table public.finance_preferences
  add column if not exists weekly_digest_day smallint not null default 1;

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_preferences'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%weekly_digest_day%'
  loop
    execute format('alter table public.finance_preferences drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_preferences
  add constraint finance_preferences_weekly_digest_day_check
  check (weekly_digest_day in (0, 1));

do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.finance_reminder_log'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%target_kind%'
  loop
    execute format('alter table public.finance_reminder_log drop constraint %I', v_con);
  end loop;
end
$$;

alter table public.finance_reminder_log
  add constraint finance_reminder_log_target_kind_check
  check (
    target_kind in (
      'card_payment',
      'card_cutoff',
      'recurring_due',
      'debt_due',
      'weekly_recurring_digest'
    )
  );
