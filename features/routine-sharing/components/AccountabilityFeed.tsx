"use client";

import { useMemo, useState } from "react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { MessageSquareHeart, Send, Trash2 } from "lucide-react";
import { formatDisplayDate } from "@/lib/plan-calendar";
import type { InteractionKind, RoutineInteraction, RoutineItemRecord } from "../types";

export function AccountabilityFeed({
  myUserId,
  myName,
  partnerUserId,
  partnerName,
  selectedDate,
  interactions,
  allItems,
  onSend,
  onDelete,
}: {
  myUserId: string;
  myName: string;
  partnerUserId: string | null;
  partnerName: string;
  selectedDate: string;
  interactions: RoutineInteraction[];
  allItems: RoutineItemRecord[];
  onSend: (params: {
    targetUserId: string;
    date: string;
    kind: InteractionKind;
    body?: string;
    emoji?: string;
    itemKey?: string | null;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const labelByKey = useMemo(() => {
    const map = new Map<string, string>();
    allItems.forEach((i) => map.set(i.item_key, i.label));
    return map;
  }, [allItems]);

  const dayItems = useMemo(
    () =>
      interactions
        .filter((i) => i.date === selectedDate)
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [interactions, selectedDate]
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim() || !partnerUserId) return;
    setBusy(true);
    setErr(null);
    try {
      await onSend({
        targetUserId: partnerUserId,
        date: selectedDate,
        kind: "comment",
        body: note.trim(),
      });
      setNote("");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "No se pudo publicar la nota.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareHeart size={18} className="text-primary-bright" />
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Acompañamiento del día
            </h3>
            <p className="text-[11px] text-subtle capitalize">
              {formatDisplayDate(selectedDate)} · {dayItems.length}{" "}
              {dayItems.length === 1 ? "mensaje" : "mensajes"}
            </p>
          </div>
        </div>
      </div>

      {partnerUserId && (
        <form onSubmit={submit} className="flex items-center gap-2">
          <input
            className="input-field !py-2 text-sm flex-1"
            placeholder={`Escribe un comentario o ánimo para ${partnerName}…`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
          />
          <PrimaryButton
            type="submit"
            disabled={busy || !note.trim()}
            className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <Send size={13} />
            <span className="hidden sm:inline">Enviar</span>
          </PrimaryButton>
        </form>
      )}

      {err && <p className="text-xs text-danger-text">{err}</p>}

      {dayItems.length === 0 ? (
        <p className="text-xs text-subtle italic py-2">
          Aún no hay notas ni reacciones hoy. Envía un mensaje o un ánimo rápido para iniciar la conversación.
        </p>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {dayItems.map((item) => {
            const isMine = item.author_id === myUserId;
            const authorLabel = isMine ? myName : partnerName;
            const habitLabel = item.item_key ? labelByKey.get(item.item_key) : null;
            const timeStr = new Date(item.created_at).toLocaleTimeString("es", {
              hour: "2-digit",
              minute: "2-digit",
            });

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-2.5 text-sm space-y-1 ${
                  isMine
                    ? "border-primary/35 bg-primary/10"
                    : "border-line bg-surface-raised"
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-subtle">
                  <span className="font-medium text-ink flex items-center gap-1.5">
                    {item.emoji && <span>{item.emoji}</span>}
                    <span>{authorLabel}</span>
                    {item.kind === "nudge" && (
                      <span className="tag !text-[9px] !py-0">Recordatorio</span>
                    )}
                    {item.kind === "cheer" && (
                      <span className="tag tag--accent !text-[9px] !py-0">Ánimo</span>
                    )}
                    {item.kind === "verify" && (
                      <span className="tag tag--accent !text-[9px] !py-0">OK ✓</span>
                    )}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span>{timeStr}</span>
                    {isMine && (
                      <button
                        type="button"
                        onClick={() => void onDelete(item.id)}
                        title="Eliminar"
                        className="text-subtle hover:text-danger-text transition"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </span>
                </div>

                {habitLabel && (
                  <p className="text-[11px] text-primary-bright">
                    Sobre: {habitLabel}
                  </p>
                )}

                {item.body && <p className="text-sm text-ink leading-snug">{item.body}</p>}
              </div>
            );
          })}
        </div>
      )}
    </GlassCard>
  );
}
