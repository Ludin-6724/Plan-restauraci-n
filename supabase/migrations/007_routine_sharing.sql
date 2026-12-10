-- Shared daily routines & email-invited accountability partnerships
-- Strictly isolates shared routine data from private app modules via RLS.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- 1. Invitations & active partnerships
create table if not exists public.routine_invitations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_display_name text not null default '',
  invitee_email text not null,
  invitee_user_id uuid references auth.users(id) on delete set null,
  invitee_display_name text not null default '',
  personal_message text not null default '',
  token text not null unique,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists routine_invitations_active_pair_idx
  on public.routine_invitations (owner_id, lower(invitee_email))
  where status in ('pending', 'accepted') and revoked_at is null;

create index if not exists routine_invitations_owner_status_idx
  on public.routine_invitations (owner_id, status);

create index if not exists routine_invitations_invitee_status_idx
  on public.routine_invitations (invitee_user_id, status)
  where invitee_user_id is not null;

alter table public.routine_invitations enable row level security;

revoke all on table public.routine_invitations from anon;
grant select, insert, update, delete on table public.routine_invitations to authenticated;

drop policy if exists "routine_invitations_select" on public.routine_invitations;
create policy "routine_invitations_select"
  on public.routine_invitations
  for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    or (invitee_user_id = (select auth.uid()) and status = 'accepted' and revoked_at is null)
  );

drop policy if exists "routine_invitations_insert_owner" on public.routine_invitations;
create policy "routine_invitations_insert_owner"
  on public.routine_invitations
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "routine_invitations_update_owner" on public.routine_invitations;
create policy "routine_invitations_update_owner"
  on public.routine_invitations
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "routine_invitations_delete_owner" on public.routine_invitations;
create policy "routine_invitations_delete_owner"
  on public.routine_invitations
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- 2. Private RLS helper functions (not exposed via PostgREST)
create or replace function private.shares_routine_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.routine_invitations ri
    where ri.status = 'accepted'
      and ri.revoked_at is null
      and (
        (ri.owner_id = (select auth.uid()) and ri.invitee_user_id = target_user_id)
        or (ri.invitee_user_id = (select auth.uid()) and ri.owner_id = target_user_id)
      )
  );
$$;

create or replace function private.is_partnership_member(p_partnership_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.routine_invitations ri
    where ri.id = p_partnership_id
      and ri.status = 'accepted'
      and ri.revoked_at is null
      and (
        ri.owner_id = (select auth.uid())
        or ri.invitee_user_id = (select auth.uid())
      )
  );
$$;

create or replace function private.is_valid_interaction_target(p_partnership_id uuid, p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.routine_invitations ri
    where ri.id = p_partnership_id
      and ri.status = 'accepted'
      and ri.revoked_at is null
      and (
        ri.owner_id = (select auth.uid())
        or ri.invitee_user_id = (select auth.uid())
      )
      and (
        ri.owner_id = p_target_user_id
        or ri.invitee_user_id = p_target_user_id
      )
  );
$$;

revoke all on function private.shares_routine_with(uuid) from public, anon;
revoke all on function private.is_partnership_member(uuid) from public, anon;
revoke all on function private.is_valid_interaction_target(uuid, uuid) from public, anon;

grant execute on function private.shares_routine_with(uuid) to authenticated, service_role;
grant execute on function private.is_partnership_member(uuid) to authenticated, service_role;
grant execute on function private.is_valid_interaction_target(uuid, uuid) to authenticated, service_role;

-- 3. Custom & seeded routine item definitions per user
create table if not exists public.routine_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_key text not null,
  block text not null check (block in ('manana', 'proposito', 'tarde', 'noche')),
  label text not null,
  description text not null default '',
  sort_order int not null default 0,
  is_active boolean not null default true,
  is_custom boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, item_key)
);

create index if not exists routine_items_user_active_idx
  on public.routine_items (user_id, is_active, sort_order);

alter table public.routine_items enable row level security;

revoke all on table public.routine_items from anon;
grant select, insert, update, delete on table public.routine_items to authenticated;

drop policy if exists "routine_items_select" on public.routine_items;
create policy "routine_items_select"
  on public.routine_items
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.shares_routine_with(user_id))
  );

drop policy if exists "routine_items_insert_own" on public.routine_items;
create policy "routine_items_insert_own"
  on public.routine_items
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "routine_items_update_own" on public.routine_items;
create policy "routine_items_update_own"
  on public.routine_items
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "routine_items_delete_own" on public.routine_items;
create policy "routine_items_delete_own"
  on public.routine_items
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- 4. Extend public.daily_routines with updated_at, index & shared read-only RLS
alter table public.daily_routines
  add column if not exists updated_at timestamptz not null default now();

create index if not exists daily_routines_user_date_idx
  on public.daily_routines (user_id, date desc);

revoke all on table public.daily_routines from anon;
grant select, insert, update, delete on table public.daily_routines to authenticated;

drop policy if exists "routines_own" on public.daily_routines;
drop policy if exists "daily_routines_select" on public.daily_routines;
drop policy if exists "daily_routines_insert_own" on public.daily_routines;
drop policy if exists "daily_routines_update_own" on public.daily_routines;
drop policy if exists "daily_routines_delete_own" on public.daily_routines;

create policy "daily_routines_select"
  on public.daily_routines
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.shares_routine_with(user_id))
  );

create policy "daily_routines_insert_own"
  on public.daily_routines
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "daily_routines_update_own"
  on public.daily_routines
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "daily_routines_delete_own"
  on public.daily_routines
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- 5. Interactive accountability stream (comments, cheers, nudges)
create table if not exists public.routine_interactions (
  id uuid primary key default gen_random_uuid(),
  partnership_id uuid not null references public.routine_invitations(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  target_user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  item_key text,
  kind text not null check (kind in ('comment', 'cheer', 'nudge')),
  body text not null default '',
  emoji text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists routine_interactions_partnership_date_idx
  on public.routine_interactions (partnership_id, date desc, created_at desc);

create index if not exists routine_interactions_author_idx
  on public.routine_interactions (author_id);

create index if not exists routine_interactions_target_idx
  on public.routine_interactions (target_user_id, date desc);

alter table public.routine_interactions enable row level security;

revoke all on table public.routine_interactions from anon;
grant select, insert, delete on table public.routine_interactions to authenticated;

drop policy if exists "routine_interactions_select" on public.routine_interactions;
create policy "routine_interactions_select"
  on public.routine_interactions
  for select
  to authenticated
  using ((select private.is_partnership_member(partnership_id)));

drop policy if exists "routine_interactions_insert" on public.routine_interactions;
create policy "routine_interactions_insert"
  on public.routine_interactions
  for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.is_valid_interaction_target(partnership_id, target_user_id))
  );

drop policy if exists "routine_interactions_delete_own" on public.routine_interactions;
create policy "routine_interactions_delete_own"
  on public.routine_interactions
  for delete
  to authenticated
  using (
    author_id = (select auth.uid())
    and (select private.is_partnership_member(partnership_id))
  );

-- 6. Enable Supabase Realtime on shared routine tables
do $$
declare
  tbl text;
begin
  foreach tbl in array array['daily_routines', 'routine_items', 'routine_interactions']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end;
$$;
