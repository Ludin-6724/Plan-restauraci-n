import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import type { OnboardingGoal } from "@/features/finance/types";
import type { FinanceShellAction, FinanceTabId } from "../navigation";
import type { FeatureShowcaseId, TourAnchorId } from "./feature-showcase";
import { CURRENT_WELCOME_TOUR_VERSION } from "./tour-storage";

export interface OnboardingGoalOption {
  id: OnboardingGoal;
  label: string;
  description: string;
}

export const ONBOARDING_GOAL_OPTIONS: readonly OnboardingGoalOption[] = [
  {
    id: "spending",
    label: "Controlar mis gastos del día",
    description:
      "Enviar notas de voz estilo WhatsApp o fotos de tickets y saber cuánto te queda libre.",
  },
  {
    id: "debt",
    label: "Salir de tarjetas y deudas",
    description:
      "Ordenar tarjetas Q/US$, fechas de corte, abonos y un Plan IA para pagar menos intereses.",
  },
  {
    id: "grow",
    label: "Hacer crecer mis ahorros e inversiones",
    description:
      "Separar tu capital productivo, personalizar tus cuentas y medir tu rendimiento mensual.",
  },
  {
    id: "explore",
    label: "Explorar todo paso a paso",
    description:
      "Recorrer en 45 segundos el chat Colibrí, Inicio, Pagos fijos, Cuentas y Calendario gratis.",
  },
] as const;

export interface WelcomeTourStep {
  id: string;
  anchor: TourAnchorId;
  /** Safe navigation fallback if the in-page panel is not mounted yet (e.g. empty workspace). */
  fallbackAnchor?: TourAnchorId;
  route: FinanceTabId;
  badge: string;
  title: string;
  body: string;
  /** Concrete power-user tip teaching how to get maximum value or save AI quota. */
  proTip: string;
  videoId?: FeatureShowcaseId;
  tryIt?: {
    label: string;
    action: "camera" | "voice" | "instant-query" | "tab" | FinanceShellAction;
    tab?: FinanceTabId;
    prompt?: string;
  };
}

export const MOBILE_SAFE_TOUR_ANCHORS: readonly TourAnchorId[] = [
  "colibri-trigger",
  "liquidity-card",
  "payables-hub",
  "accounts-hub",
  "debts-hub",
  "investments-hub",
  "calendar-hub",
  "strategy-hub",
  "nav-patrimonio",
  "nav-suscripciones",
  "nav-menu",
] as const;

const STEP_COLIBRI_CHAT: WelcomeTourStep = {
  id: "quick-capture",
  anchor: "colibri-trigger",
  route: "resumen",
  badge: "Notas de voz · 0 cuota · Offline",
  title: "Colibrí Chat: notas de voz como WhatsApp y fotos",
  body: "Toca tu Colibrí flotante (o ⌘K en escritorio) para enviar notas de voz manteniendo el micrófono —desliza arriba para candado o a la izquierda para cancelar—, subir fotos de tickets o banca Q/US$, buscar en tu historial (⌘F) y guardar recuerdos en Memoria.",
  proTip:
    "Preguntas como «¿Qué tarjeta vence pronto?» o «¿Cuánto llevo gastado este mes?» responden al instante con 0 cuota IA. Además, tus notas de voz se transcriben en tu dispositivo y funcionan incluso sin señal.",
  videoId: "voice-recurring",
  tryIt: {
    label: "Enviar nota de voz",
    action: "voice",
  },
};

const STEP_HOME_KPI: WelcomeTourStep = {
  id: "liquidity-card",
  anchor: "liquidity-card",
  route: "resumen",
  badge: "Inicio en vivo · Cupo diario",
  title: "Capital actual, Libre a 30 días y Disponible hoy",
  body: "Tu panel de Inicio cruza tu capital disponible contra tarjetas, deudas y pagos del mes para mostrarte tu Libre 30d, cuánto puedes gastar hoy con topes por categoría, tus cuentas favoritas con colores y tus cobros pendientes.",
  proTip:
    "Usa «+ Rápido» arriba (o tecla Q en escritorio) para registrar tus gastos repetidos en 1 toque sin gastar cuota IA, y revisa «Disponible para gastar hoy» antes de comprar.",
  videoId: "reports",
  tryIt: {
    label: "Consulta instantánea (0 cuota)",
    action: "instant-query",
    prompt: "¿Cuánto tengo en mis cuentas?",
  },
};

const STEP_PAYABLES_HUB: WelcomeTourStep = {
  id: "payables-hub",
  anchor: "payables-hub",
  fallbackAnchor: "nav-suscripciones",
  route: "suscripciones",
  badge: "Agrupado por estado",
  title: "Pagos fijos ordenados: Vencidos, Próximos y Pagados",
  body: "Reúne alquiler, servicios, suscripciones y gastos variables en un solo hub por estado. Marca un pago en 1 toque, consulta su historial y vincula movimientos ya registrados sin duplicar gastos.",
  proTip:
    "Dile a Colibrí por nota de voz «Pago internet Q295 cada día 10» una sola vez y cada mes te avisará antes de vencer.",
  videoId: "voice-recurring",
  tryIt: {
    label: "Dictar un pago fijo",
    action: "voice",
  },
};

const STEP_ACCOUNTS_HUB: WelcomeTourStep = {
  id: "accounts-hub",
  anchor: "accounts-hub",
  fallbackAnchor: "nav-tarjetas",
  route: "tarjetas",
  badge: "Colores · Favoritos · Q y US$",
  title: "Cuentas con colores, favoritos y tarjetas bimoneda",
  body: "Organiza bancos, efectivo y tarjetas de crédito en sliders con color propio, orden personalizado y cuentas favoritas. Sube una captura de tu banca móvil para leer saldos en Q y US$, corte y pago mínimo al instante.",
  proTip:
    "Usa el Escáner OCR después de tu fecha de corte para actualizar contado y pago mínimo sin teclear cifras a mano.",
  videoId: "card-scanner",
  tryIt: {
    label: "Escanear tarjeta",
    action: "open-scanner",
  },
};

const STEP_DEBTS_HUB: WelcomeTourStep = {
  id: "debts-hub",
  anchor: "debts-hub",
  fallbackAnchor: "nav-deudas",
  route: "deudas",
  badge: "Deudas + Por cobrar aparte",
  title: "Deudas, abonos y cuentas por cobrar sin mezclar",
  body: "Lleva préstamos bancarios y deudas con personas con su historial de abonos. Lo que otros te deben vive aparte en «Por cobrar» para no inflar tu dinero disponible antes de recibirlo.",
  proTip:
    "Envía una nota de voz como «Le aboné Q500 a Juan desde BI» y Colibrí descuenta tu saldo y actualiza la deuda en un paso.",
  videoId: "debt-payment",
  tryIt: {
    label: "Escanear tarjeta",
    action: "open-scanner",
  },
};

const STEP_INVESTMENTS_HUB: WelcomeTourStep = {
  id: "investments-hub",
  anchor: "investments-hub",
  fallbackAnchor: "nav-inversiones",
  route: "inversiones",
  badge: "Capital productivo",
  title: "Inversiones aparte de tu efectivo diario",
  body: "Registra plazos fijos, fondos, acciones o negocios productivos con aportes, retiros y rendimientos mensuales. Suman a tu patrimonio neto sin mezclarse con tu dinero del día a día.",
  proTip:
    "Configura tu meta mensual de inversión para medir cuánto avanzas cada mes desde Inicio.",
  videoId: "investments",
  tryIt: {
    label: "Abrir Inversiones",
    action: "tab",
    tab: "inversiones",
  },
};

const STEP_PLAN_AND_CALENDAR: WelcomeTourStep = {
  id: "calendar-hub",
  anchor: "calendar-hub",
  fallbackAnchor: "nav-calendario",
  route: "calendario",
  badge: "Incluido gratis · Push 24/7",
  title: "Calendario de pagos y citas + Plan IA y Cierre semanal",
  body: "Tu Calendario une cortes de tarjeta, pagos fijos, deudas, cobros y citas personales con notificaciones Push 24/7 sin consumir cuota IA. Y en Plan IA comparas Avalancha vs. Bola de nieve con tus tasas reales.",
  proTip:
    "Agenda recordatorios manuales o por nota de voz («Recuérdame el viernes a las 10 am pagar el seguro») y haz tu Cierre semanal en 2 minutos.",
  videoId: "calendar-gift",
  tryIt: {
    label: "Ver Plan IA",
    action: "tab",
    tab: "estrategia",
  },
};

const STEP_STRATEGY_HUB: WelcomeTourStep = {
  id: "strategy-hub",
  anchor: "strategy-hub",
  fallbackAnchor: "nav-estrategia",
  route: "estrategia",
  badge: "Avalancha vs. Bola de nieve",
  title: "Plan IA para salir antes de tus deudas + Calendario gratis",
  body: "Compara qué deuda atacar primero según tus tasas reales para ahorrar meses e intereses, recibe una ruta quincenal y apóyate en tu Calendario incluido gratis con avisos Push 24/7.",
  proTip:
    "Guarda en la Memoria de Colibrí (ícono de cerebro en el chat) tus días de pago o tarjeta favorita para recibir recomendaciones aún más precisas.",
  videoId: "plan-ia",
  tryIt: {
    label: "Ver Calendario gratis",
    action: "tab",
    tab: "calendario",
  },
};

function withMobileFallback(
  step: WelcomeTourStep,
  mobileFallback: TourAnchorId
): WelcomeTourStep {
  return {
    ...step,
    fallbackAnchor: mobileFallback,
  };
}

/**
 * Returns a focused 5-step interactive spotlight tour tailored to the user's goal
 * and viewport. Every step navigates to the real screen and spotlights the live
 * workspace module (falling back cleanly to the visible nav control if needed).
 */
export function buildTourStepsForViewport(
  goal: OnboardingGoal = "explore",
  isMobile: boolean = false
): WelcomeTourStep[] {
  const payables = isMobile
    ? withMobileFallback(STEP_PAYABLES_HUB, "nav-suscripciones")
    : STEP_PAYABLES_HUB;
  const accounts = isMobile
    ? withMobileFallback(STEP_ACCOUNTS_HUB, "nav-patrimonio")
    : STEP_ACCOUNTS_HUB;
  const debts = isMobile
    ? withMobileFallback(STEP_DEBTS_HUB, "nav-patrimonio")
    : STEP_DEBTS_HUB;
  const investments = isMobile
    ? withMobileFallback(STEP_INVESTMENTS_HUB, "nav-patrimonio")
    : STEP_INVESTMENTS_HUB;
  const calendarAndPlan = isMobile
    ? withMobileFallback(STEP_PLAN_AND_CALENDAR, "nav-menu")
    : STEP_PLAN_AND_CALENDAR;
  const strategyAndCalendar = isMobile
    ? withMobileFallback(STEP_STRATEGY_HUB, "nav-menu")
    : STEP_STRATEGY_HUB;

  if (goal === "debt") {
    return [
      STEP_COLIBRI_CHAT,
      STEP_HOME_KPI,
      debts,
      payables,
      strategyAndCalendar,
    ];
  }

  if (goal === "grow") {
    return [
      STEP_COLIBRI_CHAT,
      STEP_HOME_KPI,
      accounts,
      investments,
      calendarAndPlan,
    ];
  }

  if (goal === "spending") {
    return [
      STEP_COLIBRI_CHAT,
      STEP_HOME_KPI,
      payables,
      accounts,
      calendarAndPlan,
    ];
  }

  return [
    STEP_COLIBRI_CHAT,
    STEP_HOME_KPI,
    payables,
    accounts,
    calendarAndPlan,
  ];
}

export function buildTourSteps(
  goal: OnboardingGoal = "explore"
): WelcomeTourStep[] {
  return buildTourStepsForViewport(goal, false);
}

export function shouldAutoStartTour(input: {
  userId: string | null | undefined;
  serverCompletedVersion: number | null | undefined;
  localCompleted: boolean;
  isEmptyWorkspace: boolean;
  targetVersion?: number;
}): boolean {
  if (!input.userId?.trim()) return false;
  if (!input.isEmptyWorkspace) return false;
  if (input.localCompleted) return false;
  const requiredVersion = input.targetVersion ?? CURRENT_WELCOME_TOUR_VERSION;
  if ((input.serverCompletedVersion ?? 0) >= requiredVersion) return false;
  return true;
}

export function resolveInitialGuidedStepForGoal(
  goal: OnboardingGoal | null | undefined
): GuidedOnboardingStep {
  if (goal === "debt") return "card";
  return "liquid";
}
