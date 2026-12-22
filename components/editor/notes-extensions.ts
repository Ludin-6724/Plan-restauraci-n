import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";

/**
 * Shared Tiptap extension set for study notes, sermon ideas, and reading notes.
 * `breaks: true` keeps single line breaks from legacy textarea notes as hard breaks.
 */
export function notesMarkdownExtensions() {
  return [
    StarterKit.configure({
      codeBlock: false,
      code: false,
      link: false,
      heading: { levels: [2, 3] },
    }),
    Markdown.configure({
      markedOptions: { gfm: true, breaks: true },
    }),
  ];
}
