"use client";

import { useEffect, useState } from "react";
import { Brain, Plus, Trash2 } from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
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

export function ColibriMemoryPanel() {
  const [facts, setFacts] = useState<MemoryFactRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<MemoryFactCategory>("general");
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
        /* ignore */
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = content.trim();
    if (!clean) return;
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
        setFeedback(json.error || "No se pudo guardar el dato.");
        return;
      }
      setFacts((prev) => [
        json.fact!,
        ...prev.filter((f) => f.id !== json.fact!.id),
      ]);
      setContent("");
      setFeedback("✓ Colibrí recordará este dato en tus próximas conversaciones.");
    } catch {
      setFeedback("Error de red al guardar en memoria.");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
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
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard className="space-y-3">
      <div className="flex items-start gap-2.5">
        <Brain size={17} className="text-primary-bright shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-semibold text-ink">Memoria personal de Colibrí</h2>
          <p className="text-xs text-muted mt-0.5">
            Datos breves que Colibrí recuerda en todos tus dispositivos (ej. «Danilo es mi contador»,
            «mis bloques de enfoque son de 9 a 11»). También puedes decirle en chat «recuerda que…».
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as MemoryFactCategory)}
          aria-label="Categoría del dato"
          className="input-field !py-1.5 !px-2.5 text-xs sm:!w-32 shrink-0"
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
          placeholder="Ej. Henry es mi socio comercial / Prefiero llamadas después de las 14:00"
          className="input-field !py-1.5 text-xs flex-1"
        />
        <PrimaryButton
          type="submit"
          disabled={busy || !content.trim()}
          className="!py-1.5 !px-3.5 text-xs inline-flex items-center justify-center gap-1 shrink-0"
        >
          <Plus size={13} />
          <span>Guardar</span>
        </PrimaryButton>
      </form>

      {feedback && <p className="text-xs text-primary-bright">{feedback}</p>}

      {loading ? (
        <p className="text-xs text-subtle">Cargando memoria…</p>
      ) : facts.length === 0 ? (
        <p className="text-xs text-subtle">
          Aún no hay datos guardados. Agrega uno arriba o dile a Colibrí «recuerda que…».
        </p>
      ) : (
        <ul className="space-y-1.5">
          {facts.map((fact) => (
            <li
              key={fact.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-line bg-surface-soft/50 px-3 py-2"
            >
              <div className="min-w-0 space-y-0.5">
                <span className="inline-block rounded-full border border-line bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-primary-bright">
                  {CATEGORY_LABELS[fact.category] ?? fact.category}
                </span>
                <p className="text-xs text-ink leading-snug">{fact.content}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete(fact.id)}
                aria-label="Olvidar dato"
                title="Borrar de memoria"
                className="rounded-lg p-1.5 text-subtle hover:text-danger-text hover:bg-danger-soft transition shrink-0"
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </GlassCard>
  );
}
