"use client";

import { useState } from "react";
import { BLOCK_ORDER, BLOCK_TITLES, type RoutineBlock } from "@/lib/seeds/content";
import { PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { Plus, Users, X } from "lucide-react";

export function AddHabitModal({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (input: {
    block: RoutineBlock;
    label: string;
    description: string;
    shareWithPartner: boolean;
  }) => void;
}) {
  const [block, setBlock] = useState<RoutineBlock>("manana");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [shareWithPartner, setShareWithPartner] = useState(false);

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAdd({
      block,
      label: label.trim(),
      description: description.trim(),
      shareWithPartner,
    });
    setLabel("");
    setDescription("");
    setShareWithPartner(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Agregar hábito a mi rutina"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/55 backdrop-blur-xs"
        aria-label="Cerrar"
        onClick={onClose}
      />

      <div className="relative w-full max-w-md rounded-3xl border border-line bg-canvas p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Plus size={18} className="text-primary-bright" />
            <h2 className="text-base font-semibold text-ink">Agregar hábito a mi rutina</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-surface-soft text-muted hover:text-ink"
            aria-label="Cerrar"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Momento del día</span>
            <select
              className="input-field !py-2.5 text-sm"
              value={block}
              onChange={(e) => setBlock(e.target.value as RoutineBlock)}
            >
              {BLOCK_ORDER.map((b) => (
                <option key={b} value={b}>
                  {BLOCK_TITLES[b]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">Nombre del hábito</span>
            <input
              type="text"
              required
              autoFocus
              maxLength={100}
              className="input-field !py-2.5 text-sm"
              placeholder="Ej. Caminar 20 minutos, leer 10 páginas, beber 2L de agua…"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted">
              Detalle u horario (opcional)
            </span>
            <input
              type="text"
              maxLength={160}
              className="input-field !py-2.5 text-sm"
              placeholder="Ej. A las 7:00 am antes de revisar el teléfono"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <label className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-raised p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={shareWithPartner}
              onChange={(e) => setShareWithPartner(e.target.checked)}
              className="mt-0.5 accent-emerald-500"
            />
            <span className="text-xs text-muted leading-snug">
              <strong className="text-ink flex items-center gap-1">
                <Users size={12} className="text-primary-bright" />
                Compartir con mi acompañante
              </strong>
              Si lo dejas apagado, este hábito será solo para ti (por defecto tu acompañante solo ve tus 5 Pilares).
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <SecondaryButton onClick={onClose} className="!py-2 !px-3.5 text-xs">
              Cancelar
            </SecondaryButton>
            <PrimaryButton
              type="submit"
              disabled={!label.trim()}
              className="!py-2 !px-4 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              Agregar hábito
            </PrimaryButton>
          </div>
        </form>
      </div>
    </div>
  );
}
