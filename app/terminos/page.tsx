import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  TRIAL_DURATION_DAYS,
} from "@/features/finance-saas/types";
import { getColibriSupportLinks } from "@/features/finance-saas/navigation";

export const metadata: Metadata = {
  title: "Términos, Condiciones y Privacidad · Colibrí Finanzas",
  description:
    "Condiciones de uso, suscripción mensual, cancelación, reembolsos y política de privacidad de Colibrí Finanzas.",
};

export default function ColibriTermsPage() {
  const support = getColibriSupportLinks(
    "Hola, tengo una consulta sobre los términos o privacidad de Colibrí Finanzas."
  );

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <Link
            href="/finanzas"
            className="inline-flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Image
              src="/icons/colibri-96.png"
              alt=""
              width={30}
              height={30}
              unoptimized
              className="h-7.5 w-7.5 shrink-0 rounded-lg border border-line object-cover"
            />
            <span translate="no" className="text-sm font-semibold tracking-tight text-ink truncate">
              Colibrí Finanzas
            </span>
          </Link>

          <Link
            href="/finanzas"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 text-xs font-semibold text-ink hover:border-line-strong transition"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            <span>Ir a la app</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="space-y-3 border-b border-line pb-6">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-3 py-1 text-[11px] font-medium text-muted">
            <ShieldCheck size={12} className="text-primary-bright" aria-hidden="true" />
            <span>Documento vigente · Guatemala</span>
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl tracking-[-0.02em] text-ink text-balance">
            Términos de Servicio y Política de Privacidad
          </h1>
          <p className="text-sm text-muted leading-relaxed max-w-[60ch]">
            Estas condiciones regulan el uso de <strong>Colibrí Finanzas</strong>, las
            suscripciones mensuales por tarjeta automática o transferencia bancaria y el
            resguardo de tu información financiera personal.
          </p>
        </div>

        <article className="space-y-7 text-sm text-muted leading-relaxed">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              1. Descripción del servicio
            </h2>
            <p>
              Colibrí Finanzas es una aplicación de organización financiera personal diseñada
              para registrar gastos e ingresos, controlar cuentas líquidas, tarjetas de crédito
              en Quetzales (GTQ) y Dólares (USD), deudas, cuentas por cobrar, metas de ahorro y
              presupuestos mensuales.
            </p>
            <p>
              <strong>Nunca solicitamos contraseñas, pines ni accesos a tu banca en línea.</strong>{" "}
              Toda la información es registrada directamente por ti de forma manual, por voz,
              texto o mediante capturas de pantalla que tú eliges subir.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              2. Prueba gratuita, planes y métodos de pago
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Prueba gratuita de {TRIAL_DURATION_DAYS} días:</strong> al registrarte
                recibes {TRIAL_DURATION_DAYS} días sin costo y sin ingresar tarjeta, con cuota
                de prueba ({PLAN_AI_LIMITS.trial.chat} interacciones de voz/chat IA,{" "}
                {PLAN_AI_LIMITS.trial.ocr} escaneos OCR y {PLAN_AI_LIMITS.trial.coach}{" "}
                diagnósticos de Coach IA).
              </li>
              <li>
                <strong>Plan Fundador mensual:</strong> tarifa base de Q
                {DEFAULT_FOUNDER_PRICE_GTQ}/mes (o el monto vigente mostrado antes de confirmar
                tu pago), que amplía tu cuota mensual a {PLAN_AI_LIMITS.paid.chat} registros por
                voz/chat IA, {PLAN_AI_LIMITS.paid.ocr} escaneos OCR y{" "}
                {PLAN_AI_LIMITS.paid.coach} análisis de Coach IA.
              </li>
              <li>
                <strong>Pago con tarjeta automático (Recurrente):</strong> procesado de forma
                segura por Recurrente (Visa y Mastercard). Colibrí Finanzas nunca almacena el
                número completo ni el código CVV de tu tarjeta.
              </li>
              <li>
                <strong>Transferencia bancaria local:</strong> disponible con 0% de comisión
                subiendo tu boleta de transferencia dentro de la aplicación, con activación
                provisional de 48 horas mientras confirmamos el depósito.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              3. Renovación automática, cancelación y reembolsos
            </h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Sin contratos forzosos:</strong> puedes cancelar tu suscripción mensual
                en cualquier momento antes de la siguiente fecha de cobro, sin penalidades.
              </li>
              <li>
                <strong>Conservas tus días pagados y tus datos:</strong> al cancelar o finalizar
                un período, mantienes acceso completo hasta el último día ya pagado. Después de
                eso, tus cuentas, historial y el registro manual siguen siendo tuyos y
                accesibles; únicamente se pausan las funciones de voz IA y OCR hasta que
                decidas reactivar.
              </li>
              <li>
                <strong>Reembolsos:</strong> si ocurriera un cobro duplicado por error técnico o
                si solicitas la devolución de tu cargo más reciente dentro de los primeros{" "}
                <strong>7 días naturales</strong> desde el cobro, contáctanos para gestionar el
                reembolso correspondiente.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              4. Privacidad y confidencialidad de tus datos
            </h2>
            <p>
              Tus registros financieros se almacenan en bases de datos cifradas con aislamiento
              estricto por usuario (Row-Level Security). Ningún otro usuario tiene acceso a tus
              saldos, tarjetas, deudas ni movimientos.
            </p>
            <p>
              <strong>No vendemos, alquilamos ni compartimos tu información financiera</strong>{" "}
              con terceros con fines publicitarios ni crediticios. Las imágenes de estados de
              cuenta o tickets enviadas para lectura OCR se procesan únicamente para extraer tus
              montos solicitados; las boletas de pago de suscripción se resguardan en
              almacenamiento privado exclusivo para verificación contable.
            </p>
            <p>
              Puedes exportar tus movimientos en CSV o PDF cuando lo desees y solicitar la
              eliminación permanente de tu cuenta y datos escribiendo a nuestro canal de soporte.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-ink">
              5. Alcance informativo
            </h2>
            <p>
              Colibrí Finanzas y su asistente con IA brindan herramientas de cálculo,
              organización y proyección basadas en la información que ingresas. No constituyen
              asesoría financiera regulada, fiscal, contable ni legal. Tú mantienes siempre el
              control y la decisión final sobre cada pago, abono o movimiento.
            </p>
          </section>

          <section id="soporte" className="scroll-mt-20 rounded-2xl border border-line bg-surface-soft/55 p-4 space-y-2">
            <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Lock size={14} className="text-primary-bright" aria-hidden="true" />
              <span>6. Soporte y contacto</span>
            </h2>
            <p className="text-xs text-muted leading-relaxed">
              Si necesitas ayuda con tu suscripción, facturación, cancelación o privacidad de
              datos, contáctanos directamente:
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {support.whatsappUrl && (
                <a
                  href={support.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary min-h-10 px-4 text-xs font-semibold inline-flex items-center"
                >
                  Soporte por WhatsApp
                </a>
              )}
              {support.emailUrl && (
                <a
                  href={support.emailUrl}
                  className="btn-secondary min-h-10 px-4 text-xs font-semibold inline-flex items-center"
                >
                  Escribir por correo
                </a>
              )}
              {!support.hasAny && (
                <Link
                  href="/finanzas"
                  className="btn-secondary min-h-10 px-4 text-xs font-semibold inline-flex items-center"
                >
                  Abrir Colibrí Finanzas
                </Link>
              )}
            </div>
          </section>
        </article>
      </main>
    </div>
  );
}
