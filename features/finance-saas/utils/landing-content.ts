import {
  DEFAULT_FOUNDER_PRICE_GTQ,
  PROVISIONAL_PASS_HOURS,
  TRIAL_DURATION_DAYS,
} from "../types";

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
      "Cruza tu capital en banco, cuentas por cobrar, tarjetas y gastos fijos para saber cuánto dinero realmente puedes usar.",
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

export interface LandingComparisonRow {
  criterion: string;
  bankApp: string;
  spreadsheet: string;
  colibri: string;
}

export const COLIBRI_COMPARISON_ROWS: readonly LandingComparisonRow[] = [
  {
    criterion: "Tarjetas en Q y US$",
    bankApp: "Solo ves un banco a la vez",
    spreadsheet: "Tipo de cambio y cortes manuales",
    colibri: "Unifica BI, BAC y Banrural con fechas de corte",
  },
  {
    criterion: "Registro en la calle",
    bankApp: "No registra efectivo, tickets ni deudas personales",
    spreadsheet: "Se abandona al cuarto día",
    colibri: "Foto a un ticket, voz para pagos fijos o abono en 1 toque",
  },
  {
    criterion: "Liquidez real a 30 días",
    bankApp: "Solo muestra el saldo de hoy",
    spreadsheet: "Fórmulas frágiles que se desactualizan",
    colibri: "Cruza banco + por cobrar − tarjetas − fijos",
  },
  {
    criterion: "Privacidad bancaria",
    bankApp: "N/A",
    spreadsheet: "Archivo suelto sin respaldo cifrado",
    colibri: "Cero claves bancarias · Capturas OCR + RLS",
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
