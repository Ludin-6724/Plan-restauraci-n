import { Extension } from "@tiptap/core";
import Heading, { type Level } from "@tiptap/extension-heading";
import Paragraph from "@tiptap/extension-paragraph";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";

export type NotesTextAlign = "left" | "center";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    notesTextAlign: {
      /** Sets horizontal alignment on all paragraph/heading blocks in the current selection. */
      setTextAlign: (align: NotesTextAlign) => ReturnType;
      /** Toggles between centered and left alignment on the current selection. */
      toggleCenterAlign: () => ReturnType;
    };
  }
}

const ALIGNABLE_TYPES = new Set(["paragraph", "heading"]);
const EMPTY_PARAGRAPH_MARKDOWN = "&nbsp;";
const NBSP_CHAR = "\xA0";
const CENTERED_PARAGRAPH_RE = /^<p\s+align="center">([\s\S]*?)<\/p>(?:\n|$)/;
const CENTERED_HEADING_RE = /^<h([1-3])\s+align="center">([^\n]*?)<\/h\1>(?:\n|$)/;

const textAlignAttr = {
  default: "left" as NotesTextAlign,
  parseHTML: (element: HTMLElement): NotesTextAlign => {
    const raw = element.getAttribute("align") || element.getAttribute("data-align") || element.style.textAlign;
    return raw === "center" ? "center" : "left";
  },
  renderHTML: (attributes: Record<string, unknown>) => {
    if (attributes.textAlign !== "center") return {};
    return { style: "text-align: center", "data-align": "center" };
  },
};

const AlignedParagraph = Paragraph.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      textAlign: textAlignAttr,
    };
  },

  markdownTokenizer: {
    name: "centeredParagraph",
    level: "block",
    start: (src: string) => src.indexOf('<p align="center">'),
    tokenize: (src, _tokens, helper) => {
      const match = CENTERED_PARAGRAPH_RE.exec(src);
      if (!match) return undefined;
      return {
        type: "paragraph",
        raw: match[0],
        text: match[1],
        textAlign: "center",
        tokens: helper.inlineTokens(match[1]),
      };
    },
  },

  parseMarkdown(token, helpers) {
    const tokens = token.tokens || [];
    const align = (token as { textAlign?: NotesTextAlign }).textAlign === "center" ? "center" : "left";
    const attrs = align === "center" ? { textAlign: "center" } : undefined;

    if (tokens.length === 1 && tokens[0].type === "image") {
      return helpers.parseChildren([tokens[0]]);
    }

    const content = helpers.parseInline(tokens);
    if (
      align !== "center" &&
      tokens.length === 1 &&
      tokens[0].type === "text" &&
      (tokens[0].raw === EMPTY_PARAGRAPH_MARKDOWN ||
        tokens[0].text === EMPTY_PARAGRAPH_MARKDOWN ||
        tokens[0].raw === NBSP_CHAR ||
        tokens[0].text === NBSP_CHAR) &&
      content.length === 1 &&
      content[0].type === "text" &&
      (content[0].text === EMPTY_PARAGRAPH_MARKDOWN || content[0].text === NBSP_CHAR)
    ) {
      return helpers.createNode("paragraph", undefined, []);
    }

    return helpers.createNode("paragraph", attrs, content);
  },

  renderMarkdown(node, h, ctx) {
    if (!node) return "";
    const content = Array.isArray(node.content) ? node.content : [];
    if (content.length === 0) {
      const previousNode = ctx?.previousNode;
      const previousContent = Array.isArray(previousNode?.content) ? previousNode.content : [];
      return previousNode?.type === "paragraph" && previousContent.length === 0
        ? EMPTY_PARAGRAPH_MARKDOWN
        : "";
    }
    const rendered = h.renderChildren(content);
    if (node.attrs?.textAlign === "center") {
      return `<p align="center">${rendered}</p>`;
    }
    return rendered;
  },
});

const AlignedHeading = Heading.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      textAlign: textAlignAttr,
    };
  },

  markdownTokenizer: {
    name: "centeredHeading",
    level: "block",
    start: (src: string) => {
      const idx = src.search(/<h[1-3]\s+align="center">/);
      return idx;
    },
    tokenize: (src, _tokens, helper) => {
      const match = CENTERED_HEADING_RE.exec(src);
      if (!match) return undefined;
      return {
        type: "heading",
        raw: match[0],
        depth: Number(match[1]),
        text: match[2],
        textAlign: "center",
        tokens: helper.inlineTokens(match[2]),
      };
    },
  },

  parseMarkdown(token, helpers) {
    const level = (token.depth || 1) as Level;
    const align = (token as { textAlign?: NotesTextAlign }).textAlign === "center" ? "center" : "left";
    const alignAttr = align === "center" ? { textAlign: "center" as const } : {};
    if (!this.options.levels.includes(level)) {
      return helpers.createNode("paragraph", alignAttr, helpers.parseInline(token.tokens || []));
    }
    return helpers.createNode("heading", { level, ...alignAttr }, helpers.parseInline(token.tokens || []));
  },

  renderMarkdown(node, h) {
    const level = node.attrs?.level ? parseInt(String(node.attrs.level), 10) : 1;
    if (!node.content) return "";
    const rendered = h.renderChildren(node.content);
    if (node.attrs?.textAlign === "center") {
      return `<h${level} align="center">${rendered}</h${level}>`;
    }
    return `${"#".repeat(level)} ${rendered}`;
  },
});

const NotesTextAlignExtension = Extension.create({
  name: "notesTextAlign",

  addCommands() {
    return {
      setTextAlign:
        (align: NotesTextAlign) =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          let changed = false;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (!ALIGNABLE_TYPES.has(node.type.name)) return;
            const current = (node.attrs.textAlign as NotesTextAlign | undefined) ?? "left";
            if (current === align) return;
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, textAlign: align });
            changed = true;
          });
          if (changed && dispatch) dispatch(tr);
          return changed;
        },

      toggleCenterAlign:
        () =>
        ({ editor, commands }) => {
          const isCentered = editor.isActive({ textAlign: "center" });
          return commands.setTextAlign(isCentered ? "left" : "center");
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-e": () => this.editor.commands.setTextAlign("center"),
      "Mod-Shift-l": () => this.editor.commands.setTextAlign("left"),
    };
  },
});

/**
 * Shared Tiptap extension set for study notes, sermon ideas, and reading notes.
 * Supports H1/H2/H3, paragraph, left/center alignment with full Markdown round-trip,
 * and `breaks: true` so single line breaks from legacy textarea notes stay intact.
 */
export function notesMarkdownExtensions() {
  return [
    StarterKit.configure({
      codeBlock: false,
      code: false,
      link: false,
      paragraph: false,
      heading: false,
    }),
    AlignedParagraph,
    AlignedHeading.configure({ levels: [1, 2, 3] }),
    NotesTextAlignExtension,
    Markdown.configure({
      markedOptions: { gfm: true, breaks: true },
    }),
  ];
}
