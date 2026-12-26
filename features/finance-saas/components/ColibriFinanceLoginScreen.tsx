"use client";

import { useState } from "react";
import {
  Bird,
  Briefcase,
  Camera,
  Check,
  CreditCard,
  Lock,
  Mic,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";

const HIGHLIGHTS = [
  {
    icon: CreditCard,
    title: "Tarjetas bimoneda Q y US$",
    body: "Controla fecha de corte, pago contado, mínimo y sangrado de intereses en bancos de Guatemala.",
  },
  {
    icon: Camera,
    title: "OCR bancario instantáneo",
    body: "Sube una captura de BI, Banrural o BAC y actualiza tus saldos en segundos sin digitar tablas.",
  },
  {
    icon: Mic,
    title: "Registro por voz con Colibrí IA",
    body: "Dicta «gasté Q85 en almuerzo» o «me entraron Q3,500» y tu balance se actualiza al instante.",
  },
  {
    icon: Briefcase,
    title: "Deudas y cuentas por cobrar",
    body: "Separa lo que debes de lo que te deben y proyecta tu liquidez real para los próximos 30 días.",
  },
];

export function ColibriFinanceLoginScreen({
  errorHint,
}: {
  errorHint?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(errorHint || "");
  const [isSuccess, setIsSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleGoogle = async () => {
    setBusy(true);
    setMsg("");
    setIsSuccess(false);
    try {
      const { data, error } = await signInWithGoogle("/finanzas");
      if (error) setMsg(error.message);
      else if (data?.url) window.location.href = data.url;
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "No se pudo conectar con Google.");
    } finally {
      setBusy(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setMsg("");
    setIsSuccess(false);
    try {
      const { error } = await signInWithEmail(email, "/finanzas");
      if (error) {
        setMsg(error.message);
      } else {
        setIsSuccess(true);
        setMsg("Te enviamos un enlace mágico a tu correo para entrar directo a Colibrí Finanzas.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink relative z-10 flex flex-col justify-center px-4 py-8 sm:px-6 lg:px-10">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
        {/* Value proposition */}
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/12 px-3 py-1 text-xs font-semibold text-primary-bright">
            <Bird size={14} aria-hidden="true" />
            <span>Colibrí Finanzas · Hecho para Guatemala</span>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink text-balance leading-tight">
              Toma el control real de tu dinero en 2 minutos al día.
            </h1>
            <p className="text-sm sm:text-base text-muted leading-relaxed max-w-xl text-pretty">
              Un asistente financiero privado que lee tus capturas bancarias, escucha tus gastos por
              voz y te muestra exactamente qué pagar primero para salir de deudas sin hojas de cálculo.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-line bg-surface-raised/85 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-ink font-semibold text-sm">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/14 text-primary-bright shrink-0">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                    <span>{item.title}</span>
                  </div>
                  <p className="text-xs text-muted leading-relaxed">{item.body}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Clean sign-in card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-line bg-surface-raised p-5 sm:p-6 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success">
                <Sparkles size={12} aria-hidden="true" />
                <span>14 días gratis · Acceso fundador Q49/mes</span>
              </div>
              <h2 className="text-xl font-semibold text-ink">
                Empieza hoy con tu espacio privado
              </h2>
              <p className="text-xs text-muted leading-relaxed">
                Al entrar, Colibrí te guía paso a paso para configurar tus cuentas y tarjetas en 2 minutos.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogle()}
              className="btn-primary w-full min-h-11 text-sm cursor-pointer disabled:opacity-60"
            >
              {busy ? "Conectando…" : "Continuar con Google"}
            </button>

            <div className="flex items-center gap-3 text-[11px] text-subtle">
              <span className="h-px flex-1 bg-line" />
              <span>o entra con enlace al correo</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={(e) => void handleEmail(e)} className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Correo electrónico</span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@correo.com…"
                  required
                  className="input-field min-h-11 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={busy || !email.trim()}
                className="btn-secondary w-full min-h-11 text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {busy ? "Enviando enlace…" : "Recibir enlace de acceso"}
              </button>
            </form>

            {msg && (
              <p
                role="status"
                aria-live="polite"
                className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                  isSuccess
                    ? "border-success-line bg-success-soft text-success"
                    : "border-danger-line bg-danger-soft text-danger-text"
                }`}
              >
                {msg}
              </p>
            )}

            <ul className="space-y-1.5 border-t border-line pt-4 text-[11px] text-subtle">
              <li className="flex items-center gap-2">
                <Check size={13} className="text-success shrink-0" aria-hidden="true" />
                <span>Sin pedirte tarjeta de crédito para iniciar tus 14 días gratis.</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
                <span>Instálala como app (PWA) en Android o iPhone desde el navegador.</span>
              </li>
              <li className="flex items-center gap-2">
                <Lock size={13} className="text-muted shrink-0" aria-hidden="true" />
                <span>Tus datos son estrictamente privados con aislamiento por cuenta.</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
