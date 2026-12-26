"use client";

import { useRef, useState } from "react";
import {
  ArrowRight,
  Bird,
  Check,
  ChevronDown,
  Lock,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";
import { writeFinanceLandingTheme } from "@/lib/theme-boot";
import { useFinanceLandingTheme } from "@/components/theme/use-resolved-theme";
import { DEFAULT_FOUNDER_PRICE_GTQ } from "../types";
import { ColibriLiveSimulator } from "./ColibriLiveSimulator";

const BEFORE_AFTER_ROWS = [
  {
    topic: "Tarjetas en Q y US$",
    before:
      "Sumar dos monedas entre BI y BAC, confundir fecha de corte con pago y regalar intereses con el pago mínimo.",
    after:
      "Subes una captura bancaria y ves pago contado, corte y qué tarjeta te conviene usar hoy para tener más días sin interés.",
  },
  {
    topic: "Registro diario real",
    before:
      "Bajar una plantilla de Excel compleja que prometes llenar cada noche y terminas abandonando al cuarto día.",
    after:
      "Dictas «gasté Q85 en almuerzo» en 5 segundos por voz o chat y tu saldo se actualiza al instante.",
  },
  {
    topic: "Deudas vs. Por cobrar",
    before:
      "Ver efectivo en la cuenta sin saber cuánto ya está comprometido en pagos fijos y cuánto te deben tus clientes.",
    after:
      "Un solo indicador de liquidez libre a 30 días que cruza tu capital, cobros pendientes, tarjetas y gastos fijos.",
  },
] as const;

const ONBOARDING_STEPS = [
  {
    step: "01",
    title: "Entra en 10 segundos",
    body: "Usa Google o un enlace mágico a tu correo. No pedimos tarjeta ni contraseñas bancarias.",
  },
  {
    step: "02",
    title: "Arranque guiado de 2 minutos",
    body: "Colibrí te ayuda por voz o con una captura bancaria a dejar tus cuentas, tarjetas y fijos ordenados desde hoy.",
  },
  {
    step: "03",
    title: "Úsala como app en tu teléfono",
    body: "Instala la PWA directo desde Chrome o Safari y registra cualquier gasto o ingreso hablando en 5 segundos.",
  },
] as const;

const FAQ_ITEMS = [
  {
    q: "¿Necesito dar contraseñas o conectar directamente mi banca en línea?",
    a: "No. Jamás pedimos claves ni accesos bancarios. Tú decides qué registrar dictando por voz, escribiendo o subiendo una captura de pantalla para que el OCR extraiga los montos.",
  },
  {
    q: "¿Funciona en Android y iPhone sin tiendas de aplicaciones?",
    a: "Sí. Colibrí Finanzas es una Progressive Web App (PWA) ligera: al entrar puedes instalarla en tu pantalla de inicio en 2 toques y abrirla como una app normal.",
  },
  {
    q: "¿Cómo pago cuando terminen mis 14 días si no quiero usar tarjeta?",
    a: "Pagas por transferencia bancaria local en Guatemala (BI, Banrural, BAC, etc.) con 0% de recargo. Subes tu boleta, el OCR la verifica y te da acceso inmediato.",
  },
  {
    q: "¿Qué pasa con mis datos si pasan los 14 días y decido no pagar?",
    a: "Tu historial y tus registros manuales siguen siendo tuyos y accesibles. Solo se pausan el registro por voz con IA y el escaneo OCR hasta que decidas reactivar.",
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
  const [busy, setBusy] = useState(false);

  const accessSectionRef = useRef<HTMLElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const scrollToAccess = (focusEmail = false) => {
    accessSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
    if (focusEmail) {
      window.setTimeout(() => {
        emailInputRef.current?.focus({ preventScroll: true });
      }, 360);
    }
  };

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
        setMsg(
          "Te enviamos un enlace mágico a tu correo para entrar directo a Colibrí Finanzas."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink relative z-10">
      {/* Sticky Minimal Editorial Topbar */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 py-2.5">
          <a
            href="#inicio"
            className="inline-flex items-center gap-2 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface-soft text-primary-bright">
              <Bird size={16} aria-hidden="true" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-ink truncate">
              Colibrí Finanzas
            </span>
          </a>

          <div className="flex items-center gap-2 shrink-0">
            {/* Live Papel / Grafito Theme Switcher */}
            <div
              role="group"
              aria-label="Cambiar apariencia entre Papel y Grafito"
              className="inline-flex items-center rounded-xl border border-line bg-surface-soft p-0.5"
            >
              <button
                type="button"
                aria-pressed={activeLandingTheme === "blanco"}
                onClick={() => writeFinanceLandingTheme("blanco")}
                className={`inline-flex min-h-9 sm:min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                  activeLandingTheme === "blanco"
                    ? "bg-canvas text-ink shadow-xs border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Sun size={12} aria-hidden="true" />
                <span>Papel</span>
              </button>
              <button
                type="button"
                aria-pressed={activeLandingTheme === "grafito"}
                onClick={() => writeFinanceLandingTheme("grafito")}
                className={`inline-flex min-h-9 sm:min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                  activeLandingTheme === "grafito"
                    ? "bg-canvas text-ink shadow-xs border border-line"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Moon size={12} aria-hidden="true" />
                <span>Grafito</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => scrollToAccess(false)}
              className="hidden sm:inline-flex min-h-9 items-center rounded-xl border border-line bg-surface-raised px-3 text-xs font-semibold text-ink hover:border-primary/50 transition cursor-pointer"
            >
              Entrar
            </button>

            <button
              type="button"
              onClick={() => scrollToAccess(false)}
              className="btn-primary min-h-10 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <span>14 días gratis</span>
              <ArrowRight size={12} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        {/* HERO: Editorial Thesis (Left) + Live Interactive Simulator (Right) */}
        <section className="py-8 sm:py-12 lg:py-14 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5 space-y-5 lg:pt-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              Finanzas personales · Guatemala (Q y US$)
            </p>

            <h1 className="font-serif text-[2.2rem] sm:text-[2.75rem] leading-[1.08] tracking-tight text-ink text-balance">
              Deja de adivinar cuánto te queda{" "}
              <em className="italic text-primary-bright">libre</em> este mes.
            </h1>

            <p className="text-sm sm:text-[15px] text-muted leading-relaxed text-pretty">
              Dicta un gasto en 5 segundos o sube una captura de tu banca en línea. Colibrí
              ordena tus tarjetas bimoneda, separa tus deudas de lo que te deben y calcula tu
              liquidez real a 30 días sin hojas de cálculo.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => scrollToAccess(false)}
                className="btn-primary min-h-11 px-5 text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Empezar 14 días gratis</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>

              <a
                href="#plan"
                className="btn-secondary min-h-11 px-4 text-sm inline-flex items-center justify-center"
              >
                Ver plan fundador (Q{DEFAULT_FOUNDER_PRICE_GTQ}/mes)
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-[11px] text-subtle border-t border-line">
              <span className="inline-flex items-center gap-1.5">
                <Check size={12} className="text-primary-bright" aria-hidden="true" />
                Sin tarjeta al iniciar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock size={12} className="text-primary-bright" aria-hidden="true" />
                Sin claves bancarias
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Smartphone size={12} className="text-primary-bright" aria-hidden="true" />
                App PWA Android / iPhone
              </span>
            </div>
          </div>

          <div className="lg:col-span-7">
            <ColibriLiveSimulator onStartTrial={() => scrollToAccess(false)} />
          </div>
        </section>

        {/* SECTION 2: BEFORE VS AFTER (GUATEMALA REAL FRICTION) */}
        <section className="border-t border-line py-10 sm:py-14 space-y-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              Por qué abandonamos las finanzas en el día 4
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl tracking-tight text-ink text-balance">
              No necesitas otra tabla complicada. Necesitas claridad diaria en 2 minutos.
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {BEFORE_AFTER_ROWS.map((row) => (
              <article
                key={row.topic}
                className="rounded-2xl border border-line bg-surface-raised p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-ink">{row.topic}</h3>
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
                      Hoy sin sistema
                    </span>
                    <p className="text-xs text-muted leading-relaxed">{row.before}</p>
                  </div>
                </div>
                <div className="border-t border-line pt-3 space-y-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-primary-bright">
                    Con Colibrí Finanzas
                  </span>
                  <p className="text-xs text-ink leading-relaxed font-medium">{row.after}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* SECTION 3: 3 REAL STEPS (ACTUAL CHRONOLOGICAL SEQUENCE) */}
        <section className="border-t border-line py-10 sm:py-14 space-y-6">
          <div className="max-w-xl space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
              Arranque real
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl tracking-tight text-ink">
              En 2 minutos pasas del desorden a ver tu mapa completo.
            </h2>
          </div>

          <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {ONBOARDING_STEPS.map((item) => (
              <li
                key={item.step}
                className="rounded-2xl border border-line bg-surface-soft p-5 space-y-2.5"
              >
                <span className="inline-block font-mono text-xs font-bold text-primary-bright tabular-nums">
                  {item.step}
                </span>
                <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                <p className="text-xs text-muted leading-relaxed">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* SECTION 4: FOUNDER PRICING + DIRECT PRIVATE ACCESS */}
        <section
          id="plan"
          ref={accessSectionRef}
          className="border-t border-line py-10 sm:py-14 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start"
        >
          {/* Left: Transparent Founder Pricing & Honest Loss-Aversion Anchor */}
          <div className="lg:col-span-6 rounded-2xl border border-line bg-surface-soft p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-bright">
                Plan Fundador · Precio congelado
              </p>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-4xl font-bold tracking-tight text-ink tabular-nums">
                  Q{DEFAULT_FOUNDER_PRICE_GTQ}
                </span>
                <span className="text-sm text-muted">/ mes después de tus 14 días gratis</span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Un solo cargo por pago tardío o interés de pago mínimo en tarjeta en Guatemala
                (<strong className="font-mono text-ink tabular-nums">Q150 – Q350</strong>) cuesta
                entre 3 y 7 meses de Colibrí.
              </p>
            </div>

            <ul className="space-y-2.5 border-t border-line pt-4 text-xs text-ink">
              <li className="flex items-start gap-2.5">
                <Check size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>14 días de prueba sin tarjeta</strong> con 30 registros por voz/chat IA, 5
                  escaneos OCR bancarios y 4 diagnósticos de liquidez.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Plan Fundador completo:</strong> 150 chats/voz al mes, 20 escaneos OCR de
                  estados de cuenta y 10 análisis Coach.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Pago local por transferencia bancaria</strong> (0% comisión): subes tu
                  boleta y Colibrí te activa de inmediato.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check size={14} className="text-primary-bright shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  <strong>Sin candados:</strong> cancelas cuando quieras y tus cuentas e historial
                  manual siempre siguen disponibles.
                </span>
              </li>
            </ul>
          </div>

          {/* Right: Focused Sign-In / Trial Activation Card */}
          <div
            id="acceso"
            className="lg:col-span-6 rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 shadow-sm space-y-5"
          >
            <div className="space-y-1.5">
              <h2 className="font-serif text-2xl text-ink tracking-tight">
                Crea tu espacio privado ahora
              </h2>
              <p className="text-xs text-muted leading-relaxed">
                Al entrar, Colibrí te guía paso a paso para estructurar tus cuentas y tarjetas en 2
                minutos.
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
              <span>o entra con enlace a tu correo</span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={(e) => void handleEmail(e)} className="space-y-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted">Correo electrónico</span>
                <input
                  ref={emailInputRef}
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

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line pt-4 text-[11px] text-subtle">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
                Aislamiento privado por cuenta
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock size={13} className="text-muted shrink-0" aria-hidden="true" />
                Cero acceso a contraseñas bancarias
              </span>
            </div>
          </div>
        </section>

        {/* SECTION 5: 4 REAL OBJECTIONS FAQ */}
        <section className="border-t border-line py-10 sm:py-12 space-y-4">
          <h2 className="font-serif text-xl sm:text-2xl text-ink tracking-tight">
            Preguntas frecuentes
          </h2>
          <div className="divide-y divide-line rounded-2xl border border-line bg-surface-raised overflow-hidden">
            {FAQ_ITEMS.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-xs sm:text-sm font-semibold text-ink hover:bg-hover transition [&::-webkit-details-marker]:hidden">
                  <span>{item.q}</span>
                  <ChevronDown
                    size={15}
                    aria-hidden="true"
                    className="shrink-0 text-subtle transition-transform duration-150 group-open:rotate-180"
                  />
                </summary>
                <div className="px-4 sm:px-5 pb-4 text-xs text-muted leading-relaxed">
                  {item.a}
                </div>
              </details>
            ))}
          </div>
        </section>
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 text-[11px] text-subtle">
          <span>Colibrí Finanzas · Control real de tu dinero en Guatemala (Q y US$).</span>
          <button
            type="button"
            onClick={() => scrollToAccess(true)}
            className="font-semibold text-primary-bright hover:underline cursor-pointer"
          >
            Empezar 14 días gratis →
          </button>
        </div>
      </footer>
    </div>
  );
}
