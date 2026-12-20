/** Appends a quoted passage to a markdown note, keeping block spacing tidy. */
export function appendQuote(markdown: string, refLabel: string, text: string): string {
  const quote = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, i) => (i === 0 ? `> **${refLabel}** — ${line}` : `> ${line}`))
    .join("\n");
  const base = markdown.trimEnd();
  return base ? `${base}\n\n${quote}\n\n` : `${quote}\n\n`;
}
