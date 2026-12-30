import type { FinanceAccountType, FinanceTxType } from "../types";

export const ACCOUNT_COLOR_KEYS = [
  "emerald",
  "ocean",
  "crimson",
  "amber",
  "indigo",
  "teal",
  "plum",
  "slate",
] as const;

export type AccountColorKey = (typeof ACCOUNT_COLOR_KEYS)[number];

export interface AccountColorPreset {
  key: AccountColorKey;
  label: string;
  hint: string;
}

export const ACCOUNT_COLOR_PRESETS: readonly AccountColorPreset[] = [
  { key: "emerald", label: "Esmeralda", hint: "Banrural · Ahorro" },
  { key: "ocean", label: "Azul Real", hint: "BI · Monetaria" },
  { key: "crimson", label: "Carmesí", hint: "BAC · Crédito" },
  { key: "amber", label: "Ámbar", hint: "Efectivo · G&T" },
  { key: "indigo", label: "Índigo", hint: "Recurrente · Digital" },
  { key: "teal", label: "Teal", hint: "Colibrí · Principal" },
  { key: "plum", label: "Ciruela", hint: "Metas · Personal" },
  { key: "slate", label: "Grafito", hint: "Black · Platinum" },
] as const;

export function isValidAccountColorKey(value: unknown): value is AccountColorKey {
  return (
    typeof value === "string" &&
    (ACCOUNT_COLOR_KEYS as readonly string[]).includes(value)
  );
}

export function normalizeAccountColorKey(value: unknown): AccountColorKey | "" {
  if (typeof value !== "string") return "";
  const clean = value.trim().toLowerCase();
  return isValidAccountColorKey(clean) ? clean : "";
}

/**
 * Resolves the active curated palette key for an account or credit card.
 * Respects any explicit user selection (`color_key`), and falls back to a
 * calm, institution- and type-aware default so existing accounts immediately gain clarity.
 */
export function resolveAccountColorKey(account: {
  color_key?: string | null;
  account_type: FinanceAccountType;
  institution?: string | null;
  name?: string | null;
}): AccountColorKey {
  const explicit = normalizeAccountColorKey(account.color_key);
  if (explicit) return explicit;

  const haystack = `${account.institution ?? ""} ${account.name ?? ""}`.toLowerCase();

  if (haystack.includes("banrural")) return "emerald";
  if (haystack.includes("recurrente")) return "indigo";
  if (haystack.includes("bac") || haystack.includes("promerica")) return "crimson";
  if (
    haystack.includes("industrial") ||
    /\bbi\b/.test(haystack) ||
    haystack.includes("bantrab")
  ) {
    return "ocean";
  }
  if (haystack.includes("g&t") || haystack.includes("gy t") || haystack.includes("bam")) {
    return "amber";
  }
  if (haystack.includes("black") || haystack.includes("platinum") || haystack.includes("infinite")) {
    return "slate";
  }

  if (account.account_type === "savings") return "emerald";
  if (account.account_type === "cash") return "amber";
  if (account.account_type === "checking") return "ocean";
  if (account.account_type === "credit_card") return "slate";
  if (account.account_type === "investment") return "indigo";
  return "teal";
}

export interface CategoryToneClasses {
  iconBoxClass: string;
  pillClass: string;
  accentTextClass: string;
}

/**
 * Returns calm semantic token classes for transaction categories in Movimientos.
 * Uses only theme semantic tokens (zero raw palette classes).
 */
export function getTransactionCategoryTone(
  categorySlug: string,
  txType: FinanceTxType,
  tags?: string[]
): CategoryToneClasses {
  if (
    txType === "income" ||
    txType === "investment_yield" ||
    txType === "investment_sell"
  ) {
    return {
      iconBoxClass: "border-success-line bg-success-soft text-success",
      pillClass: "border-success-line/60 bg-success-soft/60 text-success",
      accentTextClass: "text-success",
    };
  }

  if (txType === "balance_adjustment") {
    const isShortfall = Boolean(tags?.includes("faltante"));
    return isShortfall
      ? {
          iconBoxClass: "border-warning-line bg-warning-soft text-warning",
          pillClass: "border-warning-line/60 bg-warning-soft/60 text-warning",
          accentTextClass: "text-warning",
        }
      : {
          iconBoxClass: "border-success-line bg-success-soft text-success",
          pillClass: "border-success-line/60 bg-success-soft/60 text-success",
          accentTextClass: "text-success",
        };
  }

  if (
    txType === "transfer" ||
    txType === "card_payment" ||
    txType === "debt_payment" ||
    txType === "investment_buy"
  ) {
    return {
      iconBoxClass: "border-brand-accent-line bg-brand-accent-soft text-brand-accent",
      pillClass: "border-brand-accent-line/60 bg-brand-accent-soft/60 text-brand-accent",
      accentTextClass: "text-brand-accent",
    };
  }

  if (txType === "investment_loss" || txType === "investment_expense") {
    return {
      iconBoxClass: "border-danger-line bg-danger-soft text-danger-text",
      pillClass: "border-danger-line/60 bg-danger-soft/60 text-danger-text",
      accentTextClass: "text-danger-text",
    };
  }

  const slug = categorySlug.trim().toLowerCase();

  if (
    slug === "suscripciones" ||
    slug === "educacion" ||
    slug === "trabajo_negocio" ||
    slug === "tecnologia"
  ) {
    return {
      iconBoxClass: "border-info-line bg-info-soft text-info",
      pillClass: "border-info-line/60 bg-info-soft/55 text-info",
      accentTextClass: "text-info",
    };
  }

  if (
    slug === "impuestos_comisiones" ||
    slug === "transporte" ||
    slug === "vivienda" ||
    slug === "cafe_antojos" ||
    slug === "cuotas_deudas"
  ) {
    return {
      iconBoxClass: "border-warning-line bg-warning-soft text-warning",
      pillClass: "border-warning-line/60 bg-warning-soft/55 text-warning",
      accentTextClass: "text-warning",
    };
  }

  if (slug === "salud" || slug === "entretenimiento" || slug === "personal") {
    return {
      iconBoxClass: "border-danger-line bg-danger-soft text-danger-text",
      pillClass: "border-danger-line/60 bg-danger-soft/55 text-danger-text",
      accentTextClass: "text-danger-text",
    };
  }

  if (
    slug === "comida" ||
    slug === "alimentacion" ||
    slug === "supermercado" ||
    slug === "familia" ||
    slug === "generosidad"
  ) {
    return {
      iconBoxClass: "border-brand-accent-line bg-brand-accent-soft text-brand-accent",
      pillClass: "border-brand-accent-line/60 bg-brand-accent-soft/55 text-brand-accent",
      accentTextClass: "text-brand-accent",
    };
  }

  return {
    iconBoxClass: "border-line bg-surface-soft text-muted",
    pillClass: "border-line bg-surface-soft text-muted",
    accentTextClass: "text-muted",
  };
}
