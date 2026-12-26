import { describe, expect, it } from "vitest";
import { MarkdownManager } from "@tiptap/markdown";
import { notesMarkdownExtensions } from "@/components/editor/notes-extensions";
import { markdownExcerpt } from "@/components/editor/markdown-excerpt";

/** Shared Tiptap markdown round-trip used by LiveNotesEditor (H1-H3, paragraph, alignment, legacy notes). */
const manager = new MarkdownManager({
  extensions: notesMarkdownExtensions(),
  markedOptions: { gfm: true, breaks: true },
});

const roundTrip = (md: string) => manager.serialize(manager.parse(md));

describe("live editor markdown round-trip", () => {
  const legacy =
    "# Título principal\n\n## Subtítulo\nLinea uno\nLinea dos con **negrita** y *cursiva*\n\n- uno\n- dos\n> cita aquí\n---\nFinal";

  it("keeps structure: H1/H2 headings, lists, quotes, rules and inline marks", () => {
    const doc = manager.parse(legacy);
    const types = (doc.content ?? []).map((n) => n.type);
    expect(types).toEqual([
      "heading",
      "heading",
      "paragraph",
      "bulletList",
      "blockquote",
      "horizontalRule",
      "paragraph",
    ]);
    expect(doc.content?.[0].attrs?.level).toBe(1);
    expect(doc.content?.[1].attrs?.level).toBe(2);

    const out = roundTrip(legacy);
    expect(out).toContain("# Título principal");
    expect(out).toContain("## Subtítulo");
    expect(out).toContain("**negrita**");
    expect(out).toContain("- uno");
    expect(out).toContain("> cita aquí");
  });

  it("preserves centered H1, H2, and paragraphs with inline formatting", () => {
    const centered = [
      '<h1 align="center">Hebreos **11**</h1>',
      "",
      '<p align="center">La fe es la *certeza* de lo que se espera</p>',
      "",
      "Párrafo normal a la izquierda",
    ].join("\n");

    const doc = manager.parse(centered);
    expect(doc.content?.[0]).toMatchObject({
      type: "heading",
      attrs: { level: 1, textAlign: "center" },
    });
    expect(doc.content?.[1]).toMatchObject({
      type: "paragraph",
      attrs: { textAlign: "center" },
    });
    expect(doc.content?.[2]?.attrs?.textAlign).toBeUndefined();

    const out = roundTrip(centered);
    expect(out).toContain('<h1 align="center">Hebreos **11**</h1>');
    expect(out).toContain('<p align="center">La fe es la *certeza* de lo que se espera</p>');
    expect(out).toContain("Párrafo normal a la izquierda");
    expect(roundTrip(out)).toBe(out);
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

  it("strips centered alignment tags cleanly in plain-text excerpts", () => {
    const excerpt = markdownExcerpt(
      '<h1 align="center">Título **central**</h1>\n<p align="center">Cuerpo del *resumen*</p>'
    );
    expect(excerpt).toBe("Título central\nCuerpo del resumen");
  });
});
