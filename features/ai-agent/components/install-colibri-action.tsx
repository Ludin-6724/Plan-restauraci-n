"use client";

import { Download, ExternalLink } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";

export interface InstallColibriActionProps {
  /** Visual placement: mobile menu sheet, desktop sidebar, or Settings card. */
  variant?: "menu-tile" | "sidebar-link" | "settings-card";
  /** Optional callback to close a mobile sheet after tapping the direct link (never calls preventDefault). */
  onOpened?: () => void;
}

const COLIBRI_HANDOFF_ACTION = "/api/auth/colibri-handoff";

/**
 * Direct POST form into `/api/auth/colibri-handoff` (`target="_blank"`).
 * Opens `colibri-bosque.vercel.app` with an independent server-minted Supabase OTP session
 * (`generateLink` + `verifyOtp`) — preserving direct user-gesture compatibility on Android
 * Chrome while protecting the handoff with POST + same-site Origin verification.
 */
export function InstallColibriAction({
  variant = "menu-tile",
  onOpened,
}: InstallColibriActionProps) {
  if (variant === "sidebar-link") {
    return (
      <form
        method="POST"
        action={COLIBRI_HANDOFF_ACTION}
        target="_blank"
        className="w-full"
      >
        <button
          type="submit"
          onClick={onOpened}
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
          <span className="truncate flex-1">Instalar / Abrir Colibrí</span>
          <ExternalLink size={13} className="shrink-0 opacity-85" aria-hidden="true" />
        </button>
      </form>
    );
  }

  if (variant === "settings-card") {
    return (
      <GlassCard className="border-primary/35 space-y-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/40 bg-surface-soft overflow-hidden">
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
            <h2 className="text-sm font-semibold text-ink">
              Asistente Colibrí (App independiente)
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Abre Colibrí en su propio dominio con sesión independiente para instalarlo como
              app aparte en tu pantalla de inicio de Android, sin cerrar sesión en Bosque.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form method="POST" action={COLIBRI_HANDOFF_ACTION} target="_blank">
            <button
              type="submit"
              onClick={onOpened}
              className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-2"
            >
              <Download size={14} aria-hidden="true" />
              <span>Instalar / Abrir Colibrí</span>
            </button>
          </form>
          <span className="text-[11px] text-subtle">
            Sesión independiente automática
          </span>
        </div>
      </GlassCard>
    );
  }

  // Default: "menu-tile" inside Mobile ConfigMenu sheet
  return (
    <form
      method="POST"
      action={COLIBRI_HANDOFF_ACTION}
      target="_blank"
      className="w-full"
    >
      <button
        type="submit"
        onClick={onOpened}
        className="w-full nav-tile nav-tile--row nav-tile--flat flex items-center gap-3 px-3 py-3 select-none text-left"
      >
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/35 bg-primary/12 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/icons/colibri-mascot.png?v=2"
            alt=""
            width={34}
            height={34}
            className="h-8 w-8 object-contain"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="nav-tile__title block text-sm font-semibold leading-tight">
            Instalar / Abrir Colibrí
          </span>
          <span className="nav-tile__hint block text-[11px] leading-snug">
            App independiente con tu cuenta lista
          </span>
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-on-primary shrink-0">
          <Download size={12} aria-hidden="true" />
          <span>Instalar</span>
        </span>
      </button>
    </form>
  );
}
