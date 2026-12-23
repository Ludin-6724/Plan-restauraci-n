-- 021_journal_rich_entries_and_sermon_links.sql
-- Enhances journal_entries with editorial metadata (title, mood, Markdown reflection,
-- pinned, updated_at) and links sermon_ideas back to the journal entry where an idea
-- originated (source_journal_id, source_journal_date). Fully additive & backwards-compatible.

alter table public.journal_entries
  add column if not exists title text not null default '',
  add column if not exists mood text not null default '',
  add column if not exists reflection text not null default '',
  add column if not exists pinned boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'journal_entries_mood_check'
      and conrelid = 'public.journal_entries'::regclass
  ) then
    alter table public.journal_entries
      add constraint journal_entries_mood_check
      check (mood in ('', 'paz', 'agradecido', 'enfocado', 'cansado', 'inquieto'));
  end if;
end
$$;

create index if not exists idx_journal_entries_user_date_desc
  on public.journal_entries (user_id, date desc);

create index if not exists idx_journal_entries_user_pinned_date
  on public.journal_entries (user_id, date desc)
  where pinned = true;

alter table public.sermon_ideas
  add column if not exists source_journal_id uuid references public.journal_entries(id) on delete set null,
  add column if not exists source_journal_date date;

create index if not exists idx_sermon_ideas_user_source_journal_date
  on public.sermon_ideas (user_id, source_journal_date desc)
  where source_journal_date is not null;

create index if not exists idx_sermon_ideas_source_journal_id
  on public.sermon_ideas (source_journal_id)
  where source_journal_id is not null;
