import type { ReactNode } from "react";

/** Read-only markdown renderer for notes cards (headings, lists, quotes, bold, italic, rules). */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("**")) {
      parts.push(<strong key={`${keyPrefix}-b${i}`}>{token.slice(2, -2)}</strong>);
    } else {
      parts.push(<em key={`${keyPrefix}-i${i}`}>{token.slice(1, -1)}</em>);
    }
    last = m.index + token.length;
    i++;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

type Props = {
  text: string;
  /** Maximum number of blocks to render (for compact cards). */
  maxBlocks?: number;
  emptyLabel?: string;
  className?: string;
};

export function NotesPreview({
  text,
  maxBlocks,
  emptyLabel = "Sin notas todavía.",
  className = "",
}: Props) {
  if (!text.trim()) {
    return <p className="text-sm text-subtle">{emptyLabel}</p>;
  }

  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let centeredParagraphLines: string[] | null = null;

  const flushList = (key: string) => {
    if (!list) return;
    const items = list.items.map((item, j) => <li key={j}>{renderInline(item, `${key}-${j}`)}</li>);
    blocks.push(list.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>);
    list = null;
  };

  const flushCenteredParagraph = (key: string) => {
    if (!centeredParagraphLines) return;
    const content = centeredParagraphLines.join("\n").trim();
    if (content) {
      blocks.push(
        <p key={key} className="text-center whitespace-pre-line">
          {renderInline(content, key)}
        </p>
      );
    }
    centeredParagraphLines = null;
  };

  lines.forEach((raw, idx) => {
    const line = raw.trimEnd().replace(/\\$/, "");
    const key = `l${idx}`;

    if (centeredParagraphLines) {
      const closeIdx = line.indexOf("</p>");
      if (closeIdx !== -1) {
        centeredParagraphLines.push(line.slice(0, closeIdx));
        flushCenteredParagraph(key);
      } else {
        centeredParagraphLines.push(line);
      }
      return;
    }

    const centeredHeading = /^<h([1-3])\s+align="center">(.*)<\/h\1>$/.exec(line.trim());
    if (centeredHeading) {
      flushList(`list${idx}`);
      const level = Number(centeredHeading[1]);
      const inner = renderInline(centeredHeading[2], key);
      if (level === 1) blocks.push(<h1 key={key} className="text-center">{inner}</h1>);
      else if (level === 2) blocks.push(<h2 key={key} className="text-center">{inner}</h2>);
      else blocks.push(<h3 key={key} className="text-center">{inner}</h3>);
      return;
    }

    const centeredSingleP = /^<p\s+align="center">(.*)<\/p>$/.exec(line.trim());
    if (centeredSingleP) {
      flushList(`list${idx}`);
      blocks.push(
        <p key={key} className="text-center">
          {renderInline(centeredSingleP[1], key)}
        </p>
      );
      return;
    }

    const centeredStartP = /^<p\s+align="center">(.*)$/.exec(line.trim());
    if (centeredStartP) {
      flushList(`list${idx}`);
      centeredParagraphLines = [centeredStartP[1]];
      return;
    }

    const bullet = /^[-•*] (.*)$/.exec(line);
    const ordered = /^\d+\. (.*)$/.exec(line);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      if (list && list.ordered !== isOrdered) flushList(`list${idx}`);
      if (!list) list = { ordered: isOrdered, items: [] };
      list.items.push((bullet ?? ordered)![1]);
      return;
    }
    flushList(`list${idx}`);
    if (!line.trim()) return;
    if (line.startsWith("### ")) {
      blocks.push(<h3 key={key}>{renderInline(line.slice(4), key)}</h3>);
    } else if (line.startsWith("## ")) {
      blocks.push(<h2 key={key}>{renderInline(line.slice(3), key)}</h2>);
    } else if (line.startsWith("# ")) {
      blocks.push(<h1 key={key}>{renderInline(line.slice(2), key)}</h1>);
    } else if (line === "---" || line === "***") {
      blocks.push(<hr key={key} />);
    } else if (line.startsWith(">")) {
      blocks.push(<blockquote key={key}>{renderInline(line.replace(/^>\s?/, ""), key)}</blockquote>);
    } else {
      blocks.push(<p key={key}>{renderInline(line, key)}</p>);
    }
  });
  flushCenteredParagraph("center-end");
  flushList("list-end");

  const visible = maxBlocks ? blocks.slice(0, maxBlocks) : blocks;
  const truncated = maxBlocks != null && blocks.length > maxBlocks;

  return (
    <div className={`notes-prose !text-sm ${className}`}>
      {visible}
      {truncated && <p className="text-subtle">…</p>}
    </div>
  );
}
