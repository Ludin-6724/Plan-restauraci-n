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
    description: "Registrar compras con foto o voz y ver cuánto me queda libre.",
  },
  {
    id: "debt",
    label: "Salir de tarjetas y deudas",
    description: "Ordenar fechas de corte, abonos y ruta para pagar menos intereses.",
  },
  {
    id: "grow",
    label: "Hacer crecer mis ahorros e inversiones",
    description: "Separar mi capital productivo y medir cuánto rinde cada mes.",
  },
  {
    id: "explore",
    label: "Explorar todo paso a paso",
    description: "Ver el recorrido general por gastos, deudas, inversiones e informes.",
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
    action: "camera" | "voice" | FinanceShellAction;
  };
}

const STEP_QUICK_CAPTURE: WelcomeTourStep = {
  id: "quick-capture",
  anchor: "quick-capture",
  route: "resumen",
  title: "Todo se registra desde aquí",
  body: "Toca Registrar (+) para fotografiar un ticket, dictar un gasto, escanear tu estado de cuenta o anotar en 1 toque tus gastos más frecuentes.",
  videoId: "receipt-photo",
};

const STEP_COLIBRI_TRIGGER: WelcomeTourStep = {
  id: "colibri-trigger",
  anchor: "colibri-trigger",
  route: "resumen",
  title: "Háblale a Colibrí con tus propias palabras",
  body: "Dile por ejemplo «Gasté Q85 en almuerzo con BAC» o pega una captura bancaria. Colibrí detecta moneda, cuenta y categoría por ti.",
};

const STEP_LIQUIDITY: WelcomeTourStep = {
  id: "liquidity-card",
  anchor: "liquidity-card",
  route: "resumen",
  title: "Tu dinero realmente libre a 30 días",
  body: "Cruza tu efectivo y cuentas bancarias contra tarjetas, pagos fijos y deudas del mes para que sepas cuánto puedes usar sin quedarte corto.",
  videoId: "reports",
};

const STEP_RECURRING: WelcomeTourStep = {
  id: "nav-suscripciones",
  anchor: "nav-suscripciones",
  route: "suscripciones",
  title: "Dicta tus pagos recurrentes una sola vez",
  body: "Alquiler, internet, luz o suscripciones: regístralos por voz («Pago internet Q295 cada día 10») y te avisaremos antes de cada cobro.",
  videoId: "voice-recurring",
};

const STEP_DEBTS: WelcomeTourStep = {
  id: "nav-deudas",
  anchor: "nav-deudas",
  route: "deudas",
  title: "Regresa una deuda o registra un abono sin enredos",
  body: "Cuando abones a un préstamo, persona o tarjeta, dile «Le aboné Q500 a Juan» y Colibrí descuenta tu saldo pendiente al instante.",
  videoId: "debt-payment",
};

const STEP_INVESTMENTS: WelcomeTourStep = {
  id: "nav-inversiones",
  anchor: "nav-inversiones",
  route: "inversiones",
  title: "Tu dinero trabajando aparte del gasto diario",
  body: "Lleva plazos fijos, fondos, acciones o equipos productivos con su rendimiento mensual y tiempo de recuperación.",
  videoId: "investments",
};

const STEP_PLAN_IA: WelcomeTourStep = {
  id: "nav-estrategia",
  anchor: "nav-estrategia",
  route: "estrategia",
  title: "Plan IA para salir antes de tus deudas",
  body: "Compara método Avalancha vs. Bola de nieve con tus tasas reales y recibe un plan concreto para cada quincena.",
  videoId: "plan-ia",
};

export function buildTourSteps(
  goal: OnboardingGoal = "explore"
): WelcomeTourStep[] {
  if (goal === "debt") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_DEBTS,
      STEP_PLAN_IA,
      STEP_RECURRING,
      STEP_LIQUIDITY,
    ];
  }

  if (goal === "grow") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_LIQUIDITY,
      STEP_INVESTMENTS,
      STEP_PLAN_IA,
      STEP_RECURRING,
    ];
  }

  if (goal === "spending") {
    return [
      STEP_QUICK_CAPTURE,
      STEP_COLIBRI_TRIGGER,
      STEP_LIQUIDITY,
      STEP_RECURRING,
      STEP_DEBTS,
      STEP_PLAN_IA,
    ];
  }

  return [
    STEP_QUICK_CAPTURE,
    STEP_COLIBRI_TRIGGER,
    STEP_LIQUIDITY,
    STEP_RECURRING,
    STEP_DEBTS,
    STEP_INVESTMENTS,
  ];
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
