import type { OnboardingGoal } from "@/features/finance/types";
import type { FinanceShellAction, FinanceTabId } from "../navigation";
import type { ColibriGuideTopicId } from "./colibri-guided-tour";

export type CaptureMode = "photo" | "voice" | "tap";

export type ShowcaseGroupId = "capture" | "accounts" | "planning";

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
  | "colibri-smart-chat"
  | "accounts-hub"
  | "card-scanner"
  | "payables-hub"
  | "debt-payment"
  | "receivables"
  | "reports"
  | "weekly-close"
  | "investments"
  | "plan-ia"
  | "calendar-gift";

export interface FeatureVideoAsset {
  src: string;
  poster: string;
  captions: string;
  durationSec: number;
  aspect: "9:16" | "16:9";
}

export interface FeatureVideoChapter {
  timeSec: number;
  label: string;
  detail: string;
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
  showcaseGroup: ShowcaseGroupId;
  modeLabel: string;
  shortLabel: string;
  title: string;
  outcome: string;
  examplePhrase: string;
  previewBadge: string;
  previewResult: string;
  isNew?: boolean;
  video: FeatureVideoAsset;
  chapters: readonly [
    FeatureVideoChapter,
    FeatureVideoChapter,
    FeatureVideoChapter,
  ];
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
    label: "Voz y Chat",
    summary: "Notas de voz estilo WhatsApp, 0 cuota y memoria",
  },
  tap: {
    label: "Un toque",
    summary: "Cuentas a color, pagos fijos, informes y Plan IA",
  },
};

export const SHOWCASE_GROUP_META: ReadonlyArray<{
  id: "all" | ShowcaseGroupId;
  label: string;
}> = [
  { id: "all", label: "Todas" },
  { id: "capture", label: "Foto y Voz IA" },
  { id: "accounts", label: "Cuentas y fijos" },
  { id: "planning", label: "Análisis y Plan" },
];

export const COLIBRI_HERO_REEL = {
  id: "hero-reel",
  title: "Foto a un gasto, notas de voz, cuentas a color e Inicio en vivo",
  summary:
    "Mira en 15 segundos los 4 flujos reales de Colibrí Finanzas: lectura de tickets con foto, notas de voz estilo WhatsApp, cuentas con sliders y colores, y tu panel Inicio con Libre a 30 días.",
  video: {
    src: "/videos/features/hero-reel.mp4",
    poster: "/videos/features/hero-reel.jpg",
    captions: "/videos/features/hero-reel.vtt",
    durationSec: 15,
    aspect: "9:16" as const,
  },
  chapters: [
    {
      timeSec: 0,
      label: "Foto a ticket",
      detail: "Adjunta tu ticket y registra el gasto con tarjeta BAC al instante.",
    },
    {
      timeSec: 3.75,
      label: "Nota de voz",
      detail: "Graba estilo WhatsApp con onda en vivo y crea pagos fijos.",
    },
    {
      timeSec: 7.5,
      label: "Cuentas y colores",
      detail: "Desliza tus cuentas y tarjetas bimoneda con colores propios.",
    },
    {
      timeSec: 11.25,
      label: "Inicio y gráficas",
      detail: "Ve tu Libre a 30 días, gráficas y cupo disponible hoy.",
    },
  ] as readonly FeatureVideoChapter[],
} as const;

export const COLIBRI_FEATURE_SHOWCASE: readonly FeatureShowcaseItem[] = [
  {
    id: "receipt-photo",
    mode: "photo",
    showcaseGroup: "capture",
    modeLabel: "Foto",
    shortLabel: "Foto a gasto",
    title: "Toma foto a un ticket o captura",
    outcome:
      "Toca tu Colibrí flotante, sube el ticket y la IA lee comercio, moneda, monto y categoría para descontarlo sin llenar formularios.",
    examplePhrase: "Foto de ticket · Supermercado La Torre Q185.50",
    previewBadge: "Lectura con cámara IA",
    previewResult: "−Q185.50 · Supermercado · BAC Clásica",
    video: {
      src: "/videos/features/receipt-photo.mp4",
      poster: "/videos/features/receipt-photo.jpg",
      captions: "/videos/features/receipt-photo.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Abre Colibrí flotante",
        detail: "Desde Inicio tocas la mascota flotante y adjuntas tu ticket.",
      },
      {
        timeSec: 3.5,
        label: "Lectura OCR en vivo",
        detail: "Extrae Supermercado La Torre, Q185.50 y tarjeta BAC ••••4512.",
      },
      {
        timeSec: 7,
        label: "Confirmación en 1 toque",
        detail: "Guarda el movimiento y actualiza tu deuda y Libre a 30 días.",
      },
    ],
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
    showcaseGroup: "capture",
    modeLabel: "Nota de voz",
    shortLabel: "Nota de voz",
    title: "Envía notas de voz como en WhatsApp",
    outcome:
      "Graba con onda en vivo y modo manos libres, transcribe en tu dispositivo incluso sin señal y programa gastos o pagos fijos en segundos.",
    examplePhrase: "«Pago internet de Q295 cada día 10 con BI Monetaria»",
    previewBadge: "Audio WhatsApp · Transcripción local",
    previewResult: "Gasto recurrente · Internet · Día 10 · Q295.00",
    video: {
      src: "/videos/features/voice-recurring.mp4",
      poster: "/videos/features/voice-recurring.jpg",
      captions: "/videos/features/voice-recurring.vtt",
      durationSec: 14,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Grabadora estilo WhatsApp",
        detail: "Toca el micrófono para modo manos libres con onda en vivo de 60 fps.",
      },
      {
        timeSec: 5.5,
        label: "Burbuja de audio + motor local",
        detail: "Envía tu nota de voz reproducible mientras se transcribe en tu equipo.",
      },
      {
        timeSec: 10,
        label: "Compromiso guardado",
        detail: "Internet Q295.00 queda agendado cada día 10 con avisos automáticos.",
      },
    ],
    tourAnchor: "colibri-trigger",
    guideTopic: "operaciones",
    tryAction: {
      label: "Enviar nota de voz",
      kind: "voice",
    },
  },
  {
    id: "colibri-smart-chat",
    mode: "voice",
    showcaseGroup: "capture",
    modeLabel: "0 cuota + Memoria",
    shortLabel: "Chat 0 cuota",
    title: "Consultas instantáneas (0 cuota), Memoria y Búsqueda",
    outcome:
      "Pregunta qué tarjeta o pago vence pronto y recibe respuesta al instante sin gastar cuota IA. Guarda tus reglas en Memoria y busca en tu historial.",
    examplePhrase: "«¿Qué tarjeta o pago vence pronto?» · Memoria · Lupa",
    previewBadge: "Instantáneo · 0 cuota IA",
    previewResult: "Respuesta en <180ms + Memoria personal + Búsqueda local",
    isNew: true,
    video: {
      src: "/videos/features/colibri-smart-chat.mp4",
      poster: "/videos/features/colibri-smart-chat.jpg",
      captions: "/videos/features/colibri-smart-chat.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Respuesta en 0 cuota IA",
        detail: "Consulta vencimientos en vivo sin descontar tu cuota mensual.",
      },
      {
        timeSec: 4,
        label: "Memoria de Colibrí",
        detail: "Abre el ícono de cerebro y guarda bancos, fechas o reglas de ahorro.",
      },
      {
        timeSec: 7.5,
        label: "Búsqueda en historial",
        detail: "Toca la lupa para ubicar gastos, tarjetas o notas en milisegundos.",
      },
    ],
    tourAnchor: "colibri-trigger",
    guideTopic: "operaciones",
    tryAction: {
      label: "Probar consulta instantánea",
      kind: "voice",
    },
  },
  {
    id: "accounts-hub",
    mode: "tap",
    showcaseGroup: "accounts",
    modeLabel: "Nuevo hub",
    shortLabel: "Cuentas y colores",
    title: "Cuentas con sliders, colores propios y favoritas",
    outcome:
      "Navega tu deck Patrimonio en vivo, desliza bancos y tarjetas bimoneda, personaliza cada cuenta entre 8 colores y fija tus favoritas para Inicio.",
    examplePhrase: "Sliders BI · Banrural · BAC Clásica · 8 paletas",
    previewBadge: "Colores + Favoritas + Patrimonio",
    previewResult: "Acceso rápido en Inicio + tarjetas a color",
    isNew: true,
    video: {
      src: "/videos/features/accounts-hub.mp4",
      poster: "/videos/features/accounts-hub.jpg",
      captions: "/videos/features/accounts-hub.vtt",
      durationSec: 12,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Patrimonio y slider de cuentas",
        detail: "Revisa tu saldo en vivo y desliza entre BI, Banrural y efectivo.",
      },
      {
        timeSec: 3.8,
        label: "Personaliza color en 1 toque",
        detail: "Abre la paleta y asigna el tono que mejor distingue cada banco.",
      },
      {
        timeSec: 7.5,
        label: "Slider de tarjetas bimoneda",
        detail: "Compara uso, corte, pago contado y límite en Q y US$.",
      },
    ],
    tourAnchor: "accounts-hub",
    guideTopic: "patrimonio",
    tryAction: {
      label: "Explorar Cuentas y tarjetas",
      kind: "tab",
      tab: "tarjetas",
    },
  },
  {
    id: "card-scanner",
    mode: "photo",
    showcaseGroup: "capture",
    modeLabel: "Foto OCR",
    shortLabel: "Escáner Q/US$",
    title: "Escanea tu estado de cuenta bancario en Q y US$",
    outcome:
      "Sube una captura de tu banca móvil y Colibrí lee saldos en quetzales y dólares, pago de contado, mínimo, disponible y fecha de corte.",
    examplePhrase: "Captura banca móvil · BAC Clásica •••• 4512",
    previewBadge: "OCR bimoneda Q / US$",
    previewResult: "Q2,480 + US$95 · Contado Q2,150 · Disponible Q8,783",
    video: {
      src: "/videos/features/card-scanner.mp4",
      poster: "/videos/features/card-scanner.jpg",
      captions: "/videos/features/card-scanner.vtt",
      durationSec: 11,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Elige tu tarjeta y abre Captura",
        detail: "Desde el nuevo carrusel de tarjetas tocas Captura en BAC Clásica.",
      },
      {
        timeSec: 3.8,
        label: "Lectura bimoneda automática",
        detail: "Analiza saldos en quetzales y dólares, pago mínimo y fecha límite.",
      },
      {
        timeSec: 7.6,
        label: "Tarjeta actualizada al instante",
        detail: "Confirma en un toque sin teclear una sola cifra manual.",
      },
    ],
    tourAnchor: "accounts-hub",
    guideTopic: "deudas",
    tryAction: {
      label: "Escanear estado de cuenta",
      kind: "shell",
      shellAction: "open-scanner",
    },
  },
  {
    id: "payables-hub",
    mode: "tap",
    showcaseGroup: "accounts",
    modeLabel: "Por estado",
    shortLabel: "Pagos fijos",
    title: "Pagos fijos agrupados y «Vincular sin duplicar»",
    outcome:
      "Ordena alquiler, servicios y suscripciones en Pendientes y Pagados, vincula pagos ya anotados en Movimientos sin duplicarlos y revisa su historial.",
    examplePhrase: "Agua potable Q115 detectado → Vincular sin duplicar",
    previewBadge: "Sin duplicados + Historial",
    previewResult: "Marcado al día + Historial (3) de alquiler visible",
    isNew: true,
    video: {
      src: "/videos/features/payables-hub.mp4",
      poster: "/videos/features/payables-hub.jpg",
      captions: "/videos/features/payables-hub.vtt",
      durationSec: 8,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Progreso mensual por estado",
        detail: "Ve cuánto llevas pagado en el mes y qué vence en los próximos 30d.",
      },
      {
        timeSec: 2.8,
        label: "Vincular sin duplicar",
        detail: "Detecta un gasto ya registrado en Movimientos y lo enlaza en 1 toque.",
      },
      {
        timeSec: 5.2,
        label: "Historial de pagos desplegable",
        detail: "Consulta fechas, montos y cuenta usada en cada ciclo anterior.",
      },
    ],
    tourAnchor: "payables-hub",
    guideTopic: "deudas",
    tryAction: {
      label: "Abrir Pagos fijos",
      kind: "tab",
      tab: "suscripciones",
    },
  },
  {
    id: "debt-payment",
    mode: "tap",
    showcaseGroup: "accounts",
    modeLabel: "Voz o un toque",
    shortLabel: "Abonar deuda",
    title: "Consolida deudas y registra abonos al instante",
    outcome:
      "Visualiza la proporción tarjetas vs. deudas generales y tu porcentaje pagado; registra abonos que descuentan tu banco sin duplicar gastos.",
    examplePhrase: "«Le aboné Q500 a Juan desde BI Monetaria»",
    previewBadge: "Deudas consolidadas Q / US$",
    previewResult: "Saldo Juan: Q1,500 → Q1,000 (60% pagado)",
    video: {
      src: "/videos/features/debt-payment.mp4",
      poster: "/videos/features/debt-payment.jpg",
      captions: "/videos/features/debt-payment.vtt",
      durationSec: 12,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Panorama consolidado de deudas",
        detail: "Barra visual Tarjetas vs. Generales y avance pagado total.",
      },
      {
        timeSec: 4,
        label: "Dicta o anota el abono",
        detail: "Indicas el abono de Q500 a Juan desde BI Monetaria.",
      },
      {
        timeSec: 8.2,
        label: "Saldo y progreso actualizados",
        detail: "La deuda baja a Q1,000.00 (60% pagado) sin duplicar el gasto.",
      },
    ],
    tourAnchor: "debts-hub",
    guideTopic: "deudas",
    tryAction: {
      label: "Ir a Deudas y abonos",
      kind: "tab",
      tab: "deudas",
    },
  },
  {
    id: "receivables",
    mode: "tap",
    showcaseGroup: "accounts",
    modeLabel: "Un toque",
    shortLabel: "Por cobrar",
    title: "Controla lo que clientes o amigos te deben",
    outcome:
      "Ve tu dinero por cobrar directo desde Inicio, entra a la vista completa y registra abonos parciales o totales acreditándolos directo a tu banco.",
    examplePhrase: "Inicio → Estudio Norte Q2,400 → Abono 50%",
    previewBadge: "Cobros visibles en Inicio",
    previewResult: "+Q1,200.00 a BI Monetaria · Avance 50%",
    video: {
      src: "/videos/features/receivables.mp4",
      poster: "/videos/features/receivables.jpg",
      captions: "/videos/features/receivables.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Dinero por cobrar en Inicio",
        detail: "Tarjeta verde en Inicio mostrando cobros próximos y respiro 30d.",
      },
      {
        timeSec: 3.4,
        label: "Registrar abono 50% en 1 toque",
        detail: "Selecciona Estudio Norte y aplica Abono 50% hacia BI Monetaria.",
      },
      {
        timeSec: 6.8,
        label: "Progreso y banco al día",
        detail: "El cobro sube al 50% y el dinero entra a tu capital disponible.",
      },
    ],
    tourAnchor: "debts-hub",
    guideTopic: "deudas",
    tryAction: {
      label: "Ir a Por cobrar",
      kind: "tab",
      tab: "cobrar",
    },
  },
  {
    id: "reports",
    mode: "tap",
    showcaseGroup: "planning",
    modeLabel: "Inicio en vivo",
    shortLabel: "Inicio y gráficas",
    title: "Inicio a color, gráficas 1-toque y Disponible hoy",
    outcome:
      "Revisa tu Capital actual, Libre a 30 días, cuentas favoritas, flujo de 6 meses, dona de categorías y tu cupo Disponible para gastar hoy con topes.",
    examplePhrase: "Flujo 6m · Dona de gastos · Cupo diario y topes",
    previewBadge: "KPIs + Gráficas + Topes",
    previewResult: "Claridad mensual y cupo diario sin hojas de cálculo",
    video: {
      src: "/videos/features/reports.mp4",
      poster: "/videos/features/reports.jpg",
      captions: "/videos/features/reports.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "KPIs a color y Libre 30d",
        detail: "Capital actual con chips de cuentas favoritas y flujo del mes.",
      },
      {
        timeSec: 3.4,
        label: "Gráficas en 1 toque en Inicio",
        detail: "Cambia entre Flujo 6m y la dona de Gastos por categoría.",
      },
      {
        timeSec: 6.8,
        label: "Disponible hoy y Topes del mes",
        detail: "Ve tu cupo diario seguro y el avance de cada categoría.",
      },
    ],
    tourAnchor: "liquidity-card",
    guideTopic: "patrimonio",
    tryAction: {
      label: "Ver Inicio y gráficas",
      kind: "tab",
      tab: "resumen",
    },
  },
  {
    id: "weekly-close",
    mode: "tap",
    showcaseGroup: "planning",
    modeLabel: "Un toque",
    shortLabel: "Radar y cierre",
    title: "Radar de vencimientos y cierre semanal en 2 min",
    outcome:
      "Ve qué vence hoy y esta semana antes de pagar recargos, y cuadra tus gastos variables, cobros y saldos líquidos en un solo panel sin gastar cuota IA.",
    examplePhrase: "Vence hoy · En 2d · Cierre semanal (0 cuota)",
    previewBadge: "Alertas + Cierre en 2 min",
    previewResult: "Cero cargos por mora · Semana al día",
    video: {
      src: "/videos/features/weekly-close.mp4",
      poster: "/videos/features/weekly-close.jpg",
      captions: "/videos/features/weekly-close.vtt",
      durationSec: 10,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Radar de próximos 30 días",
        detail: "Marca en rojo lo que vence hoy y en amarillo los próximos pagos.",
      },
      {
        timeSec: 3.6,
        label: "Abre el Cierre semanal",
        detail: "Reúne pagos próximos y recibos variables como Energía eléctrica.",
      },
      {
        timeSec: 7,
        label: "Cobros y saldos líquidos",
        detail: "Confirma cobros de la semana y ajusta saldos en 2 minutos.",
      },
    ],
    tourAnchor: "liquidity-card",
    guideTopic: "operaciones",
    tryAction: {
      label: "Abrir cierre semanal",
      kind: "shell",
      shellAction: "open-weekly-close",
    },
  },
  {
    id: "investments",
    mode: "tap",
    showcaseGroup: "planning",
    modeLabel: "Un toque",
    shortLabel: "Inversiones",
    title: "Entiende tus inversiones y cuánto te rinden al mes",
    outcome:
      "Lleva plazos fijos, fondos, acciones o equipos productivos aparte de tu efectivo diario, con desglose de 6 meses y avance de recuperación.",
    examplePhrase: "Plazo fijo Q10,000 · Rendimiento +Q75/mes",
    previewBadge: "Patrimonio productivo",
    previewResult: "Capital Q10,000 · Desglose 6 meses · ROI +3%",
    video: {
      src: "/videos/features/investments.mp4",
      poster: "/videos/features/investments.jpg",
      captions: "/videos/features/investments.vtt",
      durationSec: 11,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Resumen de flujo productivo",
        detail: "Capital invertido y retorno mensual aparte de tu efectivo diario.",
      },
      {
        timeSec: 3.8,
        label: "Desglose de últimos 6 meses",
        detail: "Despliega rendimientos mes a mes en Plazo Fijo BI 9%.",
      },
      {
        timeSec: 7.6,
        label: "Activos y recuperación",
        detail: "Mide cuánto falta para recuperar el capital de cada equipo o proyecto.",
      },
    ],
    tourAnchor: "investments-hub",
    guideTopic: "inversiones",
    tryAction: {
      label: "Explorar Inversiones",
      kind: "tab",
      tab: "inversiones",
    },
  },
  {
    id: "plan-ia",
    mode: "tap",
    showcaseGroup: "planning",
    modeLabel: "Un toque",
    shortLabel: "Plan IA",
    title: "Plan IA para salir de deudas y repartir tu ingreso",
    outcome:
      "Compara método Avalancha vs. Bola de nieve con tus tasas reales, simula tu abono extra y descubre cuánto apartar en cada quincena.",
    examplePhrase: "Avalancha +Q2,000/mes · Libre May 2027 (−4m)",
    previewBadge: "Estrategia personalizada",
    previewResult: "Ahorro estimado Q373.21 en intereses · −4 meses",
    video: {
      src: "/videos/features/plan-ia.mp4",
      poster: "/videos/features/plan-ia.jpg",
      captions: "/videos/features/plan-ia.vtt",
      durationSec: 12,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Avalancha vs. Bola de nieve",
        detail: "Compara qué orden de pagos te ahorra más meses e intereses.",
      },
      {
        timeSec: 4.5,
        label: "Simula tu abono extra",
        detail: "Ve cambiar en vivo la fecha libre de deudas y la curva de saldo.",
      },
      {
        timeSec: 8.6,
        label: "Simulador Reparto y Gasto",
        detail: "Reparte automáticamente tu ingreso quincenal sin adivinar.",
      },
    ],
    tourAnchor: "strategy-hub",
    guideTopic: "plan_ia",
    tryAction: {
      label: "Ver Plan IA",
      kind: "tab",
      tab: "estrategia",
    },
  },
  {
    id: "calendar-gift",
    mode: "tap",
    showcaseGroup: "planning",
    modeLabel: "Incluido gratis",
    shortLabel: "Calendario",
    title: "Calendario de eventos y pagos incluido gratis",
    outcome:
      "Reúne cortes y pagos de tarjetas, gastos fijos, deudas y cobros junto a tus citas personales con recordatorios Push 24/7 sin consumir cuota IA.",
    examplePhrase: "Pago Netflix + Cita con contador · Push 24/7",
    previewBadge: "Regalo incluido · 0 cuota IA",
    previewResult: "Eventos y pagos proyectados sin duplicados",
    video: {
      src: "/videos/features/calendar-gift.mp4",
      poster: "/videos/features/calendar-gift.jpg",
      captions: "/videos/features/calendar-gift.vtt",
      durationSec: 11,
      aspect: "9:16",
    },
    chapters: [
      {
        timeSec: 0,
        label: "Pagos y citas en un calendario",
        detail: "Filtra solo Pagos y cobros o ve tu mes completo a color.",
      },
      {
        timeSec: 3.8,
        label: "Agenda diaria unificada",
        detail: "Revisa vencimientos del día junto a tus reuniones personales.",
      },
      {
        timeSec: 7.4,
        label: "Agenda en segundos (0 cuota)",
        detail: "Crea «Cita con contador» con aviso Push 24/7 al instante.",
      },
    ],
    tourAnchor: "calendar-hub",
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
    return ["accounts-hub", "investments"];
  }
  if (goal === "explore") {
    return ["receipt-photo", "colibri-smart-chat"];
  }
  return ["receipt-photo", "voice-recurring"];
}
