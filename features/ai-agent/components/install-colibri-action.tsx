"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { Download, ExternalLink, Smartphone, X } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";
import { usePwaInstallState } from "../utils/pwa-install-store";

export interface InstallColibriActionProps {
  /** Visual placement: mobile menu sheet, desktop sidebar, or Settings card. */
  variant?: "menu-tile" | "sidebar-link" | "settings-card";
  /** Optional mobile-sheet navigation handler so sheets close smoothly before routing. */
  onNavigate?: (e: MouseEvent) => void;
}

function PinShortcutSteps({ onClose }: { onClose?: () => void }) {
  return (
    <div className="rounded-xl border border-emerald-500/40 bg-surface-soft/80 p-3 text-xs text-ink space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-primary-bright">
          <Smartphone size={14} className="shrink-0" />
          <span>Cómo fijar el ícono propio de Colibrí en Android</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía"
            className="rounded p-0.5 text-subtle hover:text-ink"
          >
            <X size={13} />
          </button>
        )}
      </div>
      <ol className="list-decimal pl-4 space-y-1.5 text-[11px] text-muted leading-relaxed">
        <li>
          <strong>Instala la PWA actualizada:</strong> en Chrome toca <strong>⋮ → Instalar aplicación</strong>.{" "}
          <span className="text-subtle">
            (Si tenías un ícono viejo de Bosque instalado antes de hoy, bórralo primero e instálalo de
            nuevo una sola vez para que Android active los atajos WebAPK).
          </span>
        </li>
        <li>
          <strong>Arrastra a Colibrí al inicio:</strong> mantén presionado el ícono de{" "}
          <strong>Bosque</strong> en tu celular hasta ver <strong>«Colibrí»</strong> → mantén
          presionada esa etiqueta y <strong>arrástrala a tu pantalla de inicio</strong>.
        </li>
      </ol>
    </div>
  );
}

export function InstallColibriAction({
  variant = "menu-tile",
  onNavigate,
}: InstallColibriActionProps) {
  const { canPromptNative, triggerNativeInstallPrompt } = usePwaInstallState();
  const [showSteps, setShowSteps] = useState(false);

  const handleInstallTap = async () => {
    if (canPromptNative) {
      const outcome = await triggerNativeInstallPrompt();
      if (outcome === "accepted") {
        setShowSteps(true);
        return;
      }
    }
    setShowSteps((prev) => !prev);
  };

  if (variant === "sidebar-link") {
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => void handleInstallTap()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-primary-bright bg-primary/10 border border-primary/25 hover:bg-primary/16 transition text-left"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/colibri-mascot.png?v=2"
            alt=""
            width={20}
            height={20}
            className="h-5 w-5 shrink-0 object-contain"
          />
          <span className="truncate flex-1">Instalar Colibrí</span>
          <Download size={13} className="shrink-0 opacity-85" aria-hidden="true" />
        </button>
        {showSteps && <PinShortcutSteps onClose={() => setShowSteps(false)} />}
      </div>
    );
  }

  if (variant === "settings-card") {
    return (
      <GlassCard className="border-emerald-500/35 space-y-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/40 bg-surface-soft overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/icons/colibri-mascot.png?v=2"
              alt="Colibrí"
              width={44}
              height={44}
              className="h-11 w-11 object-contain"
            />
          </span>
          <div className="min-w-0 flex-1 space-y-0.5">
            <h2 className="text-sm font-semibold text-ink">Asistente Colibrí (Acceso 1 toque)</h2>
            <p className="text-xs text-muted leading-relaxed">
              Ancla el ícono propio de Colibrí en tu pantalla de inicio de Android compartiendo tu
              misma sesión, sin doble inicio de sesión.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleInstallTap()}
            className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-2"
          >
            <Download size={14} aria-hidden="true" />
            <span>{canPromptNative ? "Instalar app ahora" : "Instalar Colibrí"}</span>
          </button>
          <Link
            href="/colibri"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-2 text-xs font-medium text-ink hover:border-primary/50 transition"
          >
            <span>Abrir vista /colibri</span>
            <ExternalLink size={12} />
          </Link>
        </div>
        {showSteps && <PinShortcutSteps onClose={() => setShowSteps(false)} />}
      </GlassCard>
    );
  }

  // Default: "menu-tile" inside Mobile ConfigMenu sheet
  return (
    <div className="p-2.5 space-y-2.5 bg-surface-raised">
      <div className="flex items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/12 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/colibri-mascot.png?v=2"
            alt=""
            width={34}
            height={34}
            className="h-8 w-8 object-contain"
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink leading-tight">Colibrí en tu inicio</p>
          <p className="text-[11px] text-muted leading-snug">
            Ícono propio de 1 toque con tu sesión activa
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleInstallTap()}
          className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 active:scale-95 transition"
        >
          <Download size={12} aria-hidden="true" />
          <span>Instalar Colibrí</span>
        </button>
      </div>

      {showSteps && <PinShortcutSteps onClose={() => setShowSteps(false)} />}

      <div className="flex justify-end">
        <a
          href="/colibri"
          onClick={onNavigate}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-bright hover:underline"
        >
          <span>Abrir vista aislada /colibri</span>
          <ExternalLink size={11} />
        </a>
      </div>
    </div>
  );
}
