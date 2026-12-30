import type {
  FinanceAccount,
  FinanceOverviewPayload,
  FinanceRecurringAmountMode,
  FinanceRecurringKind,
} from "@/features/finance/types";
import { round2 } from "@/features/finance/engine/billing-cycle";

export type LiquidAccountSubType = "cash" | "savings" | "checking";

export interface LiquidAccountPreset {
  id: string;
  label: string;
  shortLabel: string;
  institution: string;
  defaultType: LiquidAccountSubType;
  isCash?: boolean;
  isCustom?: boolean;
}

export const LIQUID_ACCOUNT_PRESETS: readonly LiquidAccountPreset[] = [
  {
    id: "efectivo",
    label: "Efectivo",
    shortLabel: "Efectivo",
    institution: "",
    defaultType: "cash",
    isCash: true,
  },
  {
    id: "banrural",
    label: "Banrural",
    shortLabel: "Banrural",
    institution: "Banrural",
    defaultType: "savings",
  },
  {
    id: "bi",
    label: "Banco Industrial",
    shortLabel: "BI",
    institution: "Banco Industrial",
    defaultType: "checking",
  },
  {
    id: "bac",
    label: "BAC",
    shortLabel: "BAC",
    institution: "BAC",
    defaultType: "checking",
  },
  {
    id: "gyt",
    label: "G&T Continental",
    shortLabel: "G&T",
    institution: "G&T Continental",
    defaultType: "savings",
  },
  {
    id: "bam",
    label: "BAM",
    shortLabel: "BAM",
    institution: "BAM",
    defaultType: "checking",
  },
  {
    id: "promerica",
    label: "Promerica",
    shortLabel: "Promerica",
    institution: "Promerica",
    defaultType: "checking",
  },
  {
    id: "otro",
    label: "Otro banco",
    shortLabel: "Otro",
    institution: "",
    defaultType: "checking",
    isCustom: true,
  },
] as const;

export interface CardBankPreset {
  id: string;
  label: string;
  institution: string;
  defaultCardName: string;
  isCustom?: boolean;
}

export const CARD_BANK_PRESETS: readonly CardBankPreset[] = [
  { id: "bi", label: "BI", institution: "Banco Industrial", defaultCardName: "Tarjeta BI" },
  { id: "banrural", label: "Banrural", institution: "Banrural", defaultCardName: "Tarjeta Banrural" },
  { id: "bac", label: "BAC", institution: "BAC", defaultCardName: "Tarjeta BAC" },
  { id: "gyt", label: "G&T", institution: "G&T Continental", defaultCardName: "Tarjeta G&T" },
  { id: "bam", label: "BAM", institution: "BAM", defaultCardName: "Tarjeta BAM" },
  { id: "promerica", label: "Promerica", institution: "Promerica", defaultCardName: "Tarjeta Promerica" },
  { id: "otra", label: "Otra", institution: "", defaultCardName: "Tarjeta", isCustom: true },
] as const;

export interface FixedBillPreset {
  id: string;
  label: string;
  kind: FinanceRecurringKind;
  categorySlug: string;
  amountMode: FinanceRecurringAmountMode;
  defaultDay: number;
  isCustom?: boolean;
}

export const FIXED_BILL_PRESETS: readonly FixedBillPreset[] = [
  {
    id: "alquiler",
    label: "Alquiler",
    kind: "bill",
    categorySlug: "vivienda",
    amountMode: "fixed",
    defaultDay: 1,
  },
  {
    id: "internet",
    label: "Internet",
    kind: "bill",
    categorySlug: "vivienda",
    amountMode: "fixed",
    defaultDay: 10,
  },
  {
    id: "energia",
    label: "Energía eléctrica",
    kind: "bill",
    categorySlug: "vivienda",
    amountMode: "variable",
    defaultDay: 15,
  },
  {
    id: "celular",
    label: "Plan celular",
    kind: "bill",
    categorySlug: "suscripciones",
    amountMode: "fixed",
    defaultDay: 10,
  },
  {
    id: "agua",
    label: "Agua",
    kind: "bill",
    categorySlug: "vivienda",
    amountMode: "variable",
    defaultDay: 15,
  },
  {
    id: "suscripcion",
    label: "Suscripción",
    kind: "subscription",
    categorySlug: "suscripciones",
    amountMode: "fixed",
    defaultDay: 1,
  },
  {
    id: "otro",
    label: "Otro pago",
    kind: "bill",
    categorySlug: "otros_gastos",
    amountMode: "fixed",
    defaultDay: 1,
    isCustom: true,
  },
] as const;

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildSuggestedLiquidAccountName(params: {
  presetId: string;
  accountType: LiquidAccountSubType;
  customName?: string;
}): string {
  const custom = (params.customName ?? "").trim();
  if (params.accountType === "cash" || params.presetId === "efectivo") {
    return custom || "Efectivo";
  }

  if (custom) {
    if (/^(ahorros?|cuenta|monetaria|efectivo|billetera)\b/i.test(custom)) {
      return custom.slice(0, 120);
    }
    const prefix = params.accountType === "savings" ? "Ahorros" : "Monetaria";
    return `${prefix} ${custom}`.slice(0, 120);
  }

  const preset = LIQUID_ACCOUNT_PRESETS.find((p) => p.id === params.presetId);
  if (!preset || preset.isCustom) {
    return params.accountType === "savings" ? "Cuenta de ahorro" : "Cuenta monetaria";
  }

  const bankTag = preset.shortLabel;
  if (params.accountType === "savings") {
    return `Ahorros ${bankTag}`;
  }
  return bankTag === "BI" ? "Cuenta BI" : `Monetaria ${bankTag}`;
}

export function findMatchingLiquidAccount(
  accounts: readonly FinanceAccount[],
  proposedName: string
): FinanceAccount | null {
  const targetKey = normalizeKey(proposedName);
  if (!targetKey) return null;
  return (
    accounts.find(
      (a) =>
        (a.account_type === "cash" ||
          a.account_type === "checking" ||
          a.account_type === "savings") &&
        normalizeKey(a.name) === targetKey
    ) ?? null
  );
}

export function parseMoneyInput(
  raw: string,
  options?: { allowZero?: boolean }
): number | null {
  const cleaned = raw.replace(/[Q$,\s]/gi, "").trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  if (options?.allowZero ? parsed < 0 : parsed <= 0) return null;
  return round2(parsed);
}

export interface WizardLiveSnapshot {
  baseCurrency: string;
  liquidTotalInBase: number;
  cardsDebtInBase: number;
  personalDebtsInBase: number;
  totalDebtInBase: number;
  freeLiquidity30dInBase: number;
  liquidCount: number;
  cardCount: number;
  debtCount: number;
  recurringCount: number;
}

export function computeWizardLiveSnapshot(
  overview: FinanceOverviewPayload | null
): WizardLiveSnapshot {
  if (!overview) {
    return {
      baseCurrency: "GTQ",
      liquidTotalInBase: 0,
      cardsDebtInBase: 0,
      personalDebtsInBase: 0,
      totalDebtInBase: 0,
      freeLiquidity30dInBase: 0,
      liquidCount: 0,
      cardCount: 0,
      debtCount: 0,
      recurringCount: 0,
    };
  }

  const baseCurrency = overview.preferences?.base_currency || "GTQ";
  const liquidCount = overview.accounts.filter(
    (a) =>
      a.account_type === "cash" ||
      a.account_type === "checking" ||
      a.account_type === "savings"
  ).length;
  const cardCount = overview.accounts.filter(
    (a) => a.account_type === "credit_card"
  ).length;
  const debtCount = overview.debts.filter((d) => d.status !== "paid").length;
  const recurringCount = overview.recurring.filter(
    (r) => r.status === "active" && r.kind !== "income"
  ).length;

  const liquidTotalInBase = round2(overview.summary?.liquidAssetsInBase ?? 0);
  const cardsDebtInBase = round2(overview.summary?.totalCardDebtInBase ?? 0);
  const personalDebtsInBase = round2(
    (overview.summary?.totalGeneralDebtInBase ?? 0) +
      (overview.summary?.totalLoanDebtInBase ?? 0)
  );
  const totalDebtInBase = round2(
    overview.summary?.totalDebtInBase ?? cardsDebtInBase + personalDebtsInBase
  );
  const freeLiquidity30dInBase = round2(
    overview.summary?.projectedFreeLiquidityInBase ?? liquidTotalInBase
  );

  return {
    baseCurrency,
    liquidTotalInBase,
    cardsDebtInBase,
    personalDebtsInBase,
    totalDebtInBase,
    freeLiquidity30dInBase,
    liquidCount,
    cardCount,
    debtCount,
    recurringCount,
  };
}
