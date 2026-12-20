"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  Bold,
  Eye,
  Heading2,
  Heading3,
  Italic,
  List,
  Minus,
  Pencil,
  Quote,
} from "lucide-react";

/** Lightweight markdown notes editor with live preview. */

type ToolAction =
  | { kind: "prefix"; prefix: string }
  | { kind: "wrap"; mark: string; hint: string }
  | { kind: "block"; block: string };

type ToolbarItem = {
  id: string;
  title: string;
  icon: "h2" | "h3" | "bold" | "italic" | "list" | "quote" | "hr";
  action: ToolAction;
};

const TOOLBAR_ITEMS: ToolbarItem[] = [
  { id: "h2", title: "Subtítulo", icon: "h2", action: { kind: "prefix", prefix: "## " } },
  { id: "h3", title: "Encabezado menor", icon: "h3", action: { kind: "prefix", prefix: "### " } },
  { id: "bold", title: "Negrita", icon: "bold", action: { kind: "wrap", mark: "**", hint: "negrita" } },
  { id: "italic", title: "Cursiva", icon: "italic", action: { kind: "wrap", mark: "*", hint: "cursiva" } },
  { id: "list", title: "Viñetas", icon: "list", action: { kind: "prefix", prefix: "- " } },
  { id: "quote", title: "Cita", icon: "quote", action: { kind: "prefix", prefix: "> " } },
  { id: "hr", title: "Separador", icon: "hr", action: { kind: "block", block: "\n---\n" } },
];

function renderToolIcon(icon: ToolbarItem["icon"]): ReactNode {
  switch (icon) {
    case "h2":
      return <Heading2 size={16} aria-hidden="true" />;
    case "h3":
      return <Heading3 size={16} aria-hidden="true" />;
    case "bold":
      return <Bold size={16} aria-hidden="true" />;
    case "italic":
      return <Italic size={16} aria-hidden="true" />;
    case "list":
      return <List size={16} aria-hidden="true" />;
    case "quote":
      return <Quote size={16} aria-hidden="true" />;
    case "hr":
      return <Minus size={16} aria-hidden="true" />;
  }
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  // Bold **...** and italic *...*
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("**")) {
      parts.push(
        <strong key={`${keyPrefix}-b${i}`} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      );
    } else {
      parts.push(
        <em key={`${keyPrefix}-i${i}`}>{token.slice(1, -1)}</em>
      );
    }
    last = m.index + token.length;
    i++;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export function NotesPreview({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flushList = (key: string) => {
    if (!list.length) return;
    blocks.push(
      <ul key={key} className="list-disc pl-5 space-y-1">
        {list.map((item, j) => (
          <li key={j}>{renderInline(item, `${key}-${j}`)}</li>
        ))}
      </ul>
    );
    list = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd();
    const key = `l${idx}`;
    if (line.startsWith("- ") || line.startsWith("• ")) {
      list.push(line.slice(2));
      return;
    }
    flushList(`ul${idx}`);
    if (!line.trim()) {
      blocks.push(<div key={key} className="h-2" />);
    } else if (line.startsWith("### ")) {
      blocks.push(
        <h4 key={key} className="text-sm font-semibold text-ink mt-2">
          {renderInline(line.slice(4), key)}
        </h4>
      );
    } else if (line.startsWith("## ")) {
      blocks.push(
        <h3 key={key} className="text-base font-bold text-ink mt-3">
          {renderInline(line.slice(3), key)}
        </h3>
      );
    } else if (line === "---") {
      blocks.push(<hr key={key} className="border-line my-2" />);
    } else if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={key}
          className="border-l-2 border-primary/50 pl-3 text-muted italic"
        >
          {renderInline(line.slice(2), key)}
        </blockquote>
      );
    } else {
      blocks.push(
        <p key={key} className="leading-relaxed">
          {renderInline(line, key)}
        </p>
      );
    }
  });
  flushList("ul-end");

  if (!text.trim()) {
    return <p className="text-sm text-subtle">Sin notas todavía.</p>;
  }
  return <div className="text-sm text-ink space-y-0.5">{blocks}</div>;
}

type Props = {
  value: string;
  onChange: (v: string) => void;
  minHeightClass?: string;
  placeholder?: string;
};

export function NotesEditor({
  value,
  onChange,
  minHeightClass = "min-h-[min(60vh,32rem)]",
  placeholder,
}: Props) {
  const taRef = useRef<HTMLTextAreaElement | null>(null);
  const [preview, setPreview] = useState(false);

  /** Applies markdown formatting at the current cursor position and restores focus. */
  const handleToolClick = (action: ToolAction) => {
    const ta = taRef.current;
    if (!ta) return;
    const { selectionStart: start, selectionEnd: end } = ta;
    let next = value;
    let caret = start;

    if (action.kind === "prefix") {
      const lineStart = value.lastIndexOf("\n", start - 1) + 1;
      next = value.slice(0, lineStart) + action.prefix + value.slice(lineStart);
      caret = start + action.prefix.length;
    } else if (action.kind === "wrap") {
      const selected = value.slice(start, end) || action.hint;
      next = value.slice(0, start) + action.mark + selected + action.mark + value.slice(end);
      caret = start + action.mark.length + selected.length + action.mark.length;
    } else {
      const needsNl = start > 0 && value[start - 1] !== "\n";
      const inserted = (needsNl ? "\n" : "") + action.block;
      next = value.slice(0, start) + inserted + value.slice(start);
      caret = start + inserted.length;
    }

    onChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(caret, caret);
    });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {TOOLBAR_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.title}
            aria-label={item.title}
            onClick={() => handleToolClick(item.action)}
            disabled={preview}
            className="seg-btn inline-flex items-center justify-center min-h-11 min-w-11 rounded-lg border border-line bg-surface-soft text-ink hover:bg-hover transition disabled:opacity-40"
          >
            {renderToolIcon(item.icon)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPreview((v) => !v)}
          className={`seg-btn ml-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 rounded-lg border text-xs font-medium transition ${
            preview
              ? "border-primary bg-primary text-on-primary"
              : "border-line bg-surface-soft text-ink hover:bg-hover"
          }`}
          aria-pressed={preview}
        >
          {preview ? (
            <Pencil size={14} aria-hidden="true" />
          ) : (
            <Eye size={14} aria-hidden="true" />
          )}
          {preview ? "Editar" : "Vista previa"}
        </button>
      </div>
      {preview ? (
        <div
          className={`input-field ${minHeightClass} overflow-y-auto bg-surface-raised/60`}
        >
          <NotesPreview text={value} />
        </div>
      ) : (
        <textarea
          ref={taRef}
          className={`input-field ${minHeightClass} leading-relaxed`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={
            placeholder ??
            "Escribe tus notas… Usa la barra de arriba para subtítulos, viñetas, negritas y citas. Se guardan solas."
          }
        />
      )}
    </div>
  );
}
