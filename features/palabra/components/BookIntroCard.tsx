"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { NTBook } from "@/lib/seeds/nt-books";
import { GlassCard } from "@/components/ui/Glass";

export function BookIntroCard({ book }: { book: NTBook }) {
  const [open, setOpen] = useState(false);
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
      {open && (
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
      )}
    </GlassCard>
  );
}
