"use client";

import { Camera, Mic, Sparkles, Wallet } from "lucide-react";
import { GlassCard } from "@/components/ui/Glass";

export const COLIBRI_FINANCE_ONBOARDING_PROMPT =
  "Hola Colibrí, acabo de entrar a Colibrí Finanzas por primera vez. Guíame paso a paso en 2 minutos para estructurar mis cuentas: pregúntame primero mi saldo líquido actual (efectivo o banco en GTQ/USD), luego mis tarjetas de crédito o deudas y por último mis principales gastos fijos del mes.";

export function ColibriFinanceOnboardingCard({
  userName,
  onStartVoiceGuide,
  onOpenScanner,
  onOpenNewAccount,
}: {
  userName?: string;
  onStartVoiceGuide: () => void;
  onOpenScanner: () => void;
  onOpenNewAccount: () => void;
}) {
  return (
    <GlassCard className="border-primary/40 bg-surface-raised/90 space-y-3.5">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/12 px-2.5 py-0.5 text-[11px] font-semibold text-primary-bright">
          <Sparkles size={12} aria-hidden="true" />
          <span>Arranque guiado en 2 minutos</span>
        </div>
        <h2 className="text-base sm:text-lg font-semibold text-ink">
          {userName
            ? `Bienvenido, ${userName}. Estructuremos tus cuentas hoy.`
            : "Bienvenido a Colibrí Finanzas. Estructuremos tus cuentas hoy."}
        </h2>
        <p className="text-xs text-muted leading-relaxed">
          Elige la forma más rápida para cargar tu punto de partida: hablar con Colibrí, subir una
          captura de tu banca en línea o agregar tu primera cuenta manualmente.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={onStartVoiceGuide}
          className="btn-primary min-h-11 !py-2.5 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Mic size={14} aria-hidden="true" />
          <span>Guiarme con Colibrí (2m)</span>
        </button>

        <button
          type="button"
          onClick={onOpenScanner}
          className="min-h-11 inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/45 bg-primary/12 px-3.5 py-2.5 text-xs font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition cursor-pointer"
        >
          <Camera size={14} aria-hidden="true" />
          <span>Subir captura bancaria</span>
        </button>

        <button
          type="button"
          onClick={onOpenNewAccount}
          className="btn-secondary min-h-11 !py-2.5 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Wallet size={14} aria-hidden="true" />
          <span>Agregar cuenta manual</span>
        </button>
      </div>
    </GlassCard>
  );
}
