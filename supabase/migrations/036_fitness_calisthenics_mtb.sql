-- 036_fitness_calisthenics_mtb.sql
-- Extends exercise_logs with hybrid discipline metadata (calisthenics, mtb, mobility, walk, other),
-- session_title, routine_id, and structured jsonb details (sets/reps/holds, MTB km/elevation/terrain, readiness).
-- Fully additive & backwards-compatible with existing rows and RLS policy ("exercise_own").

alter table public.exercise_logs
  add column if not exists discipline text not null default 'other',
  add column if not exists session_title text not null default '',
  add column if not exists routine_id text,
  add column if not exists details jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'exercise_logs_discipline_check'
      and conrelid = 'public.exercise_logs'::regclass
  ) then
    alter table public.exercise_logs
      add constraint exercise_logs_discipline_check
      check (discipline in ('calisthenics', 'mtb', 'mobility', 'walk', 'other'));
  end if;
end
$$;

create index if not exists idx_exercise_logs_user_date_desc
  on public.exercise_logs (user_id, date desc);

create index if not exists idx_exercise_logs_user_discipline_date
  on public.exercise_logs (user_id, discipline, date desc);
