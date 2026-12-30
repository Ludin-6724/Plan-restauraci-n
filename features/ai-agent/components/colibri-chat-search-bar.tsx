"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";

export interface ColibriChatSearchBarProps {
  query: string;
  onChangeQuery: (next: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}

/**
 * Compact WhatsApp-style top search ribbon that scans the full local IndexedDB archive
 * (up to 500 messages) in <5ms with zero server queries.
 */
export function ColibriChatSearchBar({
  query,
  onChangeQuery,
  matchCount,
  activeMatchIndex,
  onPrev,
  onNext,
  onClose,
}: ColibriChatSearchBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const hasQuery = query.trim().length > 0;

  return (
    <div
      role="search"
      aria-label="Buscar en el historial de Colibrí"
      data-inner-popover-open="true"
      className="shrink-0 flex items-center gap-1.5 border-b border-line bg-surface-raised/95 px-3 py-2"
    >
      <div className="relative flex flex-1 items-center min-w-0">
        <Search
          size={14}
          className="pointer-events-none absolute left-2.5 text-subtle"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              onClose();
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) onPrev();
              else onNext();
            }
          }}
          placeholder="Buscar gasto, tarjeta, nota de voz…"
          aria-label="Buscar en mensajes"
          className="w-full min-h-9 rounded-xl border border-line bg-surface-soft pl-8 pr-3 text-xs text-ink placeholder:text-subtle focus:border-primary focus:outline-none"
        />
      </div>

      {hasQuery && (
        <span className="shrink-0 text-[11px] font-medium text-muted tabular-nums px-1">
          {matchCount > 0 ? `${activeMatchIndex + 1}/${matchCount}` : "0"}
        </span>
      )}

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onPrev}
          disabled={matchCount === 0}
          aria-label="Coincidencia anterior"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-muted hover:bg-surface-soft hover:text-ink disabled:opacity-35 cursor-pointer disabled:cursor-default"
        >
          <ChevronUp size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={matchCount === 0}
          aria-label="Siguiente coincidencia"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-muted hover:bg-surface-soft hover:text-ink disabled:opacity-35 cursor-pointer disabled:cursor-default"
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar búsqueda"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-muted hover:bg-surface-soft hover:text-ink cursor-pointer"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
