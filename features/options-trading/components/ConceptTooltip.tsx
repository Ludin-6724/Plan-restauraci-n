"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";

export type TradingConceptKey = "INTRADIA" | "SWING" | "VERTICAL_SPREAD";

const GLOSSARY: Record<TradingConceptKey, { label: string; tip: string }> = {
  INTRADIA: {
    label: "Intradía",
    tip: "Operación que abres y cierras el mismo día; nunca se deja abierta durante la noche.",
  },
  SWING: {
    label: "Swing",
    tip: "Operación de 4 a 10 días buscando un tramo más amplio; requiere 10–35 DTE para resistir Theta.",
  },
  VERTICAL_SPREAD: {
    label: "Vertical Spread",
    tip: "Compras una opción cerca del precio y vendes otra más lejana: pagas menos, frenas Theta/IV y acotas la ganancia máxima.",
  },
};

interface ConceptTooltipProps {
  concept: TradingConceptKey;
  children?: React.ReactNode;
  className?: string;
}

export function ConceptTooltip({ concept, children, className = "" }: ConceptTooltipProps) {
  const [open, setOpen] = useState(false);
  const entry = GLOSSARY[concept];

  return (
    <span
      className={`relative inline-flex items-center gap-1 align-baseline ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <span
        role="button"
        tabIndex={0}
        aria-label={`Qué significa ${entry.label}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            setOpen((v) => !v);
          }
        }}
        onBlur={() => setOpen(false)}
        className="inline-flex items-center gap-0.5 border-b border-dotted border-current cursor-help font-semibold"
      >
        <span>{children ?? entry.label}</span>
        <HelpCircle size={11} className="opacity-70 shrink-0" />
      </span>

      {open && (
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-1.5 w-64 -translate-x-1/2 rounded-xl border border-line bg-surface-raised px-3 py-2 text-left text-[11px] font-normal leading-snug text-ink shadow-xl"
        >
          <strong className="font-semibold text-ink">{entry.label}:</strong> {entry.tip}
        </span>
      )}
    </span>
  );
}
