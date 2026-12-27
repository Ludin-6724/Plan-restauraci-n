"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  HelpCircle,
  Layers,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  Settings2,
  Smartphone,
  Sun,
} from "lucide-react";
import { useData } from "@/lib/data-context";
import { saveColibriThemeMetadata, signOut } from "@/lib/supabase/auth";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { usePwaInstallState } from "@/features/ai-agent/utils/pwa-install-store";
import { useResolvedTheme } from "@/components/theme/use-resolved-theme";
import { ThemePickerCompact } from "@/components/theme/ThemePicker";
import type { ThemeId } from "@/lib/types";
import { openColibriForFinance } from "@/features/finance/hooks/use-finance-overview";
import {
  dispatchFinanceShellAction,
  getColibriSupportLinks,
} from "../navigation";
import type { SaasSessionPayload } from "../types";
import { ColibriMark } from "./ColibriMark";

const IN_APP_FAQS = [
  {
    q: "¿Cómo actualizo mis tarjetas sin dar contraseñas?",
    a: "Toma una o varias capturas de tu banca en línea (BI, BAC, Banrural) y súbelas con «Escanear captura». Colibrí extrae saldos en Q y US$, corte, pago contado y mínimo automáticamente.",
  },
  {
    q: "¿Qué significa Liquidez libre 30d?",
    a: "Es tu dinero disponible en cuentas bancarias y efectivo menos los pagos obligatorios de tarjetas, deudas y gastos fijos que vencen en los próximos 30 días.",
  },
  {
    q: "¿Cómo instalo la app en mi iPhone o Android?",
    a: "En Android toca «Instalar en pantalla de inicio» aquí abajo (o el menú ⋮ de Chrome → Instalar aplicación). En iPhone abre en Safari, toca el botón Compartir y elige «Agregar a inicio».",
  },
  {
    q: "¿Qué significa Pago Contado y Avalancha / Bola de nieve?",
    a: "Pago Contado es el monto total del corte para pagar Q0 de intereses. Avalancha ataca primero la deuda con mayor tasa de interés; Bola de nieve ataca primero la deuda más pequeña para liberar flujo más rápido.",
  },
  {
    q: "¿Qué pasa si vence mi prueba o suscripción?",
    a: "Tus cuentas, saldos e historial siguen siendo tuyos y puedes registrar todo manualmente sin límite. Solo se pausan voz, OCR y Coach IA hasta que reactives.",
  },
] as const;

const DESKTOP_SHORTCUTS = [
  { key: "⌘K / Ctrl+K", label: "Abrir asistente Colibrí IA" },
  { key: "N", label: "Registrar nuevo movimiento" },
  { key: "/", label: "Buscar en Movimientos" },
  { key: "[  /  ]", label: "Cambiar al mes anterior o siguiente" },
] as const;

export function ColibriAccountSheet({
  session,
  onClose,
  onOpenPlan,
}: {
  session: SaasSessionPayload;
  onClose: () => void;
  onOpenPlan: () => void;
}) {
  const { data, updateSettings } = useData();
  const resolvedTheme = useResolvedTheme();
  const { canPromptNative, isInstalled, isStandalone, triggerNativeInstallPrompt } =
    usePwaInstallState();

  const [moreThemesOpen, setMoreThemesOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const savedTheme = data.profile.settings.theme;
  const activeThemeId: ThemeId =
    savedTheme === "auto"
      ? "auto"
      : savedTheme && savedTheme !== "bosque"
        ? savedTheme
        : resolvedTheme.id;

  const pickTheme = (theme: ThemeId) => {
    updateSettings({ theme });
    void saveColibriThemeMetadata(theme);
  };

  const handleInstall = async () => {
    const outcome = await triggerNativeInstallPrompt();
    if (outcome === "accepted") {
      setInstallFeedback("Colibrí Finanzas se está agregando a tu pantalla de inicio.");
    } else if (outcome === "unavailable") {
      setInstallFeedback(
        "Usa el menú de tu navegador: en Android ⋮ → «Instalar aplicación»; en iPhone Safari Compartir → «Agregar a inicio»."
      );
    }
  };

  const handleConfirmSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const initials = (session.userName || session.userEmail || "C")
    .trim()
    .slice(0, 2)
    .toUpperCase();

  const access = session.access;
  const quota = session.quota;
  const support = getColibriSupportLinks(
    `Hola, necesito soporte en Colibrí Finanzas (${session.userEmail}).`
  );

  const planSummary =
    access?.effectiveTier === "paid"
      ? `Plan Fundador · ${access.daysRemaining}d restantes`
      : access?.effectiveTier === "provisional"
        ? `Pase provisional · ${access.hoursRemaining}h`
        : access?.effectiveTier === "trial"
          ? `Prueba gratis · ${access.daysRemaining}d restantes`
          : "Plan vencido (modo manual activo)";

  return (
    <FinanceModalFrame
      title="Cuenta y ajustes"
      subtitle="Tu suscripción, preferencias financieras, apariencia, app móvil y ayuda."
      onClose={onClose}
      stickyLayout
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {/* User Profile Card */}
        <div className="rounded-2xl border border-line bg-surface-soft/50 p-3.5 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-primary/35 bg-primary/14 text-sm font-bold text-primary-bright"
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink truncate">
              {session.userName || "Mi cuenta"}
            </p>
            <p className="text-xs text-subtle truncate">{session.userEmail}</p>
          </div>
        </div>

        {/* Core Account Actions: Plan + Financial Preferences */}
        <div className="rounded-2xl border border-line bg-surface-raised divide-y divide-line overflow-hidden">
          <button
            type="button"
            onClick={() => {
              onClose();
              window.requestAnimationFrame(onOpenPlan);
            }}
            className="w-full min-h-13 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary-bright">
                <Layers size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">
                  Mi Plan y Cuotas IA
                </span>
                <span className="block text-[11px] text-subtle truncate tabular-nums">
                  {planSummary}
                  {quota ? ` · ${quota.chatUsed}/${quota.chatLimit} chats` : ""}
                </span>
              </span>
            </span>
            <ChevronRight size={15} className="text-subtle shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              window.requestAnimationFrame(() =>
                dispatchFinanceShellAction("open-prefs")
              );
            }}
            className="w-full min-h-13 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-muted">
                <Settings2 size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">
                  Preferencias financieras
                </span>
                <span className="block text-[11px] text-subtle truncate">
                  Moneda base, tipo de cambio USD y avisos diarios
                </span>
              </span>
            </span>
            <ChevronRight size={15} className="text-subtle shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              window.requestAnimationFrame(() =>
                openColibriForFinance({
                  voice: false,
                  guidedOnboarding: {
                    startStep: "liquid",
                    userName: session.userName,
                  },
                })
              );
            }}
            className="w-full min-h-13 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-primary-bright">
                <ColibriMark size={16} />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">
                  Asistente de configuración guiada
                </span>
                <span className="block text-[11px] text-subtle truncate">
                  Registra capital, tarjetas y deudas paso a paso
                </span>
              </span>
            </span>
            <ChevronRight size={15} className="text-subtle shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              window.requestAnimationFrame(() =>
                openColibriForFinance({
                  voice: false,
                  guidedOnboarding: {
                    startStep: "guide",
                    userName: session.userName,
                  },
                })
              );
            }}
            className="w-full min-h-13 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-muted">
                <HelpCircle size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">
                  Guía rápida: cómo usar Colibrí
                </span>
                <span className="block text-[11px] text-subtle truncate">
                  Patrimonio, día a día, deudas, inversiones y plan IA
                </span>
              </span>
            </span>
            <ChevronRight size={15} className="text-subtle shrink-0" aria-hidden="true" />
          </button>

          <Link
            href="/terminos"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-13 px-3.5 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-soft text-muted">
                <FileText size={16} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink">
                  Términos y Política de Privacidad
                </span>
                <span className="block text-[11px] text-subtle truncate">
                  Suscripción, cancelación, reembolsos y resguardo de datos
                </span>
              </span>
            </span>
            <ChevronRight size={15} className="text-subtle shrink-0" aria-hidden="true" />
          </Link>
        </div>

        {/* Appearance (synced across devices) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-ink">Apariencia</h3>
            <button
              type="button"
              onClick={() => setMoreThemesOpen((v) => !v)}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-primary-bright hover:bg-hover transition cursor-pointer"
            >
              {moreThemesOpen ? "Ocultar extras" : "Más temas"}
            </button>
          </div>
          <div
            role="group"
            aria-label="Seleccionar apariencia principal"
            className="grid grid-cols-3 gap-1.5 rounded-xl border border-line bg-surface-soft p-1"
          >
            {(
              [
                { id: "grafito", label: "Grafito", icon: Moon },
                { id: "blanco", label: "Papel", icon: Sun },
                { id: "auto", label: "Auto", icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = activeThemeId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickTheme(opt.id)}
                  className={`min-h-11 sm:min-h-9 rounded-lg px-2.5 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary"
                      : "text-muted hover:text-ink hover:bg-hover"
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          {moreThemesOpen && (
            <div className="rounded-xl border border-line bg-surface-soft/40 p-3">
              <ThemePickerCompact minimalistOnly />
            </div>
          )}
        </section>

        {/* Install PWA App (Android native prompt + iOS Safari guide) */}
        <section className="rounded-2xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <Smartphone size={16} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-0.5">
              <h3 className="text-xs font-semibold text-ink">
                {isStandalone || isInstalled
                  ? "App instalada en este dispositivo"
                  : "Instala Colibrí Finanzas en tu teléfono"}
              </h3>
              <p className="text-[11px] text-muted leading-relaxed">
                {isStandalone || isInstalled
                  ? "Ya estás usando Colibrí Finanzas como aplicación independiente."
                  : canPromptNative
                    ? "Ábrela en 1 toque desde tu pantalla de inicio y comparte capturas bancarias directo."
                    : "En iPhone (Safari): toca Compartir → «Agregar a inicio». En Android (Chrome): menú ⋮ → «Instalar aplicación»."}
              </p>
            </div>
          </div>
          {!isStandalone && !isInstalled && canPromptNative && (
            <button
              type="button"
              onClick={() => void handleInstall()}
              className="btn-primary w-full min-h-11 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download size={14} aria-hidden="true" />
              <span>Instalar en pantalla de inicio</span>
            </button>
          )}
          {installFeedback && (
            <p role="status" aria-live="polite" className="text-[11px] text-primary-bright">
              {installFeedback}
            </p>
          )}
        </section>

        {/* Help, FAQ & Support */}
        <section className="rounded-2xl border border-line bg-surface-raised overflow-hidden">
          <button
            type="button"
            aria-expanded={helpOpen}
            onClick={() => setHelpOpen((v) => !v)}
            className="w-full min-h-12 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-hover transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5 text-xs font-semibold text-ink">
              <HelpCircle size={16} className="text-primary-bright" aria-hidden="true" />
              <span>Ayuda y preguntas frecuentes</span>
            </span>
            <ChevronDown
              size={15}
              className={`text-subtle transition-transform ${helpOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>

          {helpOpen && (
            <div className="border-t border-line divide-y divide-line px-3.5">
              {IN_APP_FAQS.map((item) => (
                <div key={item.q} className="py-2.5 space-y-1">
                  <p className="text-xs font-semibold text-ink">{item.q}</p>
                  <p className="text-[11px] text-muted leading-relaxed">{item.a}</p>
                </div>
              ))}
              <div className="hidden lg:block py-2.5 space-y-1.5">
                <p className="text-xs font-semibold text-ink">Atajos de teclado</p>
                <dl className="space-y-1">
                  {DESKTOP_SHORTCUTS.map((sc) => (
                    <div
                      key={sc.key}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <dt className="text-muted">{sc.label}</dt>
                      <dd>
                        <kbd className="rounded border border-line bg-surface-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink">
                          {sc.key}
                        </kbd>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              {support.hasAny && (
                <div className="py-3 flex flex-wrap items-center gap-2">
                  {support.whatsappUrl && (
                    <a
                      href={support.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary min-h-11 sm:min-h-9 px-3.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <MessageCircle size={13} aria-hidden="true" />
                      Soporte por WhatsApp
                    </a>
                  )}
                  {support.emailUrl && (
                    <a
                      href={support.emailUrl}
                      className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs inline-flex items-center gap-1.5"
                    >
                      Enviar correo
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Confirmed Sign Out (eliminates accidental 1-tap sign-outs) */}
        <section className="border-t border-line pt-3">
          {confirmSignOut ? (
            <div className="rounded-2xl border border-danger-line bg-danger-soft/50 p-3 space-y-2.5">
              <p className="text-xs font-semibold text-danger-text">
                ¿Seguro que quieres cerrar sesión en este dispositivo?
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  disabled={signingOut}
                  className="btn-secondary flex-1 min-h-11 text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmSignOut()}
                  disabled={signingOut}
                  className="btn-danger flex-1 min-h-11 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>{signingOut ? "Saliendo…" : "Sí, cerrar sesión"}</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmSignOut(true)}
              className="w-full min-h-11 rounded-xl border border-line bg-surface-soft/50 px-3.5 text-xs font-semibold text-muted hover:border-danger-line hover:text-danger-text transition inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut size={14} aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          )}
        </section>
      </div>
    </FinanceModalFrame>
  );
}
