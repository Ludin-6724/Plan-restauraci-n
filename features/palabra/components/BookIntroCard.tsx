"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { NTBook } from "@/lib/seeds/nt-books";
import { GlassCard } from "@/components/ui/Glass";

type Props = {
  book: NTBook;
  /** When provided, renders expanded as an on-demand popover panel with a close button. */
  onClose?: () => void;
};

function IntroDetails({ book }: { book: NTBook }) {
  return (
    <div className="space-y-3 text-sm text-ink leading-relaxed border-t border-line pt-3">
      <p>
        <span className="font-medium">Autor y fecha: </span>
        {book.intro.author}
      </p>
      <p>
        <span className="font-medium">Destinatarios: </span>
        {book.intro.audience}
      </p>
      <p>
        <span className="font-medium">Propósito: </span>
        {book.intro.purpose}
      </p>
      <div>
        <p className="font-medium mb-1">Temas clave</p>
        <ul className="list-disc pl-5 space-y-0.5 text-muted">
          {book.intro.themes.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-medium mb-1">Bosquejo</p>
        <ul className="space-y-0.5 text-muted">
          {book.intro.outline.map((o) => (
            <li key={o.ch}>
              <span className="text-primary font-medium">Cap. {o.ch}:</span> {o.label}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function BookIntroCard({ book, onClose }: Props) {
  const [open, setOpen] = useState(false);

  if (onClose) {
    return (
      <div
        id="bible-book-intro-panel"
        role="region"
        aria-label={book.intro.title}
        className="rounded-2xl border border-line bg-surface-raised p-4 sm:p-5 shadow-lg space-y-3 max-h-[70vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">{book.intro.title}</h2>
            <p className="text-xs text-muted">Autor, propósito, temas y bosquejo del libro</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar contexto del libro"
            className="inline-flex items-center justify-center min-h-11 min-w-11 -mt-2 -mr-2 rounded-xl text-muted hover:bg-hover hover:text-ink transition shrink-0"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <IntroDetails book={book} />
      </div>
    );
  }

  return (
    <GlassCard className="space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-11 flex items-center justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <div>
          <h2 className="text-base font-semibold text-ink">{book.intro.title}</h2>
          <p className="text-xs text-muted">Autor, propósito, temas y bosquejo del libro</p>
        </div>
        {open ? (
          <ChevronUp size={18} aria-hidden="true" className="text-muted shrink-0" />
        ) : (
          <ChevronDown size={18} aria-hidden="true" className="text-muted shrink-0" />
        )}
      </button>
      {open && <IntroDetails book={book} />}
    </GlassCard>
  );
}
