"use client";

import { Download, Lock, RotateCcw, ShieldCheck } from "lucide-react";
import { TRIAL_DURATION_DAYS } from "../../types";
import { COLIBRI_FOUNDER_PROMISE } from "../../utils/landing-content";

const SECURITY_PILLARS = [
  {
    icon: Lock,
    title: "Cero contraseñas bancarias",
    detail:
      "Jamás conectamos ni pedimos usuario o clave de tu banca en línea. Tú decides qué foto, boleta o gasto registrar.",
  },
  {
    icon: ShieldCheck,
    title: "Espacio privado por usuario (RLS)",
    detail:
      "Tus cuentas, tarjetas y deudas están aisladas a nivel de base de datos con seguridad por fila (Row-Level Security).",
  },
  {
    icon: Download,
    title: "Tus datos siempre exportables",
    detail:
      "Imprime tus informes o descarga tu historial cuando quieras. Si pausas tu suscripción, nunca pierdes acceso a tus registros.",
  },
  {
    icon: RotateCcw,
    title: `${TRIAL_DURATION_DAYS} días gratis + garantía de 7 días`,
    detail:
      "Pruebas sin tarjeta. Y si tras activar tu primer mes sientes que no es para ti en los primeros 7 días, te reembolsamos.",
  },
] as const;

export function SecurityBand() {
  return (
    <section
      id="privacidad"
      className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-8"
    >
      <div className="max-w-2xl space-y-2">
        <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
          Tu banco nunca nos da la llave. Tus finanzas son solo tuyas.
        </h2>
        <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty">
          Sabemos que hablar de dinero en Guatemala exige confianza real: sin
          accesos ocultos, sin letras pequeñas y con control total sobre tu
          información.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left 8 cols: 2x2 Architectural Hairline Pillars (zero nested cards) */}
        <div className="lg:col-span-8 rounded-2xl border border-line bg-surface-1 overflow-hidden grid grid-cols-1 sm:grid-cols-2">
          {SECURITY_PILLARS.map((pillar, idx) => {
            const Icon = pillar.icon;
            const topRow = idx < 2;
            const leftCol = idx % 2 === 0;
            return (
              <div
                key={pillar.title}
                className={`p-5 sm:p-6 space-y-2.5 border-b last:border-b-0 sm:border-b-0 border-line ${
                  topRow ? "sm:border-b" : ""
                } ${leftCol ? "sm:border-r" : ""}`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border colibri-iris-pill text-iris-emerald">
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <h3 className="text-sm sm:text-base font-semibold text-ink">
                    {pillar.title}
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-muted leading-relaxed">
                  {pillar.detail}
                </p>
              </div>
            );
          })}
        </div>

        {/* Right 4 cols: Verifiable Founder Promise */}
        <aside className="lg:col-span-4 rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 flex flex-col justify-between gap-4 relative overflow-hidden">
          <div
            aria-hidden="true"
            className="colibri-iris-bar absolute inset-x-0 top-0 h-1"
          />

          <div className="space-y-2.5 pt-1">
            <h3 className="text-base font-semibold tracking-[-0.015em] text-ink">
              {COLIBRI_FOUNDER_PROMISE.title}
            </h3>
            <p className="text-xs sm:text-sm text-muted leading-relaxed">
              {COLIBRI_FOUNDER_PROMISE.body}
            </p>
          </div>

          <p className="border-t border-line pt-3 text-xs font-medium text-iris-emerald">
            Sin contratos forzosos · Cancelas en 1 clic desde tu cuenta
          </p>
        </aside>
      </div>
    </section>
  );
}
