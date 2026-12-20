"use client";

import type { ReactNode } from "react";
import { FONT_SIZE_OPTIONS, TYPEFACE_OPTIONS } from "../constants";
import type { ReaderPrefs } from "../hooks/use-reader-storage";

type Props = {
  prefs: ReaderPrefs;
  onChange: (patch: Partial<ReaderPrefs>) => void;
};

function Segmented<T extends string>({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value: T;
  options: { key: T; label: ReactNode; ariaLabel?: string; className?: string }[];
  onSelect: (key: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-muted">{label}</span>
      <div className="inline-flex rounded-xl border border-line bg-surface-soft p-0.5 gap-0.5">
        {options.map((opt) => {
          const active = value === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => onSelect(opt.key)}
              aria-label={opt.ariaLabel}
              aria-pressed={active}
              className={`min-h-11 min-w-11 px-3 rounded-[10px] text-sm transition ${opt.className ?? ""} ${
                active
                  ? "border border-primary bg-primary text-on-primary font-semibold shadow-sm"
                  : "text-ink hover:bg-hover"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ReaderPrefsPanel({ prefs, onChange }: Props) {
  return (
    <div
      id="bible-reader-prefs-panel"
      role="region"
      aria-label="Ajustes de lectura"
      className="rounded-2xl border border-line bg-surface-raised p-3.5 shadow-lg"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Segmented
          label="Tamaño"
          value={prefs.fontSize}
          options={FONT_SIZE_OPTIONS.map((o) => ({ key: o.key, label: o.label, ariaLabel: o.ariaLabel }))}
          onSelect={(fontSize) => onChange({ fontSize })}
        />
        <Segmented
          label="Tipografía"
          value={prefs.typeface}
          options={TYPEFACE_OPTIONS.map((o) => ({ key: o.key, label: o.label, className: o.className }))}
          onSelect={(typeface) => onChange({ typeface })}
        />
        <Segmented
          label="Formato"
          value={prefs.layout}
          options={[
            { key: "verses", label: "Versículos" },
            { key: "paragraph", label: "Párrafo" },
          ]}
          onSelect={(layout) => onChange({ layout })}
        />
        <Segmented
          label="Interlineado"
          value={prefs.spacing}
          options={[
            { key: "normal", label: "Normal" },
            { key: "wide", label: "Amplio" },
          ]}
          onSelect={(spacing) => onChange({ spacing })}
        />
      </div>
    </div>
  );
}
