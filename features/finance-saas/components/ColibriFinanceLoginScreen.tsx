"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  Download,
  Loader2,
  Lock,
  Mail,
  Mic,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";
import { writeFinanceLandingTheme } from "@/lib/theme-boot";
import { useFinanceLandingTheme } from "@/components/theme/use-resolved-theme";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
} from "../types";
import { getColibriSupportLinks } from "../navigation";
import {
  COLIBRI_LANDING_FAQ_ITEMS,
  COLIBRI_LANDING_OUTCOMES,
  COLIBRI_TRUST_GUARANTEES,
  translateAuthErrorEs,
  type LandingOutcomeItem,
} from "../utils/landing-content";
import { ColibriDemoVideoStage } from "./ColibriDemoVideoStage";
import { useFinanceInstallGuidance } from "./InstallFinanceAppButton";
import { InstallFinanceAppModal } from "./InstallFinanceAppModal";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ColibriFinanceLoginScreen({
  errorHint,
}: {
  errorHint?: string | null;
}) {
  const activeLandingTheme = useFinanceLandingTheme();
  const installGuidance = useFinanceInstallGuidance();
  const [email, setEmail] = useState("");
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [msg, setMsg] = useState(errorHint ? translateAuthErrorEs(errorHint) : "");
  const [isSuccess, setIsSuccess] = useState(false);
  const [busyMode, setBusyMode] = useState<"google" | "email" | null>(null);
  const [highlightEnroll, setHighlightEnroll] = useState(false);
  const [heroFormVisible, setHeroFormVisible] = useState(true);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const enrollBoxRef = useRef<HTMLDivElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const focusTimerRef = useRef<number | null>(null);

  const busy = busyMode !== null;
  const support = getColibriSupportLinks(
    "Hola, tengo una pregunta sobre Colibrí Finanzas."
  );

  // Clean up any pending highlight/focus timers on unmount.
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  // Track whether the hero enrollment card is visible so mobile topbar avoids a redundant CTA above the fold.
  useEffect(() => {
    const el = enrollBoxRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setHeroFormVisible(entry.isIntersecting);
      },
      { threshold: 0.2 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Resend magic-link cooldown countdown.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  const focusEnrollment = (focusEmail = true) => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    enrollBoxRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });

    setHighlightEnroll(true);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightEnroll(false);
      highlightTimerRef.current = null;
    }, 1200);

    if (focusEmail) {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
      focusTimerRef.current = window.setTimeout(
        () => {
          emailInputRef.current?.focus({ preventScroll: true });
          focusTimerRef.current = null;
        },
        prefersReduced ? 0 : 220
      );
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusyMode("google");
    setMsg("");
    setIsSuccess(false);
    try {
      const { data, error } = await signInWithGoogle("/finanzas");
      if (error) {
        setMsg(translateAuthErrorEs(error.message));
      } else if (data?.url) {
        window.location.href = data.url;
      }
    } catch (e) {
      setMsg(translateAuthErrorEs(e instanceof Error ? e.message : null));
    } finally {
      setBusyMode(null);
    }
  };

  const sendMagicLink = async (rawTarget: string) => {
    const clean = rawTarget.trim().toLowerCase();
    if (!clean) {
      setIsSuccess(false);
      setMsg("Escribe tu correo electrónico para enviarte tu enlace de acceso.");
      emailInputRef.current?.focus();
      return;
    }
    if (!EMAIL_PATTERN.test(clean)) {
      setIsSuccess(false);
      setMsg("Ese correo no parece válido. Ejemplo: nombre@correo.com.");
      emailInputRef.current?.focus();
      return;
    }

    setBusyMode("email");
    setMsg("");
    setIsSuccess(false);
    try {
      const { error } = await signInWithEmail(clean, "/finanzas");
      if (error) {
        setMsg(translateAuthErrorEs(error.message));
      } else {
        setSentEmail(clean);
        setResendCooldown(60);
        setIsSuccess(true);
        setMsg(
          `Enviamos un enlace directo a ${clean}. Si no aparece en 1 minuto, revisa Spam o Promociones.`
        );
      }
    } catch (e) {
      setMsg(translateAuthErrorEs(e instanceof Error ? e.message : null));
    } finally {
      setBusyMode(null);
    }
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    void sendMagicLink(email);
  };

  const handleToggleMobileTheme = () => {
    writeFinanceLandingTheme(activeLandingTheme === "grafito" ? "blanco" : "grafito");
  };

  const handleInstallFromFaq = async () => {
    if (
      installGuidance.canPromptNative &&
      installGuidance.mode === "native_prompt"
    ) {
      const res = await installGuidance.triggerNativeInstallPrompt();
      if (res === "accepted" || res === "dismissed") return;
    }
    setInstallModalOpen(true);
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink relative z-10 selection:bg-brand-accent-soft selection:text-ink">
      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:border focus:border-brand-accent focus:bg-canvas focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Saltar al contenido principal
      </a>

      {/* Clean Sticky Topbar (untruncated brand on 390px + iOS safe-top) */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-sm safe-top">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 py-2.5 sm:py-3">
          <a
            href="#inicio"
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent"
          >
            <Image
              src="/icons/colibri-96.png"
              alt=""
              width={32}
              height={32}
              priority
              className="h-8 w-8 shrink-0 rounded-lg border border-line object-cover"
            />
            <span
              translate="no"
              className="text-sm font-semibold tracking-tight text-ink whitespace-nowrap"
            >
              Colibrí Finanzas
            </span>
          </a>

          <nav
            aria-label="Secciones de la página"
            className="hidden md:flex items-center gap-1 text-xs font-medium text-muted"
          >
            <a
              href="#como-funciona"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Cómo funciona
            </a>
            <a
              href="#precio"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Precio
            </a>
            <a
              href="#preguntas"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Preguntas
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {/* Single 44×44 theme button on mobile so brand name never truncates */}
            <button
              type="button"
              onClick={handleToggleMobileTheme}
              aria-label={
                activeLandingTheme === "grafito"
                  ? "Cambiar a tema Papel (claro)"
                  : "Cambiar a tema Grafito (oscuro)"
              }
              title={
                activeLandingTheme === "grafito" ? "Cambiar a Papel" : "Cambiar a Grafito"
              }
              className="sm:hidden inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface-soft text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer"
            >
              {activeLandingTheme === "grafito" ? (
                <Sun size={16} aria-hidden="true" />
              ) : (
                <Moon size={16} aria-hidden="true" />
              )}
            </button>

            {/* Desktop Papel / Grafito segmented switch */}
            <div
              role="group"
              aria-label="Cambiar apariencia entre Papel y Grafito"
              className="hidden sm:inline-flex items-center rounded-full border border-line bg-surface-soft p-0.5"
            >
              <button
                type="button"
                aria-label="Tema Papel (claro)"
                aria-pressed={activeLandingTheme === "blanco"}
                onClick={() => writeFinanceLandingTheme("blanco")}
                className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none cursor-pointer ${
                  activeLandingTheme === "blanco"
                    ? "bg-canvas text-ink border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Sun size={13} aria-hidden="true" />
                <span>Papel</span>
              </button>
              <button
                type="button"
                aria-label="Tema Grafito (oscuro)"
                aria-pressed={activeLandingTheme === "grafito"}
                onClick={() => writeFinanceLandingTheme("grafito")}
                className={`inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors motion-reduce:transition-none cursor-pointer ${
                  activeLandingTheme === "grafito"
                    ? "bg-canvas text-ink border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Moon size={13} aria-hidden="true" />
                <span>Grafito</span>
              </button>
            </div>

            {/* Primary header CTA: always visible on sm+, appears on mobile once hero form scrolls away */}
            <button
              type="button"
              onClick={() => focusEnrollment(true)}
              className={`btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs items-center gap-1.5 cursor-pointer ${
                heroFormVisible ? "!hidden sm:!inline-flex" : "inline-flex"
              }`}
            >
              <span>Empezar</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="scroll-mt-20 mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* OPENING HERO: Clear Promise + Enrollment (Left) + Live Interactive Simulator (Right) */}
        <section className="py-9 sm:py-14 lg:py-16 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left: Promise + Working Enrollment Card */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3.5">
              <h1 className="font-serif text-[2.25rem] sm:text-[3.05rem] leading-[1.06] tracking-[-0.025em] text-ink text-balance">
                Deja de adivinar cuánto te queda{" "}
                <span className="font-medium text-brand-accent">libre</span> este mes.
              </h1>

              <p className="max-w-[46ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
                Dicta un gasto en 5 segundos o sube una captura de tu banco.{" "}
                <span translate="no">Colibrí</span> ordena tus tarjetas en{" "}
                <span translate="no">Q</span> y <span translate="no">US$</span>, tus deudas y
                tu liquidez real a 30 días.
              </p>

              <a
                href="#simulador"
                className="lg:hidden inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-accent hover:underline"
              >
                <span>Probar simulador sin registrarte</span>
                <ArrowDown size={15} aria-hidden="true" />
              </a>
            </div>

            {/* Working Enrollment Form — No Scrolling Required */}
            <div
              id="inscripcion"
              ref={enrollBoxRef}
              className={`scroll-mt-20 rounded-2xl border bg-surface-raised p-4 sm:p-5 space-y-3.5 transition-[border-color,box-shadow] motion-reduce:transition-none ${
                highlightEnroll
                  ? "border-brand-accent ring-2 ring-brand-accent-line"
                  : "border-line-strong"
              }`}
            >
              <button
                type="button"
                disabled={busy}
                aria-busy={busyMode === "google"}
                onClick={() => void handleGoogle()}
                className="btn-primary w-full min-h-12 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                {busyMode === "google" ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                ) : (
                  <GoogleMark />
                )}
                <span>
                  {busyMode === "google"
                    ? "Conectando con Google…"
                    : `Empezar ${TRIAL_DURATION_DAYS} días gratis con Google`}
                </span>
              </button>

              <div className="flex items-center gap-3 text-xs text-subtle">
                <span className="h-px flex-1 bg-line" />
                <span>o entra con tu correo</span>
                <span className="h-px flex-1 bg-line" />
              </div>

              {sentEmail ? (
                <div className="rounded-xl border border-brand-accent-line bg-brand-accent-soft p-3.5 space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-ink">
                      Enlace enviado a <span className="font-mono">{sentEmail}</span>
                    </p>
                    <p className="text-xs text-muted leading-relaxed text-pretty">
                      Abre tu correo y toca el enlace para entrar. Si no aparece en un minuto,
                      revisa Spam o Promociones.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || resendCooldown > 0}
                      onClick={() => void sendMagicLink(sentEmail)}
                      className="btn-secondary min-h-11 sm:min-h-9 px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        size={13}
                        className={busyMode === "email" ? "animate-spin" : ""}
                        aria-hidden="true"
                      />
                      <span>
                        {resendCooldown > 0
                          ? `Reenviar en ${resendCooldown}s`
                          : "Reenviar enlace"}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setSentEmail(null);
                        setResendCooldown(0);
                        setMsg("");
                        setIsSuccess(false);
                      }}
                      className="inline-flex min-h-11 sm:min-h-9 items-center px-2 text-xs font-medium text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer"
                    >
                      Usar otro correo
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  noValidate
                  onSubmit={handleEmailSubmit}
                  className="flex flex-col sm:flex-row gap-2"
                >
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
                      inputMode="email"
                      autoComplete="email"
                      spellCheck={false}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (msg && !isSuccess) setMsg("");
                      }}
                      aria-invalid={Boolean(msg && !isSuccess)}
                      aria-describedby={msg ? "colibri-enroll-feedback" : undefined}
                      placeholder="tu@correo.com…"
                      className="input-field min-h-11 w-full !pl-9 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    aria-busy={busyMode === "email"}
                    className="btn-secondary min-h-11 px-4 text-sm font-semibold shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {busyMode === "email" && (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    )}
                    <span>{busyMode === "email" ? "Enviando…" : "Enviar enlace"}</span>
                  </button>
                </form>
              )}

              {msg && !sentEmail && (
                <p
                  id="colibri-enroll-feedback"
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

              <div className="space-y-1.5 text-xs text-subtle leading-relaxed">
                <p className="text-pretty">
                  Sin tarjeta al iniciar · Sin contraseñas bancarias · Luego{" "}
                  <span translate="no" className="font-mono font-medium text-ink tabular-nums">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}/mes
                  </span>{" "}
                  por tarjeta o transferencia 0%.
                </p>
                <p className="text-muted text-pretty">
                  ¿Ya tienes cuenta? Entra directo con el mismo Google o correo electrónico.{" "}
                  <Link
                    href="/terminos"
                    className="underline hover:text-ink transition-colors motion-reduce:transition-none"
                  >
                    Términos y privacidad
                  </Link>
                  .
                </p>
              </div>
            </div>
          </div>

          {/* Right: Dedicated Video Showcase / Interactive Live Simulator */}
          <div id="simulador" className="scroll-mt-20 lg:col-span-7">
            <ColibriDemoVideoStage onStartTrial={() => focusEnrollment(true)} />
          </div>
        </section>

        {/* SECTION 2: HOW IT WORKS — REAL PRODUCT WORKFLOW VIGNETTES + TRUST STRIP */}
        <section id="como-funciona" className="scroll-mt-20 border-t border-line py-12 sm:py-16 space-y-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2.5">
              <h2 className="font-serif text-2xl sm:text-3xl leading-tight tracking-[-0.02em] text-ink text-balance">
                Orden real en dos minutos al día.
              </h2>
              <p className="text-sm text-muted leading-relaxed text-pretty">
                Pensado para el día a día en Guatemala: dos monedas, tarjetas con fechas
                distintas y cero tiempo para llenar tablas.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {COLIBRI_LANDING_OUTCOMES.map((item) => (
                <div
                  key={item.id}
                  className="grid grid-cols-1 gap-4 py-6 sm:grid-cols-12 sm:gap-6 sm:items-center"
                >
                  <div className="sm:col-span-6 space-y-1.5">
                    <h3 className="text-[15px] font-semibold text-ink">{item.title}</h3>
                    <p className="text-sm text-muted leading-relaxed text-pretty">
                      {item.detail}
                    </p>
                  </div>
                  <div className="sm:col-span-6">
                    <OutcomeProductVignette kind={item.id} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Compact Trust & Privacy Strip (grounded in /terminos) */}
          <ul
            aria-label="Garantías de privacidad y control"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 border-t border-line pt-6 text-xs text-muted"
          >
            {COLIBRI_TRUST_GUARANTEES.map((item) => (
              <li key={item} className="inline-flex items-center gap-2">
                <ShieldCheck
                  size={14}
                  className="text-brand-accent shrink-0"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* SECTION 3: TRANSPARENT FOUNDER OFFER (RECURRENTE CARD + LOCAL TRANSFER 0%) */}
        <section id="precio" className="scroll-mt-20 border-t border-line py-12 sm:py-16">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="space-y-2.5">
                <h2 className="font-serif text-2xl sm:text-3xl leading-tight tracking-[-0.02em] text-ink text-balance">
                  Prueba {TRIAL_DURATION_DAYS} días gratis. Después,{" "}
                  <span translate="no" className="font-mono font-bold text-brand-accent tabular-nums">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}
                  </span>{" "}
                  al mes.
                </h2>
                <p className="max-w-[56ch] text-sm text-muted leading-relaxed text-pretty">
                  Un solo interés por pago tardío en tarjeta en Guatemala cuesta entre{" "}
                  <span translate="no" className="font-mono text-ink tabular-nums">
                    Q150
                  </span>{" "}
                  y{" "}
                  <span translate="no" className="font-mono text-ink tabular-nums">
                    Q350
                  </span>
                  . Después de tu prueba, pagas como prefieras: automático con tarjeta Visa o
                  Mastercard vía <strong className="font-medium text-ink">Recurrente</strong>, o
                  por transferencia bancaria local con 0% de comisión.
                </p>
              </div>

              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs sm:text-[13px] text-ink pt-1">
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{PLAN_AI_LIMITS.paid.chat} registros por voz o chat IA al mes</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {PLAN_AI_LIMITS.paid.ocr} lecturas OCR de capturas bancarias
                  </span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {PLAN_AI_LIMITS.paid.coach} diagnósticos de Coach IA (fugas y plan de deudas)
                  </span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Tarjetas bimoneda Q / US$ y liquidez real a 30 días</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Smartphone size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>App instalable en Android y iPhone (sin tiendas)</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <ShieldCheck size={15} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Espacio privado cifrado · Cancelas cuando quieras</span>
                </li>
              </ul>

              <p className="text-xs text-subtle leading-relaxed tabular-nums text-pretty">
                Tu prueba gratis de {TRIAL_DURATION_DAYS} días no pide tarjeta e incluye{" "}
                {PLAN_AI_LIMITS.trial.chat} chats IA, {PLAN_AI_LIMITS.trial.ocr} lecturas OCR y{" "}
                {PLAN_AI_LIMITS.trial.coach} diagnósticos de Coach IA (registro manual ilimitado
                siempre).
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 space-y-4">
                <div className="flex items-baseline justify-between gap-2 border-b border-line pb-3">
                  <div>
                    <p className="text-xs font-semibold text-brand-accent">Plan Fundador</p>
                    <p className="text-xs text-muted">Sin contratos · Cancelas en 1 clic</p>
                  </div>
                  <p className="font-mono text-2xl font-bold text-ink tabular-nums" translate="no">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}
                    <span className="text-xs font-sans font-normal text-muted">/mes</span>
                  </p>
                </div>

                <div className="space-y-2 text-xs text-muted">
                  <div className="flex items-start gap-2">
                    <CreditCard size={14} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-ink font-medium">Tarjeta automática</strong>{" "}
                      (Visa/Mastercard vía Recurrente)
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Building2 size={14} className="text-brand-accent shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-ink font-medium">Transferencia local 0%</strong>{" "}
                      (BI, BAC, Banrural · pase inmediato de {PROVISIONAL_PASS_HOURS}h al subir boleta)
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={busyMode === "google"}
                    onClick={() => void handleGoogle()}
                    className="btn-primary w-full min-h-12 px-5 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {busyMode === "google" ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <GoogleMark />
                    )}
                    <span>
                      {busyMode === "google"
                        ? "Conectando con Google…"
                        : "Empezar gratis con Google"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => focusEnrollment(true)}
                    className="w-full inline-flex min-h-11 items-center justify-center rounded-lg px-2 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer"
                  >
                    Prefiero empezar con mi correo electrónico
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: 4 CONCISE OBJECTIONS */}
        <section id="preguntas" className="scroll-mt-20 border-t border-line py-12 sm:py-14">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="font-serif text-2xl text-ink tracking-[-0.02em]">
                Preguntas frecuentes
              </h2>
              <p className="text-sm text-muted leading-relaxed text-pretty">
                Respuestas directas sobre privacidad, instalación y pagos en Guatemala.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {COLIBRI_LANDING_FAQ_ITEMS.map((item) => (
                <details key={item.id} className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-ink hover:text-brand-accent transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
                    <span>{item.q}</span>
                    <ChevronDown
                      size={16}
                      aria-hidden="true"
                      className="shrink-0 text-subtle transition-transform duration-150 motion-reduce:transition-none group-open:rotate-180"
                    />
                  </summary>
                  <div className="pb-4 pr-6 space-y-3">
                    <p className="text-sm text-muted leading-relaxed text-pretty">
                      {item.a}
                    </p>
                    {item.id === "installable-pwa" && !installGuidance.isStandalone && (
                      <button
                        type="button"
                        onClick={() => void handleInstallFromFaq()}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-lg border border-brand-accent-line bg-brand-accent-soft px-3 text-xs font-semibold text-brand-accent hover:brightness-105 transition-colors motion-reduce:transition-none cursor-pointer"
                      >
                        <Download size={13} aria-hidden="true" />
                        <span>
                          {installGuidance.mode === "native_prompt"
                            ? "Instalar Colibrí Finanzas ahora"
                            : "Ver pasos para instalar en este dispositivo"}
                        </span>
                      </button>
                    )}
                  </div>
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
              <Lock size={12} className="text-brand-accent" aria-hidden="true" />
              <span>
                <span translate="no">Colibrí Finanzas</span> · Guatemala (
                <span translate="no">Q</span> y <span translate="no">US$</span>)
              </span>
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
            {!support.hasAny && (
              <Link
                href="/terminos#soporte"
                className="inline-flex min-h-11 sm:min-h-9 items-center text-muted hover:text-ink underline"
              >
                Soporte y contacto
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => focusEnrollment(true)}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 font-medium text-brand-accent hover:underline cursor-pointer"
          >
            <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      </footer>

      {installModalOpen && (
        <InstallFinanceAppModal
          mode={installGuidance.mode}
          canPromptNative={installGuidance.canPromptNative}
          onTriggerNative={async () => {
            const res = await installGuidance.triggerNativeInstallPrompt();
            if (res === "accepted") setInstallModalOpen(false);
          }}
          onClose={() => setInstallModalOpen(false)}
        />
      )}
    </div>
  );
}

/** Concrete single-surface product vignettes illustrating the real app outputs (no nested card stacks). */
function OutcomeProductVignette({ kind }: { kind: LandingOutcomeItem["id"] }) {
  if (kind === "voice") {
    return (
      <div className="rounded-xl border border-line bg-surface-raised px-3.5 py-3 space-y-2">
        <div className="flex items-center gap-2 text-xs text-muted">
          <Mic size={13} className="text-brand-accent shrink-0" aria-hidden="true" />
          <span className="truncate">«Gasté Q85 en almuerzo con BAC»</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-xs">
          <span className="text-ink font-medium truncate">
            Almuerzo · <span className="text-muted font-normal">BAC Clásica</span>
          </span>
          <span className="font-mono font-semibold text-ink tabular-nums shrink-0" translate="no">
            −Q85.00
          </span>
        </div>
      </div>
    );
  }

  if (kind === "cards") {
    return (
      <div className="rounded-xl border border-line bg-surface-raised px-3.5 py-3 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-ink">BI Clásica Bimoneda</span>
          <span className="font-mono text-brand-accent font-semibold tabular-nums">
            Corte día 25
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-line pt-2 text-muted">
          <span className="font-mono tabular-nums" translate="no">
            Q4,280 + US$185
          </span>
          <span className="text-success font-medium">38d sin interés</span>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface-raised px-3.5 py-3 space-y-1.5 text-xs">
      <div className="flex items-center justify-between gap-2 text-muted">
        <span>Banco + Por cobrar − Tarjetas − Fijos</span>
        <span className="text-brand-accent font-medium">30d</span>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-line pt-2">
        <span className="font-medium text-ink">Liquidez libre real</span>
        <span className="font-mono font-bold text-success tabular-nums" translate="no">
          Q3,550.00
        </span>
      </div>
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
