"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useData } from "@/lib/data-context";
import { ArchiveItem, ArchiveSection } from "@/components/ui/Archive";
import { formatJournalDateShort } from "@/features/diario/utils/journal-helpers";
import { buildChapterIndex } from "../utils/notes-index";
import { formatPassageRef } from "../utils/passage-ref";
import { meaningfulLength } from "../utils/study-progress";

function excerpt(markdown: string, max = 160): string {
  const plain = markdown
    .replace(/^#+\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*]\s/gm, "• ")
    .replace(/\*\*|__|\*|_/g, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain;
}

/** Archive view of Bible study notes and sermon ideas, linking back into /palabra. */
export function StudyArchiveSection() {
  const { data } = useData();
  const chapters = useMemo(
    () => buildChapterIndex(data.study_notes || [], data.verse_marks || []),
    [data.study_notes, data.verse_marks]
  );
  const ideas = useMemo(
    () => [...(data.sermon_ideas ?? [])].sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [data.sermon_ideas]
  );

  return (
    <>
      <ArchiveSection title="Estudio bíblico" count={chapters.length} empty="Sin notas de estudio todavía.">
        {chapters.slice(0, 8).map((c) => (
          <ArchiveItem
            key={`${c.bookKey}:${c.chapter}`}
            date={c.updatedAt.slice(0, 10)}
            title={`${c.bookName} ${c.chapter}`}
            body={
              c.note && meaningfulLength(c.note.content) > 0
                ? excerpt(c.note.content)
                : `${c.marks.length} subrayado(s) / comentario(s)`
            }
          />
        ))}
        <Link
          href="/palabra?tab=notas"
          className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 hover:text-primary-bright"
        >
          Ver todas mis notas
        </Link>
      </ArchiveSection>
      <ArchiveSection title="Ideas de prédica" count={ideas.length} empty="Sin ideas de prédica todavía.">
        {ideas.slice(0, 8).map((idea) => {
          const ref = formatPassageRef({
            bookKey: idea.book_key,
            chapter: idea.chapter,
            verseStart: idea.verse_start,
            verseEnd: idea.verse_end,
          });
          const origin = idea.source_journal_date
            ? `Del diario · ${formatJournalDateShort(idea.source_journal_date)}`
            : "";
          return (
            <ArchiveItem
              key={idea.id}
              date={idea.updated_at.slice(0, 10)}
              title={idea.title}
              body={[ref, origin].filter(Boolean).join(" · ") || "Idea libre"}
              badge={idea.source_journal_date ? "Del diario" : undefined}
            />
          );
        })}
        <Link
          href="/palabra?tab=ideas"
          className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-4 hover:text-primary-bright"
        >
          Ver todas las ideas
        </Link>
      </ArchiveSection>
    </>
  );
}
