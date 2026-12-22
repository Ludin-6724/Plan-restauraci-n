-- 020_reading_lifecycle_and_structured_notes.sql
-- Adds book reading lifecycle (reading | finished | archived) with timestamps
-- and structured book note metadata (title, kind, location, pinned, updated_at).
-- Keeps books.active in sync (active = true when status = 'reading') for Colibri
-- and legacy client backward compatibility.

alter table public.books
  add column if not exists status text not null default 'reading',
  add column if not exists finished_at timestamptz,
  add column if not exists archived_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'books_status_check'
      and conrelid = 'public.books'::regclass
  ) then
    alter table public.books
      add constraint books_status_check
      check (status in ('reading', 'finished', 'archived'));
  end if;
end
$$;

-- Backfill legacy archived books (active = false) safely
update public.books
set
  status = 'archived',
  archived_at = coalesce(archived_at, updated_at, created_at, now())
where active = false
  and status = 'reading';

create index if not exists idx_books_user_status
  on public.books (user_id, status, sort_order);

alter table public.book_notes
  add column if not exists title text not null default '',
  add column if not exists kind text not null default 'note',
  add column if not exists location text not null default '',
  add column if not exists pinned boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'book_notes_kind_check'
      and conrelid = 'public.book_notes'::regclass
  ) then
    alter table public.book_notes
      add constraint book_notes_kind_check
      check (kind in ('note', 'quote', 'insight', 'reflection', 'action'));
  end if;
end
$$;

create index if not exists idx_book_notes_user_book_pinned
  on public.book_notes (user_id, book_id, pinned desc, created_at desc);
