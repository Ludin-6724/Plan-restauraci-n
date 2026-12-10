"use client";

import { useMemo, useState } from "react";
import { BLOCK_ORDER, BLOCK_TITLES, type RoutineBlock } from "@/lib/seeds/content";
import { formatDisplayDate } from "@/lib/plan-calendar";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { CheckCircle2, Pencil, Plus, Sparkles, Sunrise, Trash2, Check, X } from "lucide-react";
import type {
  DailyRoutineRecord,
  DaySummary,
  RoutineInteraction,
  RoutineItemRecord,
} from "../types";
import { RoutineStatusIcon, SevenDayStrip } from "./RoutineStatusBadge";

export function CustomRoutineEditor({
  title = "Mi rutina del día",
  myUserId,
  partnerName,
  interactions = [],
  items,
  entries,
  week,
  streak,
  selectedDate,
  onSelectDate,
  onCycleItem,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onApplyStarterTemplate,
  onApplyFivePillarsTemplate,
}: {
  title?: string;
  myUserId?: string;
  partnerName?: string;
  interactions?: RoutineInteraction[];
  items: RoutineItemRecord[];
  entries: DailyRoutineRecord[];
  week: DaySummary[];
  streak: number;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onCycleItem: (date: string, item: RoutineItemRecord) => Promise<void>;
  onAddItem: (block: RoutineBlock, label: string, description: string) => Promise<void>;
  onEditItem: (
    id: string,
    patch: { label?: string; description?: string; block?: RoutineBlock }
  ) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onApplyStarterTemplate: () => Promise<void>;
  onApplyFivePillarsTemplate?: () => Promise<void>;
}) {
  const [manageMode, setManageMode] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newBlock, setNewBlock] = useState<RoutineBlock>("manana");
  const [newLabel, setNewLabel] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const activeItems = useMemo(() => items.filter((i) => i.is_active), [items]);

  const byKey = useMemo(
    () =>
      new Map(
        entries
          .filter((e) => e.date === selectedDate)
          .map((e) => [e.item_key, e])
      ),
    [entries, selectedDate]
  );

  const doneCount = useMemo(
    () =>
      activeItems.filter((i) => {
        const s = byKey.get(i.item_key)?.status;
        return s === "done" || s === "partial";
      }).length,
    [activeItems, byKey]
  );
  const pct = activeItems.length > 0 ? Math.round((doneCount / activeItems.length) * 100) : 0;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabel.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await onAddItem(newBlock, newLabel.trim(), newDesc.trim());
      setNewLabel("");
      setNewDesc("");
      setShowAddForm(false);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "No se pudo agregar el hábito.");
    } finally {
      setBusy(false);
    }
  };

  const verifiedByPartner = useMemo(() => {
    const set = new Set<string>();
    if (!myUserId) return set;
    interactions.forEach((int) => {
      if (
        int.kind === "verify" &&
        int.target_user_id === myUserId &&
        int.author_id !== myUserId &&
        int.date === selectedDate
      ) {
        set.add(int.item_key ?? "__day__");
      }
    });
    return set;
  }, [interactions, myUserId, selectedDate]);

  const handleSeed = async (kind: "five_pillars" | "general") => {
    setBusy(true);
    setErr(null);
    try {
      if (kind === "five_pillars" && onApplyFivePillarsTemplate) {
        await onApplyFivePillarsTemplate();
      } else {
        await onApplyStarterTemplate();
      }
    } catch (error) {
      setErr(error instanceof Error ? error.message : "No se pudo crear la plantilla.");
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: RoutineItemRecord) => {
    setEditingId(item.id);
    setEditLabel(item.label);
    setEditDesc(item.description);
  };

  const saveEdit = async (id: string) => {
    if (!editLabel.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await onEditItem(id, { label: editLabel.trim(), description: editDesc.trim() });
      setEditingId(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
              Tu espacio interactivo
            </p>
            <h2 className="text-lg font-semibold text-ink mt-0.5 flex items-center gap-2 flex-wrap">
              <span>{title}</span>
              {verifiedByPartner.has("__day__") && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-primary/20 text-primary-bright border border-primary/40">
                  <CheckCircle2 size={12} />
                  OK de {partnerName || "tu acompañante"}
                </span>
              )}
            </h2>
            <p className="text-xs text-subtle capitalize">{formatDisplayDate(selectedDate)}</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold text-ink leading-none">{pct}%</p>
            <p className="text-xs text-subtle mt-1">
              {doneCount}/{activeItems.length} hábitos
            </p>
          </div>
        </div>

        <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
          <div
            className="h-full rounded-full bg-primary-bright transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <SevenDayStrip
          week={week}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
          streak={streak}
        />

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-primary/18 text-ink border border-primary/40 hover:bg-primary/25 transition"
          >
            <Plus size={14} />
            Agregar hábito
          </button>
          {activeItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setManageMode((v) => !v);
                setEditingId(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                manageMode
                  ? "border-primary-bright bg-primary/15 text-ink"
                  : "border-line bg-surface-raised text-muted hover:text-ink"
              }`}
            >
              <Pencil size={13} />
              {manageMode ? "Terminar edición" : "Editar mis hábitos"}
            </button>
          )}
        </div>

        {showAddForm && (
          <form onSubmit={handleCreate} className="space-y-2.5 pt-2 border-t border-line">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="block space-y-1">
                <span className="text-xs text-muted">Bloque</span>
                <select
                  className="input-field !py-2 text-sm"
                  value={newBlock}
                  onChange={(e) => setNewBlock(e.target.value as RoutineBlock)}
                >
                  {BLOCK_ORDER.map((b) => (
                    <option key={b} value={b}>
                      {BLOCK_TITLES[b].split("—")[0].trim()}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs text-muted">Nombre del hábito</span>
                <input
                  className="input-field !py-2 text-sm"
                  placeholder="Ej. Leer 15 minutos, salir a caminar…"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  maxLength={100}
                  required
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs text-muted">Descripción corta (opcional)</span>
              <input
                className="input-field !py-2 text-sm"
                placeholder="Detalle breve o meta diaria"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                maxLength={160}
              />
            </label>
            <div className="flex items-center gap-2">
              <PrimaryButton type="submit" disabled={busy || !newLabel.trim()} className="!py-2 !px-4 text-xs">
                {busy ? "Guardando…" : "Guardar hábito"}
              </PrimaryButton>
              <SecondaryButton
                type="button"
                onClick={() => setShowAddForm(false)}
                className="!py-2 !px-3 text-xs"
              >
                Cancelar
              </SecondaryButton>
            </div>
          </form>
        )}

        {err && <p className="text-xs text-danger-text">{err}</p>}
      </GlassCard>

      {activeItems.length === 0 ? (
        <GlassCard className="space-y-3 text-center py-6">
          <Sparkles className="mx-auto text-primary-bright" size={24} />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-ink">Crea tu propia rutina diaria</h3>
            <p className="text-xs text-muted max-w-md mx-auto">
              Arma tus hábitos del día para que tu acompañante también pueda seguir tu avance y animarte.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onApplyFivePillarsTemplate && (
              <PrimaryButton
                disabled={busy}
                onClick={() => void handleSeed("five_pillars")}
                className="text-xs !py-2.5 inline-flex items-center gap-1.5"
              >
                <Sunrise size={14} />
                {busy ? "Creando…" : "Usar los 5 Pilares del Ritual Matutino"}
              </PrimaryButton>
            )}
            <SecondaryButton
              disabled={busy}
              onClick={() => void handleSeed("general")}
              className="text-xs !py-2.5"
            >
              Plantilla general (6 hábitos)
            </SecondaryButton>
            <SecondaryButton onClick={() => setShowAddForm(true)} className="text-xs !py-2.5">
              Crear desde cero
            </SecondaryButton>
          </div>
        </GlassCard>
      ) : (
        <>
          <p className="text-xs text-subtle px-1">
            Toca <strong>Marcar</strong> para registrar cada hábito en 1 toque. Tu acompañante verá tus avances en vivo y podrá darte OK ✓.
          </p>
          {BLOCK_ORDER.map((block: RoutineBlock) => {
            const blockItems = activeItems.filter((i) => i.block === block);
            if (blockItems.length === 0) return null;
            return (
              <GlassCard key={block} className="space-y-2">
                <h3 className="text-sm font-semibold text-ink tracking-wide">
                  {BLOCK_TITLES[block]}
                </h3>
                <div className="space-y-1.5">
                  {blockItems.map((item) => {
                    const status = byKey.get(item.item_key)?.status ?? "pending";
                    const isEditing = editingId === item.id;

                    if (isEditing) {
                      return (
                        <div key={item.id} className="p-2.5 rounded-xl border border-primary/40 bg-surface-raised space-y-2">
                          <input
                            className="input-field !py-1.5 text-sm"
                            value={editLabel}
                            onChange={(e) => setEditLabel(e.target.value)}
                            maxLength={100}
                          />
                          <input
                            className="input-field !py-1.5 text-xs"
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            placeholder="Descripción corta"
                            maxLength={160}
                          />
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void saveEdit(item.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-primary/20 text-ink border border-primary/40"
                            >
                              <Check size={12} /> Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs border border-line text-muted"
                            >
                              <X size={12} /> Cancelar
                            </button>
                          </div>
                        </div>
                      );
                    }

                    const isDone = status === "done";
                    return (
                      <div key={item.id} className="flex items-center gap-1.5">
                        <div
                          className={`check-row w-full justify-between items-center gap-2 flex-1 ${
                            isDone ? "done" : status === "partial" ? "partial" : ""
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => void onCycleItem(selectedDate, item)}
                            className="flex items-start gap-2.5 text-left flex-1 min-w-0"
                          >
                            <div className="mt-0.5">
                              <RoutineStatusIcon status={status} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-ink font-medium flex items-center gap-2 flex-wrap">
                                <span>{item.label}</span>
                                {verifiedByPartner.has(item.item_key) && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary/20 text-primary-bright border border-primary/40">
                                    <CheckCircle2 size={10} />
                                    OK de {partnerName || "acompañante"}
                                  </span>
                                )}
                              </p>
                              {item.description && (
                                <p className="text-xs text-subtle">{item.description}</p>
                              )}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => void onCycleItem(selectedDate, item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition active:scale-95 shrink-0 ${
                              isDone
                                ? "border-primary-bright bg-primary/24 text-ink"
                                : "border-primary/45 bg-primary/12 text-ink hover:bg-primary/22"
                            }`}
                          >
                            <Check size={13} className={isDone ? "text-primary-bright" : ""} />
                            <span>{isDone ? "Hecho" : "Marcar"}</span>
                          </button>
                        </div>

                        {manageMode && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              title="Editar hábito"
                              className="p-2 rounded-lg border border-line bg-surface-raised text-muted hover:text-ink"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteItem(item.id)}
                              title="Quitar hábito"
                              className="p-2 rounded-lg border border-line bg-surface-raised text-muted hover:text-danger-text"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassCard>
            );
          })}
        </>
      )}
    </div>
  );
}
