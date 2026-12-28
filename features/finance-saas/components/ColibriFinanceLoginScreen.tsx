"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Download,
  Lock,
  Mic,
  Pointer,
} from "lucide-react";
import { signInWithGoogle } from "@/lib/supabase/auth";
import { TRIAL_DURATION_DAYS } from "../types";
import { getColibriSupportLinks } from "../navigation";
import {
  COLIBRI_COMPARISON_ROWS,
  COLIBRI_LANDING_FAQ_ITEMS,
  translateAuthErrorEs,
} from "../utils/landing-content";
import {
  ColibriAuthModal,
  type ColibriAuthMode,
} from "./ColibriAuthModal";
import { ColibriLiveSimulator } from "./ColibriLiveSimulator";
import {
  InstallFinanceAppModal,
} from "./InstallFinanceAppModal";
import { useFinanceInstallGuidance } from "./InstallFinanceAppButton";
import { FinalCtaBand } from "./landing/FinalCtaBand";
import { HeroFlightScene } from "./landing/HeroFlightScene";
import { HowItWorksScrolly } from "./landing/HowItWorksScrolly";
import {
  DEFAULT_LANDING_PRICING,
  PricingSection,
  type LandingPricingConfig,
} from "./landing/PricingSection";
import { SecurityBand } from "./landing/SecurityBand";
import { TrustStrip } from "./landing/TrustStrip";
import { ColibriFeatureShowcase } from "./showcase/ColibriFeatureShowcase";

export function ColibriFinanceLoginScreen({
  errorHint,
  pricing = DEFAULT_LANDING_PRICING,
}: {
  errorHint?: string | null;
  pricing?: LandingPricingConfig;
}) {
  const installGuidance = useFinanceInstallGuidance();
  const [scrolled, setScrolled] = useState(false);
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

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    <div className="colibri-landing min-h-[100dvh] bg-canvas text-ink relative z-10 overflow-x-clip">
      {/* Subtle iridescent top atmosphere over pure Grafito */}
      <div
        aria-hidden="true"
        className="colibri-iris-halo pointer-events-none absolute inset-x-0 -top-24 mx-auto h-[440px] max-w-5xl opacity-65"
      />

      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:border focus:border-line-strong focus:bg-surface-raised focus:px-4 py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Saltar al contenido principal
      </a>

      {/* Sticky Topbar with subtle scroll-state elevation */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md safe-top transition-colors duration-200 motion-reduce:transition-none ${
          scrolled
            ? "border-line-strong bg-canvas/95"
            : "border-line bg-canvas/85"
        }`}
      >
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
              href="#que-puedes-hacer"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Videos
            </a>
            <a
              href="#pruebalo"
              className="inline-flex min-h-9 items-center rounded-lg px-3 hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none"
            >
              Simulador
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

      <main
        id="inicio"
        className="scroll-mt-20 mx-auto w-full max-w-6xl px-4 sm:px-6 relative"
      >
        {/* SECTION 1: SPLIT HERO + SIGNATURE HUMMINGBIRD FLIGHT SCENE */}
        <section className="pt-8 sm:pt-14 pb-10 sm:pb-14">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center lg:gap-10">
            {/* Left 7 columns: Thesis, Editorial Italic Accent, CTAs & Mode Chips */}
            <div className="lg:col-span-7 space-y-5">
              <h1 className="text-[2.15rem] sm:text-[3.1rem] lg:text-[3.45rem] font-semibold leading-[1.06] tracking-[-0.035em] text-ink text-balance">
                Tus finanzas personales,{" "}
                <span className="font-serif italic font-normal text-iris-emerald">
                  con una foto o tu voz.
                </span>
              </h1>

              <p className="max-w-[58ch] text-sm sm:text-base lg:text-[17px] text-muted leading-relaxed text-pretty">
                Toma foto a un ticket, dicta tus pagos recurrentes o abona a una
                deuda en un toque.{" "}
                <span translate="no" className="text-ink font-medium">
                  Colibrí
                </span>{" "}
                ordena tus cuentas, tarjetas en <span translate="no">Q</span> y{" "}
                <span translate="no">US$</span>, inversiones e informes para que
                sepas cuánto te queda libre este mes.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openAuthModal("signup")}
                  className="btn-primary min-h-12 !px-5 sm:!px-6 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Empezar {TRIAL_DURATION_DAYS} días gratis</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
                <a
                  href="#que-puedes-hacer"
                  className="btn-secondary min-h-12 !px-4 sm:!px-5 text-sm font-medium inline-flex items-center justify-center"
                >
                  Ver ejemplos en video
                </a>
              </div>

              <ul
                aria-label="Formas de registrar en Colibrí"
                className="flex flex-wrap items-center gap-2 pt-0.5 text-xs text-ink"
              >
                <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 py-1.5">
                  <Camera
                    size={13}
                    className="text-iris-emerald shrink-0"
                    aria-hidden="true"
                  />
                  <span>Foto a tickets y estados de cuenta</span>
                </li>
                <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 py-1.5">
                  <Mic
                    size={13}
                    className="text-iris-teal shrink-0"
                    aria-hidden="true"
                  />
                  <span>Voz para gastos y pagos fijos</span>
                </li>
                <li className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 py-1.5">
                  <Pointer
                    size={13}
                    className="text-iris-violet shrink-0"
                    aria-hidden="true"
                  />
                  <span>Un toque para abonos, inversiones e informes</span>
                </li>
              </ul>

              <p className="text-xs text-subtle text-pretty">
                Sin tarjeta al iniciar · Tour guiado al entrar · Después pagas
                con{" "}
                <a
                  href="#precio"
                  className="text-ink underline hover:text-iris-emerald"
                >
                  tarjeta mensual o transferencia local
                </a>
              </p>
            </div>

            {/* Right 5 columns: Signature Hummingbird Flight & Live Counter */}
            <div className="lg:col-span-5">
              <HeroFlightScene />
            </div>
          </div>
        </section>

        {/* SECTION 2: STATIC GUATEMALA TRUST & COMPATIBILITY STRIP */}
        <TrustStrip />

        {/* SECTION 3: 3-STEP SCROLLYTELLING ("ASÍ FUNCIONA" + STICKY PHONE) */}
        <HowItWorksScrolly onStartTrial={() => openAuthModal("signup")} />

        {/* SECTION 4: 6 CONCRETE CAPABILITIES WITH REAL APP VIDEOS */}
        <ColibriFeatureShowcase onStartTrial={() => openAuthModal("signup")} />

        {/* SECTION 5: LIVE INTERACTIVE SANDBOX SIMULATOR */}
        <section
          id="pruebalo"
          className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-6"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
                Pruébalo aquí mismo sin registrarte.
              </h2>
              <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty">
                Toca un ejemplo, escribe un gasto o simula el escaneo de una
                captura bancaria para ver cómo cambia al instante tu dinero
                libre a 30 días.
              </p>
            </div>

            <span className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full border colibri-iris-pill px-3 py-1 text-xs font-semibold text-iris-emerald shrink-0">
              <span
                aria-hidden="true"
                className="colibri-live-pulse h-2 w-2 rounded-full bg-iris-emerald"
              />
              <span>Simulador en vivo · Cero registro</span>
            </span>
          </div>

          <ColibriLiveSimulator onStartTrial={() => openAuthModal("signup")} />
        </section>

        {/* SECTION 6: ARCHITECTURAL COMPARISON MATRIX (BANK APP vs EXCEL vs COLIBRÍ) */}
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
              <div className="md:col-span-3 text-iris-emerald">
                Colibrí Finanzas
              </div>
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
                  <span className="md:hidden font-medium text-muted">
                    Banco:{" "}
                  </span>
                  {row.bankApp}
                </div>
                <div className="md:col-span-3 text-subtle">
                  <span className="md:hidden font-medium text-muted">
                    Excel:{" "}
                  </span>
                  {row.spreadsheet}
                </div>
                <div className="md:col-span-3 font-medium text-ink flex items-start gap-2">
                  <Check
                    size={15}
                    className="text-iris-emerald shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{row.colibri}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 7: DEDICATED PRIVACY, RLS & FOUNDER PROMISE BAND */}
        <SecurityBand />

        {/* SECTION 8: INTERACTIVE DUAL-PAYMENT PRICING (CARD vs BANK TRANSFER) */}
        <PricingSection
          pricing={pricing}
          googleBusy={pricingGoogleBusy}
          onStartWithGoogle={() => void handleDirectGoogleStart()}
          onStartWithEmail={() => openAuthModal("signup", true)}
        />

        {/* SECTION 9: FREQUENT QUESTIONS */}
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
                Respuestas claras sobre privacidad, instalación móvil y pagos
                mensuales con tarjeta o transferencia en Guatemala.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-line border-t border-b border-line">
              {COLIBRI_LANDING_FAQ_ITEMS.map((item) => (
                <details key={item.id} className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-ink hover:text-iris-emerald transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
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
                    {item.id === "installable-pwa" &&
                      !installGuidance.isStandalone && (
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

        {/* SECTION 10: CLOSING CONVERSION BAND WITH HUMMINGBIRD */}
        <FinalCtaBand
          onStartTrial={() => openAuthModal("signup")}
          onLogin={() => openAuthModal("login")}
        />
      </main>

      {/* Quiet Architectural Grafito Footer */}
      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-subtle">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium">
              <Lock size={12} className="text-iris-emerald" aria-hidden="true" />
              <span>
                <span translate="no">Colibrí Finanzas</span> · Guatemala (
                <span translate="no">Q</span> y <span translate="no">US$</span>)
              </span>
            </span>
            <span>Tarjeta mensual o transferencia local · Sin claves bancarias</span>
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
                target="_blank"
                rel="noopener noreferrer"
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
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 font-medium text-ink hover:text-iris-emerald underline cursor-pointer"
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
