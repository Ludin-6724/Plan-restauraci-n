import type { SermonIdea } from "@/lib/types";
import { formatPassageRef } from "./passage-ref";

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Accent-insensitive search over title, passage reference and content; newest first. */
export function filterSermonIdeas(ideas: SermonIdea[], query: string): SermonIdea[] {
  const q = normalize(query.trim());
  return [...ideas]
    .filter((idea) => {
      if (!q) return true;
      const ref = formatPassageRef({
        bookKey: idea.book_key,
        chapter: idea.chapter,
        verseStart: idea.verse_start,
        verseEnd: idea.verse_end,
      });
      return normalize(`${idea.title}\n${ref}\n${idea.content}`).includes(q);
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
