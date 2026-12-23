import type { SermonIdea } from "@/lib/types";
import { formatPassageRef } from "./passage-ref";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export type SermonIdeaSourceFilter = "all" | "diario" | "pasaje";

/** Accent-insensitive search over title, passage reference, journal origin and content; newest first. */
export function filterSermonIdeas(
  ideas: SermonIdea[],
  query: string,
  sourceFilter: SermonIdeaSourceFilter = "all"
): SermonIdea[] {
  const q = normalize(query.trim());
  return [...ideas]
    .filter((idea) => {
      if (sourceFilter === "diario" && !idea.source_journal_date && !idea.source_journal_id) {
        return false;
      }
      if (sourceFilter === "pasaje" && !idea.book_key.trim()) {
        return false;
      }
      if (!q) return true;
      const ref = formatPassageRef({
        bookKey: idea.book_key,
        chapter: idea.chapter,
        verseStart: idea.verse_start,
        verseEnd: idea.verse_end,
      });
      const journalTag = idea.source_journal_date
        ? `diario ${idea.source_journal_date}`
        : idea.source_journal_id
          ? "diario"
          : "";
      return normalize(`${idea.title}\n${ref}\n${journalTag}\n${idea.content}`).includes(q);
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
