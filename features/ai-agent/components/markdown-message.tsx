"use client";

import { Fragment, memo, useCallback, useState, type ReactNode } from "react";
import { Check, Copy, Zap } from "lucide-react";

/**
 * Renders inline Markdown tokens (**bold**, *italic*, `code`) into safe React
 * nodes without dangerouslySetInnerHTML or heavy markdown bundles.
 */
function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+?\*\*|`[^`\n]+?`|\*[^*\n]+?\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0]!;
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold text-ink">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push(
        <code
          key={keyIdx++}
          className="rounded-md border border-line/70 bg-surface-soft/80 px-1.5 py-0.5 font-mono text-[0.92em] text-primary-bright tabular-nums"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith("*") && raw.endsWith("*")) {
      tokens.push(
        <em key={keyIdx++} className="italic text-ink/95">
          {raw.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }

  return tokens;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] };

function parseMarkdownBlocks(raw: string): Block[] {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    const ulMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (ulMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ul") {
        prev.items.push(ulMatch[1]!);
      } else {
        blocks.push({ kind: "ul", items: [ulMatch[1]!] });
      }
      continue;
    }

    const olMatch = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (olMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ol") {
        prev.items.push(olMatch[1]!);
      } else {
        blocks.push({ kind: "ol", items: [olMatch[1]!] });
      }
      continue;
    }

    const prev = blocks[blocks.length - 1];
    if (prev && prev.kind === "p") {
      prev.lines.push(trimmed);
    } else {
      blocks.push({ kind: "p", lines: [trimmed] });
    }
  }

  return blocks;
}

interface MarkdownMessageProps {
  text: string;
  showCopy?: boolean;
  timestampLabel?: string;
  badgeLabel?: string;
}

export const MarkdownMessage = memo(function MarkdownMessage({
  text,
  showCopy = true,
  timestampLabel,
  badgeLabel,
}: MarkdownMessageProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [text]);

  const blocks = parseMarkdownBlocks(text);

  return (
    <div className="group/msg relative space-y-1.5 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.kind === "ul") {
          return (
            <ul key={idx} className="space-y-1 pl-4 list-disc marker:text-primary-bright/80">
              {block.items.map((item, i) => (
                <li key={i} className="pl-0.5">
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={idx} className="space-y-1 pl-4 list-decimal marker:text-primary-bright/80">
              {block.items.map((item, i) => (
                <li key={i} className="pl-0.5">
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx}>
            {block.lines.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}

      {(badgeLabel || timestampLabel || (showCopy && text.length >= 24)) && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {badgeLabel && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-brand-accent-line bg-brand-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-ink">
                <Zap size={9} className="text-brand-accent shrink-0" aria-hidden="true" />
                <span>{badgeLabel}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showCopy && text.length >= 24 && (
              <button
                type="button"
                onClick={handleCopy}
                aria-label={copied ? "Copiado" : "Copiar respuesta"}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-subtle opacity-75 transition hover:bg-surface-soft hover:text-ink hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check size={10} className="text-primary-bright" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy size={10} />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            )}
            {timestampLabel && (
              <span className="text-[10px] text-subtle tabular-nums">
                {timestampLabel}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
