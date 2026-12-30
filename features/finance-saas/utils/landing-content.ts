import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
} from "../types";
import type { FeatureShowcaseId } from "./feature-showcase";

export interface LandingOutcomeItem {
  id: "voice" | "cards" | "liquidity";
  title: string;
  detail: string;
}

export interface LandingFaqItem {
  id: string;
  q: string;
  a: string;
}

export const COLIBRI_LANDING_OUTCOMES: readonly LandingOutcomeItem[] = [
  {
    id: "voice",
    title: "Dicta un gasto en 5 segundos",
    detail:
      "Habla o escribe «gasté Q85 en almuerzo» desde tu teléfono. Sin hojas de cálculo que se abandonan al cuarto día.",
  },
  {
    id: "cards",
    title: "Tarjetas en Q y US$ bajo control",
    detail:
      "Sube una captura de BI, BAC o Banrural y ve fecha de corte, pago contado y qué tarjeta conviene usar hoy para no regalar intereses.",
  },
  {
    id: "liquidity",
    title: "Tu liquidez libre a 30 días",
    detail:
      "Cruza tu capital en banco, cuentas por cobrar, tarjetas y gastos fijos para saber cuánto pisto realmente puedes usar.",
  },
] as const;

export const COLIBRI_LANDING_FAQ_ITEMS: readonly LandingFaqItem[] = [
  {
    id: "photo-and-voice-actions",
    q: "¿Qué puedo registrar exactamente con una foto o con mi voz?",
    a: "Con una foto puedes registrar tickets de compra, comprobantes de transferencia o estados de cuenta de BI, BAC y Banrural. Con tu voz puedes dictar gastos del día («Gasté Q85 en almuerzo»), pagos recurrentes («Pago internet Q295 cada día 10»), abonos a deudas («Le aboné Q500 a Juan») o aportes a tus inversiones.",
  },
  {
    id: "no-bank-passwords",
    q: "¿Necesito dar contraseñas o conectar mi banca en línea?",
    a: "No. Nunca pedimos claves ni accesos bancarios. Registras dictando por voz, escribiendo o subiendo una captura de pantalla para que la lectura automática (OCR) extraiga los montos.",
  },
  {
    id: "calendar-included",
    q: "¿El calendario de eventos y pagos tiene algún costo extra?",
    a: "No. El calendario viene incluido gratis como regalo para todos los usuarios: reúne automáticamente tus cortes y fechas límite de tarjetas, gastos fijos, deudas y cobros esperados junto a tus eventos personales, citas recurrentes y recordatorios Web Push sin gastar cuota IA.",
  },
  {
    id: "installable-pwa",
    q: "¿Funciona en Android y iPhone sin descargar nada de tiendas?",
    a: "Sí. Puedes instalar Colibrí Finanzas directo en tu pantalla de inicio en Android y iPhone (desde Safari) y abrirla a pantalla completa como una app normal.",
  },
  {
    id: "payment-methods",
    q: "¿Cómo pago después de los 14 días? ¿Aceptan tarjeta y transferencia?",
    a: `Tienes dos opciones por Q${DEFAULT_FOUNDER_PRICE_GTQ}/mes: cobro mensual automático con tarjeta Visa o Mastercard vía Recurrente (cancelas cuando quieras), o transferencia bancaria local en Guatemala (BI, Banrural, BAC) con 0% de comisión, donde subes tu boleta y recibes un pase provisional inmediato de ${PROVISIONAL_PASS_HOURS} horas mientras confirmamos el depósito.`,
  },
  {
    id: "data-ownership",
    q: "¿Qué pasa con mis datos si decido no continuar?",
    a: "Tu historial, cuentas y registros manuales siguen siendo tuyos y exportables en CSV o PDF. Si no renuevas, solo se pausan las funciones de voz IA, lectura OCR y Coach IA hasta que decidas reactivar.",
  },
] as const;

export const COLIBRI_TRUST_GUARANTEES = [
  "Sin contraseñas bancarias",
  "Aislamiento privado por usuario (RLS)",
  "Exportable a CSV y PDF",
  `Reembolso 7 días · ${TRIAL_DURATION_DAYS} días de prueba`,
] as const;

export const COLIBRI_TRUST_STRIP_ITEMS = [
  { label: "OCR para BI, BAC y Banrural (Q y US$)", highlight: true },
  { label: "Notas de voz estilo WhatsApp (offline)", highlight: true },
  { label: "Calendario de pagos y citas gratis", highlight: true },
  { label: "Cero claves bancarias · Privado (RLS)", highlight: false },
] as const;

export interface HowItWorksStep {
  stepNumber: "1" | "2" | "3";
  title: string;
  detail: string;
  sampleLabel: string;
  videoId: FeatureShowcaseId;
}

export const COLIBRI_HOW_IT_WORKS_STEPS: readonly HowItWorksStep[] = [
  {
    stepNumber: "1",
    title: "Registra con una foto o nota de voz",
    detail:
      "Toma foto a un ticket, sube una captura bancaria o graba una nota de voz estilo WhatsApp que funciona incluso sin señal.",
    sampleLabel: "Ticket Supermercado La Torre · −Q185.50",
    videoId: "receipt-photo",
  },
  {
    stepNumber: "2",
    title: "Colibrí ordena cuentas a color, tarjetas y pagos fijos",
    detail:
      "Personaliza bancos y tarjetas bimoneda en sliders, agrupa compromisos por estado y vincula pagos ya registrados sin duplicar gastos.",
    sampleLabel: "Nota de voz · «Pago internet Q295 cada día 10»",
    videoId: "voice-recurring",
  },
  {
    stepNumber: "3",
    title: "Sabes tu Libre a 30 días y tu cupo Disponible hoy",
    detail:
      "Inicio cruza tu capital y cobros contra tarjetas y fijos para darte gráficas 1-toque, topes por categoría y cuánto puedes gastar hoy.",
    sampleLabel: "Libre 30d + Cupo diario y gráficas en Inicio",
    videoId: "reports",
  },
] as const;

export type LandingPaymentMethodId = "card" | "transfer";

export interface LandingPaymentMethodOption {
  id: LandingPaymentMethodId;
  tabLabel: string;
  badge: string;
  priceGtq: number;
  headline: string;
  summary: string;
  steps: readonly [string, string, string];
}

export function buildColibriPaymentMethods(params?: {
  cardPriceGtq?: number;
  transferPriceGtq?: number;
}): Record<LandingPaymentMethodId, LandingPaymentMethodOption> {
  const transferPrice =
    params?.transferPriceGtq && params.transferPriceGtq > 0
      ? params.transferPriceGtq
      : DEFAULT_FOUNDER_PRICE_GTQ;
  const cardPrice =
    params?.cardPriceGtq && params.cardPriceGtq > 0
      ? params.cardPriceGtq
      : transferPrice;

  return {
    card: {
      id: "card",
      tabLabel: "Tarjeta mensual",
      badge: "Automático · Recurrente",
      priceGtq: cardPrice,
      headline: "Cobro mensual automático con Visa o Mastercard",
      summary:
        "Procesado en Guatemala vía Recurrente. Te olvidas de enviar boletas cada mes y cancelas en 1 clic cuando quieras.",
      steps: [
        "Activas con tu tarjeta Visa o Mastercard al terminar tus 14 días gratis",
        "Se renueva automáticamente mes a mes sin interrumpir tu asistente IA",
        "Cancelas o cambias de tarjeta en 1 clic desde tu cuenta, sin contratos",
      ],
    },
    transfer: {
      id: "transfer",
      tabLabel: "Transferencia bancaria",
      badge: `0% comisión · Pase ${PROVISIONAL_PASS_HOURS}h`,
      priceGtq: transferPrice,
      headline: "Transferencia bancaria local en Guatemala (0% comisión)",
      summary: `Transfiere mes a mes desde BI, BAC o Banrural sin usar tarjeta. Al subir tu boleta recibes acceso inmediato por ${PROVISIONAL_PASS_HOURS} horas mientras confirmamos.`,
      steps: [
        "Transfieres el mes desde tu banca en línea (BI, BAC o Banrural)",
        "Subes la captura o foto de tu boleta directo en Colibrí Finanzas",
        `Nuestro lector activa tu pase inmediato de ${PROVISIONAL_PASS_HOURS}h y acredita tus 30 días`,
      ],
    },
  };
}

export const COLIBRI_FOUNDER_PROMISE = {
  title: "Promesa directa del creador de Colibrí",
  body: `Empiezas con ${TRIAL_DURATION_DAYS} días gratis sin poner tarjeta. Si activas tu plan y en los primeros 7 días sientes que no te ahorra tiempo real, te devolvemos tu pago completo. Y si algún día pausas, tus cuentas, historial y exportación siguen siendo tuyos.`,
} as const;

export interface LandingComparisonRow {
  criterion: string;
  bankApp: string;
  spreadsheet: string;
  colibri: string;
}

export const COLIBRI_COMPARISON_ROWS: readonly LandingComparisonRow[] = [
  {
    criterion: "Tarjetas bimoneda (Q y US$)",
    bankApp: "Solo ves un banco a la vez",
    spreadsheet: "Tipo de cambio y cortes manuales",
    colibri: "Sliders con colores propios, OCR BI/BAC/Banrural y mejor tarjeta hoy",
  },
  {
    criterion: "Registro en la calle",
    bankApp: "No registra efectivo, tickets ni deudas personales",
    spreadsheet: "Se abandona al cuarto día",
    colibri: "Notas de voz estilo WhatsApp (offline), foto a tickets y 0 cuota en consultas",
  },
  {
    criterion: "Pagos fijos y deudas",
    bankApp: "Sin control unificado de vencimientos",
    spreadsheet: "Fácil duplicar pagos o olvidar cuotas",
    colibri: "Agrupados por estado con «Vincular sin duplicar» e historial completo",
  },
  {
    criterion: "Liquidez real y cupo diario",
    bankApp: "Solo muestra el saldo de hoy",
    spreadsheet: "Fórmulas frágiles que se desactualizan",
    colibri: "Cruza banco + por cobrar − tarjetas − fijos para tu Libre 30d y Disponible hoy",
  },
  {
    criterion: "Calendario y privacidad",
    bankApp: "Sin agenda personal ni avisos cruzados",
    spreadsheet: "Archivo suelto sin alertas ni cifrado",
    colibri: "Calendario incluido gratis (Push 24/7) · Cero claves bancarias + RLS",
  },
] as const;

/** Translates raw Supabase / browser auth errors into clear, actionable Spanish guidance. */
export function translateAuthErrorEs(rawMessage?: string | null): string {
  const msg = (rawMessage ?? "").trim();
  const lower = msg.toLowerCase();

  if (!msg) {
    return "No pudimos completar el acceso. Revisa tu conexión e intenta de nuevo.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests") || lower.includes("over_email_send_rate_limit")) {
    return "Enviamos varios enlaces hace poco. Espera 60 segundos antes de pedir otro o entra directo con Google.";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "Ese correo no parece válido. Revísalo (ej. nombre@correo.com) e intenta de nuevo.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network") || lower.includes("fetch")) {
    return "Sin respuesta de red. Verifica tu conexión a internet e intenta de nuevo.";
  }
  if (lower.includes("provider is not enabled") || lower.includes("oauth")) {
    return "El acceso con Google no respondió en este momento. Puedes entrar de inmediato con tu correo electrónico.";
  }
  if (lower.includes("supabase no configurado")) {
    return "La autenticación aún no está configurada en este entorno.";
  }
  // Keep already-Spanish validation messages intact.
  if (/[áéíóúñ¿¡]/i.test(msg)) {
    return msg;
  }
  return "No pudimos iniciar sesión ahora mismo. Intenta de nuevo o usa el otro método de acceso.";
}
