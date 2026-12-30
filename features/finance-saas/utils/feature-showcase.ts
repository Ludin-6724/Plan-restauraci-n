import type { OnboardingGoal } from "@/features/finance/types";
import type { FinanceShellAction, FinanceTabId } from "../navigation";
import type { ColibriGuideTopicId } from "./colibri-guided-tour";

export type CaptureMode = "photo" | "voice" | "tap";

export type TourAnchorId =
  | "quick-capture"
  | "colibri-trigger"
  | "liquidity-card"
  | "accounts-hub"
  | "payables-hub"
  | "debts-hub"
  | "investments-hub"
  | "calendar-hub"
  | "strategy-hub"
  | "nav-tarjetas"
  | "nav-calendario"
  | "nav-suscripciones"
  | "nav-deudas"
  | "nav-inversiones"
  | "nav-estrategia"
  | "nav-patrimonio"
  | "nav-menu";

export type FeatureShowcaseId =
  | "receipt-photo"
  | "voice-recurring"
  | "debt-payment"
  | "investments"
  | "reports"
  | "plan-ia"
  | "card-scanner"
  | "receivables"
  | "weekly-close"
  | "calendar-gift";

export interface FeatureVideoAsset {
  src: string;
  poster: string;
  captions: string;
  durationSec: number;
  aspect: "9:16" | "16:9";
}

export interface FeatureTryAction {
  label: string;
  kind: "camera" | "voice" | "shell" | "tab";
  autoPromptHint?: string;
  shellAction?: FinanceShellAction;
  tab?: FinanceTabId;
}

export interface FeatureShowcaseItem {
  id: FeatureShowcaseId;
  mode: CaptureMode;
  modeLabel: string;
  shortLabel: string;
  title: string;
  outcome: string;
  examplePhrase: string;
  previewBadge: string;
  previewResult: string;
  video: FeatureVideoAsset;
  tourAnchor: TourAnchorId;
  guideTopic: ColibriGuideTopicId;
  tryAction: FeatureTryAction;
}

export const CAPTURE_MODE_META: Record<
  CaptureMode,
  { label: string; summary: string }
> = {
  photo: {
    label: "Foto",
    summary: "Tickets, facturas o capturas de tu banco",
  },
  voice: {
    label: "Notas de voz",
    summary: "Notas de voz estilo WhatsApp, incluso sin señal",
  },
  tap: {
    label: "Un toque",
    summary: "Abonos a deudas, inversiones, informes y Plan IA",
  },
};

export const COLIBRI_HERO_REEL = {
  id: "hero-reel",
  title: "Foto a un gasto, voz para pagos fijos y abonos en un toque con Colibrí",
  summary:
    "Mira en 15 segundos cómo se registra un ticket con foto, un gasto recurrente por voz y un abono a deuda en tiempo real.",
  video: {
    src: "/videos/features/hero-reel.mp4",
    poster: "/videos/features/hero-reel.jpg",
    captions: "/videos/features/hero-reel.vtt",
    durationSec: 15,
    aspect: "9:16" as const,
  },
} as const;

export const COLIBRI_FEATURE_SHOWCASE: readonly FeatureShowcaseItem[] = [
  {
    id: "receipt-photo",
    mode: "photo",
    modeLabel: "Foto",
    shortLabel: "Foto a gasto",
    title: "Toma foto a un ticket o captura",
    outcome:
      "Colibrí lee comercio, moneda, monto y categoría y descuenta el gasto sin llenar formularios.",
    examplePhrase: "Foto de ticket · Supermercado Q185.50",
    previewBadge: "Lectura con cámara IA",
    previewResult: "−Q185.50 · Supermercado · BAC Clásica",
    video: {
      src: "/videos/features/receipt-photo.mp4",
      poster: "/videos/features/receipt-photo.jpg",
      captions: "/videos/features/receipt-photo.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    tourAnchor: "quick-capture",
    guideTopic: "operaciones",
    tryAction: {
      label: "Tomar foto a un gasto",
      kind: "camera",
    },
  },
  {
    id: "voice-recurring",
    mode: "voice",
    modeLabel: "Nota de voz",
    shortLabel: "Nota de voz",
    title: "Envía notas de voz como en WhatsApp",
    outcome:
      "Mantén presionado el micrófono (o desliza arriba para candado), habla natural incluso sin señal y Colibrí registra tus gastos o pagos fijos al instante.",
    examplePhrase: "«Pago internet de Q295 cada día 10»",
    previewBadge: "Audio WhatsApp · Funciona offline",
    previewResult: "Compromiso mensual · Día 10 · Q295.00",
    video: {
      src: "/videos/features/voice-recurring.mp4",
      poster: "/videos/features/voice-recurring.jpg",
      captions: "/videos/features/voice-recurring.vtt",
      durationSec: 13,
      aspect: "9:16",
    },
    tourAnchor: "nav-suscripciones",
    guideTopic: "operaciones",
    tryAction: {
      label: "Dictar un pago fijo",
      kind: "voice",
    },
  },
  {
    id: "debt-payment",
    mode: "tap",
    modeLabel: "Voz o un toque",
    shortLabel: "Abonar deuda",
    title: "Regresa una deuda o registra un abono al instante",
    outcome:
      "Reduce el saldo pendiente con personas, préstamos o tarjetas bimoneda (Q y US$) y guarda el historial sin duplicar gastos.",
    examplePhrase: "«Le aboné Q500 a Juan desde BI Monetaria»",
    previewBadge: "Deudas y tarjetas Q / US$",
    previewResult: "Saldo Juan: Q1,500 → Q1,000 (−Q500.00)",
    video: {
      src: "/videos/features/debt-payment.mp4",
      poster: "/videos/features/debt-payment.jpg",
      captions: "/videos/features/debt-payment.vtt",
      durationSec: 13,
      aspect: "9:16",
    },
    tourAnchor: "nav-deudas",
    guideTopic: "deudas",
    tryAction: {
      label: "Ir a Deudas y abonos",
      kind: "tab",
      tab: "deudas",
    },
  },
  {
    id: "investments",
    mode: "tap",
    modeLabel: "Un toque",
    shortLabel: "Inversiones",
    title: "Entiende tus inversiones y cuánto te rinden al mes",
    outcome:
      "Lleva plazos fijos, fondos, acciones o negocios aparte de tu efectivo diario, con flujo mensual, aportes y tiempo de recuperación.",
    examplePhrase: "Plazo fijo Q10,000 · Rendimiento +Q75/mes",
    previewBadge: "Patrimonio productivo",
    previewResult: "Capital Q10,000 · Retorno +Q75.00/mes",
    video: {
      src: "/videos/features/investments.mp4",
      poster: "/videos/features/investments.jpg",
      captions: "/videos/features/investments.vtt",
      durationSec: 12,
      aspect: "9:16",
    },
    tourAnchor: "nav-inversiones",
    guideTopic: "inversiones",
    tryAction: {
      label: "Explorar Inversiones",
      kind: "tab",
      tab: "inversiones",
    },
  },
  {
    id: "reports",
    mode: "tap",
    modeLabel: "Un toque",
    shortLabel: "Informes",
    title: "Gráficas de 6 meses y categorías a color sin fórmulas",
    outcome:
      "Compara ingresos y gastos de los últimos 6 meses, revisa en qué categoría se fue tu dinero y controla tu Capital actual y Libre a 30 días en Inicio.",
    examplePhrase: "Flujo 6 meses · 6 categorías · Libre 30d",
    previewBadge: "Gráficas sin hojas de cálculo",
    previewResult: "Flujo 6m + dona por categoría al instante",
    video: {
      src: "/videos/features/reports.mp4",
      poster: "/videos/features/reports.jpg",
      captions: "/videos/features/reports.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    tourAnchor: "liquidity-card",
    guideTopic: "patrimonio",
    tryAction: {
      label: "Ver análisis y gráficas",
      kind: "tab",
      tab: "resumen",
    },
  },
  {
    id: "plan-ia",
    mode: "tap",
    modeLabel: "Un toque",
    shortLabel: "Plan IA",
    title: "Plan IA para salir de deudas y repartir tu ingreso",
    outcome:
      "Compara método Avalancha vs. Bola de nieve con tus tasas reales y te dice cuánto apartar en cada quincena.",
    examplePhrase: "Ruta libre de deuda · Ahorras meses e intereses",
    previewBadge: "Estrategia personalizada",
    previewResult: "Avalancha · −4 meses · Ahorro Q302.24",
    video: {
      src: "/videos/features/plan-ia.mp4",
      poster: "/videos/features/plan-ia.jpg",
      captions: "/videos/features/plan-ia.vtt",
      durationSec: 13,
      aspect: "9:16",
    },
    tourAnchor: "nav-estrategia",
    guideTopic: "plan_ia",
    tryAction: {
      label: "Ver Plan IA",
      kind: "tab",
      tab: "estrategia",
    },
  },
  {
    id: "card-scanner",
    mode: "photo",
    modeLabel: "Foto",
    shortLabel: "Escáner Q/US$",
    title: "Escanea tu estado de cuenta bancario en Q y US$",
    outcome:
      "Sube una captura de tu banca móvil y Colibrí lee saldos en quetzales y dólares, pago de contado, mínimo y fecha de corte.",
    examplePhrase: "Captura banca móvil · BAC Clásica •••• 4512",
    previewBadge: "OCR bimoneda Q / US$",
    previewResult: "Q2,480 + US$95 · Corte día 18 · Pago día 10",
    video: {
      src: "/videos/features/card-scanner.mp4",
      poster: "/videos/features/card-scanner.jpg",
      captions: "/videos/features/card-scanner.vtt",
      durationSec: 12,
      aspect: "9:16",
    },
    tourAnchor: "quick-capture",
    guideTopic: "deudas",
    tryAction: {
      label: "Escanear estado de cuenta",
      kind: "shell",
      shellAction: "open-scanner",
    },
  },
  {
    id: "receivables",
    mode: "tap",
    modeLabel: "Un toque",
    shortLabel: "Por cobrar",
    title: "Controla lo que clientes o amigos te deben",
    outcome:
      "Lleva tus cuentas por cobrar aparte de tus deudas, registra cobros parciales o totales y súmalos directo a tu banco.",
    examplePhrase: "Estudio Norte · Q2,400 → Abono 50%",
    previewBadge: "Cobros separados de deudas",
    previewResult: "+Q1,200.00 a BI Monetaria · Restan Q1,200",
    video: {
      src: "/videos/features/receivables.mp4",
      poster: "/videos/features/receivables.jpg",
      captions: "/videos/features/receivables.vtt",
      durationSec: 11,
      aspect: "9:16",
    },
    tourAnchor: "nav-deudas",
    guideTopic: "deudas",
    tryAction: {
      label: "Ir a Por cobrar",
      kind: "tab",
      tab: "cobrar",
    },
  },
  {
    id: "weekly-close",
    mode: "tap",
    modeLabel: "Un toque",
    shortLabel: "Radar y cierre",
    title: "Radar de vencimientos y cierre semanal en 2 min",
    outcome:
      "Ve qué vence hoy y esta semana antes de pagar recargos, y cuadra tus gastos variables y cobros en un solo panel.",
    examplePhrase: "Vence hoy · En 2d · Cierre semanal",
    previewBadge: "Alertas + Cierre en 2 min",
    previewResult: "Cero cargos por mora · Semana al día",
    video: {
      src: "/videos/features/weekly-close.mp4",
      poster: "/videos/features/weekly-close.jpg",
      captions: "/videos/features/weekly-close.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    tourAnchor: "liquidity-card",
    guideTopic: "operaciones",
    tryAction: {
      label: "Abrir cierre semanal",
      kind: "shell",
      shellAction: "open-weekly-close",
    },
  },
  {
    id: "calendar-gift",
    mode: "tap",
    modeLabel: "Incluido gratis",
    shortLabel: "Calendario",
    title: "Calendario de eventos y pagos incluido gratis",
    outcome:
      "Ve cortes y vencimientos de tarjetas, pagos fijos, deudas y cobros esperados junto a tus citas personales y avisos Push 24/7 sin consumir cuota IA.",
    examplePhrase: "Pago tarjeta BI + Cita contador 10:00 · Push 24/7",
    previewBadge: "Regalo incluido · 0 cuota IA",
    previewResult: "Eventos y pagos proyectados sin duplicados",
    video: {
      src: "/videos/features/calendar-gift.mp4",
      poster: "/videos/features/calendar-gift.jpg",
      captions: "/videos/features/calendar-gift.vtt",
      durationSec: 11,
      aspect: "9:16",
    },
    tourAnchor: "nav-calendario",
    guideTopic: "calendario",
    tryAction: {
      label: "Abrir mi Calendario",
      kind: "tab",
      tab: "calendario",
    },
  },
] as const;

const SHOWCASE_BY_ID = new Map<FeatureShowcaseId, FeatureShowcaseItem>(
  COLIBRI_FEATURE_SHOWCASE.map((item) => [item.id, item])
);

export function getFeatureShowcaseById(
  id: FeatureShowcaseId
): FeatureShowcaseItem {
  return SHOWCASE_BY_ID.get(id) ?? COLIBRI_FEATURE_SHOWCASE[0]!;
}

/**
 * Selects the two strongest real MP4 feature demos tailored to the user's
 * Day-0 onboarding goal so the welcome story proves value in under 30 seconds.
 */
export function getWelcomeDemoIdsForGoal(
  goal: OnboardingGoal | null | undefined
): readonly [FeatureShowcaseId, FeatureShowcaseId] {
  if (goal === "debt") {
    return ["card-scanner", "plan-ia"];
  }
  if (goal === "grow") {
    return ["investments", "reports"];
  }
  if (goal === "explore") {
    return ["receipt-photo", "card-scanner"];
  }
  return ["receipt-photo", "voice-recurring"];
}
