"use client";

import { useEffect, useState } from "react";
import { Brain, Loader2, Plus, Trash2, X } from "lucide-react";
import {
  MEMORY_FACT_CATEGORIES,
  type MemoryFactCategory,
} from "../types/bosque-operations";

interface MemoryFactRow {
  id: string;
  category: MemoryFactCategory;
  fact_key: string;
  content: string;
  updated_at: string;
}

const CATEGORY_LABELS: Record<MemoryFactCategory, string> = {
  person: "Persona",
  preference: "Preferencia",
  goal: "Meta",
  routine: "Rutina",
  business: "Empresa",
  general: "General",
};

export interface ColibriMemoryDrawerProps {
  isSaasSurface?: boolean;
  onClose: () => void;
}

/**
 * Lightweight in-chat memory manager backed by `/api/ai/memory`.
 * Gives both Colibrí Finanzas SaaS and Bosque users 1-tap visibility and control
 * over durable personal facts without navigating away to `/ajustes`.
 */
export function ColibriMemoryDrawer({
  isSaasSurface = false,
  onClose,
}: ColibriMemoryDrawerProps) {
  const [facts, setFacts] = useState<MemoryFactRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<MemoryFactCategory>("preference");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/ai/memory", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { facts: [] }))
      .then((json: { facts?: MemoryFactRow[] }) => {
        if (!active) return;
        setFacts(json.facts ?? []);
      })
      .catch(() => {
        if (active) setFeedback("No se pudo cargar la memoria en este momento.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = content.trim();
    if (!clean || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ai/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, content: clean }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        fact?: MemoryFactRow;
        error?: string;
      };
      if (!res.ok || !json.fact) {
        setFeedback(json.error || "No se pudo guardar el recuerdo.");
        return;
      }
      setFacts((prev) => [
        json.fact!,
        ...prev.filter((f) => f.id !== json.fact!.id),
      ]);
      setContent("");
      setFeedback("Guardado. Colibrí lo tendrá presente en tus próximas conversaciones.");
    } catch {
      setFeedback("Sin conexión para guardar en memoria.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/ai/memory", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (res.ok) {
        setFacts((prev) => prev.filter((f) => f.id !== id));
      }
    } catch {
      setFeedback("No se pudo eliminar el recuerdo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Memoria personal de Colibrí"
      data-inner-popover-open="true"
      className="absolute inset-0 z-30 flex flex-col bg-canvas"
    >
      <div className="shrink-0 flex items-center justify-between gap-2 border-b border-line bg-surface-raised px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Brain size={16} className="text-brand-accent shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-ink truncate">
              Memoria de Colibrí
            </h3>
            <p className="text-[11px] text-subtle truncate">
              Datos breves que Colibrí recuerda sin consumir tu historial.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar memoria de Colibrí"
          className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:text-ink cursor-pointer"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        <form onSubmit={(e) => void handleAdd(e)} className="space-y-2 rounded-2xl border border-line bg-surface-raised p-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryFactCategory)}
              aria-label="Categoría del recuerdo"
              className="min-h-10 sm:min-h-9 rounded-xl border border-line bg-surface-soft px-2.5 text-xs text-ink sm:w-32 shrink-0 focus:border-primary focus:outline-none"
            >
              {MEMORY_FACT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={280}
              placeholder={
                isSaasSurface
                  ? "Ej. Mi tarjeta principal es BAC / Me pagan los días 15 y 30"
                  : "Ej. Mi tarjeta principal es BAC / Enfoque de software de 9 a 11"
              }
              className="min-h-10 sm:min-h-9 flex-1 rounded-xl border border-line bg-surface-soft px-3 text-xs text-ink placeholder:text-subtle focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-subtle">
              También puedes decirle en el chat «recuerda que…».
            </span>
            <button
              type="submit"
              disabled={busy || !content.trim()}
              className="btn-primary min-h-10 sm:min-h-8 !py-1.5 !px-3 text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              ) : (
                <Plus size={13} aria-hidden="true" />
              )}
              <span>Guardar</span>
            </button>
          </div>
          {feedback && (
            <p className="text-[11px] text-primary-bright">{feedback}</p>
          )}
        </form>

        {loading ? (
          <div className="flex items-center gap-2 py-6 justify-center text-xs text-subtle">
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            <span>Cargando memoria…</span>
          </div>
        ) : facts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-surface-soft/50 px-4 py-6 text-center space-y-1">
            <p className="text-xs font-semibold text-ink">Sin recuerdos guardados aún</p>
            <p className="text-[11px] text-muted">
              Guarda preferencias como tu banco principal, fechas de pago o metas para que Colibrí responda más preciso.
            </p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {facts.map((fact) => (
              <li
                key={fact.id}
                className="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-raised px-3 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="inline-block rounded-full border border-line bg-surface-soft px-2 py-0.5 text-[10px] font-semibold text-muted">
                    {CATEGORY_LABELS[fact.category] ?? fact.category}
                  </span>
                  <p className="text-xs text-ink leading-relaxed break-words">
                    {fact.content}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(fact.id)}
                  aria-label={`Eliminar recuerdo: ${fact.content}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-subtle hover:bg-danger-soft hover:text-danger-text transition cursor-pointer disabled:opacity-40"
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
