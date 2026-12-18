"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";

export interface InstallColibriActionProps {
  /** Visual placement: mobile/desktop menu item or standalone settings card. */
  variant?: "menu-tile" | "sidebar-link" | "settings-card";
  /** Optional mobile-sheet navigation handler so sheets close smoothly before routing. */
  onNavigate?: (e: MouseEvent) => void;
}

const COLIBRI_INSTALL_HREF = "/colibri?install=1";

/**
 * Reusable "Instalar Colibrí" trigger used inside Menú (mobile & desktop) and Ajustes.
 * Routes to `/colibri?install=1` so Android Chrome evaluates Colibrí's own manifest
 * (`/colibri/manifest.webmanifest`) instead of Bosque's root manifest.
 */
export function InstallColibriAction({
  variant = "menu-tile",
  onNavigate,
}: InstallColibriActionProps) {
  if (variant === "sidebar-link") {
    return (
      <Link
        href={COLIBRI_INSTALL_HREF}
        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-primary-bright bg-primary/10 border border-primary/25 hover:bg-primary/16 transition"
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
      </Link>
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
            <h2 className="text-sm font-semibold text-ink">Asistente Colibrí (App)</h2>
            <p className="text-xs text-muted leading-relaxed">
              Instala Colibrí como acceso directo independiente en tu pantalla de inicio de Android
              para hablarle, consultar tickets o compartir capturas de IBKR en 1 toque.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={COLIBRI_INSTALL_HREF}
            className="btn-primary !py-2 !px-4 text-xs inline-flex items-center gap-2"
          >
            <Download size={14} aria-hidden="true" />
            <span>Instalar Colibrí</span>
          </Link>
          <span className="text-[11px] text-subtle">
            Mantiene tu misma sesión activa
          </span>
        </div>
      </GlassCard>
    );
  }

  // Default: "menu-tile" inside Mobile ConfigMenu sheet
  const content = (
    <>
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/12 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/icons/colibri-mascot.png?v=2"
          alt=""
          width={32}
          height={32}
          className="h-8 w-8 object-contain"
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="nav-tile__title block text-sm font-semibold">Instalar Colibrí</span>
        <span className="nav-tile__hint block text-[11px]">
          Acceso directo del asistente en tu móvil
        </span>
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0">
        <Download size={12} aria-hidden="true" />
        Instalar
      </span>
    </>
  );

  if (onNavigate) {
    return (
      <a
        href={COLIBRI_INSTALL_HREF}
        onClick={onNavigate}
        className="nav-tile nav-tile--row nav-tile--flat flex items-center gap-3 px-3 py-3 select-none"
      >
        {content}
      </a>
    );
  }

  return (
    <Link
      href={COLIBRI_INSTALL_HREF}
      className="nav-tile nav-tile--row nav-tile--flat flex items-center gap-3 px-3 py-3 select-none"
    >
      {content}
    </Link>
  );
}
