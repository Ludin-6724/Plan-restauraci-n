"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";

export type TradingConceptKey = "INTRADIA" | "SWING" | "VERTICAL_SPREAD";

const GLOSSARY: Record<TradingConceptKey, { label: string; tip: string }> = {
  INTRADIA: {
    label: "Rápido (1–3 días)",
    tip: "Señal rápida del gráfico horario (primera vela roja o ruptura); aun así exige mínimo 15 DTE en el contrato para evitar el golpe de Theta/Gamma.",
  },
  SWING: {
    label: "Swing (2–4 semanas)",
    tip: "Señal de mayor plazo (como un hanger semanal); requiere 22–35 DTE para dar tiempo al movimiento sin destruir prima.",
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

const VIEWPORT_MARGIN_PX = 16;

export function ConceptTooltip({ concept, children, className = "" }: ConceptTooltipProps) {
  const [open, setOpen] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  const [placeBelow, setPlaceBelow] = useState(false);
  const wrapperRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();
  const entry = GLOSSARY[concept];

  // Clamp tooltip horizontally and flip vertically if close to viewport edges
  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const triggerEl = wrapperRef.current;
      const tipEl = tooltipRef.current;
      if (!triggerEl || !tipEl) return;

      const triggerRect = triggerEl.getBoundingClientRect();
      const tipRect = tipEl.getBoundingClientRect();
      const viewportW = window.innerWidth;

      const idealLeft = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
      const maxLeft = Math.max(VIEWPORT_MARGIN_PX, viewportW - VIEWPORT_MARGIN_PX - tipRect.width);
      const clampedLeft = Math.min(maxLeft, Math.max(VIEWPORT_MARGIN_PX, idealLeft));
      setShiftX(Math.round(clampedLeft - idealLeft));

      const needsBelow = triggerRect.top < tipRect.height + VIEWPORT_MARGIN_PX;
      setPlaceBelow(needsBelow);
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  // Dismiss on outside tap/click or Escape when open
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <span
      ref={wrapperRef}
      className={`relative inline-flex items-center gap-1 align-baseline ${className}`}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setOpen(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setOpen(false);
      }}
    >
      <span
        role="button"
        tabIndex={0}
        aria-label={`Qué significa ${entry.label}`}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible")) {
            setOpen(true);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            setOpen((v) => !v);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        onBlur={(e) => {
          if (!wrapperRef.current?.contains(e.relatedTarget as Node | null)) {
            setOpen(false);
          }
        }}
        className="inline-flex items-center gap-0.5 border-b border-dotted border-current cursor-help font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
      >
        <span>{children ?? entry.label}</span>
        <HelpCircle size={11} className="opacity-70 shrink-0" aria-hidden="true" />
      </span>

      {open && (
        <span
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          style={{ transform: `translateX(calc(-50% + ${shiftX}px))` }}
          className={`pointer-events-none absolute left-1/2 z-50 w-max max-w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface-raised px-3 py-2 text-left text-xs font-normal leading-snug text-ink shadow-xl ${
            placeBelow ? "top-full mt-1.5" : "bottom-full mb-1.5"
          }`}
        >
          <strong className="font-semibold text-ink">{entry.label}:</strong> {entry.tip}
        </span>
      )}
    </span>
  );
}
