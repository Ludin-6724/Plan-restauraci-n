import type { ActionPlanBlueprint, ActionStepCategory } from "../types";

export const ENTREGA_B_BLUEPRINT_KEY = "entrega_b_saas_finanzas" as const;

export interface ActionPlanTemplateStep {
  phase_number: number;
  phase_label: string;
  title: string;
  hint: string;
  category: ActionStepCategory;
  is_weekly_focus: boolean;
  unlock_blueprint_key?: string | null;
  sort_order: number;
}

export interface ActionPlanTemplate {
  slug: string;
  title: string;
  description: string;
  target_price_gtq: number;
  target_clients: number;
  steps: ActionPlanTemplateStep[];
}

export const ACTION_PLAN_BLUEPRINTS: Record<string, ActionPlanBlueprint> = {
  [ENTREGA_B_BLUEPRINT_KEY]: {
    key: ENTREGA_B_BLUEPRINT_KEY,
    badge: "Entrega B desbloqueada",
    title: "Plan técnico listo: Entrega B (SaaS Finanzas PWA)",
    subtitle:
      "Ya validaste interés real. Este es el plan exacto para aislar Finanzas como PWA independiente y proteger tu margen de IA antes de dar acceso a clientes externos.",
    summary:
      "Reutiliza este mismo repositorio sin duplicar mantenimiento: host PWA dedicado a Finanzas, cuotas mensuales de Gemini por usuario y control de acceso por suscripción/trial.",
    economicsNote:
      "Costo tope IA con cuotas: ~Q3.67/usuario/mes · Fundador Q49/mes (Q38–Q43 neto) · Punto de equilibrio infra Pro (Q357): 10 clientes.",
    deliverables: [
      {
        id: "migration-036",
        title: "1. Migración 036_finance_subscriptions_and_quotas.sql",
        scope: "supabase/migrations/",
        detail:
          "Crea public.finance_subscriptions (plan_code: trial/founder/standard/suspended, límites mensuales de chat/OCR/coach y fechas de vigencia). RLS estricto: authenticated solo tiene SELECT sobre su fila; las altas y renovaciones corren únicamente en servidor.",
      },
      {
        id: "quota-guard",
        title: "2. Guard de cuotas IA por usuario",
        scope: "features/ai-agent/services/quota-guard.ts + endpoints IA",
        detail:
          "Consulta consumo del mes en ai_usage_logs antes de invocar Gemini en /api/ai/parse-intent, /api/finance/statement-ocr y /api/finance/stewardship. Límites por defecto: Trial (30 chat · 5 OCR · 4 coach) y Pago (150 chat · 20 OCR · 10 coach). Responde HTTP 429 amigable sin afectar el registro manual.",
      },
      {
        id: "finance-pwa-host",
        title: "3. Host PWA independiente para Finanzas",
        scope: "proxy.ts + lib/pwa/host-manifest.ts",
        detail:
          "Detecta host dedicado (NEXT_PUBLIC_FINANCE_HOSTS o subdominio finanzas*), reescribe / hacia /finanzas, emite manifiesto WebAPK propio y redirige rutas personales de Bosque (/rutina, /diario, /trading, /panico, /santidad, /palabra, /software) de vuelta a /finanzas.",
      },
      {
        id: "minimal-shell-colibri",
        title: "4. Shell minimalista y Colibrí solo Finanzas",
        scope: "AppShell.tsx + AppNav.tsx + context-scope.ts",
        detail:
          "En el host de Finanzas oculta módulos personales/espirituales/trading, deja navegación limpia (Finanzas, Colibrí, Tema y estado de cuota/plan) y fuerza scope.finance = true en Colibrí para nunca hidratar dominios ajenos.",
      },
      {
        id: "cron-subscription-filter",
        title: "5. Filtro de cuentas activas en cron jobs",
        scope: "app/api/schedules/finance-stewardship + finance-reminders",
        detail:
          "Procesa únicamente usuarios con suscripción active o trialing (además del propietario) para evitar ejecuciones y gasto fantasma de IA en cuentas vencidas.",
      },
    ],
    verificationChecklist: [
      "Ejecutar npm test (pruebas unitarias de quota-guard y host-manifest) + npm run lint + npm run lint:theme + npm run build.",
      "Verificar con Supabase security advisors que un cliente authenticated no puede auto-promover su plan en finance_subscriptions.",
      "Probar el flujo en host finanzas*: registro/login -> acceso exclusivo a /finanzas -> instalación PWA -> bloqueo 429 al superar cuota sin romper carga manual.",
    ],
    readyPrompt:
      "Ya completé la validación de Fase 0 en /software y quiero ejecutar la Entrega B completa del SaaS Finanzas PWA: 1) migración finance_subscriptions con RLS solo SELECT para authenticated, 2) quota-guard mensual en parse-intent, statement-ocr y stewardship (Trial 30/5/4 y Pago 150/20/10), 3) host PWA dedicado en proxy.ts + host-manifest.ts + AppShell/AppNav minimalista y Colibrí restringido a scope.finance, 4) filtro de cuentas activas/trial en crons de finanzas, con pruebas unitarias y build verificado.",
  },
};

export const SAAS_FINANCE_GT_TEMPLATE: ActionPlanTemplate = {
  slug: "saas-finanzas-gt",
  title: "SaaS Finanzas Personales (Guatemala)",
  description:
    "Plan por fases para convertir Finanzas + Colibrí en un activo PWA rentable. Fundador Q49/mes (Q129/trim ACH) · Estándar Q69–Q79/mes · Equilibrio infra Pro: 10 clientes.",
  target_price_gtq: 49,
  target_clients: 10,
  steps: [
    // Phase 0 — Zero-cost direct validation
    {
      phase_number: 0,
      phase_label: "Fase 0 · Validación directa (Q0)",
      title: "Definir propuesta en 1 frase y precio fundador (Q49/mes o Q129/trim)",
      hint: "Enfócala en el dolor real en Guatemala: controlar tarjetas bimoneda Q/USD, intereses y cobros dictando por voz o escaneando capturas bancarias.",
      category: "commercial",
      is_weekly_focus: true,
      sort_order: 1,
    },
    {
      phase_number: 0,
      phase_label: "Fase 0 · Validación directa (Q0)",
      title: "Contactar a 10 conocidos o colegas con tarjetas de crédito o cobros propios",
      hint: "Mensaje directo por WhatsApp pidiendo 10 minutos para mostrarles lo que construiste y confirmar si resuelve un dolor real para ellos.",
      category: "commercial",
      is_weekly_focus: true,
      sort_order: 2,
    },
    {
      phase_number: 0,
      phase_label: "Fase 0 · Validación directa (Q0)",
      title: "Hacer 5 demos en vivo de 10 minutos (OCR bancario + cierre semanal)",
      hint: "Muestra el flujo real en el celular. Registra en la evidencia qué función les impactó más y qué objeción mencionaron.",
      category: "commercial",
      is_weekly_focus: true,
      sort_order: 3,
    },
    {
      phase_number: 0,
      phase_label: "Fase 0 · Validación directa (Q0)",
      title: "Validar 3 a 5 \"sí\" reales al precio fundador (desbloquea Entrega B)",
      hint: "Pregunta de frente si pagarían Q49/mes o Q129/trimestre tras 14 días de prueba. Al marcar este check se despliega tu plan técnico completo de Entrega B.",
      category: "commercial",
      is_weekly_focus: false,
      unlock_blueprint_key: ENTREGA_B_BLUEPRINT_KEY,
      sort_order: 4,
    },

    // Phase 1 — Technical packaging (Entrega B)
    {
      phase_number: 1,
      phase_label: "Fase 1 · Entrega B técnica (SaaS PWA)",
      title: "Aislar PWA Finanzas en host propio (proxy + manifiesto + shell limpio)",
      hint: "Usa el plan de Entrega B desbloqueado al cerrar Fase 0 para que tus clientes solo vean Finanzas + Colibrí Finanzas.",
      category: "technical",
      is_weekly_focus: false,
      unlock_blueprint_key: ENTREGA_B_BLUEPRINT_KEY,
      sort_order: 1,
    },
    {
      phase_number: 1,
      phase_label: "Fase 1 · Entrega B técnica (SaaS PWA)",
      title: "Activar cuotas mensuales de IA por usuario (150 chats · 20 OCR · 10 Coach)",
      hint: "Mantiene el costo variable máximo de Gemini acotado en ~Q3.67/usuario/mes sin bloquear nunca el uso manual.",
      category: "technical",
      is_weekly_focus: false,
      sort_order: 2,
    },
    {
      phase_number: 1,
      phase_label: "Fase 1 · Entrega B técnica (SaaS PWA)",
      title: "Habilitar tabla finance_subscriptions (trial 14 días + activación manual)",
      hint: "Controla accesos activos/trial en servidor y evita gasto de crons en cuentas vencidas.",
      category: "technical",
      is_weekly_focus: false,
      sort_order: 3,
    },

    // Phase 2 — First 10 founding customers
    {
      phase_number: 2,
      phase_label: "Fase 2 · Primeros 10 fundadores",
      title: "Hacer onboarding 1 a 1 (15 min) a los primeros 3–5 clientes",
      hint: "Ayúdales a cargar sus tarjetas y gastos recurrentes en la primera sesión para garantizar retención.",
      category: "commercial",
      is_weekly_focus: false,
      sort_order: 1,
    },
    {
      phase_number: 2,
      phase_label: "Fase 2 · Primeros 10 fundadores",
      title: "Cobrar primeras cuotas por transferencia ACH (0% comisión) o link Recurrente",
      hint: "Ofrece Q129/trimestre o Q399/año vía transferencia bancaria local para generar caja inmediata sin comisión de pasarela.",
      category: "finance",
      is_weekly_focus: false,
      sort_order: 2,
    },
    {
      phase_number: 2,
      phase_label: "Fase 2 · Primeros 10 fundadores",
      title: "Registrar el SaaS en /finanzas (Inversiones -> Negocio) y cobros en Por cobrar",
      hint: "Mide desde el día 1 ingresos, gastos y utilidad neta real del activo dentro de tu propio módulo de finanzas.",
      category: "finance",
      is_weekly_focus: false,
      sort_order: 3,
    },

    // Phase 3 — Organic content distribution
    {
      phase_number: 3,
      phase_label: "Fase 3 · Contenido orgánico (Q0 pauta)",
      title: "Grabar 3 videos cortos de casos reales en Guatemala (tarjetas bimoneda, OCR, voz)",
      hint: "Muestra pantalla real resolviendo dolores concretos (BI, Banrural, BAC, intereses, cierre semanal en 2 min) en vez de publicidad genérica.",
      category: "content",
      is_weekly_focus: false,
      sort_order: 1,
    },
    {
      phase_number: 3,
      phase_label: "Fase 3 · Contenido orgánico (Q0 pauta)",
      title: "Conectar enlace en bio a instalación PWA + prueba de 14 días y medir registros",
      hint: "No inviertas en anuncios de Meta todavía: mide primero cuántos registros orgánicos se convierten en clientes de pago.",
      category: "content",
      is_weekly_focus: false,
      sort_order: 2,
    },

    // Phase 4 — Automation and scale with own profit
    {
      phase_number: 4,
      phase_label: "Fase 4 · Escala autofinanciada",
      title: "Migrar a Vercel Pro + Supabase Pro pagado con la caja de los primeros 10+ clientes",
      hint: "Costo fijo comercial ~Q357/mes cubierto por las suscripciones del activo, nunca con deuda personal.",
      category: "finance",
      is_weekly_focus: false,
      sort_order: 1,
    },
    {
      phase_number: 4,
      phase_label: "Fase 4 · Escala autofinanciada",
      title: "Automatizar cobros recurrentes con Recurrente y subir precio estándar a Q69–Q79/mes",
      hint: "Respeta Q49/mes vitalicio a los fundadores y evalúa pauta solo reinvirtiendo máximo 20% de la utilidad neta.",
      category: "technical",
      is_weekly_focus: false,
      sort_order: 2,
    },
  ],
};

export function getBlueprintByKey(key: string | null | undefined): ActionPlanBlueprint | null {
  if (!key) return null;
  return ACTION_PLAN_BLUEPRINTS[key] ?? null;
}
