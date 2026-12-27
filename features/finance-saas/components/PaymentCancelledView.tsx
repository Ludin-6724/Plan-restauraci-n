"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CreditCard,
  Landmark,
  Loader2,
  ShieldCheck,
} from "lucide-react";

export function PaymentCancelledView() {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRetryCard = async () => {
    setRetrying(true);
    setError(null);
    try {
      const res = await fetch("/api/saas/checkout/recurrente", {
        method: "POST",
      });
      if (res.status === 401) {
        router.push("/finanzas");
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        checkoutUrl?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.checkoutUrl) {
        throw new Error(
          body?.error || "No se pudo reabrir el pago con tarjeta en este momento."
        );
      }
      window.location.href = body.checkoutUrl;
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error reintentando pago con tarjeta."
      );
      setRetrying(false);
    }
  };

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
            <span className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface-soft text-muted">
              <ShieldCheck size={26} aria-hidden="true" />
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-2xl sm:text-3xl tracking-[-0.02em] text-ink text-balance">
              No se realizó ningún cobro
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              Saliste de la página de pago antes de completar la transacción. Tus cuentas y
              registros siguen intactos; puedes reintentar con tarjeta o activar por
              transferencia bancaria local sin comisión.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-danger-line bg-danger-soft px-3.5 py-2.5 text-xs text-danger-text"
            >
              {error}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetryCard()}
              className="btn-primary w-full min-h-11 px-5 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {retrying ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <CreditCard size={15} aria-hidden="true" />
              )}
              <span>
                {retrying ? "Abriendo checkout seguro…" : "Reintentar con tarjeta"}
              </span>
            </button>

            <Link
              href="/finanzas?openPayment=transfer"
              className="btn-secondary w-full min-h-11 px-5 text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              <Landmark size={14} aria-hidden="true" />
              <span>Pagar por transferencia local (0% comisión)</span>
            </Link>

            <Link
              href="/finanzas"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition"
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>Volver a Colibrí Finanzas</span>
            </Link>
          </div>

          <p className="text-[11px] text-subtle">
            Consulta nuestras condiciones en{" "}
            <Link href="/terminos" className="underline hover:text-ink">
              Términos y Privacidad
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
