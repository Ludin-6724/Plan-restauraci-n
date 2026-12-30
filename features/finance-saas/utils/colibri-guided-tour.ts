import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import type { FeatureShowcaseId } from "./feature-showcase";

export type ColibriGuideTopicId =
  | "patrimonio"
  | "operaciones"
  | "deudas"
  | "calendario"
  | "inversiones"
  | "plan_ia";

export interface ColibriGuideTopic {
  id: ColibriGuideTopicId;
  shortLabel: string;
  title: string;
  videoId: FeatureShowcaseId;
  body: string;
}

export const COLIBRI_PRIVACY_NOTE =
  "Tus datos son 100% confidenciales y privados: solo tú tienes acceso y nunca pedimos contraseñas ni claves bancarias.";

export const COLIBRI_GUIDE_TOPICS: readonly ColibriGuideTopic[] = [
  {
    id: "patrimonio",
    shortLabel: "Patrimonio",
    title: "Patrimonio neto vs. Libre a 30 días",
    videoId: "reports",
    body: [
      "**1. Patrimonio neto y Liquidez libre**",
      "- **Patrimonio neto:** es la foto completa de tu posición real: `(Cuentas bancarias + Efectivo + Inversiones) − (Tarjetas de crédito + Deudas)`.",
      "- **Liquidez libre a 30 días:** es tu pisto disponible hoy menos los pagos confirmados de los próximos 30 días (tarjetas de contado, alquiler, servicios y cuotas). Te dice con claridad cuánto puedes gastar o ahorrar sin quedarte corto.",
      "- Puedes verlo siempre en la pestaña **Resumen** y comparar su evolución mes a mes en **Análisis y gráficas**.",
    ].join("\n"),
  },
  {
    id: "operaciones",
    shortLabel: "Día a día",
    title: "Operaciones diarias en 5 segundos",
    videoId: "receipt-photo",
    body: [
      "**2. Operaciones diarias (gastos e ingresos)**",
      "- **Por voz o chat con Colibrí:** toca el micrófono o escribe natural, por ejemplo: *«Gasté Q65 en almuerzo con efectivo»* o *«Recibí Q3,500 en Banrural»*.",
      "- **Pegando capturas:** puedes pegar o subir una captura de transferencia o compra bancaria y Colibrí prepara el borrador para confirmar en 1 toque.",
      "- **Manual:** usa el botón **Registrar** / **+** en cualquier momento. Cada movimiento actualiza el saldo de tu cuenta o tarjeta automáticamente.",
    ].join("\n"),
  },
  {
    id: "deudas",
    shortLabel: "Deudas",
    title: "Deudas, tarjetas y cuentas por cobrar",
    videoId: "debt-payment",
    body: [
      "**3. Deudas, tarjetas y cobros**",
      "- **Tarjetas de crédito:** registra cada tarjeta con su banco, últimos 4 dígitos, deuda (soporta Q y US$ juntos), día de corte y fecha de pago. Al pagar, dile *«Pagué el contado/mínimo de mi tarjeta»* y se descuenta de tu banco sin duplicar el gasto del mes.",
      "- **Deudas y préstamos:** en **Deudas** registras préstamos bancarios, cuotas o deudas personales. Cada abono reduce el saldo pendiente y lleva tu historial.",
      "- **Por cobrar:** lo que otras personas o clientes te deben se lleva aparte para que nunca se mezcle con tus deudas ni infle tu pisto disponible antes de cobrarlo.",
    ].join("\n"),
  },
  {
    id: "calendario",
    shortLabel: "Calendario",
    title: "Calendario de eventos y pagos (incluido gratis)",
    videoId: "voice-recurring",
    body: [
      "**4. Calendario integrado de eventos y pagos (regalo incluido)**",
      "- **Todo en un mismo lugar:** ve tus cortes y fechas límite de tarjetas, gastos fijos, deudas y cobros esperados junto a tus citas, reuniones y recordatorios personales.",
      "- **Avisos Push 24/7:** agenda eventos manuales o recurrentes con recordatorios a la hora exacta, 15 min, 1 hora o 1 día antes — **sin consumir tu cuota IA**.",
      "- **También por voz:** dile a Colibrí *«Recuérdame el martes a las 10 am llamar al contador»* y queda agendado con notificación automática.",
    ].join("\n"),
  },
  {
    id: "inversiones",
    shortLabel: "Inversiones",
    title: "Qué son las Inversiones en Colibrí",
    videoId: "investments",
    body: [
      "**4. Inversiones y activos productivos**",
      "- En la pestaña **Inversiones** registras el pisto que está trabajando para ti: ahorros a plazo, fondos, cripto/acciones o incluso **negocios y máquinas productivas**.",
      "- Puedes registrar **aportes**, **retiros** y **rendimientos/ingresos** o costos operativos de cada activo.",
      "- Su valor suma a tu **Patrimonio neto**, pero se mantiene separado de tu efectivo disponible diario para que no lo gastes por accidente.",
    ].join("\n"),
  },
  {
    id: "plan_ia",
    shortLabel: "Plan con IA",
    title: "Qué hace el Plan con IA y cómo aprovecharlo",
    videoId: "plan-ia",
    body: [
      "**5. Plan con IA (Colibrí IA) y cómo aprovecharlo**",
      "- **Estrategia financiera con IA (pestaña Plan):** analiza tus cuentas, tarjetas, tasas e ingresos para recomendarte qué deuda atacar primero (**Avalancha** para ahorrar intereses o **Bola de nieve** para ganar tracción rápida) y cuánto apartar en cada quincena.",
      "- **Escáner OCR:** sube capturas de tu banca en línea para actualizar saldos, fechas de corte y pagos mínimos sin teclear todo a mano (con protección contra ceros falsos en dólares tras el corte).",
      "- **Cierre semanal y alertas:** te avisa antes de cada corte o vencimiento y te ayuda a cuadrar tu semana en 2 minutos.",
      "- **Tip de cuota:** los formularios manuales, esta guía y las consultas de tus gráficas **no gastan cuota IA**; reserva tus consultas IA para dictar movimientos rápidos, escanear capturas y pedir tu estrategia.",
    ].join("\n"),
  },
] as const;

export function getColibriGuideTopic(id: ColibriGuideTopicId): ColibriGuideTopic {
  return (
    COLIBRI_GUIDE_TOPICS.find((t) => t.id === id) ?? COLIBRI_GUIDE_TOPICS[0]!
  );
}

export function buildGuidedStepIntro(
  step: GuidedOnboardingStep | "done",
  userName?: string
): string {
  const greeting = userName?.trim()
    ? `¡Hola, ${userName.trim()}!`
    : "¡Hola!";

  if (step === "liquid") {
    return [
      `${greeting} Vamos a configurar tu punto de partida paso a paso (toma ~2 minutos).`,
      `${COLIBRI_PRIVACY_NOTE}`,
      "",
      "**Paso 1 de 4 · Tu capital disponible:** ¿Con cuánto pisto cuentas hoy en efectivo o en cuentas bancarias (monetarias o de ahorro)?",
      "*(Por ejemplo: «Tengo Q4,000 en efectivo» o «Tengo Q6,500 en cuenta monetaria BI»)*",
    ].join("\n");
  }

  if (step === "card") {
    return [
      "**Paso 2 de 4 · Tarjetas de crédito:** Ahora podemos registrar tus tarjetas para controlar cortes, pagos mínimos y deuda real (en Q y US$).",
      "Puedes escribirme/dictarme **banco, últimos 4 dígitos y deuda actual** — o simplemente **pegar o subir una captura** de tu banca en línea.",
      "*(Por ejemplo: «Tengo tarjeta BI terminación 3383 y debo Q2,000» — o toca «No tengo tarjetas» para seguir)*",
    ].join("\n");
  }

  if (step === "obligations") {
    return [
      "**Paso 3 de 4 · Deudas y gastos fijos:** ¿Tienes préstamos/deudas o pagos fijos mensuales (alquiler, luz, internet, suscripciones) que quieras registrar para calcular tu **Libre a 30 días**?",
      "*(Por ejemplo: «Pago Q3,000 de alquiler el día 1» o «Le debo Q5,000 a Banrural y pago Q600 al mes»)*",
    ].join("\n");
  }

  if (step === "guide") {
    return [
      "**Paso 4 de 4 · Guía rápida de Colibrí Finanzas** *(no consume cuota IA)*",
      "Toca cualquiera de los 5 temas aquí abajo para ver cómo sacarle el máximo provecho a tu panel: **Patrimonio**, **Día a día**, **Deudas**, **Inversiones** y **Plan con IA**.",
    ].join("\n");
  }

  return "¡Configuración completada! Ya tienes tu panel listo y puedes volver a esta guía o al asistente guiado cuando quieras desde el menú de tu cuenta.";
}

export interface GuidedSavedItemSummary {
  kind: "liquid_cash" | "liquid_bank" | "credit_card" | "obligation" | "other";
  label?: string;
}

/**
 * Classifies a saved receipt/operation so the guided onboarding loop responds
 * contextually whether the item was auto-executed OR manually confirmed from DraftCard.
 */
export function classifySavedGuidedItem(params: {
  operationType?: string;
  accountType?: string | null;
  receiptTitle?: string;
  undoKind?: string;
}): GuidedSavedItemSummary {
  const titleNorm = (params.receiptTitle ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (params.operationType === "FINANCE_ACCOUNT") {
    if (params.accountType === "credit_card") {
      return { kind: "credit_card", label: params.receiptTitle };
    }
    if (params.accountType === "cash" || /\befectivo\b|\bcash\b/.test(titleNorm)) {
      return { kind: "liquid_cash", label: params.receiptTitle };
    }
    return { kind: "liquid_bank", label: params.receiptTitle };
  }

  if (
    params.operationType === "FINANCE_DEBT" ||
    params.operationType === "FINANCE_RECURRING"
  ) {
    return { kind: "obligation", label: params.receiptTitle };
  }

  // Fallback inference from autoExecutedReceipts (which carry undoTarget.kind + receiptTitle)
  if (params.undoKind === "FINANCE_ACCOUNT_CREATED" || params.undoKind === "FINANCE_ACCOUNT_RESTORE") {
    if (/\btarjeta\b|\bvisa\b|\bmastercard\b|\bamex\b|••••/.test(titleNorm)) {
      return { kind: "credit_card", label: params.receiptTitle };
    }
    if (/\befectivo\b|\bcash\b/.test(titleNorm)) {
      return { kind: "liquid_cash", label: params.receiptTitle };
    }
    return { kind: "liquid_bank", label: params.receiptTitle };
  }

  if (
    params.undoKind === "FINANCE_DEBT_CREATED" ||
    params.undoKind === "FINANCE_RECURRING_CREATED"
  ) {
    return { kind: "obligation", label: params.receiptTitle };
  }

  return { kind: "other", label: params.receiptTitle };
}

export interface GuidedPostSaveContext {
  /** Whether the user already has a cash account (before or including the item just saved). */
  hasCash?: boolean;
  /** Whether the user already has at least one bank checking/savings account. */
  hasBank?: boolean;
  /** Exact saved receipt detail (e.g. "Saldo Q210.00") to confirm back explicitly. */
  savedDetail?: string | null;
  /** Avoid repeating the confidentiality blurb once already shown in this thread. */
  privacyAlreadyShown?: boolean;
}

function extractSavedEntityLabel(receiptTitle?: string): string | null {
  if (!receiptTitle) return null;
  const cleaned = receiptTitle
    .replace(
      /^(?:Cuenta guardada|Cuenta actualizada|Tarjeta guardada|Deuda registrada|Pago recurrente registrado|Compromiso guardado)\s*[·•-]\s*/i,
      ""
    )
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Builds the exact next guided prompt after a save. Crucially NEVER advances
 * out of Step 1 (Capital), Step 2 (Tarjetas) or Step 3 (Deudas/fijos) until
 * the user explicitly confirms they are done with that step, and adapts to
 * what accounts the user ALREADY registered so it never asks redundant questions.
 */
export function buildGuidedPostSaveFollowUp(
  step: GuidedOnboardingStep | "done" | null,
  saved: GuidedSavedItemSummary,
  context?: GuidedPostSaveContext
): { message: string; markCardAdded?: boolean } | null {
  if (!step || step === "done" || step === "guide") return null;

  const entityName = extractSavedEntityLabel(saved.label);
  const detailText = context?.savedDetail?.trim() || null;
  const explicitConfirmation =
    entityName && detailText
      ? `Listo, guardé **${entityName}** (${detailText}).`
      : entityName
        ? `Listo, guardé **${entityName}**.`
        : null;

  if (step === "liquid") {
    if (saved.kind === "liquid_cash") {
      if (context?.hasBank) {
        return {
          message: [
            explicitConfirmation ?? "Listo, registré tu efectivo.",
            "¿Tienes **otra cuenta bancaria** que quieras sumar, o ya terminaste con tus cuentas para pasar a **Tarjetas de crédito**?",
          ].join("\n"),
        };
      }
      const privacyLine = context?.privacyAlreadyShown
        ? "¿Tienes **cuentas bancarias (monetarias o de ahorro)** donde manejes tu capital y que quieras sumar ahora?"
        : `¿Tienes **cuentas bancarias (monetarias o de ahorro)** donde manejes tu capital y que quieras sumar ahora? ${COLIBRI_PRIVACY_NOTE}`;
      return {
        message: [
          explicitConfirmation ?? "Listo, registré tu efectivo.",
          privacyLine,
          "Cuando termines de registrar tus cuentas, toca **«Listo con cuentas → Tarjetas»** o dímelo aquí.",
        ].join("\n"),
      };
    }
    if (saved.kind === "liquid_bank") {
      const nextQuestion = context?.hasCash
        ? "¿Tienes **otra cuenta bancaria** que quieras agregar, o ya terminaste con tus cuentas para pasar a **Tarjetas de crédito**?"
        : "¿Tienes **otra cuenta de ahorro, monetaria o efectivo** que quieras agregar, o ya terminaste con tus cuentas para pasar a **Tarjetas de crédito**?";
      return {
        message: [
          explicitConfirmation ?? "Cuenta bancaria registrada en tu capital.",
          nextQuestion,
        ].join("\n"),
      };
    }
    if (saved.kind === "credit_card") {
      return {
        message: `${explicitConfirmation ?? "Tarjeta registrada."} ¿Quieres agregar otra cuenta o tarjeta, o continuamos al siguiente paso?`,
        markCardAdded: true,
      };
    }
    return null;
  }

  if (step === "card") {
    if (saved.kind === "credit_card") {
      return {
        message: `${explicitConfirmation ?? "Tarjeta registrada."} ¿Tienes **otra tarjeta de crédito** que quieras agregar (por chat o captura), o ya terminaste con tarjetas para pasar a **Deudas y gastos fijos**?`,
        markCardAdded: true,
      };
    }
    return null;
  }

  if (step === "obligations") {
    if (saved.kind === "obligation") {
      return {
        message: `${explicitConfirmation ?? "Guardado."} ¿Agregamos **otra deuda o gasto fijo**, o pasamos a la **Guía rápida de Colibrí** para ver cómo usar patrimonio, operaciones diarias, inversiones y el plan con IA?`,
      };
    }
    return null;
  }

  return null;
}

/**
 * Zero-quota local detector for explicit step-completion phrases typed/dictated
 * during guided onboarding (e.g. "ya terminé con mis cuentas", "no tengo tarjetas").
 */
export function matchGuidedStepTransitionIntent(
  step: GuidedOnboardingStep | "done" | null,
  rawMessage: string
): GuidedOnboardingStep | "done" | null {
  if (!step || step === "done" || step === "guide") return null;
  // Never intercept messages containing numeric amounts (user is registering a real account/debt)
  if (/\d/.test(rawMessage)) return null;

  const norm = rawMessage
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!norm || norm.length > 70) return null;

  const explicitDone =
    /^(no|ninguna|ninguno|solo eso|eso es todo|ya termine|listo|siguiente|continuar|continuemos|pasemos|pasar|omitir|saltar|nada mas)$/.test(
      norm
    ) ||
    /\b(no tengo mas|ya termine|ya puse todas|ya estan todas|solo esa|solo esas|pasar a|pasemos a|siguiente paso|no quiero agregar|no tengo cuentas|no tengo tarjetas|no tengo deudas|no tengo gastos|por ahora no|ver guia|ver la guia)\b/.test(
      norm
    );

  if (!explicitDone) return null;

  if (step === "liquid") return "card";
  if (step === "card") return "obligations";
  if (step === "obligations") return "guide";
  return null;
}
