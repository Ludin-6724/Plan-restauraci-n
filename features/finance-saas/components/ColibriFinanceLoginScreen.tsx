"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";
import { InstallFinanceAppButton } from "./InstallFinanceAppButton";
import { writeFinanceLandingTheme } from "@/lib/theme-boot";
import { useFinanceLandingTheme } from "@/components/theme/use-resolved-theme";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  TRIAL_DURATION_DAYS,
} from "../types";
import { getColibriSupportLinks } from "../navigation";
import { ColibriDemoVideoStage } from "./ColibriDemoVideoStage";

const CORE_OUTCOMES = [
  {
    title: "Dicta un gasto en 5 segundos",
    detail:
      "Habla o escribe «gasté Q85 en almuerzo» desde tu teléfono. Sin hojas de cálculo que se abandonan al cuarto día.",
  },
  {
    title: "Tarjetas en Q y US$ bajo control",
    detail:
      "Sube una captura bancaria y ve fecha de corte, pago contado y qué tarjeta te conviene usar hoy para no regalar intereses.",
  },
  {
    title: "Tu liquidez libre a 30 días",
    detail:
      "Cruza tu capital en banco, cuentas por cobrar, tarjetas y gastos fijos para saber cuánto dinero realmente puedes usar.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "¿Necesito dar contraseñas o conectar mi banca en línea?",
    a: "No. Nunca pedimos claves ni accesos bancarios. Registras dictando por voz, escribiendo o subiendo una captura de pantalla para que el OCR lea los montos.",
  },
  {
    q: "¿Funciona en Android y iPhone sin descargar nada de tiendas?",
    a: "Sí. Al entrar puedes instalar Colibrí Finanzas directo en tu pantalla de inicio en 2 toques y abrirla como una app normal.",
  },
  {
    q: "¿Cómo pago después de los 14 días si no quiero usar tarjeta?",
    a: "Pagas por transferencia bancaria local en Guatemala (BI, Banrural, BAC, etc.) con 0% de comisión. Subes tu boleta y tu acceso se activa al instante.",
  },
  {
    q: "¿Qué pasa con mis datos si decido no continuar?",
    a: "Tu historial y tus registros manuales siguen siendo tuyos y accesibles. Solo se pausan las funciones de voz con IA y escaneo OCR hasta que reactives.",
  },
] as const;

export function ColibriFinanceLoginScreen({
  errorHint,
}: {
  errorHint?: string | null;
}) {
  const activeLandingTheme = useFinanceLandingTheme();
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState(errorHint || "");
  const [isSuccess, setIsSuccess] = useState(false);
  const [busyMode, setBusyMode] = useState<"google" | "email" | null>(null);
  const [highlightEnroll, setHighlightEnroll] = useState(false);

  const enrollBoxRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const busy = busyMode !== null;
  const support = getColibriSupportLinks(
    "Hola, tengo una pregunta sobre Colibrí Finanzas."
  );

  const focusEnrollment = (focusEmail = false) => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    enrollBoxRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });
    setHighlightEnroll(true);
    window.setTimeout(() => setHighlightEnroll(false), 1200);
    if (focusEmail) {
      window.setTimeout(
        () => {
          emailInputRef.current?.focus({ preventScroll: true });
        },
        prefersReduced ? 0 : 220
      );
    }
  };

  const handleGoogle = async () => {
    setBusyMode("google");
    setMsg("");
    setIsSuccess(false);
    try {
      const { data, error } = await signInWithGoogle("/finanzas");
      if (error) setMsg(error.message);
      else if (data?.url) window.location.href = data.url;
    } catch (e) {
      setMsg(
        e instanceof Error
          ? e.message
          : "No se pudo conectar con Google. Intenta de nuevo."
      );
    } finally {
      setBusyMode(null);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusyMode("email");
    setMsg("");
    setIsSuccess(false);
    try {
      const { error } = await signInWithEmail(email.trim(), "/finanzas");
      if (error) {
        setMsg(error.message);
      } else {
        setIsSuccess(true);
        setMsg(
          "Revisa tu correo: te enviamos un enlace directo para entrar a Colibrí Finanzas."
        );
      }
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink relative z-10 selection:bg-primary/20 selection:text-ink">
      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:border focus:border-primary focus:bg-canvas focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Saltar al contenido principal
      </a>

      {/* Minimal Sticky Topbar (with iOS safe-top) */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-sm safe-top">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2.5 px-4 sm:px-6 py-2.5 sm:py-3">
          <a
            href="#inicio"
            className="inline-flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Image
              src="/icons/colibri-96.png"
              alt=""
              width={32}
              height={32}
              priority
              unoptimized
              className="h-8 w-8 shrink-0 rounded-lg border border-line object-cover"
            />
            <span className="text-sm font-semibold tracking-tight text-ink truncate">
              Colibrí Finanzas
            </span>
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="group"
              aria-label="Cambiar apariencia entre Papel y Grafito"
              className="inline-flex items-center rounded-full border border-line bg-surface-soft p-0.5"
            >
              <button
                type="button"
                aria-label="Tema Papel (claro)"
                aria-pressed={activeLandingTheme === "blanco"}
                onClick={() => writeFinanceLandingTheme("blanco")}
                className={`inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-0 items-center justify-center gap-1 rounded-full sm:px-2.5 text-[11px] font-medium transition cursor-pointer ${
                  activeLandingTheme === "blanco"
                    ? "bg-canvas text-ink border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Sun size={13} aria-hidden="true" />
                <span className="hidden sm:inline">Papel</span>
              </button>
              <button
                type="button"
                aria-label="Tema Grafito (oscuro)"
                aria-pressed={activeLandingTheme === "grafito"}
                onClick={() => writeFinanceLandingTheme("grafito")}
                className={`inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-0 items-center justify-center gap-1 rounded-full sm:px-2.5 text-[11px] font-medium transition cursor-pointer ${
                  activeLandingTheme === "grafito"
                    ? "bg-canvas text-ink border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Moon size={13} aria-hidden="true" />
                <span className="hidden sm:inline">Grafito</span>
              </button>
            </div>

            <InstallFinanceAppButton variant="topbar" />

            <button
              type="button"
              onClick={() => focusEnrollment(true)}
              className="hidden sm:inline-flex min-h-9 items-center rounded-lg px-2.5 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              Iniciar sesión
            </button>

            <button
              type="button"
              onClick={() => focusEnrollment(true)}
              className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Empezar</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* OPENING HERO: Enrollment Action (Left) + Demo Video Stage (Right) */}
        <section className="py-10 sm:py-14 lg:py-16 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left: Clear Promise + Working Enrollment Form Right Above the Fold */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3.5">
              <h1 className="font-serif text-[2.35rem] sm:text-[3rem] leading-[1.06] tracking-[-0.025em] text-ink text-balance">
                Deja de adivinar cuánto te queda{" "}
                <em className="italic text-primary-bright">libre</em> este mes.
              </h1>

              <p className="max-w-[46ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
                Dicta un gasto en 5 segundos o sube una captura de tu banco. Colibrí ordena tus
                tarjetas en Q y US$, tus deudas y tu liquidez real a 30 días.
              </p>
            </div>

            {/* Working Enrollment Form — No Scrolling Required */}
            <div
              id="inscripcion"
              ref={enrollBoxRef}
              className={`rounded-2xl border bg-surface-raised p-4 sm:p-5 space-y-3.5 transition ${
                highlightEnroll
                  ? "border-primary ring-2 ring-primary/35"
                  : "border-line-strong"
              }`}
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="btn-primary w-full min-h-12 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                <GoogleMark />
                <span>
                  {busyMode === "google"
                    ? "Conectando con Google…"
                    : `Empezar ${TRIAL_DURATION_DAYS} días gratis con Google`}
                </span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-subtle">
                <span className="h-px flex-1 bg-line" />
                <span>o inscríbete con tu correo</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              <form onSubmit={(e) => void handleEmail(e)} className="flex flex-col sm:flex-row gap-2">
                <label className="sr-only" htmlFor="colibri-enroll-email">
                  Correo electrónico
                </label>
                <div className="relative flex-1">
                  <Mail
                    size={15}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                  />
                  <input
                    id="colibri-enroll-email"
                    ref={emailInputRef}
                    type="email"
                    name="email"
                    autoComplete="email"
                    spellCheck={false}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    required
                    className="input-field min-h-11 w-full !pl-9 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || !email.trim()}
                  className="btn-secondary min-h-11 px-4 text-sm font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {busyMode === "email" ? "Enviando…" : "Enviar enlace"}
                </button>
              </form>

              {msg && (
                <p
                  role={isSuccess ? "status" : "alert"}
                  aria-live={isSuccess ? "polite" : "assertive"}
                  className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                    isSuccess
                      ? "border-success-line bg-success-soft text-success"
                      : "border-danger-line bg-danger-soft text-danger-text"
                  }`}
                >
                  {msg}
                </p>
              )}

              <div className="space-y-1 text-[11px] text-subtle leading-relaxed">
                <p>
                  Sin tarjeta al iniciar · Sin contraseñas bancarias · Luego{" "}
                  <span className="font-mono font-medium text-ink tabular-nums">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}/mes
                  </span>{" "}
                  si decides quedarte.
                </p>
                <p className="text-muted">
                  ¿Ya tienes cuenta? Entra directo con el mismo Google o correo electrónico.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Dedicated Video Showcase / Interactive Live Simulator */}
          <div className="lg:col-span-7">
            <ColibriDemoVideoStage onStartTrial={() => focusEnrollment(false)} />
          </div>
        </section>

        {/* SECTION 2: EDITORIAL LEDGER (WHAT COLIBRÍ SOLVES) */}
        <section className="border-t border-line py-12 sm:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2.5">
              <h2 className="font-serif text-2xl sm:text-3xl leading-tight tracking-[-0.02em] text-ink text-balance">
                Orden real en dos minutos al día.
              </h2>
              <p className="text-sm text-muted leading-relaxed">
                Pensado para el día a día en Guatemala: dos monedas, tarjetas con fechas distintas y
                cero tiempo para llenar tablas.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {CORE_OUTCOMES.map((item) => (
                <div
                  key={item.title}
                  className="grid grid-cols-1 gap-2 py-5 sm:grid-cols-12 sm:gap-6"
                >
                  <h3 className="sm:col-span-5 text-sm sm:text-[15px] font-semibold text-ink">
                    {item.title}
                  </h3>
                  <p className="sm:col-span-7 text-sm text-muted leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 3: TRANSPARENT FOUNDER OFFER + DIRECT ENROLL CTA */}
        <section className="border-t border-line py-12 sm:py-16">
          <div className="rounded-2xl border border-line bg-surface-soft p-6 sm:p-8 lg:p-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-2">
                <h2 className="font-serif text-2xl sm:text-3xl leading-tight tracking-[-0.02em] text-ink text-balance">
                  Prueba {TRIAL_DURATION_DAYS} días gratis. Después,{" "}
                  <span className="font-mono font-bold tabular-nums">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}
                  </span>{" "}
                  al mes.
                </h2>
                <p className="max-w-[54ch] text-sm text-muted leading-relaxed">
                  Un solo interés por pago tardío en tarjeta en Guatemala cuesta entre{" "}
                  <span className="font-mono text-ink tabular-nums">Q150</span> y{" "}
                  <span className="font-mono text-ink tabular-nums">Q350</span>. Con Plan Fundador
                  congelas tu tarifa y pagas por transferencia bancaria local sin recargos.
                </p>
              </div>

              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs text-ink pt-1">
                <li className="inline-flex items-center gap-2">
                  <Check size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>{PLAN_AI_LIMITS.paid.chat} registros por voz o chat al mes</span>
                </li>
                <li className="inline-flex items-center gap-2">
                  <Check size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>{PLAN_AI_LIMITS.paid.ocr} escaneos OCR de estados de cuenta</span>
                </li>
                <li className="inline-flex items-center gap-2">
                  <Smartphone size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>App instalable en Android y iPhone</span>
                </li>
                <li className="inline-flex items-center gap-2">
                  <ShieldCheck size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
                  <span>Espacio privado · Cancelas cuando quieras</span>
                </li>
              </ul>

              <p className="text-[11px] text-subtle leading-relaxed tabular-nums">
                Prueba gratis de {TRIAL_DURATION_DAYS} días incluye{" "}
                {PLAN_AI_LIMITS.trial.chat} chats IA, {PLAN_AI_LIMITS.trial.ocr} OCR y{" "}
                {PLAN_AI_LIMITS.trial.coach} análisis de Coach (registro manual ilimitado siempre).
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-2.5 lg:items-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="btn-primary w-full lg:w-auto min-h-12 px-6 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>
                  {busyMode === "google"
                    ? "Conectando…"
                    : "Inscribirme gratis ahora"}
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => focusEnrollment(true)}
                className="inline-flex min-h-10 items-center justify-center px-2 text-xs font-medium text-muted hover:text-ink transition cursor-pointer"
              >
                Prefiero inscribirme con correo electrónico
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 4: 4 CONCISE OBJECTIONS */}
        <section className="border-t border-line py-12 sm:py-14">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 className="font-serif text-2xl text-ink tracking-[-0.02em]">
                Preguntas frecuentes
              </h2>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-ink hover:text-primary-bright transition [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-subtle transition-transform duration-150 group-open:rotate-180"
                    />
                  </summary>
                  <p className="pb-4 pr-6 text-sm text-muted leading-relaxed">
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer with Privacy, Security & Support */}
      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-subtle">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium">
              <Lock size={12} aria-hidden="true" />
              <span>Colibrí Finanzas · Guatemala (Q y US$)</span>
            </span>
            <span>Datos cifrados y privados · Sin claves bancarias</span>
            <Link
              href="/terminos"
              className="inline-flex min-h-11 sm:min-h-9 items-center text-muted hover:text-ink underline"
            >
              Términos y privacidad
            </Link>
            {support.whatsappUrl && (
              <a
                href={support.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 sm:min-h-9 items-center text-muted hover:text-ink underline"
              >
                Soporte WhatsApp
              </a>
            )}
            {support.emailUrl && (
              <a
                href={support.emailUrl}
                className="inline-flex min-h-11 sm:min-h-9 items-center text-muted hover:text-ink underline"
              >
                Contacto
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => focusEnrollment(false)}
            className="inline-flex min-h-11 sm:min-h-9 items-center font-medium text-primary-bright hover:underline cursor-pointer"
          >
            Empezar {TRIAL_DURATION_DAYS} días gratis →
          </button>
        </div>
      </footer>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.7 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.17 3.2 7.22 3.2 3.2 7.22 3.2 12.5s4.02 9.3 8.97 9.3c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.14-1.93Z"
      />
    </svg>
  );
}
