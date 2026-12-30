"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Download, Lock, Moon, Sun } from "lucide-react";
import { ColibriLogo } from "@/components/ui/ColibriLogo";
import { useFinanceLandingTheme } from "@/components/theme/use-resolved-theme";
import { writeFinanceLandingTheme } from "@/lib/theme-boot";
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
import {
  InstallFinanceAppButton,
  useFinanceInstallGuidance,
} from "./InstallFinanceAppButton";
import { FinalCtaBand } from "./landing/FinalCtaBand";
import { HeroCadaCentavo } from "./landing/HeroCadaCentavo";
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

const LANDING_NAV_SECTIONS = [
  { id: "como-funciona", label: "Cómo funciona" },
  { id: "que-puedes-hacer", label: "Videos" },
  { id: "pruebalo", label: "Simulador" },
  { id: "precio", label: "Precio" },
  { id: "preguntas", label: "Preguntas" },
] as const;

type LandingNavSectionId = (typeof LANDING_NAV_SECTIONS)[number]["id"];

export function ColibriFinanceLoginScreen({
  errorHint,
  pricing = DEFAULT_LANDING_PRICING,
}: {
  errorHint?: string | null;
  pricing?: LandingPricingConfig;
}) {
  const installGuidance = useFinanceInstallGuidance();
  const landingTheme = useFinanceLandingTheme();
  const isDarkTheme = landingTheme === "grafito";
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] =
    useState<LandingNavSectionId | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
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
    let rafId: number | null = null;

    const syncScroll = () => {
      rafId = null;
      const y = window.scrollY;
      setScrolled(y > 12);
      if (y < 240) {
        setActiveSection(null);
      }
      const bar = progressBarRef.current;
      if (bar) {
        const maxScroll = Math.max(
          1,
          document.documentElement.scrollHeight - window.innerHeight
        );
        const ratio = Math.min(1, Math.max(0, y / maxScroll));
        bar.style.transform = `scaleX(${ratio})`;
      }
    };

    const onScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncScroll);
    };

    syncScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = entry.target.id as LandingNavSectionId;
              setActiveSection(id);
            }
          }
        },
        { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
      );
      for (const { id } of LANDING_NAV_SECTIONS) {
        const el = document.getElementById(id);
        if (el) observer.observe(el);
      }
    }

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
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
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3.5 sm:px-6 h-14">
          <a
            href="#inicio"
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-2 sm:gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ColibriLogo variant="tile" size={28} priority className="sm:h-[30px] sm:w-[30px]" />
            <span
              translate="no"
              className="text-[13px] sm:text-sm font-semibold tracking-tight text-ink truncate"
            >
              Colibrí Finanzas
            </span>
          </a>

          <nav
            aria-label="Secciones principales"
            className="hidden md:flex items-center gap-1 text-xs font-medium text-muted"
          >
            {LANDING_NAV_SECTIONS.map(({ id, label }) => {
              const isActive = activeSection === id;
              return (
                <a
                  key={id}
                  href={`#${id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={`relative inline-flex min-h-9 items-center rounded-lg px-3 transition-colors motion-reduce:transition-none ${
                    isActive
                      ? "text-ink font-semibold"
                      : "hover:text-ink hover:bg-hover"
                  }`}
                >
                  <span>{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-3 bottom-1 h-[2px] rounded-full bg-success"
                    />
                  )}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                writeFinanceLandingTheme(isDarkTheme ? "blanco" : "grafito")
              }
              aria-label={
                isDarkTheme
                  ? "Cambiar a modo claro (Papel)"
                  : "Cambiar a modo oscuro (Grafito)"
              }
              title={isDarkTheme ? "Modo claro (Papel)" : "Modo oscuro (Grafito)"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:border-line-strong hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer"
            >
              {isDarkTheme ? (
                <Sun size={15} aria-hidden="true" />
              ) : (
                <Moon size={15} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openAuthModal("login")}
              className="inline-flex min-h-9 items-center rounded-lg px-2 sm:px-3 text-xs font-medium text-muted hover:text-ink hover:bg-hover transition-colors motion-reduce:transition-none cursor-pointer"
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => openAuthModal("signup")}
              className="btn-primary min-h-9 !py-1.5 !px-3 sm:!px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Probar gratis</span>
              <ArrowRight size={13} className="hidden sm:inline" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
        >
          <div
            ref={progressBarRef}
            style={{ transform: "scaleX(0)" }}
            className="h-full w-full origin-left bg-success will-change-transform"
          />
        </div>
      </header>

      {/* Mobile Install Banner (iOS Safari guided + Android 1-tap, auto-hidden when installed) */}
      <InstallFinanceAppButton variant="banner" />

      <main id="inicio" className="scroll-mt-20 relative">
        {/* SECTION 1: FULL-BLEED THESIS HERO — "CADA CENTAVO CUENTA" OVER ANIMATED PATHS */}
        <HeroCadaCentavo onStartTrial={() => openAuthModal("signup")} />

        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          {/* SECTION 1B: HUMMINGBIRD FLIGHT DEMO (PHOTO / VOICE / TAP → FREE LIQUIDITY) */}
          <section
            id="flujo-5s"
            aria-label="Demostración: de una foto o tu voz a tu liquidez libre"
            className="scroll-mt-20 py-10 sm:py-14"
          >
            <div className="mx-auto max-w-xl">
              <HeroFlightScene />
            </div>
          </section>

          {/* SECTION 2: STATIC GUATEMALA TRUST & COMPATIBILITY STRIP */}
          <TrustStrip />

          {/* SECTION 3: 3-STEP SCROLLYTELLING ("ASÍ FUNCIONA" + STICKY PHONE) */}
          <HowItWorksScrolly onStartTrial={() => openAuthModal("signup")} />

          {/* SECTION 4: INTERACTIVE FEATURE VIDEO SPOTLIGHT & SLIDER */}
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
                  captura bancaria para ver cómo cambia al instante tu pisto
                  libre a 30 días.
                </p>
              </div>

              <span className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full border border-success-line bg-success-soft px-3 py-1 text-xs font-semibold text-ink shrink-0">
                <span
                  aria-hidden="true"
                  className="colibri-live-pulse h-2 w-2 rounded-full bg-success"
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
              <div className="hidden md:grid md:grid-cols-12 bg-surface text-xs font-semibold text-subtle">
                <div className="md:col-span-3 md:px-5 md:py-3">Criterio real</div>
                <div className="md:col-span-3 md:px-5 md:py-3">App de tu banco</div>
                <div className="md:col-span-3 md:px-5 md:py-3">Hoja de Excel</div>
                <div className="md:col-span-3 md:px-5 md:py-3 md:border-l md:border-success-line md:bg-success-soft text-success font-semibold">
                  Colibrí Finanzas
                </div>
              </div>

              {COLIBRI_COMPARISON_ROWS.map((row) => (
                <div
                  key={row.criterion}
                  className="grid grid-cols-1 gap-2 px-5 py-4 md:grid-cols-12 md:gap-0 md:px-0 md:py-0 md:items-stretch"
                >
                  <div className="md:col-span-3 md:px-5 md:py-4 md:flex md:items-center font-semibold text-ink">
                    {row.criterion}
                  </div>
                  <div className="md:col-span-3 md:px-5 md:py-4 md:flex md:items-center text-subtle">
                    <span className="md:hidden font-medium text-muted">
                      Banco:{" "}
                    </span>
                    {row.bankApp}
                  </div>
                  <div className="md:col-span-3 md:px-5 md:py-4 md:flex md:items-center text-subtle">
                    <span className="md:hidden font-medium text-muted">
                      Excel:{" "}
                    </span>
                    {row.spreadsheet}
                  </div>
                  <div className="md:col-span-3 md:px-5 md:py-4 md:border-l md:border-success-line md:bg-success-soft font-medium text-ink flex items-start md:items-center gap-2">
                    <Check
                      size={15}
                      className="text-success shrink-0 mt-0.5 md:mt-0"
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
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-4 text-sm font-medium text-ink hover:text-muted transition-colors motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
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
        </div>
      </main>

      {/* Quiet Architectural Grafito Footer */}
      <footer className="border-t border-line py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 text-xs text-subtle">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium">
              <Lock size={12} className="text-ink" aria-hidden="true" />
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
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 font-medium text-ink hover:text-muted underline underline-offset-4 cursor-pointer"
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
