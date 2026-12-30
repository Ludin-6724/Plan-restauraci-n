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
      "Registrar compras con foto o voz y ver cuánto me queda libre.",
  },
  {
    id: "debt",
    label: "Salir de tarjetas y deudas",
    description:
      "Ordenar fechas de corte, abonos y ruta para pagar menos intereses.",
  },
  {
    id: "grow",
    label: "Hacer crecer mis ahorros e inversiones",
    description:
      "Separar mi capital productivo y medir cuánto rinde cada mes.",
  },
  {
    id: "explore",
    label: "Explorar todo paso a paso",
    description:
      "Ver el recorrido general por gastos, calendario, deudas e informes.",
  },
] as const;

export interface WelcomeTourStep {
  id: string;
  anchor: TourAnchorId;
  route: FinanceTabId;
  title: string;
  body: string;
  videoId?: FeatureShowcaseId;
  tryIt?: {
    label: string;
    action: "camera" | "voice" | "tab" | FinanceShellAction;
    tab?: FinanceTabId;
  };
}

export const MOBILE_SAFE_TOUR_ANCHORS: readonly TourAnchorId[] = [
  "quick-capture",
  "colibri-trigger",
  "liquidity-card",
  "nav-patrimonio",
  "nav-menu",
] as const;

const STEP_QUICK_CAPTURE: WelcomeTourStep = {
  id: "quick-capture",
  anchor: "quick-capture",
  route: "resumen",
  title: "Todo se registra desde aquí",
  body: "Toca Registrar (+) para fotografiar un ticket, dictar un gasto, escanear tu estado de cuenta o anotar en 1 toque tus gastos más frecuentes.",
  videoId: "receipt-photo",
  tryIt: {
    label: "Probar cámara",
    action: "camera",
  },
};

const STEP_COLIBRI_TRIGGER: WelcomeTourStep = {
  id: "colibri-trigger",
  anchor: "colibri-trigger",
  route: "resumen",
  title: "Háblale a Colibrí con tus propias palabras",
  body: "Dile por ejemplo «Gasté Q85 en almuerzo con BAC» o pega una captura bancaria. Colibrí detecta moneda, cuenta y categoría por ti.",
  tryIt: {
    label: "Probar con voz",
    action: "voice",
  },
};

const STEP_LIQUIDITY: WelcomeTourStep = {
  id: "liquidity-card",
  anchor: "liquidity-card",
  route: "resumen",
  title: "Tu dinero realmente libre a 30 días",
  body: "Cruza tu efectivo y cuentas bancarias contra tarjetas, pagos fijos y deudas del mes para que sepas cuánto puedes usar sin quedarte corto.",
  videoId: "reports",
};

const STEP_CALENDAR: WelcomeTourStep = {
  id: "nav-calendario",
  anchor: "nav-calendario",
  route: "calendario",
  title: "Tu Calendario de eventos y pagos (incluido gratis)",
  body: "Reúne tus citas personales y recordatorios Push 24/7 junto a fechas de corte, pagos fijos, deudas y cobros esperados sin consumir cuota IA.",
  videoId: "calendar-gift",
  tryIt: {
    label: "Abrir Calendario",
    action: "tab",
    tab: "calendario",
  },
};

const STEP_RECURRING: WelcomeTourStep = {
  id: "nav-suscripciones",
  anchor: "nav-suscripciones",
  route: "suscripciones",
  title: "Dicta tus pagos recurrentes una sola vez",
  body: "Alquiler, internet, luz o suscripciones: regístralos por voz («Pago internet Q295 cada día 10») y te avisaremos antes de cada cobro.",
  videoId: "voice-recurring",
  tryIt: {
    label: "Dictar pago fijo",
    action: "voice",
  },
};

const STEP_DEBTS: WelcomeTourStep = {
  id: "nav-deudas",
  anchor: "nav-deudas",
  route: "deudas",
  title: "Controla tarjetas y abonos a deudas sin enredos",
  body: "Escanea estados de cuenta en Q y US$ o registra abonos («Le aboné Q500 a Juan») y Colibrí actualiza tu saldo pendiente al instante.",
  videoId: "debt-payment",
  tryIt: {
    label: "Escanear tarjeta",
    action: "open-scanner",
  },
};

const STEP_INVESTMENTS: WelcomeTourStep = {
  id: "nav-inversiones",
  anchor: "nav-inversiones",
  route: "inversiones",
  title: "Tu capital trabajando aparte del gasto diario",
  body: "Lleva plazos fijos, fondos, acciones o negocios productivos con su rendimiento mensual y tiempo de recuperación.",
  videoId: "investments",
  tryIt: {
    label: "Explorar Inversiones",
    action: "tab",
    tab: "inversiones",
  },
};

const STEP_PLAN_IA: WelcomeTourStep = {
  id: "nav-estrategia",
  anchor: "nav-estrategia",
  route: "estrategia",
  title: "Plan IA para salir antes de tus deudas",
  body: "Compara método Avalancha vs. Bola de nieve con tus tasas reales y recibe un plan concreto para cada quincena.",
  videoId: "plan-ia",
  tryIt: {
    label: "Ver Plan IA",
    action: "tab",
    tab: "estrategia",
  },
};

const STEP_MOBILE_PATRIMONIO: WelcomeTourStep = {
  id: "nav-patrimonio",
  anchor: "nav-patrimonio",
  route: "resumen",
  title: "Tarjetas, deudas, cobros e inversiones",
  body: "En Patrimonio encuentras tus tarjetas bimoneda (Q y US$), préstamos, cuentas por cobrar e inversiones ordenados en un solo toque.",
  videoId: "debt-payment",
  tryIt: {
    label: "Abrir Patrimonio",
    action: "tab",
    tab: "tarjetas",
  },
};

const STEP_MOBILE_MENU: WelcomeTourStep = {
  id: "nav-menu",
  anchor: "nav-menu",
  route: "resumen",
  title: "Calendario incluido, Compromisos y Plan IA",
  body: "En Menú tienes tu Calendario de eventos y pagos (incluido gratis), tus gastos fijos, Cierre semanal, Plan IA y los videos de ayuda.",
  videoId: "calendar-gift",
  tryIt: {
    label: "Abrir Calendario",
    action: "tab",
    tab: "calendario",
  },
};

/**
 * Returns viewport-safe spotlight tour steps so desktop users see all 6
 * primary sidebar landmarks (including Calendar) while mobile/iPhone users
 * (< 1024px) ONLY spotlight the 5 guaranteed visible mobile controls.
 */
export function buildTourStepsForViewport(
  goal: OnboardingGoal = "explore",
  isMobile: boolean = false
): WelcomeTourStep[] {
  if (isMobile) {
    if (goal === "debt") {
      return [
        STEP_QUICK_CAPTURE,
        STEP_COLIBRI_TRIGGER,
        STEP_MOBILE_PATRIMONIO,
        STEP_MOBILE_MENU,
        STEP_LIQUIDITY,
      ];
    }
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_LIQUIDITY,
      STEP_MOBILE_PATRIMONIO,
      STEP_MOBILE_MENU,
    ];
  }

  if (goal === "debt") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_DEBTS,
      STEP_PLAN_IA,
      STEP_CALENDAR,
      STEP_LIQUIDITY,
    ];
  }

  if (goal === "grow") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_LIQUIDITY,
      STEP_INVESTMENTS,
      STEP_CALENDAR,
      STEP_PLAN_IA,
    ];
  }

  if (goal === "spending") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_LIQUIDITY,
      STEP_CALENDAR,
      STEP_RECURRING,
      STEP_PLAN_IA,
    ];
  }

  return [
    STEP_QUICK_CAPTURE,
    STEP_COLIBRI_TRIGGER,
    STEP_LIQUIDITY,
    STEP_CALENDAR,
    STEP_DEBTS,
    STEP_INVESTMENTS,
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
