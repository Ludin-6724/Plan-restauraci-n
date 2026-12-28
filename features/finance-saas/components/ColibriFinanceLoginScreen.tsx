"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  CreditCard,
  Download,
  Loader2,
  Lock,
  Mic,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { signInWithGoogle } from "@/lib/supabase/auth";
import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PLAN_AI_LIMITS,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
} from "../types";
import { getColibriSupportLinks } from "../navigation";
import {
  COLIBRI_COMPARISON_ROWS,
  COLIBRI_LANDING_FAQ_ITEMS,
  COLIBRI_TRUST_GUARANTEES,
  translateAuthErrorEs,
} from "../utils/landing-content";
import {
  ColibriAuthModal,
  GoogleMark,
  type ColibriAuthMode,
} from "./ColibriAuthModal";
import { ColibriDemoVideoStage } from "./ColibriDemoVideoStage";
import { useFinanceInstallGuidance } from "./InstallFinanceAppButton";
import { InstallFinanceAppModal } from "./InstallFinanceAppModal";

export function ColibriFinanceLoginScreen({
  errorHint,
}: {
  errorHint?: string | null;
}) {
  const installGuidance = useFinanceInstallGuidance();
  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    mode: ColibriAuthMode;
    focusEmail: boolean;
    errorHint: string | null;
  }>(() => ({
    open: Boolean(errorHint),
    mode: errorHint ? "login" : "signup",
    focusEmail: false,
    errorHint: errorHint ?? null,
  }));
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [pricingGoogleBusy, setPricingGoogleBusy] = useState(false);

  const support = getColibriSupportLinks(
    "Hola, tengo una pregunta sobre Colibrí Finanzas."
  );

  const openAuthModal = (mode: ColibriAuthMode, focusEmail = false) => {
    setAuthModalState({
      open: true,
      mode,
      focusEmail,
      errorHint: null,
    });
  };

  const handleDirectGoogleStart = async () => {
    if (pricingGoogleBusy) return;
    setPricingGoogleBusy(true);
    try {
      const { data, error } = await signInWithGoogle("/finanzas");
      if (error) {
        setAuthModalState({
          open: true,
          mode: "signup",
          focusEmail: false,
          errorHint: translateAuthErrorEs(error.message),
        });
      } else if (data?.url) {
        window.location.href = data.url;
      }
    } catch (e) {
      setAuthModalState({
        open: true,
        mode: "signup",
        focusEmail: false,
        errorHint: translateAuthErrorEs(e instanceof Error ? e.message : null),
      });
    } finally {
      setPricingGoogleBusy(false);
    }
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
    <div className="min-h-[100dvh] bg-canvas text-ink relative z-10 overflow-x-clip">
      {/* Subtle architectural platinum top spotlight (100% pure Grafito token) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
        style={{
          background:
            "radial-gradient(ellipse 75% 55% at 50% 0%, var(--acc-08), transparent 72%)",
        }}
      />

      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:border focus:border-line-strong focus:bg-surface-raised focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Saltar al contenido principal
      </a>

      {/* Razor-Clean Pure Grafito Sticky Topbar */}
      <header className="sticky top-0 z-40 border-b border-line bg-canvas/92 backdrop-blur-md safe-top">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2.5 px-4 sm:px-6 h-14">
          <a
            href="#inicio"
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Image
              src="/icons/colibri-96.png"
              alt=""
              width={30}
              height={30}
              priority
              className="h-7.5 w-7.5 shrink-0 rounded-lg border border-line object-cover"
            />
            <span
              translate="no"
              className="text-sm font-semibold tracking-tight text-ink whitespace-nowrap"
            >
              Colibrí Finanzas
            </span>
          </a>

          <nav
            aria-label="Secciones principales"
            className="hidden md:flex items-center gap-1 text-xs font-medium text-muted"
          >
            <a
              href="#como-funciona"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Cómo funciona
            </a>
            <a
              href="#comparativa"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Comparativa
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

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg px-2.5 sm:px-3 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => openAuthModal("signup")}
              className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Probar gratis</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="scroll-mt-20 mx-auto w-full max-w-6xl px-4 sm:px-6 relative">
        {/* SECTION 1: FOCUSED ARCHITECTURAL HERO + 12-COL INTERACTIVE WORKSPACE COCKPIT */}
        <section className="pt-9 sm:pt-14 pb-12 sm:pb-16 space-y-8 sm:space-y-11">
          <div className="max-w-3xl sm:mx-auto sm:text-center space-y-4">
            <h1 className="text-[2.15rem] sm:text-[3.2rem] lg:text-[3.55rem] font-semibold leading-[1.06] tracking-[-0.035em] text-ink text-balance">
              Deja de adivinar cuánto te queda libre este mes.
            </h1>

            <p className="max-w-[54ch] sm:mx-auto text-sm sm:text-base lg:text-[17px] text-muted leading-relaxed text-pretty">
              Dicta un gasto en 5 segundos o sube una captura de tu banco.{" "}
              <span translate="no" className="text-ink font-medium">
                Colibrí
              </span>{" "}
              ordena tus tarjetas en <span translate="no">Q</span> y{" "}
              <span translate="no">US$</span>, tus cuentas por cobrar y tu liquidez
              real a 30 días.
            </p>

            <div className="flex flex-wrap sm:justify-center items-center gap-2 pt-1.5">
              <button
                type="button"
                onClick={() => openAuthModal("signup")}
                className="btn-primary min-h-12 !px-4.5 sm:!px-6 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => openAuthModal("login")}
                className="btn-secondary min-h-12 !px-4 sm:!px-5 text-sm font-medium inline-flex items-center justify-center cursor-pointer"
              >
                Ya tengo cuenta
              </button>
            </div>

            <p className="text-xs text-subtle text-pretty">
              Sin tarjeta al iniciar · Sin contraseñas bancarias · Hecho para Guatemala (
              <span translate="no">Q</span> y <span translate="no">US$</span>)
            </p>
          </div>

          {/* 12-Column Live Interactive Colibrí Workspace Cockpit */}
          <div id="simulador" className="scroll-mt-20">
            <ColibriDemoVideoStage onStartTrial={() => openAuthModal("signup")} />
          </div>
        </section>

        {/* SECTION 2: ASYMMETRIC ARCHITECTURAL BENTO GRID (ZERO NESTED CARDS) */}
        <section
          id="como-funciona"
          className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
              Orden financiero real en dos minutos al día.
            </h2>
            <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty">
              Diseñado para cómo se mueve el dinero en Guatemala: dos monedas,
              tarjetas con cortes distintos y cero tiempo para llenar tablas.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0">
            {/* Bento Panel 1 (7 cols): 5-second Voice/Text Capture */}
            <div className="lg:col-span-7 lg:border-r lg:border-b border-line p-6 sm:p-7 flex flex-col justify-between gap-6">
              <div className="space-y-2">
                <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-ink">
                  Dicta o escribe en 5 segundos
                </h3>
                <p className="text-sm text-muted leading-relaxed text-pretty max-w-[48ch]">
                  Habla o escribe «gasté Q85 en almuerzo con BAC» mientras caminas.
                  Colibrí detecta monto, moneda, categoría y tarjeta sin abrir
                  formularios interminables.
                </p>
              </div>

              <div className="bg-canvas rounded-xl px-4 py-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-muted">
                  <span className="inline-flex items-center gap-2">
                    <Mic size={13} className="text-ink shrink-0" aria-hidden="true" />
                    <span className="text-ink">«Gasté Q85 en almuerzo con BAC»</span>
                  </span>
                  <span className="text-subtle shrink-0">Voz · 5s</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                  <span className="text-muted">
                    <strong className="text-ink font-medium">Almuerzo</strong> ·
                    Alimentación · BAC Clásica
                  </span>
                  <span
                    translate="no"
                    className="font-mono font-semibold text-ink tabular-nums"
                  >
                    {"\u2212"}Q85.00 · Cupo hoy Q110
                  </span>
                </div>
              </div>
            </div>

            {/* Bento Panel 2 (5 cols): Bimoneda Bank Statement OCR */}
            <div className="lg:col-span-5 lg:border-b border-line p-6 sm:p-7 flex flex-col justify-between gap-6">
              <div className="space-y-2">
                <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-ink">
                  Escáner OCR sin dar claves bancarias
                </h3>
                <p className="text-sm text-muted leading-relaxed text-pretty">
                  Sube una captura de BI, BAC o Banrural. El lector extrae saldos en
                  quetzales y dólares, fecha de corte y pago de contado al instante.
                </p>
              </div>

              <div className="bg-canvas rounded-xl px-4 py-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-ink">BI Clásica Bimoneda</span>
                  <span className="font-mono text-muted tabular-nums">Corte día 25</span>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-line pt-2.5 font-mono tabular-nums">
                  <div>
                    <span className="block font-sans text-subtle">Pago contado</span>
                    <strong translate="no" className="text-ink">
                      Q5,713.75
                    </strong>
                  </div>
                  <div>
                    <span className="block font-sans text-subtle">Evitas intereses</span>
                    <strong translate="no" className="text-success">
                      ~Q217.00/mes
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Bento Panel 3 (12 cols): 30d Real Liquidity & Coach IA */}
            <div className="lg:col-span-12 p-6 sm:p-7 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5 space-y-2">
                <h3 className="text-base sm:text-lg font-semibold tracking-[-0.015em] text-ink text-balance">
                  Cierre semanal, ruta de deudas y Coach&nbsp;IA
                </h3>
                <p className="text-sm text-muted leading-relaxed text-pretty">
                  Deja de confundir saldo bancario con dinero libre. Revisa fugas en
                  2 minutos por semana, simula abonos extra a tus tarjetas y exporta
                  todo en CSV o PDF.
                </p>
              </div>

              <div className="lg:col-span-7 bg-canvas rounded-xl px-4 py-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:divide-x sm:divide-line text-xs">
                <div className="sm:pr-3">
                  <span className="block text-subtle">Efectivo + Por cobrar</span>
                  <strong
                    translate="no"
                    className="mt-0.5 block font-mono text-sm text-ink tabular-nums"
                  >
                    +Q9,250.00
                  </strong>
                </div>
                <div className="sm:px-3">
                  <span className="block text-subtle">Tarjetas al corte + Fijos</span>
                  <strong
                    translate="no"
                    className="mt-0.5 block font-mono text-sm text-warning tabular-nums"
                  >
                    {"\u2212"}Q5,700.00
                  </strong>
                </div>
                <div className="sm:pl-3">
                  <span className="block text-subtle">Liquidez libre 30d</span>
                  <strong
                    translate="no"
                    className="mt-0.5 block font-mono text-sm text-success tabular-nums"
                  >
                    Q3,550.00
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Grounded Privacy & Control Guarantees */}
          <ul
            aria-label="Garantías de privacidad y control"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-2 text-xs text-muted"
          >
            {COLIBRI_TRUST_GUARANTEES.map((item) => (
              <li key={item} className="inline-flex items-center gap-2">
                <ShieldCheck size={14} className="text-ink shrink-0" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* SECTION 3: ARCHITECTURAL COMPARISON MATRIX (BANK APP vs EXCEL vs COLIBRÍ) */}
        <section
          id="comparativa"
          className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-8"
        >
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
              Por qué ni tu banca en línea ni Excel te dan este número.
            </h2>
            <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty">
              Tu banco solo ve una cuenta; una hoja de cálculo exige disciplina
              contable todas las noches. Colibrí une ambos mundos sin fricción.
            </p>
          </div>

          <div className="rounded-2xl border border-line bg-surface-1 overflow-hidden divide-y divide-line text-xs sm:text-sm">
            <div className="hidden md:grid md:grid-cols-12 md:gap-4 bg-surface px-5 py-3 text-xs font-semibold text-subtle">
              <div className="md:col-span-3">Criterio real</div>
              <div className="md:col-span-3">App de tu banco</div>
              <div className="md:col-span-3">Hoja de Excel</div>
              <div className="md:col-span-3 text-ink">Colibrí Finanzas</div>
            </div>

            {COLIBRI_COMPARISON_ROWS.map((row) => (
              <div
                key={row.criterion}
                className="grid grid-cols-1 gap-2 px-5 py-4 md:grid-cols-12 md:gap-4 md:items-center"
              >
                <div className="md:col-span-3 font-semibold text-ink">
                  {row.criterion}
                </div>
                <div className="md:col-span-3 text-subtle">
                  <span className="md:hidden font-medium text-muted">Banco: </span>
                  {row.bankApp}
                </div>
                <div className="md:col-span-3 text-subtle">
                  <span className="md:hidden font-medium text-muted">Excel: </span>
                  {row.spreadsheet}
                </div>
                <div className="md:col-span-3 font-medium text-ink flex items-start gap-2">
                  <Check size={15} className="text-ink shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{row.colibri}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 4: TRANSPARENT FOUNDER OFFER (PURE GRAFITO, NO NESTED CARDS) */}
        <section
          id="precio"
          className="scroll-mt-20 border-t border-line py-14 sm:py-20"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-2.5">
                <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
                  Prueba {TRIAL_DURATION_DAYS} días gratis. Después,{" "}
                  <span translate="no" className="font-mono font-bold tabular-nums">
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}
                  </span>{" "}
                  al mes.
                </h2>
                <p className="max-w-[56ch] text-sm sm:text-base text-muted leading-relaxed text-pretty">
                  Un solo interés por pago tardío en tarjeta en Guatemala cuesta
                  entre{" "}
                  <span translate="no" className="font-mono text-ink tabular-nums">
                    Q150
                  </span>{" "}
                  y{" "}
                  <span translate="no" className="font-mono text-ink tabular-nums">
                    Q350
                  </span>
                  . Después de tu prueba eliges cómo pagar: automático con tarjeta
                  Visa o Mastercard vía{" "}
                  <strong className="font-medium text-ink">Recurrente</strong>, o por
                  transferencia bancaria local con 0% de comisión.
                </p>
              </div>

              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs sm:text-[13px] text-ink">
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{PLAN_AI_LIMITS.paid.chat} registros por voz o chat IA al mes</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{PLAN_AI_LIMITS.paid.ocr} lecturas OCR de capturas bancarias</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {PLAN_AI_LIMITS.paid.coach} diagnósticos de Coach IA (fugas y plan de deudas)
                  </span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Check size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Tarjetas bimoneda Q / US$ y liquidez real a 30 días</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <Smartphone size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>App instalable en Android y iPhone (sin tiendas)</span>
                </li>
                <li className="inline-flex items-start gap-2">
                  <ShieldCheck size={15} className="text-muted shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Espacio privado cifrado · Cancelas cuando quieras</span>
                </li>
              </ul>

              <p className="text-xs text-subtle leading-relaxed tabular-nums text-pretty">
                Tu prueba gratis de {TRIAL_DURATION_DAYS} días no pide tarjeta e
                incluye {PLAN_AI_LIMITS.trial.chat} chats IA,{" "}
                {PLAN_AI_LIMITS.trial.ocr} lecturas OCR y{" "}
                {PLAN_AI_LIMITS.trial.coach} diagnósticos de Coach IA (registro
                manual ilimitado siempre).
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-line-strong bg-surface-raised p-5 sm:p-6 space-y-4">
                <div className="flex items-baseline justify-between gap-2 border-b border-line pb-3.5">
                  <div>
                    <p className="text-sm font-semibold text-ink">Plan Fundador</p>
                    <p className="text-xs text-muted">Sin contratos · Cancela en 1 clic</p>
                  </div>
                  <p
                    translate="no"
                    className="font-mono text-2xl font-bold text-ink tabular-nums"
                  >
                    Q{DEFAULT_FOUNDER_PRICE_GTQ}
                    <span className="text-xs font-sans font-normal text-muted">/mes</span>
                  </p>
                </div>

                <div className="space-y-2.5 text-xs text-muted">
                  <div className="flex items-start gap-2">
                    <CreditCard size={14} className="text-ink shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-ink font-medium">Tarjeta automática</strong>{" "}
                      (Visa o Mastercard vía Recurrente)
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Building2 size={14} className="text-ink shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong className="text-ink font-medium">Transferencia local 0%</strong>{" "}
                      (BI, BAC, Banrural · pase inmediato de {PROVISIONAL_PASS_HOURS}h al subir boleta)
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={pricingGoogleBusy}
                    aria-busy={pricingGoogleBusy}
                    onClick={() => void handleDirectGoogleStart()}
                    className="btn-primary w-full min-h-12 px-5 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {pricingGoogleBusy ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <GoogleMark />
                    )}
                    <span>
                      {pricingGoogleBusy
                        ? "Conectando con Google…"
                        : "Empezar 14 días gratis con Google"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal("signup", true)}
                    className="btn-secondary w-full min-h-11 px-4 text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
                  >
                    Empezar con mi correo electrónico
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 5: 4 CONCISE OBJECTIONS */}
        <section
          id="preguntas"
          className="scroll-mt-20 border-t border-line py-14 sm:py-16"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-2">
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-ink">
                Preguntas frecuentes
              </h2>
              <p className="text-sm text-muted leading-relaxed text-pretty">
                Respuestas claras sobre privacidad, instalación móvil y pagos en
                Guatemala.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {COLIBRI_LANDING_FAQ_ITEMS.map((item) => (
                <details key={item.id} className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-ink hover:text-primary-bright transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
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
                        className="btn-secondary min-h-11 sm:min-h-9 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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

      {/* Quiet Architectural Grafito Footer */}
      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-subtle">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium">
              <Lock size={12} className="text-muted" aria-hidden="true" />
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
            onClick={() => openAuthModal("signup")}
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 font-medium text-ink hover:text-primary-bright underline cursor-pointer"
          >
            <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
            <ArrowRight size={13} aria-hidden="true" />
          </button>
        </div>
      </footer>

      {authModalState.open && (
        <ColibriAuthModal
          initialMode={authModalState.mode}
          initialFocusEmail={authModalState.focusEmail}
          initialErrorHint={authModalState.errorHint}
          onClose={() =>
            setAuthModalState((prev) => ({ ...prev, open: false }))
          }
        />
      )}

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
