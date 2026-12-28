import type { FinanceShellAction, FinanceTabId } from "../navigation";
import type { ColibriGuideTopicId } from "./colibri-guided-tour";

export type CaptureMode = "photo" | "voice" | "tap";

export type TourAnchorId =
  | "quick-capture"
  | "colibri-trigger"
  | "liquidity-card"
  | "nav-suscripciones"
  | "nav-deudas"
  | "nav-inversiones"
  | "nav-estrategia";

export type FeatureShowcaseId =
  | "receipt-photo"
  | "voice-recurring"
  | "debt-payment"
  | "investments"
  | "reports"
  | "plan-ia";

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
    label: "Voz",
    summary: "Gastos del día, pagos recurrentes o ingresos",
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
    modeLabel: "Voz",
    shortLabel: "Dictar recurrente",
    title: "Dicta un gasto recurrente una sola vez",
    outcome:
      "Queda guardado en tus compromisos mensuales, te avisa antes del cobro y se aparta de tu dinero libre.",
    examplePhrase: "«Pago internet de Q295 cada día 10»",
    previewBadge: "Dictado natural · 5 s",
    previewResult: "Compromiso mensual · Día 10 · Q295.00",
    video: {
      src: "/videos/features/voice-recurring.mp4",
      poster: "/videos/features/voice-recurring.jpg",
      captions: "/videos/features/voice-recurring.vtt",
      durationSec: 10,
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
      durationSec: 11,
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
      durationSec: 10,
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
    title: "Informes claros, cierre semanal y exportación",
    outcome:
      "Compara en qué se fue tu dinero frente al mes pasado, cierra tu semana en 2 minutos e imprime o exporta tu resumen.",
    examplePhrase: "Flujo del mes · Categorías · Cierre semanal",
    previewBadge: "Gráficas sin hojas de cálculo",
    previewResult: "Libre 30d Q3,550 · Cierre en 2 min",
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
      label: "Abrir cierre semanal",
      kind: "shell",
      shellAction: "open-weekly-close",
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
    previewResult: "−7 meses de deuda · Ahorro ~Q1,840",
    video: {
      src: "/videos/features/plan-ia.mp4",
      poster: "/videos/features/plan-ia.jpg",
      captions: "/videos/features/plan-ia.vtt",
      durationSec: 11,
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
] as const;

const SHOWCASE_BY_ID = new Map<FeatureShowcaseId, FeatureShowcaseItem>(
  COLIBRI_FEATURE_SHOWCASE.map((item) => [item.id, item])
);

export function getFeatureShowcaseById(
  id: FeatureShowcaseId
): FeatureShowcaseItem {
  return SHOWCASE_BY_ID.get(id) ?? COLIBRI_FEATURE_SHOWCASE[0]!;
}
