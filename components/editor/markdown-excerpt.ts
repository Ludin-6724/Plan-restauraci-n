/** Strips common Markdown markers for clean plain-text previews (e.g. Archive cards). */
export function markdownExcerpt(markdown: string, max = 180): string {
  const plain = markdown
    .replace(/^#+\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*]\s/gm, "• ")
    .replace(/\*\*|__|\*|_/g, "")
    .replace(/^---+$/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain;
}
