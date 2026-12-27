"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  MessageCircle,
} from "lucide-react";
import { formatShortDateEs, getColibriSupportLinks } from "../navigation";
import type { SaasSessionPayload } from "../types";

type SyncState = "checking" | "confirmed" | "syncing_delayed" | "unauthenticated";

const MAX_POLL_ATTEMPTS = 5;
const POLL_INTERVAL_MS = 2000;

export function PaymentSuccessView() {
  const [syncState, setSyncState] = useState<SyncState>("checking");
  const [session, setSession] = useState<SaasSessionPayload | null>(null);

  const support = getColibriSupportLinks(
    "Hola, acabo de completar mi pago con tarjeta en Colibrí Finanzas y quiero confirmar la activación de mi cuenta."
  );

  useEffect(() => {
    let cancelled = false;

    const pollSession = async () => {
      for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
        if (cancelled) return;
        try {
          const res = await fetch("/api/saas/session", { cache: "no-store" });
          if (cancelled) return;

          if (res.status === 401 || res.status === 403) {
            setSyncState("unauthenticated");
            return;
          }

          if (res.ok) {
            const payload = (await res.json()) as SaasSessionPayload;
            if (cancelled) return;
            setSession(payload);
            if (
              payload.isOwner ||
              payload.access?.effectiveTier === "paid" ||
              payload.subscription?.auto_renew
            ) {
              setSyncState("confirmed");
              return;
            }
          }
        } catch {
          // Continue retrying briefly on transient network hiccup
        }

        if (attempt < MAX_POLL_ATTEMPTS - 1) {
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        }
      }

      if (!cancelled) {
        setSyncState("syncing_delayed");
      }
    };

    void pollSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const accessUntil = session?.access?.accessUntil
    ? formatShortDateEs(session.access.accessUntil)
    : null;

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink flex flex-col">
      <header className="border-b border-line bg-canvas/95">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <Link href="/finanzas" className="inline-flex items-center gap-2.5">
            <Image
              src="/icons/colibri-96.png"
              alt=""
              width={30}
              height={30}
              unoptimized
              className="h-7.5 w-7.5 shrink-0 rounded-lg border border-line object-cover"
            />
            <span className="text-sm font-semibold tracking-tight text-ink">
              Colibrí Finanzas
            </span>
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-lg rounded-2xl border border-line-strong bg-surface-raised p-6 sm:p-8 space-y-5 text-center">
          <div className="flex justify-center">
            {syncState === "checking" ? (
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface-soft text-primary-bright">
                <Loader2 size={26} className="animate-spin" aria-hidden="true" />
              </span>
            ) : syncState === "confirmed" || syncState === "unauthenticated" ? (
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-success-line bg-success-soft text-success">
                <CheckCircle2 size={28} aria-hidden="true" />
              </span>
            ) : (
              <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-warning-line bg-warning-soft text-warning">
                <Clock size={26} aria-hidden="true" />
              </span>
            )}
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-2xl sm:text-3xl tracking-[-0.02em] text-ink text-balance">
              {syncState === "checking"
                ? "Confirmando tu pago…"
                : syncState === "confirmed"
                  ? "¡Plan Fundador activado!"
                  : syncState === "unauthenticated"
                    ? "¡Pago recibido con éxito!"
                    : "Pago recibido · Activando tu acceso"}
            </h1>

            <p className="text-sm text-muted leading-relaxed">
              {syncState === "checking" &&
                "Recurrente nos está confirmando el cobro. En un par de segundos verás tu plan activo."}
              {syncState === "confirmed" &&
                (accessUntil
                  ? `Tu suscripción automática está activa y vigente hasta el ${accessUntil}, con cuota completa de voz, OCR bancario y Coach IA.`
                  : "Tu suscripción automática está activa con cuota completa de voz, OCR bancario y Coach IA.")}
              {syncState === "unauthenticated" &&
                "Gracias por suscribirte a Colibrí Finanzas. Entra ahora usando el mismo correo electrónico que ingresaste al pagar para ver tu plan activo automáticamente."}
              {syncState === "syncing_delayed" &&
                "Tu pago fue procesado y estamos terminando de sincronizar la confirmación bancaria. Ya puedes entrar a tu panel; en menos de un minuto verás reflejada la vigencia."}
            </p>
          </div>

          {syncState === "confirmed" && session?.subscription?.auto_renew && (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-success-line bg-success-soft px-3 py-1 text-xs font-medium text-success">
              <CreditCard size={13} aria-hidden="true" />
              <span>Renovación mensual automática activa</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <Link
              href="/finanzas"
              className="btn-primary w-full sm:w-auto min-h-11 px-6 text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <span>
                {syncState === "unauthenticated"
                  ? "Entrar a Colibrí Finanzas"
                  : "Ir a mis finanzas"}
              </span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>

            {(syncState === "syncing_delayed" || syncState === "unauthenticated") &&
              support.whatsappUrl && (
                <a
                  href={support.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary w-full sm:w-auto min-h-11 px-4 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <MessageCircle size={14} aria-hidden="true" />
                  <span>Soporte WhatsApp</span>
                </a>
              )}
          </div>

          <p className="text-[11px] text-subtle pt-1">
            ¿Usaste otro correo al pagar o tienes dudas?{" "}
            <Link href="/terminos" className="underline hover:text-ink">
              Ver términos y soporte
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
