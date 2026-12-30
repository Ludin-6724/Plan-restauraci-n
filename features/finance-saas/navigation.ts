import type { ComponentType } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  CalendarDays,
  Compass,
  CreditCard,
  HandCoins,
  Repeat,
  TrendingUp,
} from "lucide-react";

export type FinanceTabId =
  | "resumen"
  | "movimientos"
  | "calendario"
  | "tarjetas"
  | "cobrar"
  | "deudas"
  | "suscripciones"
  | "inversiones"
  | "estrategia";

export type FinanceNavIcon = ComponentType<{ size?: number; className?: string }>;

export interface FinanceNavDestination {
  id: FinanceTabId;
  label: string;
  shortLabel: string;
  description: string;
  icon: FinanceNavIcon;
  group: "diario" | "patrimonio" | "estrategia" | "herramientas";
  badge?: string;
}

export const FINANCE_NAV_DESTINATIONS: readonly FinanceNavDestination[] = [
  {
    id: "resumen",
    label: "Inicio",
    shortLabel: "Inicio",
    description: "Liquidez libre 30d, radar y flujo",
    icon: BarChart3,
    group: "diario",
  },
  {
    id: "movimientos",
    label: "Movimientos",
    shortLabel: "Movimientos",
    description: "Gastos, ingresos y filtros del mes",
    icon: ArrowLeftRight,
    group: "diario",
  },
  {
    id: "suscripciones",
    label: "Pagos fijos",
    shortLabel: "Pagos fijos",
    description: "Gastos fijos, variables y cuotas",
    icon: Repeat,
    group: "diario",
  },
  {
    id: "calendario",
    label: "Calendario",
    shortLabel: "Calendario",
    description: "Eventos, recordatorios y fechas de pago",
    icon: CalendarDays,
    group: "herramientas",
    badge: "Incluido",
  },
  {
    id: "tarjetas",
    label: "Cuentas y tarjetas",
    shortLabel: "Cuentas",
    description: "Capital líquido y tarjetas Q/US$",
    icon: CreditCard,
    group: "patrimonio",
  },
  {
    id: "deudas",
    label: "Deudas",
    shortLabel: "Deudas",
    description: "Préstamos, personas y pagos",
    icon: HandCoins,
    group: "patrimonio",
  },
  {
    id: "cobrar",
    label: "Por cobrar",
    shortLabel: "Cobros",
    description: "Ingresos pendientes y recurrentes",
    icon: Briefcase,
    group: "patrimonio",
  },
  {
    id: "inversiones",
    label: "Inversiones",
    shortLabel: "Inversiones",
    description: "Portafolio y activos productivos",
    icon: TrendingUp,
    group: "patrimonio",
  },
  {
    id: "estrategia",
    label: "Plan IA",
    shortLabel: "Plan IA",
    description: "Ruta financiera, reparto y deudas",
    icon: Compass,
    group: "estrategia",
  },
] as const;

export const PATRIMONIO_SUBTABS: readonly FinanceTabId[] = [
  "tarjetas",
  "deudas",
  "cobrar",
  "inversiones",
] as const;

export const DESKTOP_SIDEBAR_GROUPS: ReadonlyArray<{
  id: "diario" | "patrimonio" | "estrategia" | "herramientas";
  title: string;
  items: readonly FinanceNavDestination[];
}> = [
  {
    id: "diario",
    title: "Operación diaria",
    items: FINANCE_NAV_DESTINATIONS.filter((d) => d.group === "diario"),
  },
  {
    id: "patrimonio",
    title: "Cuentas y patrimonio",
    items: FINANCE_NAV_DESTINATIONS.filter((d) => d.group === "patrimonio"),
  },
  {
    id: "estrategia",
    title: "Estrategia",
    items: FINANCE_NAV_DESTINATIONS.filter((d) => d.group === "estrategia"),
  },
  {
    id: "herramientas",
    title: "Herramientas",
    items: FINANCE_NAV_DESTINATIONS.filter((d) => d.group === "herramientas"),
  },
];

export function resolveFinanceTabParam(
  rawTab: string | null,
  rawSubtab: string | null = null,
  rawScanCard: string | null = null
): FinanceTabId {
  if (rawScanCard) return "tarjetas";
  if (rawTab === "capital") return "tarjetas";
  if (rawTab === "deudas" && rawSubtab === "cobrar") return "cobrar";
  if (rawTab && FINANCE_NAV_DESTINATIONS.some((d) => d.id === rawTab)) {
    return rawTab as FinanceTabId;
  }
  return "resumen";
}

export function getDestinationById(id: FinanceTabId): FinanceNavDestination {
  return (
    FINANCE_NAV_DESTINATIONS.find((d) => d.id === id) ?? FINANCE_NAV_DESTINATIONS[0]!
  );
}

export function isPatrimonioTab(id: FinanceTabId): boolean {
  return PATRIMONIO_SUBTABS.includes(id);
}

export type FinanceShellAction =
  | "new-tx"
  | "new-event"
  | "new-account"
  | "new-card"
  | "new-debt"
  | "new-receivable"
  | "new-recurring"
  | "new-investment"
  | "open-scanner"
  | "open-prefs"
  | "open-weekly-close";

export const FINANCE_SHELL_ACTION_EVENT = "colibri:finance-shell-action";

export function dispatchFinanceShellAction(action: FinanceShellAction) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<{ action: FinanceShellAction }>(FINANCE_SHELL_ACTION_EVENT, {
      detail: { action },
    })
  );
}

export function getColibriSupportLinks(prefillText?: string): {
  whatsappUrl: string | null;
  emailUrl: string | null;
  hasAny: boolean;
} {
  const rawWa = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
  const rawEmail = (process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "").trim();
  const text = encodeURIComponent(
    prefillText ?? "Hola, necesito ayuda con mi cuenta en Colibrí Finanzas."
  );
  const whatsappUrl = rawWa.length >= 8 ? `https://wa.me/${rawWa}?text=${text}` : null;
  const emailUrl = rawEmail.includes("@")
    ? `mailto:${rawEmail}?subject=${encodeURIComponent("Soporte Colibrí Finanzas")}&body=${text}`
    : null;
  return {
    whatsappUrl,
    emailUrl,
    hasAny: Boolean(whatsappUrl || emailUrl),
  };
}

/** Formats an ISO date (`YYYY-MM-DD` or ISO timestamp) into concise Spanish (`12 abr 2026`). */
export function formatShortDateEs(iso: string | null | undefined): string {
  if (!iso) return "";
  const datePart = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return iso;
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return datePart;
  try {
    return new Intl.DateTimeFormat("es-GT", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(y, m - 1, d));
  } catch {
    return datePart;
  }
}
