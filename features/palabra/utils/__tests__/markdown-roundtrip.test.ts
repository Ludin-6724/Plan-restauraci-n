import { describe, expect, it } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/** Legacy textarea notes must survive the Tiptap markdown round-trip used by the live editor. */
const manager = new MarkdownManager({
  extensions: [StarterKit],
  markedOptions: { gfm: true, breaks: true },
});

const roundTrip = (md: string) => manager.serialize(manager.parse(md));

describe("live editor markdown round-trip", () => {
  const legacy =
    "## Título\nLinea uno\nLinea dos con **negrita** y *cursiva*\n\n- uno\n- dos\n> cita aquí\n---\nFinal";

  it("keeps structure: headings, lists, quotes, rules and inline marks", () => {
    const doc = manager.parse(legacy);
    const types = (doc.content ?? []).map((n) => n.type);
    expect(types).toEqual(["heading", "paragraph", "bulletList", "blockquote", "horizontalRule", "paragraph"]);
    const out = roundTrip(legacy);
    expect(out).toContain("## Título");
    expect(out).toContain("**negrita**");
    expect(out).toContain("- uno");
    expect(out).toContain("> cita aquí");
  });

  it("preserves single line breaks from textarea notes", () => {
    const doc = manager.parse("Linea uno\nLinea dos");
    const inline = (doc.content?.[0].content ?? []).map((n) => n.type);
    expect(inline).toContain("hardBreak");
  });

  it("is stable after the first normalization", () => {
    const once = roundTrip(legacy);
    expect(roundTrip(once)).toBe(once);
  });
});
