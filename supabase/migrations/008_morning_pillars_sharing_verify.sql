-- Scope shared routines to partner-visible items (only the 5 Morning Pillars for Bosque owners)
-- and add interactive partner verification ('verify' / OK check) on routine_interactions.

alter table public.routine_items
  add column if not exists share_with_partner boolean not null default true;

-- Existing non-custom Bosque items other than the 5 Morning Pillars stay private
update public.routine_items
set share_with_partner = false
where is_custom = false
  and item_key not in (
    'pilar_despertar',
    'pilar_gratitud',
    'pilar_visualizacion',
    'pilar_accion',
    'pilar_identidad'
  );

create index if not exists routine_items_user_shared_key_idx
  on public.routine_items (user_id, item_key)
  where share_with_partner = true and is_active = true;

-- Private helper to check if a daily_routines entry is both shared and partner-visible
create or replace function private.can_view_shared_routine_entry(p_user_id uuid, p_item_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.shares_routine_with(p_user_id)
    and exists (
      select 1
      from public.routine_items ri
      where ri.user_id = p_user_id
        and ri.item_key = p_item_key
        and ri.is_active = true
        and ri.share_with_partner = true
    );
$$;

revoke all on function private.can_view_shared_routine_entry(uuid, text) from public, anon;
grant execute on function private.can_view_shared_routine_entry(uuid, text) to authenticated, service_role;

-- Update RLS SELECT policies so partners ONLY see share_with_partner = true items & entries
drop policy if exists "routine_items_select" on public.routine_items;
create policy "routine_items_select"
  on public.routine_items
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (
      share_with_partner = true
      and is_active = true
      and (select private.shares_routine_with(user_id))
    )
  );

drop policy if exists "daily_routines_select" on public.daily_routines;
create policy "daily_routines_select"
  on public.daily_routines
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.can_view_shared_routine_entry(user_id, item_key))
  );

-- Extend routine_interactions.kind to support partner OK verification ('verify')
alter table public.routine_interactions
  drop constraint if exists routine_interactions_kind_check;

alter table public.routine_interactions
  add constraint routine_interactions_kind_check
  check (kind in ('comment', 'cheer', 'nudge', 'verify'));

-- One verify OK per (partnership, author, target, date, item_key or day) for clean toggling
create unique index if not exists routine_interactions_verify_unique_idx
  on public.routine_interactions (
    partnership_id,
    author_id,
    target_user_id,
    date,
    coalesce(item_key, '__day__')
  )
  where kind = 'verify';
