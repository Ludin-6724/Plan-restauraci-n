import type {
  AgentContextCatalogs,
  BosqueOperation,
  HydratedAlertItem,
  HydratedBookItem,
  HydratedCalendarEventItem,
  HydratedFinanceAccountItem,
  HydratedFinanceDebtItem,
  HydratedFinanceInvestmentItem,
  HydratedFinanceReceivableItem,
  HydratedFinanceRecentTxItem,
  HydratedFinanceRecurringItem,
  HydratedPartnerItem,
  HydratedResponsibilityItem,
  HydratedRoutineItem,
  HydratedTradeItem,
} from "../types/bosque-operations";
import { RESPONSIBILITY_HORIZON_META } from "@/features/responsibilities/types";
import {
  FINANCE_ACCOUNT_TYPE_LABELS,
  FINANCE_ASSET_TYPE_LABELS,
  FINANCE_DEBT_CATEGORY_LABELS,
  FINANCE_RECURRING_FREQUENCY_LABELS,
  FINANCE_RECURRING_KIND_LABELS,
  FINANCE_TX_TYPE_LABELS,
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  isProductiveAssetType,
} from "@/features/finance/types";
import {
  CALENDAR_CATEGORY_META,
  formatReminderLabel,
} from "@/features/calendar/types";
import { detectEventConflicts } from "@/features/calendar/utils/calendar-math";
import { convertToBaseCurrency } from "@/features/finance/engine/billing-cycle";
import {
  evaluateCardPaymentDiscrepancy,
  resolveCardPaymentBreakdown,
  type CardPaymentDiscrepancyAssessment,
  type ResolvedCardPaymentBreakdown,
} from "./card-payment-reconciliation";
import { normalizeVoiceText } from "./local-fast-path";

export interface MappedBosqueDraft {
  operation: BosqueOperation;
  title: string;
  subtitle: string;
  badgeLabel: string;
  resolvedTrade: HydratedTradeItem | null;
  resolvedAlert: HydratedAlertItem | null;
  resolvedRoutineItem: HydratedRoutineItem | null;
  resolvedBook: HydratedBookItem | null;
  resolvedCalendarEvent: HydratedCalendarEventItem | null;
  resolvedResponsibility?: HydratedResponsibilityItem | null;
  resolvedPartner: HydratedPartnerItem | null;
  resolvedFinanceAccount?: HydratedFinanceAccountItem | null;
  resolvedFinanceCounterpartyAccount?: HydratedFinanceAccountItem | null;
  resolvedFinanceRecurring?: HydratedFinanceRecurringItem | null;
  resolvedFinanceInvestment?: HydratedFinanceInvestmentItem | null;
  resolvedFinanceDebt?: HydratedFinanceDebtItem | null;
  resolvedFinanceReceivable?: HydratedFinanceReceivableItem | null;
  resolvedFinanceTx?: HydratedFinanceRecentTxItem | null;
  ambiguousCandidates: string[];
  detailRows: Array<{ label: string; value: string }>;
  isReadyToConfirm: boolean;
  missingFields: string[];
  warnings: string[];
  followUpQuestion: string | null;
  manualHref: string;
  suggestedStop?: { price: number; sourceLabel: string } | null;
  suggestedUnderlyingPrice?: number | null;
  financeBaseCurrency?: string;
  financeFxRates?: Record<string, number>;
  financeLiquidAccounts?: HydratedFinanceAccountItem[];
  cardPaymentBreakdown?: ResolvedCardPaymentBreakdown | null;
  cardPaymentDiscrepancy?: CardPaymentDiscrepancyAssessment | null;
}

function resolveTradeReference(
  rawRef: string | null | undefined,
  trades: HydratedTradeItem[],
  allowedStatuses: Array<HydratedTradeItem["status"]>
): {
  trade: HydratedTradeItem | null;
  ambiguous: HydratedTradeItem[];
} {
  const pool = trades.filter((t) => allowedStatuses.includes(t.status));
  if (pool.length === 0) return { trade: null, ambiguous: [] };

  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (pool.length === 1) return { trade: pool[0]!, ambiguous: [] };
    return { trade: null, ambiguous: pool };
  }

  const refLower = ref.toLowerCase();
  const refUpper = ref.toUpperCase();

  // 1) Exact UUID or 8-char prefix match
  const byId = pool.find(
    (t) => t.id.toLowerCase() === refLower || t.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { trade: byId, ambiguous: [] };

  // 2) Match symbol tokens (handles "AAPL", "AAPL 260C", "apple 260 call")
  const tokens = refUpper.replace(/[^A-Z0-9./\s]/g, " ").split(/\s+/).filter(Boolean);
  const symbolAlias = (tok: string) => {
    if (tok === "APPL" || tok === "APPLE") return "AAPL";
    return tok;
  };
  const normalizedTokens = tokens.map(symbolAlias);

  const bySymbol = pool.filter((t) =>
    normalizedTokens.some((tok) => tok === t.symbol || refUpper.includes(t.symbol))
  );

  if (bySymbol.length === 1) {
    return { trade: bySymbol[0]!, ambiguous: [] };
  }

  if (bySymbol.length > 1) {
    // Disambiguate by strike if user included a number
    const strikeMatch = bySymbol.filter((t) =>
      normalizedTokens.some(
        (tok) => tok === String(t.longStrike) || tok.startsWith(String(t.longStrike))
      )
    );
    if (strikeMatch.length === 1) {
      return { trade: strikeMatch[0]!, ambiguous: [] };
    }
    return { trade: null, ambiguous: bySymbol };
  }

  return { trade: null, ambiguous: [] };
}

function resolveRoutineReference(
  rawRef: string | null | undefined,
  items: HydratedRoutineItem[]
): {
  item: HydratedRoutineItem | null;
  ambiguous: HydratedRoutineItem[];
} {
  const ref = normalizeVoiceText(rawRef ?? "");
  if (!ref) return { item: null, ambiguous: [] };

  // 1) Exact key or exact normalized label
  const exact = items.find(
    (i) => normalizeVoiceText(i.key) === ref || normalizeVoiceText(i.label) === ref
  );
  if (exact) return { item: exact, ambiguous: [] };

  // 2) Substring match on key or label
  const matches = items.filter((i) => {
    const nKey = normalizeVoiceText(i.key).replace(/_/g, " ");
    const nLabel = normalizeVoiceText(i.label);
    return nLabel.includes(ref) || nKey.includes(ref) || ref.includes(nKey);
  });

  if (matches.length === 1) return { item: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { item: null, ambiguous: matches.slice(0, 4) };
  return { item: null, ambiguous: [] };
}

function resolveAlertReference(
  rawAlertRef: string | null | undefined,
  rawTradeRef: string | null | undefined,
  alerts: HydratedAlertItem[],
  trades: HydratedTradeItem[]
): {
  alert: HydratedAlertItem | null;
  ambiguous: HydratedAlertItem[];
} {
  const pending = alerts.filter((a) => a.status === "PENDING");
  if (pending.length === 0) return { alert: null, ambiguous: [] };

  const ref = (rawAlertRef ?? "").trim();
  const refLower = ref.toLowerCase();

  // 1) Exact UUID or 8-char prefix match
  if (ref) {
    const byId = pending.find(
      (a) => a.id.toLowerCase() === refLower || a.id.toLowerCase().startsWith(refLower)
    );
    if (byId) return { alert: byId, ambiguous: [] };
  }

  // 2) Filter by matching trade if trade_ref or alert_ref names a trade
  const tradeMatch = resolveTradeReference(rawTradeRef || rawAlertRef, trades, [
    "PLANNED",
    "OPEN",
  ]);
  let pool = pending;
  if (tradeMatch.trade) {
    const tradeAlerts = pending.filter((a) => a.tradeId === tradeMatch.trade!.id);
    if (tradeAlerts.length > 0) pool = tradeAlerts;
  }

  // 3) Prefer CUSTOM_REMINDER when user says "recordatorio" generically
  if (pool.length === 1) return { alert: pool[0]!, ambiguous: [] };
  if (ref) {
    const normRef = normalizeVoiceText(ref);
    const byTitle = pool.filter((a) =>
      normalizeVoiceText(`${a.title} ${a.alertType}`).includes(normRef)
    );
    if (byTitle.length === 1) return { alert: byTitle[0]!, ambiguous: [] };
    if (byTitle.length > 1) pool = byTitle;
  }

  const customOnly = pool.filter((a) => a.alertType === "CUSTOM_REMINDER");
  if (customOnly.length === 1) return { alert: customOnly[0]!, ambiguous: [] };

  return { alert: null, ambiguous: pool.slice(0, 4) };
}

function resolveBookReference(
  rawRef: string | null | undefined,
  books: HydratedBookItem[]
): {
  book: HydratedBookItem | null;
  ambiguous: HydratedBookItem[];
} {
  if (books.length === 0) return { book: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (books.length === 1) return { book: books[0]!, ambiguous: [] };
    return { book: null, ambiguous: books.slice(0, 4) };
  }

  const refLower = ref.toLowerCase();
  const byId = books.find(
    (b) => b.id.toLowerCase() === refLower || b.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { book: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const exact = books.find((b) => normalizeVoiceText(b.title) === normRef);
  if (exact) return { book: exact, ambiguous: [] };

  const matches = books.filter((b) => {
    const hay = normalizeVoiceText(`${b.title} ${b.author}`);
    return hay.includes(normRef) || normRef.includes(normalizeVoiceText(b.title));
  });

  if (matches.length === 1) return { book: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { book: null, ambiguous: matches.slice(0, 4) };
  return { book: null, ambiguous: [] };
}

function resolveCalendarEventReference(
  rawRef: string | null | undefined,
  events: HydratedCalendarEventItem[]
): {
  event: HydratedCalendarEventItem | null;
  ambiguous: HydratedCalendarEventItem[];
} {
  const pool = events.filter((e) => e.status !== "CANCELLED");
  if (pool.length === 0) return { event: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (pool.length === 1) return { event: pool[0]!, ambiguous: [] };
    return { event: null, ambiguous: pool.slice(0, 4) };
  }

  const refLower = ref.toLowerCase();
  const byId = pool.find(
    (e) => e.id.toLowerCase() === refLower || e.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { event: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const exact = pool.find((e) => normalizeVoiceText(e.title) === normRef);
  if (exact) return { event: exact, ambiguous: [] };

  const substringMatches = pool.filter((e) => {
    const hay = normalizeVoiceText(`${e.title} ${e.location} ${e.category}`);
    return hay.includes(normRef) || normRef.includes(normalizeVoiceText(e.title));
  });
  if (substringMatches.length === 1) return { event: substringMatches[0]!, ambiguous: [] };
  if (substringMatches.length > 1) return { event: null, ambiguous: substringMatches.slice(0, 4) };

  // Token overlap fallback ("reunion con carlos" -> "Reunión Carlos")
  const tokens = normRef.split(" ").filter((t) => t.length >= 3);
  if (tokens.length > 0) {
    const scored = pool
      .map((e) => {
        const hay = normalizeVoiceText(`${e.title} ${e.location} ${e.notes}`);
        const hits = tokens.filter((t) => hay.includes(t)).length;
        return { e, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits);
    if (scored.length === 1) return { event: scored[0]!.e, ambiguous: [] };
    if (scored.length > 1) {
      const topHits = scored[0]!.hits;
      const tied = scored.filter((x) => x.hits === topHits).map((x) => x.e);
      if (tied.length === 1) return { event: tied[0]!, ambiguous: [] };
      return { event: null, ambiguous: tied.slice(0, 4) };
    }
  }

  return { event: null, ambiguous: [] };
}

function formatShortDateTimeEs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "short",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

function formatShortLocalDateEs(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!m) return ymd;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "short",
    day: "2-digit",
    month: "short",
  }).format(dt);
}

export const NO_ACCOUNT_CHIP_LABEL = "Sin mover cuenta";

function isLiquidAccountType(t: HydratedFinanceAccountItem["accountType"]): boolean {
  return t === "checking" || t === "savings" || t === "cash";
}

function expandBankAliases(norm: string): string {
  return norm
    .replace(/\bbi\b/g, "bi banco industrial")
    .replace(/\bgyt\b/g, "gyt g&t continental");
}

const ACCOUNT_REF_STOPWORDS = new Set([
  "cuenta",
  "cuentas",
  "de",
  "del",
  "la",
  "el",
  "mi",
  "mis",
  "en",
  "con",
  "desde",
  "para",
  "a",
  "al",
  "banco",
  "tarjeta",
]);

export function resolveFinanceAccountReference(
  rawRef: string | null | undefined,
  accounts: HydratedFinanceAccountItem[],
  options?: {
    preferCreditCards?: boolean;
    preferLiquid?: boolean;
    strictLiquid?: boolean;
  }
): {
  account: HydratedFinanceAccountItem | null;
  ambiguous: HydratedFinanceAccountItem[];
} {
  if (accounts.length === 0) return { account: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref) return { account: null, ambiguous: [] };

  const basePool = options?.strictLiquid
    ? accounts.filter((a) => isLiquidAccountType(a.accountType))
    : accounts;
  if (basePool.length === 0) return { account: null, ambiguous: [] };

  const refLower = ref.toLowerCase();
  const byId = basePool.find(
    (a) => a.id.toLowerCase() === refLower || a.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { account: byId, ambiguous: [] };

  // Match exact last 4 digits (e.g. "4532", "terminacion 4532", "••••4532")
  const digitsMatch = /(\d{4})\b/.exec(ref);
  if (digitsMatch) {
    const byLast4 = basePool.filter((a) => a.last4 && a.last4 === digitsMatch[1]);
    if (byLast4.length === 1) return { account: byLast4[0]!, ambiguous: [] };
    if (byLast4.length > 1) return { account: null, ambiguous: byLast4.slice(0, 4) };
  }

  const normRef = normalizeVoiceText(ref);
  const preferredPool =
    options?.preferCreditCards &&
    basePool.some((a) => a.accountType === "credit_card" || a.accountType === "loan")
      ? basePool.filter((a) => a.accountType === "credit_card" || a.accountType === "loan")
      : options?.preferLiquid && basePool.some((a) => isLiquidAccountType(a.accountType))
        ? basePool.filter((a) => isLiquidAccountType(a.accountType))
        : basePool;

  const exact = preferredPool.find((a) => normalizeVoiceText(a.name) === normRef);
  if (exact) return { account: exact, ambiguous: [] };

  // Cash synonym matching ("efectivo", "cash", "billetera")
  if (/\b(efectivo|cash|billetera|mano)\b/.test(normRef)) {
    const cashAccs = basePool.filter((a) => a.accountType === "cash");
    if (cashAccs.length === 1) return { account: cashAccs[0]!, ambiguous: [] };
    if (cashAccs.length > 1) return { account: null, ambiguous: cashAccs.slice(0, 4) };
    // Explicitly asked for cash, but no cash account exists -> return not found!
    return { account: null, ambiguous: [] };
  }

  const pickPreferred = (candidates: HydratedFinanceAccountItem[]) => {
    if (candidates.length === 1) return { account: candidates[0]!, ambiguous: [] };
    if (candidates.length > 1) {
      const filtered = options?.preferCreditCards
        ? candidates.filter((a) => a.accountType === "credit_card" || a.accountType === "loan")
        : options?.preferLiquid
          ? candidates.filter((a) => isLiquidAccountType(a.accountType))
          : candidates;
      if (filtered.length === 1) return { account: filtered[0]!, ambiguous: [] };
      return {
        account: null,
        ambiguous: (filtered.length > 0 ? filtered : candidates).slice(0, 4),
      };
    }
    return null;
  };

  const expandedRef = expandBankAliases(normRef);
  const directMatches = basePool.filter((a) => {
    const hay = expandBankAliases(
      normalizeVoiceText(`${a.name} ${a.institution} ${a.last4} ${a.accountType}`)
    );
    const normName = normalizeVoiceText(a.name);
    return (
      hay.includes(normRef) ||
      (normName.length >= 3 && normRef.includes(normName)) ||
      (normName.length >= 3 && expandedRef.includes(normName))
    );
  });
  const directPicked = pickPreferred(directMatches);
  if (directPicked) return directPicked;

  // Token overlap matching (e.g. "cuenta de ahorros banrural" -> "Ahorros Banrural", "cuenta bi" -> "Cuenta BI")
  const refTokens = [
    ...new Set(
      expandedRef
        .split(" ")
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !ACCOUNT_REF_STOPWORDS.has(t))
    ),
  ];
  if (refTokens.length > 0) {
    const scored = basePool
      .map((a) => {
        const hayTokens = new Set(
          expandBankAliases(
            normalizeVoiceText(`${a.name} ${a.institution} ${a.last4} ${a.accountType}`)
          ).split(" ")
        );
        const hayStr = expandBankAliases(
          normalizeVoiceText(`${a.name} ${a.institution} ${a.last4} ${a.accountType}`)
        );
        const hits = refTokens.filter((t) => hayTokens.has(t) || (t.length >= 4 && hayStr.includes(t))).length;
        return { a, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((x, y) => y.hits - x.hits);

    if (scored.length > 0) {
      const topHits = scored[0]!.hits;
      const topMatches = scored.filter((x) => x.hits === topHits).map((x) => x.a);
      const tokenPicked = pickPreferred(topMatches);
      if (tokenPicked) return tokenPicked;
    }
  }

  return { account: null, ambiguous: [] };
}

function resolveFinanceInvestmentReference(
  rawRef: string | null | undefined,
  investments: HydratedFinanceInvestmentItem[]
): {
  investment: HydratedFinanceInvestmentItem | null;
  ambiguous: HydratedFinanceInvestmentItem[];
} {
  if (investments.length === 0) return { investment: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (investments.length === 1) return { investment: investments[0]!, ambiguous: [] };
    return { investment: null, ambiguous: investments.slice(0, 4) };
  }
  const refLower = ref.toLowerCase();
  const byId = investments.find(
    (i) => i.id.toLowerCase() === refLower || i.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { investment: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref)
    .replace(/^(?:de\s+la|del|de\s+el|la|el|mi|mis|las|los)\s+/g, "")
    .trim();
  const exact = investments.find(
    (i) =>
      normalizeVoiceText(i.name) === normRef ||
      (i.ticker && normalizeVoiceText(i.ticker) === normRef)
  );
  if (exact) return { investment: exact, ambiguous: [] };

  const matches = investments.filter((i) => {
    const hay = normalizeVoiceText(`${i.name} ${i.ticker} ${i.platform}`);
    return (
      (normRef.length >= 2 && hay.includes(normRef)) ||
      (normalizeVoiceText(i.name).length >= 2 && normRef.includes(normalizeVoiceText(i.name)))
    );
  });
  if (matches.length === 1) return { investment: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { investment: null, ambiguous: matches.slice(0, 4) };
  return { investment: null, ambiguous: [] };
}

function resolveFinanceRecurringReference(
  rawRef: string | null | undefined,
  items: HydratedFinanceRecurringItem[]
): {
  item: HydratedFinanceRecurringItem | null;
  ambiguous: HydratedFinanceRecurringItem[];
} {
  if (items.length === 0) return { item: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref) {
    if (items.length === 1) return { item: items[0]!, ambiguous: [] };
    return { item: null, ambiguous: items.slice(0, 4) };
  }
  const refLower = ref.toLowerCase();
  const byId = items.find(
    (r) => r.id.toLowerCase() === refLower || r.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { item: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const matches = items.filter((r) => {
    const hay = normalizeVoiceText(r.name);
    return hay.includes(normRef) || normRef.includes(hay);
  });
  if (matches.length === 1) return { item: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { item: null, ambiguous: matches.slice(0, 4) };
  return { item: null, ambiguous: [] };
}

function resolveFinanceTxReference(
  rawRef: string | null | undefined,
  txs: HydratedFinanceRecentTxItem[]
): {
  tx: HydratedFinanceRecentTxItem | null;
  ambiguous: HydratedFinanceRecentTxItem[];
} {
  if (txs.length === 0) return { tx: null, ambiguous: [] };
  const ref = (rawRef ?? "").trim();
  if (!ref || /\b(ultimo|ultima|reciente|anterior)\b/.test(normalizeVoiceText(ref))) {
    return { tx: txs[0]!, ambiguous: [] };
  }
  const refLower = ref.toLowerCase();
  const byId = txs.find(
    (t) => t.id.toLowerCase() === refLower || t.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { tx: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const matches = txs.filter((t) => {
    const hay = normalizeVoiceText(`${t.merchant} ${t.description} ${t.categorySlug} ${t.amount}`);
    return hay.includes(normRef);
  });
  if (matches.length === 1) return { tx: matches[0]!, ambiguous: [] };
  if (matches.length > 1) return { tx: null, ambiguous: matches.slice(0, 4) };
  return { tx: null, ambiguous: [] };
}

export function resolveFinanceDebtReference(
  rawRef: string | null | undefined,
  debts: HydratedFinanceDebtItem[]
): {
  debt: HydratedFinanceDebtItem | null;
  ambiguous: HydratedFinanceDebtItem[];
} {
  const activePool = debts.filter((d) => d.status === "active");
  const pool = activePool.length > 0 ? activePool : debts;
  if (pool.length === 0) return { debt: null, ambiguous: [] };

  const ref = (rawRef ?? "").trim();
  if (!ref) {
    return pool.length === 1
      ? { debt: pool[0]!, ambiguous: [] }
      : { debt: null, ambiguous: pool.slice(0, 6) };
  }

  const refLower = ref.toLowerCase();
  const byId = pool.find(
    (d) => d.id.toLowerCase() === refLower || d.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { debt: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const exact = pool.filter(
    (d) =>
      normalizeVoiceText(d.creditor) === normRef ||
      normalizeVoiceText(d.title) === normRef
  );
  if (exact.length === 1) return { debt: exact[0]!, ambiguous: [] };

  const partial = pool.filter((d) => {
    const hay = normalizeVoiceText(`${d.creditor} ${d.title}`);
    return hay.includes(normRef) || normRef.includes(normalizeVoiceText(d.creditor));
  });
  if (partial.length === 1) return { debt: partial[0]!, ambiguous: [] };
  if (partial.length > 1) return { debt: null, ambiguous: partial.slice(0, 6) };
  return { debt: null, ambiguous: pool.slice(0, 6) };
}

export function resolveFinanceReceivableReference(
  rawRef: string | null | undefined,
  receivables: HydratedFinanceReceivableItem[]
): {
  receivable: HydratedFinanceReceivableItem | null;
  ambiguous: HydratedFinanceReceivableItem[];
} {
  const activePool = receivables.filter(
    (r) => r.status === "pending" || r.status === "partial"
  );
  const pool = activePool.length > 0 ? activePool : receivables;
  if (pool.length === 0) return { receivable: null, ambiguous: [] };

  const ref = (rawRef ?? "").trim();
  if (!ref) {
    return pool.length === 1
      ? { receivable: pool[0]!, ambiguous: [] }
      : { receivable: null, ambiguous: pool.slice(0, 6) };
  }

  const refLower = ref.toLowerCase();
  const byId = pool.find(
    (r) => r.id.toLowerCase() === refLower || r.id.toLowerCase().startsWith(refLower)
  );
  if (byId) return { receivable: byId, ambiguous: [] };

  const normRef = normalizeVoiceText(ref);
  const exact = pool.filter(
    (r) =>
      normalizeVoiceText(r.clientName) === normRef ||
      normalizeVoiceText(r.projectTitle) === normRef
  );
  if (exact.length === 1) return { receivable: exact[0]!, ambiguous: [] };

  const partial = pool.filter((r) => {
    const hay = normalizeVoiceText(`${r.clientName} ${r.projectTitle}`);
    return hay.includes(normRef) || normRef.includes(normalizeVoiceText(r.clientName));
  });
  if (partial.length === 1) return { receivable: partial[0]!, ambiguous: [] };
  if (partial.length > 1) return { receivable: null, ambiguous: partial.slice(0, 6) };
  return { receivable: null, ambiguous: pool.slice(0, 6) };
}

/**
 * Pure deterministic domain mapper (100% unit-testable without network/DB).
 * Resolves natural-language references against real hydrated IDs, flags missing fields
 * and ambiguities, enforces discipline guardrails, and builds card preview metadata.
 */
export function buildBosqueActionDraft(
  op: BosqueOperation,
  catalogs: AgentContextCatalogs,
  today = catalogs.today
): MappedBosqueDraft {
  // Always compute missingFields deterministically from actual payload & catalogs.
  // Never seed from raw LLM `op.missing_fields`, which may include optional fields (e.g. "rpe",
  // "expiration_date") or stale keys that permanently lock the Confirm button after inline edits.
  const missingFields = new Set<string>();
  const warnings = [...(op.warnings ?? [])];
  const detailRows: Array<{ label: string; value: string }> = [];
  let resolvedTrade: HydratedTradeItem | null = null;
  let resolvedAlert: HydratedAlertItem | null = null;
  let resolvedRoutineItem: HydratedRoutineItem | null = null;
  let resolvedBook: HydratedBookItem | null = null;
  let resolvedCalendarEvent: HydratedCalendarEventItem | null = null;
  let resolvedResponsibility: HydratedResponsibilityItem | null = null;
  let resolvedPartner: HydratedPartnerItem | null = null;
  let resolvedFinanceAccount: HydratedFinanceAccountItem | null = null;
  let resolvedFinanceCounterpartyAccount: HydratedFinanceAccountItem | null = null;
  let resolvedFinanceRecurring: HydratedFinanceRecurringItem | null = null;
  let resolvedFinanceInvestment: HydratedFinanceInvestmentItem | null = null;
  let resolvedFinanceDebt: HydratedFinanceDebtItem | null = null;
  let resolvedFinanceReceivable: HydratedFinanceReceivableItem | null = null;
  let resolvedFinanceTx: HydratedFinanceRecentTxItem | null = null;
  let ambiguousCandidates: string[] = [];
  let title = op.human_summary;
  let subtitle = op.date || today;
  let badgeLabel: string = op.operation_type;
  let manualHref = "/trading";
  let fallbackQuestion: string | null = null;
  let suggestedStop: { price: number; sourceLabel: string } | null = null;
  let suggestedUnderlyingPrice: number | null = null;
  let cardPaymentBreakdown: ResolvedCardPaymentBreakdown | null = null;
  let cardPaymentDiscrepancy: CardPaymentDiscrepancyAssessment | null = null;
  const financeBaseCurrency = catalogs.finance?.baseCurrency ?? "GTQ";
  const financeFxRates = catalogs.finance?.fxRates ?? { USD: 7.75 };
  const financeLiquidAccounts = (catalogs.finance?.accounts ?? []).filter(
    (a) =>
      a.accountType === "cash" ||
      a.accountType === "checking" ||
      a.accountType === "savings"
  );

  switch (op.operation_type) {
    case "TRADE_CREATE": {
      badgeLabel = "Registrar Trade IBKR";
      const d = op.trade_create_data;
      const symbol = d?.symbol?.trim().toUpperCase() || null;
      const rawStrat = d?.strategy_type ?? null;
      const shortStrike =
        d?.short_strike !== null && d?.short_strike !== undefined && d.short_strike > 0
          ? d.short_strike
          : null;
      const optType =
        d?.option_type ??
        (rawStrat === "BEAR_PUT_SPREAD" || rawStrat === "LONG_PUT"
          ? "PUT"
          : rawStrat === "BULL_CALL_SPREAD" || rawStrat === "LONG_CALL"
            ? "CALL"
            : null);
      const strategyType =
        rawStrat ??
        (shortStrike !== null && optType
          ? optType === "PUT"
            ? "BEAR_PUT_SPREAD"
            : "BULL_CALL_SPREAD"
          : optType === "PUT"
            ? "LONG_PUT"
            : optType === "CALL"
              ? "LONG_CALL"
              : null);
      const isSpread =
        strategyType === "BEAR_PUT_SPREAD" || strategyType === "BULL_CALL_SPREAD";
      const strike = d?.strike ?? null;
      const exp = d?.expiration_date ?? null;
      const contracts = d?.contracts ?? null;
      const fill = d?.entry_fill_price ?? null;
      const stop = d?.invalidation_underlying_price ?? null;

      // Match recent software analysis for optional stop & underlying hints
      if (symbol && optType && catalogs.recentAnalyses?.length) {
        const expectedDir = optType === "PUT" ? "BEARISH" : "BULLISH";
        const matchedAnalysis = catalogs.recentAnalyses.find(
          (a) => a.symbol === symbol && a.direction === expectedDir
        );
        if (matchedAnalysis) {
          if (matchedAnalysis.underlyingPrice > 0) {
            suggestedUnderlyingPrice = matchedAnalysis.underlyingPrice;
          }
          if (
            matchedAnalysis.invalidationUnderlyingPrice &&
            matchedAnalysis.invalidationUnderlyingPrice > 0
          ) {
            suggestedStop = {
              price: matchedAnalysis.invalidationUnderlyingPrice,
              sourceLabel: `Análisis ${symbol}`,
            };
          }
        }
      }

      const effectiveUnderlying = d?.underlying_price ?? suggestedUnderlyingPrice;

      if (!symbol) {
        missingFields.add("symbol");
        fallbackQuestion = fallbackQuestion || "¿Qué símbolo (ticker, ej. AAPL, NFLX) es el trade?";
      }
      if (!optType) {
        missingFields.add("option_type");
        fallbackQuestion =
          fallbackQuestion || "¿Es opción simple (CALL/PUT) o Vertical Spread (Bull Call / Bear Put)?";
      }
      if (!strike || strike <= 0) {
        missingFields.add("strike");
        fallbackQuestion =
          fallbackQuestion ||
          (isSpread
            ? "¿Cuál es el strike comprado (pata larga) del spread?"
            : "¿Cuál es el precio strike del contrato?");
      }
      if (isSpread) {
        if (!shortStrike || shortStrike <= 0) {
          missingFields.add("short_strike");
          fallbackQuestion =
            fallbackQuestion || "¿Cuál es el strike vendido (pata corta) del spread?";
        } else if (strike && strike > 0) {
          if (strategyType === "BEAR_PUT_SPREAD" && strike <= shortStrike) {
            missingFields.add("short_strike");
            warnings.push(
              `En un Bear Put Spread, el Put comprado ($${strike}) debe ser mayor al Put vendido ($${shortStrike}).`
            );
          } else if (strategyType === "BULL_CALL_SPREAD" && strike >= shortStrike) {
            missingFields.add("short_strike");
            warnings.push(
              `En un Bull Call Spread, el Call comprado ($${strike}) debe ser menor al Call vendido ($${shortStrike}).`
            );
          }
        }
      }
      if (!contracts || contracts < 1) {
        missingFields.add("contracts");
        fallbackQuestion = fallbackQuestion || "¿Cuántos contratos compraste?";
      }
      if (!fill || fill <= 0) {
        missingFields.add("entry_fill_price");
        fallbackQuestion =
          fallbackQuestion ||
          (isSpread
            ? "¿Cuál fue el precio medio (débito neto por acción) del spread?"
            : "¿A qué precio de entrada (prima por acción) entraste?");
      }
      if (!stop || stop <= 0) {
        missingFields.add("invalidation_underlying_price");
        fallbackQuestion =
          fallbackQuestion ||
          `¿Cuál es tu stop técnico en ${symbol || "la acción"} (${optType === "PUT" ? "encima" : "debajo"} del precio actual) para activar las alertas?`;
      }

      // Compute DTE and inferred horizon cleanly
      let computedDte: number | null = null;
      if (exp && /^\d{4}-\d{2}-\d{2}$/.test(exp)) {
        const todayMs = Date.parse(`${today}T00:00:00Z`);
        const expMs = Date.parse(`${exp}T00:00:00Z`);
        if (!Number.isNaN(todayMs) && !Number.isNaN(expMs)) {
          computedDte = Math.max(0, Math.round((expMs - todayMs) / 86_400_000));
        }
      }
      const inferredHorizon =
        d?.horizon ??
        (computedDte === null
          ? "SWING"
          : computedDte <= 2
            ? "INTRADAY"
            : computedDte <= 21
              ? "SHORT"
              : "SWING");

      const sideSuffix = optType === "PUT" ? "P" : "C";
      const strikeStr =
        isSpread && strike && shortStrike
          ? `${strike}/${shortStrike}${sideSuffix}`
          : strike
            ? `$${strike}${sideSuffix}`
            : optType ?? "Opción";
      const strategyLabel =
        strategyType === "BEAR_PUT_SPREAD"
          ? "Bear Put Spread"
          : strategyType === "BULL_CALL_SPREAD"
            ? "Bull Call Spread"
            : strategyType === "LONG_PUT"
              ? "Put Simple"
              : strategyType === "LONG_CALL"
                ? "Call Simple"
                : null;

      badgeLabel = isSpread ? "Spread IBKR" : "Registrar Trade IBKR";
      title = symbol
        ? `Abrir ${symbol} ${strikeStr}`
        : isSpread
          ? "Registrar spread desde captura IBKR"
          : "Registrar trade desde captura IBKR";
      subtitle = [
        strategyLabel,
        exp ? `Vence ${exp}` : null,
        computedDte !== null ? `${computedDte} DTE (${inferredHorizon})` : inferredHorizon,
        d?.is_paper_trade ? "Paper Trading" : null,
      ]
        .filter(Boolean)
        .join(" · ");

      if (symbol && strike && optType) {
        detailRows.push({
          label: isSpread ? "Spread" : "Contrato",
          value: `${symbol} ${strikeStr}${exp ? ` (${exp})` : ""}`,
        });
      }
      if (contracts && fill) {
        detailRows.push({
          label: "Ejecución",
          value: `${contracts} ct${contracts > 1 ? "s" : ""} @ $${fill.toFixed(2)} ($${(fill * 100 * contracts).toFixed(0)} ${isSpread ? "débito" : "prima"})`,
        });
      }

      const spreadWidth =
        isSpread && strike && shortStrike && Math.abs(strike - shortStrike) > 0
          ? Math.abs(strike - shortStrike)
          : null;

      if (spreadWidth !== null && fill && fill > 0) {
        if (fill >= spreadWidth) {
          warnings.push(
            `El débito ($${fill.toFixed(2)}) es mayor o igual al ancho del spread ($${spreadWidth.toFixed(2)}). Verifica que usaste el Precio Medio por acción y no la Base de coste total.`
          );
        } else {
          const maxProfitPerShare = spreadWidth - fill;
          const maxRoiPct = (maxProfitPerShare / fill) * 100;
          const breakeven =
            strategyType === "BEAR_PUT_SPREAD" ? strike! - fill : strike! + fill;
          detailRows.push({
            label: "Máx. ganancia",
            value: `$${maxProfitPerShare.toFixed(2)}/acc (+${maxRoiPct.toFixed(0)}%${contracts ? ` · $${(maxProfitPerShare * 100 * contracts).toFixed(0)}` : ""})`,
          });
          detailRows.push({
            label: "Breakeven",
            value: `$${breakeven.toFixed(2)}`,
          });
        }
      }

      if (d?.target_exit_price) {
        const gainPct = fill && fill > 0 ? ((d.target_exit_price - fill) / fill) * 100 : null;
        detailRows.push({
          label: "Target venta",
          value: `$${d.target_exit_price.toFixed(2)}${gainPct !== null ? ` (+${gainPct.toFixed(0)}%)` : ""}`,
        });
      } else if (fill && fill > 0) {
        const pt40 =
          spreadWidth && fill < spreadWidth
            ? Math.min(fill * 1.4, spreadWidth * 0.85)
            : fill * 1.4;
        const pt50 =
          spreadWidth && fill < spreadWidth
            ? Math.min(fill * 1.5, spreadWidth * 0.9)
            : fill * 1.5;
        detailRows.push({
          label: "Toma parcial +40%/+50%",
          value: `$${pt40.toFixed(2)} / $${pt50.toFixed(2)}`,
        });
      }
      if (d?.current_option_price !== null && d?.current_option_price !== undefined) {
        detailRows.push({
          label: "Último precio",
          value: `$${d.current_option_price.toFixed(2)}`,
        });
      }
      if (stop) {
        detailRows.push({
          label: `Stop técnico ${symbol || ""}`.trim(),
          value:
            suggestedStop && Math.abs(suggestedStop.price - stop) < 0.01
              ? `$${stop.toFixed(2)} (${suggestedStop.sourceLabel})`
              : `$${stop.toFixed(2)}`,
        });
      }
      if (effectiveUnderlying) {
        detailRows.push({
          label: `Precio ${symbol || "acción"}`,
          value: `$${effectiveUnderlying.toFixed(2)}`,
        });
      }
      detailRows.push({
        label: "Alertas automáticas",
        value: d?.custom_reminder_iso
          ? "Anti-Theta 30% · Parcial · Zona Roja + Recordatorio"
          : "Anti-Theta 30% · Toma Parcial · Zona Roja (<5 DTE)",
      });

      if (d?.is_paper_trade) {
        warnings.push("Cuenta simulada (Paper Trading): se registrará con etiqueta [Paper Trading].");
      }
      if (catalogs.coolOffActive) {
        warnings.push(
          `Cool-Off 24h activo (${catalogs.coolOffReason || "límite de disciplina"}). Se registrará con advertencia.`
        );
      }
      if (effectiveUnderlying && stop && optType) {
        if (optType === "CALL" && stop >= effectiveUnderlying) {
          warnings.push("Para un CALL alcista, el stop técnico debe estar debajo del precio actual de la acción.");
        }
        if (optType === "PUT" && stop <= effectiveUnderlying) {
          warnings.push("Para un PUT bajista, el stop técnico debe estar arriba del precio actual de la acción.");
        }
      }
      if (symbol && strike) {
        const duplicateOpen = catalogs.trades.find(
          (t) =>
            t.status === "OPEN" &&
            t.symbol === symbol &&
            Math.abs(t.longStrike - strike) < 0.01 &&
            (t.shortStrike ?? null) === (isSpread ? shortStrike : null) &&
            (!exp || !t.expirationDate || t.expirationDate === exp)
        );
        if (duplicateOpen) {
          warnings.push(
            `Ya existe un trade OPEN similar (${duplicateOpen.symbol} ${duplicateOpen.strikeLabel}). Verifica si deseas registrarlo de nuevo o revisar su rentabilidad.`
          );
        }
      }
      break;
    }

    case "TRADE_HEALTH_CHECK": {
      badgeLabel = "Revisión Rentabilidad";
      const d = op.trade_health_data;
      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, ["OPEN"]);
      resolvedTrade = resolved.trade;
      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map((t) => `${t.symbol} ${t.strikeLabel}`);
          fallbackQuestion = `Tienes varios trades abiertos (${ambiguousCandidates.join(", ")}). ¿Cuál deseas revisar?`;
        } else {
          fallbackQuestion =
            fallbackQuestion || "No encontré un trade OPEN con ese símbolo. ¿Cuál posición deseas revisar?";
        }
      }

      if (d?.current_option_price === null || d?.current_option_price === undefined) {
        missingFields.add("current_option_price");
        fallbackQuestion =
          fallbackQuestion ||
          `¿A qué precio actual está cotizando la opción${resolvedTrade ? ` ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}` : ""}?`;
      } else {
        missingFields.delete("current_option_price");
      }

      if (resolvedTrade) {
        title = `Revisar ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        const entry = resolvedTrade.entryFillPrice ?? resolvedTrade.entryLimitMid;
        subtitle = `Entrada $${entry.toFixed(2)} · Stop ${resolvedTrade.invalidationUnderlyingPrice ? `$${resolvedTrade.invalidationUnderlyingPrice.toFixed(2)}` : "—"}`;
        detailRows.push({
          label: "Posición",
          value: `${resolvedTrade.symbol} ${resolvedTrade.strikeLabel} (${resolvedTrade.contractsOpened} cts)`,
        });
      }
      if (d?.current_option_price !== null && d?.current_option_price !== undefined) {
        detailRows.push({
          label: "Precio actual opción",
          value: `$${d.current_option_price.toFixed(2)}`,
        });
      }
      if (d?.current_underlying_price) {
        detailRows.push({
          label: `Precio ${resolvedTrade?.symbol ?? "subyacente"}`,
          value: `$${d.current_underlying_price.toFixed(2)}`,
        });
      }
      if (d?.user_note) {
        detailRows.push({ label: "Consulta", value: d.user_note });
      }
      break;
    }

    case "TRADE_REMINDER": {
      const d = op.trade_reminder_data;
      const sub = d?.sub_action ?? "CREATE";

      if (sub === "CANCEL" || sub === "RESCHEDULE") {
        badgeLabel =
          sub === "CANCEL" ? "Cancelar Recordatorio" : "Reprogramar Recordatorio";
        const resolved = resolveAlertReference(
          d?.alert_ref,
          d?.trade_ref,
          catalogs.alerts,
          catalogs.trades
        );
        resolvedAlert = resolved.alert;

        if (!resolvedAlert) {
          missingFields.add("alert_ref");
          if (resolved.ambiguous.length > 0) {
            ambiguousCandidates = resolved.ambiguous.map((a) => a.title);
            fallbackQuestion = `Tienes varias alertas activas (${ambiguousCandidates.join(", ")}). ¿Cuál deseas ${sub === "CANCEL" ? "cancelar" : "reprogramar"}?`;
          } else {
            fallbackQuestion =
              fallbackQuestion ||
              "No encontré un recordatorio pendiente que coincida. ¿Cuál deseas modificar?";
          }
        } else {
          missingFields.delete("alert_ref");
          missingFields.delete("trade_ref");
          title =
            sub === "CANCEL"
              ? `Cancelar: ${resolvedAlert.title}`
              : `Reprogramar: ${resolvedAlert.title}`;
          subtitle = `Alerta ${resolvedAlert.alertType}`;
          detailRows.push({ label: "Alerta", value: resolvedAlert.title });
          detailRows.push({
            label: "Hora anterior",
            value: new Intl.DateTimeFormat("es-MX", {
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(resolvedAlert.scheduledFor)),
          });
        }

        if (sub === "RESCHEDULE") {
          const validIso =
            d?.scheduled_for_iso && !Number.isNaN(new Date(d.scheduled_for_iso).getTime());
          if (!validIso) {
            missingFields.add("scheduled_for_iso");
            fallbackQuestion =
              fallbackQuestion || "¿Para qué nueva fecha y hora deseas mover este recordatorio?";
          } else {
            missingFields.delete("scheduled_for_iso");
            detailRows.push({
              label: "Nueva hora",
              value: new Intl.DateTimeFormat("es-MX", {
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(d.scheduled_for_iso!)),
            });
          }
        } else {
          missingFields.delete("scheduled_for_iso");
        }
        break;
      }

      badgeLabel = "Recordatorio Trading";
      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, ["PLANNED", "OPEN"]);
      resolvedTrade = resolved.trade;
      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map(
            (t) => `${t.symbol} ${t.strikeLabel} (${t.status})`
          );
          fallbackQuestion = `¿Para cuál de estos tickets/trades quieres el recordatorio: ${ambiguousCandidates.join(", ")}?`;
        } else {
          fallbackQuestion =
            fallbackQuestion || "No encontré un ticket guardado o trade abierto que coincida. ¿Cuál eliges?";
        }
      } else {
        missingFields.delete("trade_ref");
      }

      const validIso =
        d?.scheduled_for_iso && !Number.isNaN(new Date(d.scheduled_for_iso).getTime());
      if (!validIso) {
        missingFields.add("scheduled_for_iso");
        fallbackQuestion =
          fallbackQuestion || "¿Para qué día y hora deseas programar este recordatorio?";
      } else {
        missingFields.delete("scheduled_for_iso");
      }

      if (resolvedTrade) {
        title = d?.title || `Recordatorio · ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        subtitle = `Ticket/Trade ${resolvedTrade.status}`;
        detailRows.push({
          label: "Contrato",
          value: `${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`,
        });
      }
      if (validIso && d?.scheduled_for_iso) {
        detailRows.push({
          label: "Programado",
          value: new Intl.DateTimeFormat("es-MX", {
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          }).format(new Date(d.scheduled_for_iso)),
        });
      }
      if (d?.body) {
        detailRows.push({ label: "Detalle", value: d.body });
      }
      break;
    }

    case "TRADE_UPDATE": {
      const d = op.trade_update_data;
      const sub = d?.sub_action ?? "CONFIRM_FILL";
      const allowedStatuses: Array<HydratedTradeItem["status"]> =
        sub === "DISCARD_PLANNED" || sub === "UPDATE_PLANNED"
          ? ["PLANNED"]
          : sub === "CONFIRM_FILL"
            ? ["PLANNED", "OPEN"]
            : ["OPEN"];

      const resolved = resolveTradeReference(d?.trade_ref, catalogs.trades, allowedStatuses);
      resolvedTrade = resolved.trade;

      const labelMap = {
        CONFIRM_FILL: "Confirmar Compra",
        TAKE_PARTIAL: "Toma Parcial 50%",
        CLOSE: "Cerrar Trade",
        DISCARD_PLANNED: "Descartar Ticket",
        UPDATE_PLANNED: "Editar Ticket",
      } as const;
      badgeLabel = labelMap[sub];

      if (!resolvedTrade) {
        missingFields.add("trade_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map((t) => `${t.symbol} ${t.strikeLabel}`);
          fallbackQuestion = `Encontré varios contratos (${ambiguousCandidates.join(", ")}). ¿Sobre cuál aplico esta acción?`;
        } else {
          fallbackQuestion =
            fallbackQuestion ||
            `No encontré un ${allowedStatuses.join("/")} que coincida. ¿Cuál símbolo/strike es?`;
        }
      }

      if (sub === "CONFIRM_FILL") {
        const fill = d?.entry_fill_price ?? null;
        const cts = d?.contracts_opened ?? resolvedTrade?.contractsRecommended ?? null;
        const inv =
          d?.invalidation_underlying_price ?? resolvedTrade?.invalidationUnderlyingPrice ?? null;

        if (!fill || fill <= 0) {
          missingFields.add("entry_fill_price");
          fallbackQuestion = fallbackQuestion || "¿A qué precio real por acción se ejecutó la compra?";
        }
        if (!cts || cts < 1) {
          missingFields.add("contracts_opened");
          fallbackQuestion = fallbackQuestion || "¿Cuántos contratos compraste?";
        }
        if (!inv || inv <= 0) {
          missingFields.add("invalidation_underlying_price");
          fallbackQuestion =
            fallbackQuestion ||
            `¿Cuál es tu precio técnico de invalidación en ${resolvedTrade?.symbol ?? "la acción"}?`;
        } else if (resolvedTrade) {
          if (
            resolvedTrade.direction === "BULLISH" &&
            inv >= resolvedTrade.underlyingPriceAtEntry
          ) {
            missingFields.add("invalidation_underlying_price");
            warnings.push(
              `Stop alcista ($${inv.toFixed(2)}) debe estar debajo de $${resolvedTrade.underlyingPriceAtEntry.toFixed(2)}.`
            );
          } else if (
            resolvedTrade.direction === "BEARISH" &&
            inv <= resolvedTrade.underlyingPriceAtEntry
          ) {
            missingFields.add("invalidation_underlying_price");
            warnings.push(
              `Stop bajista ($${inv.toFixed(2)}) debe estar encima de $${resolvedTrade.underlyingPriceAtEntry.toFixed(2)}.`
            );
          }
        }
        if (catalogs.coolOffActive && resolvedTrade?.status === "PLANNED") {
          warnings.push(
            "COOL-OFF 24h activo: se registrará la compra real con alerta de disciplina para mantener tus stops activos."
          );
        }
        if (fill) detailRows.push({ label: "Precio compra", value: `$${fill.toFixed(2)}` });
        if (cts) detailRows.push({ label: "Contratos", value: `${cts} cts` });
        if (inv) detailRows.push({ label: "Stop subyacente", value: `$${inv.toFixed(2)}` });
        if (d?.commission_usd) {
          detailRows.push({ label: "Comisión", value: `$${d.commission_usd.toFixed(2)}` });
        }
      } else if (sub === "TAKE_PARTIAL") {
        if (resolvedTrade?.partialTaken) {
          warnings.push("Este trade ya tiene marcada una toma parcial previa.");
        }
        const exitP = d?.partial_exit_price ?? resolvedTrade?.partialTargetPrice40 ?? null;
        if (exitP) detailRows.push({ label: "Precio parcial", value: `$${exitP.toFixed(2)}` });
        detailRows.push({
          label: "Stop a Breakeven",
          value: d?.stop_moved_to_breakeven !== false ? "Sí" : "No",
        });
      } else if (sub === "CLOSE") {
        let computedPnl = d?.realized_pnl_usd ?? null;
        if (computedPnl === null && d?.exit_price !== null && d?.exit_price !== undefined && resolvedTrade) {
          const entry = resolvedTrade.entryFillPrice ?? resolvedTrade.entryLimitMid;
          const remaining = Math.max(
            1,
            resolvedTrade.contractsOpened - resolvedTrade.partialContractsClosed
          );
          computedPnl = Math.round((d.exit_price - entry) * 100 * remaining * 100) / 100;
        }
        if (computedPnl === null) {
          missingFields.add("realized_pnl_usd");
          fallbackQuestion =
            fallbackQuestion || "¿Cuál fue el precio de salida o el PnL realizado en USD?";
        } else {
          detailRows.push({
            label: "PnL Realizado",
            value: `${computedPnl >= 0 ? "+" : ""}$${computedPnl.toFixed(2)}`,
          });
        }
        if (d?.exit_price !== null && d?.exit_price !== undefined) {
          detailRows.push({ label: "Precio salida", value: `$${d.exit_price.toFixed(2)}` });
        }
        if (d?.close_reason) detailRows.push({ label: "Motivo", value: d.close_reason });
      } else if (sub === "DISCARD_PLANNED") {
        detailRows.push({
          label: "Motivo",
          value: d?.discard_reason || "Ticket guardado descartado",
        });
      } else if (sub === "UPDATE_PLANNED") {
        if (!d?.invalidation_underlying_price && !d?.thesis_notes) {
          missingFields.add("invalidation_underlying_price");
          fallbackQuestion =
            fallbackQuestion || "¿Qué campo del ticket guardado deseas actualizar (stop o nota)?";
        }
        if (d?.invalidation_underlying_price) {
          detailRows.push({
            label: "Nuevo Stop",
            value: `$${d.invalidation_underlying_price.toFixed(2)}`,
          });
        }
        if (d?.thesis_notes) detailRows.push({ label: "Nota", value: d.thesis_notes });
      }

      if (resolvedTrade) {
        title = `${badgeLabel} · ${resolvedTrade.symbol} ${resolvedTrade.strikeLabel}`;
        subtitle = `${resolvedTrade.strategyType} · ${resolvedTrade.status}`;
      }
      break;
    }

    case "ROUTINE_LOG": {
      manualHref = "/rutina";
      const d = op.routine_data;
      if (d?.sub_action === "ADD_CUSTOM_HABIT") {
        badgeLabel = "Nuevo Hábito";
        if (!d.new_habit_label) {
          missingFields.add("new_habit_label");
          fallbackQuestion = fallbackQuestion || "¿Cómo se llamará el nuevo hábito?";
        }
        if (!d.new_habit_block) {
          missingFields.add("new_habit_block");
          fallbackQuestion =
            fallbackQuestion || "¿En qué bloque va el hábito (mañana, propósito, tarde o noche)?";
        }
        title = d.new_habit_label ? `Crear hábito: ${d.new_habit_label}` : "Crear hábito personalizado";
        subtitle = d.new_habit_block ? `Bloque: ${d.new_habit_block}` : "Bloque pendiente";
        if (d.new_habit_label) detailRows.push({ label: "Hábito", value: d.new_habit_label });
        if (d.new_habit_block) detailRows.push({ label: "Bloque", value: d.new_habit_block });
      } else {
        badgeLabel = "Rutina Diaria";
        const resolved = resolveRoutineReference(d?.item_ref, catalogs.routineItems);
        resolvedRoutineItem = resolved.item;
        if (!resolvedRoutineItem) {
          missingFields.add("item_ref");
          if (resolved.ambiguous.length > 0) {
            ambiguousCandidates = resolved.ambiguous.map((i) => i.label);
            fallbackQuestion = `¿A cuál ítem de rutina te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion =
              fallbackQuestion || "No identifiqué ese ítem en tu rutina. ¿Cuál actividad deseas marcar?";
          }
        }
        const statusText =
          d?.status === "done"
            ? "Completada"
            : d?.status === "partial"
              ? "Parcial"
              : d?.status === "skipped"
                ? "Omitida"
                : "Pendiente";
        if (resolvedRoutineItem) {
          title = `${resolvedRoutineItem.label} → ${statusText}`;
          subtitle = `${op.date} · Bloque ${resolvedRoutineItem.block}`;
          detailRows.push({ label: "Actividad", value: resolvedRoutineItem.label });
        }
        detailRows.push({ label: "Estado", value: statusText });
        if (d?.notes) detailRows.push({ label: "Nota", value: d.notes });
      }
      break;
    }

    case "EXERCISE_LOG": {
      manualHref = "/ejercicio";
      const d = op.exercise_data;
      const sub = d?.sub_action ?? "LOG_SESSION";

      if (sub === "LOG_BODY_METRIC") {
        badgeLabel = "Peso corporal";
        const unit = d?.weight_unit ?? "lb";
        if (!d?.weight_value || d.weight_value <= 0) {
          missingFields.add("weight_value");
          fallbackQuestion = fallbackQuestion || "¿Cuál es tu peso actual (en lb o kg)?";
        } else {
          detailRows.push({ label: "Peso", value: `${d.weight_value} ${unit}` });
        }
        if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
        title = d?.weight_value
          ? `Peso · ${d.weight_value} ${unit}`
          : "Registrar peso corporal";
        subtitle = op.date;
        break;
      }

      if (sub === "SET_RACE_GOAL") {
        badgeLabel = "Competencia MTB";
        const targetDate = d?.race_date || op.date;
        if (!d?.race_title) {
          missingFields.add("race_title");
          fallbackQuestion = fallbackQuestion || "¿Cómo se llama la competencia o reto MTB?";
        } else {
          detailRows.push({ label: "Evento", value: d.race_title });
        }
        if (!targetDate) {
          missingFields.add("race_date");
          fallbackQuestion = fallbackQuestion || "¿En qué fecha es la competencia?";
        } else {
          detailRows.push({ label: "Fecha", value: targetDate });
        }
        if (d?.distance_km || d?.elevation_m) {
          detailRows.push({
            label: "Exigencia",
            value: [
              d.distance_km ? `${d.distance_km} km` : null,
              d.elevation_m ? `+${d.elevation_m} m` : null,
            ]
              .filter(Boolean)
              .join(" · "),
          });
        }
        if (d?.race_location) detailRows.push({ label: "Lugar", value: d.race_location });
        title = d?.race_title ? `Competencia · ${d.race_title}` : "Agendar competencia MTB";
        subtitle = `${targetDate} · Se sincroniza con Calendario`;
        break;
      }

      badgeLabel = "Ejercicio";
      if (!d?.minutes || d.minutes <= 0) {
        missingFields.add("minutes");
        fallbackQuestion = fallbackQuestion || "¿Cuántos minutos entrenaste o caminaste?";
      } else {
        detailRows.push({ label: "Duración", value: `${d.minutes} min` });
      }
      const discText =
        d?.discipline === "mtb"
          ? "Ciclismo MTB"
          : d?.discipline === "calisthenics"
            ? "Calistenia"
            : d?.discipline === "mobility"
              ? "Movilidad"
              : d?.discipline === "walk" || d?.walk_only
                ? "Caminata"
                : d?.circuit_done
                  ? "Circuito completo"
                  : "Sesión general";
      detailRows.push({ label: "Tipo", value: d?.session_title || discText });
      if (d?.distance_km || d?.elevation_m) {
        detailRows.push({
          label: "MTB",
          value: [
            d.distance_km ? `${d.distance_km} km` : null,
            d.elevation_m ? `+${d.elevation_m} m` : null,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      }
      if (d?.avg_hr_bpm || d?.avg_speed_kmh || d?.calories) {
        detailRows.push({
          label: "Telemetría",
          value: [
            d.avg_hr_bpm ? `${d.avg_hr_bpm} ppm` : null,
            d.avg_speed_kmh ? `${d.avg_speed_kmh} km/h` : null,
            d.calories ? `${d.calories} kcal` : null,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      }
      if (d?.mtb_location) {
        detailRows.push({ label: "Lugar", value: d.mtb_location });
      }
      detailRows.push({ label: "Esfuerzo (RPE)", value: `${d?.rpe ?? 6}/10` });
      if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
      title = d?.minutes ? `${discText} · ${d.minutes} min` : "Registrar ejercicio";
      subtitle = op.date;
      break;
    }

    case "WORK_SESSION": {
      manualHref = "/software";
      const d = op.work_session_data;
      if (d?.sub_action === "SET_WEEKLY_GOAL") {
        badgeLabel = "Meta Semanal";
        if (!d.deliverable) {
          missingFields.add("deliverable");
          fallbackQuestion = fallbackQuestion || "¿Cuál es el entregable de tu meta semanal?";
        } else {
          detailRows.push({ label: "Entregable", value: d.deliverable });
        }
        detailRows.push({ label: "Completada", value: d.weekly_done ? "Sí" : "En progreso" });
        title = d.deliverable ? `Meta semanal: ${d.deliverable}` : "Actualizar meta semanal";
        subtitle = `Semana de ${op.date}`;
      } else {
        badgeLabel = "Sesión de Propósito";
        if (!d?.minutes || d.minutes <= 0) {
          missingFields.add("minutes");
          fallbackQuestion = fallbackQuestion || "¿Cuántos minutos duró tu sesión de trabajo?";
        } else {
          detailRows.push({ label: "Duración", value: `${d.minutes} min` });
        }
        if (!d?.deliverable) {
          missingFields.add("deliverable");
          fallbackQuestion = fallbackQuestion || "¿Qué entregable avanzaste en esta sesión?";
        } else {
          detailRows.push({ label: "Entregable", value: d.deliverable });
        }
        if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
        title = d?.deliverable ? `Sesión: ${d.deliverable}` : "Registrar sesión de trabajo";
        subtitle = op.date;
      }
      break;
    }

    case "JOURNAL_NOTE": {
      manualHref = "/diario";
      badgeLabel = "Diario";
      const d = op.journal_data;
      const hasAny = Boolean(d?.gracias || d?.verdad || d?.manana_hare || d?.weekly_notes);
      if (!hasAny) {
        missingFields.add("gracias");
        fallbackQuestion = fallbackQuestion || "¿Qué nota quieres guardar en tu diario?";
      }
      if (d?.gracias) detailRows.push({ label: "Gracias", value: d.gracias });
      if (d?.verdad) detailRows.push({ label: "Verdad", value: d.verdad });
      if (d?.manana_hare) detailRows.push({ label: "Mañana haré", value: d.manana_hare });
      if (d?.weekly_notes) detailRows.push({ label: "Nota semanal", value: d.weekly_notes });
      title = `Diario del ${op.date}`;
      subtitle = "Fusión segura (no borra campos previos)";
      break;
    }

    case "PANIC_LOG": {
      manualHref = "/panico";
      badgeLabel = "Episodio Ansiedad";
      const d = op.panic_log_data;
      if (!d?.intensity_before || d.intensity_before < 1 || d.intensity_before > 10) {
        missingFields.add("intensity_before");
        fallbackQuestion =
          fallbackQuestion || "¿Qué nivel de intensidad tuviste inicialmente (del 1 al 10)?";
      } else {
        missingFields.delete("intensity_before");
        detailRows.push({
          label: "Intensidad inicial",
          value: `${d.intensity_before}/10`,
        });
      }
      if (d?.intensity_after) {
        detailRows.push({
          label: "Después",
          value: `${d.intensity_after}/10`,
        });
      }
      if (d?.trigger) detailRows.push({ label: "Detonante", value: d.trigger });
      if (d?.helped) detailRows.push({ label: "Qué ayudó", value: d.helped });
      if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
      title = d?.intensity_before
        ? `Episodio de ansiedad · ${d.intensity_before}${d.intensity_after ? ` → ${d.intensity_after}` : ""}/10`
        : "Registrar episodio de ansiedad";
      subtitle = d?.protocol_completed
        ? `${op.date} · Protocolo completado`
        : `${op.date} · Registro rápido`;
      if (d?.intensity_before && d.intensity_before >= 7) {
        warnings.push(
          "Intensidad alta (>=7/10): considera activar el protocolo guiado en /panico y pausar decisiones de trading hoy."
        );
      }
      break;
    }

    case "BOOK_NOTE": {
      manualHref = "/lecturas";
      const d = op.book_note_data;
      const sub = d?.sub_action ?? "ADD_NOTE";
      if (sub === "CREATE_BOOK") {
        badgeLabel = "Nuevo Libro";
        const newTitle = d?.book_title?.trim() || d?.book_ref?.trim() || null;
        if (!newTitle) {
          missingFields.add("book_title");
          fallbackQuestion = fallbackQuestion || "¿Cuál es el título del libro que deseas agregar?";
        } else {
          missingFields.delete("book_title");
          missingFields.delete("book_ref");
          detailRows.push({ label: "Libro", value: newTitle });
        }
        if (d?.book_author) detailRows.push({ label: "Autor", value: d.book_author });
        if (d?.content) detailRows.push({ label: "Primera nota", value: d.content });
        title = newTitle ? `Agregar libro · ${newTitle}` : "Agregar nuevo libro";
        subtitle = d?.book_author || op.date;
        break;
      }
      badgeLabel = sub === "LOG_PROGRESS" ? "Avance Lectura" : "Nota de Libro";
      const resolved = resolveBookReference(d?.book_ref, catalogs.books ?? []);
      resolvedBook = resolved.book;

      if (!resolvedBook) {
        missingFields.add("book_ref");
        if (resolved.ambiguous.length > 0) {
          ambiguousCandidates = resolved.ambiguous.map((b) => b.title);
          fallbackQuestion = `¿A cuál libro te refieres: ${ambiguousCandidates.join(", ")}?`;
        } else {
          fallbackQuestion =
            fallbackQuestion ||
            "No encontré ese libro en tu lista activa de Lecturas. ¿A cuál libro lo agrego?";
        }
      } else {
        missingFields.delete("book_ref");
        detailRows.push({
          label: "Libro",
          value: resolvedBook.author
            ? `${resolvedBook.title} (${resolvedBook.author})`
            : resolvedBook.title,
        });
      }

      if (sub === "LOG_PROGRESS") {
        if (!d?.progress_label && !d?.content) {
          missingFields.add("progress_label");
          fallbackQuestion =
            fallbackQuestion || "¿Qué avance leíste (ej. páginas o capítulo)?";
        } else {
          missingFields.delete("progress_label");
        }
        if (d?.progress_label) {
          detailRows.push({ label: "Avance", value: d.progress_label });
        }
        if (d?.content) {
          detailRows.push({ label: "Notas", value: d.content });
        }
        title = resolvedBook
          ? `Lectura · ${resolvedBook.title}`
          : "Registrar avance de lectura";
        subtitle = d?.progress_label || op.date;
      } else {
        if (!d?.content) {
          missingFields.add("content");
          fallbackQuestion = fallbackQuestion || "¿Qué idea o nota deseas guardar de este libro?";
        } else {
          missingFields.delete("content");
          detailRows.push({ label: "Nota", value: d.content });
        }
        title = resolvedBook ? `Nota en ${resolvedBook.title}` : "Guardar nota de libro";
        subtitle = op.date;
      }
      break;
    }

    case "CALENDAR_EVENT": {
      manualHref = "/calendario";
      const d = op.calendar_event_data;
      const sub = d?.sub_action ?? "CREATE";
      const events = catalogs.calendarEvents ?? [];

      if (sub === "CREATE") {
        const isReminder = Boolean(d?.is_reminder);
        badgeLabel = isReminder ? "Recordatorio" : "Agendar Evento";
        const cleanTitle = d?.title?.trim() || null;
        const allDay = Boolean(d?.all_day);
        const hasLocalDate = Boolean(d?.local_date && /^\d{4}-\d{2}-\d{2}$/.test(d.local_date));
        const startValid = Boolean(d?.starts_at_iso && !Number.isNaN(Date.parse(d.starts_at_iso)));
        const category = d?.category ?? (isReminder ? "personal" : "empresa");
        const catMeta = CALENDAR_CATEGORY_META[category];

        if (!cleanTitle) {
          missingFields.add("title");
          fallbackQuestion = fallbackQuestion || "¿Qué título le pongo a este evento o recordatorio?";
        } else {
          missingFields.delete("title");
        }

        if (!startValid) {
          missingFields.delete("starts_at_iso");
          if (hasLocalDate && !allDay) {
            missingFields.delete("local_date");
            missingFields.add("local_time");
            fallbackQuestion =
              `¿A qué hora el ${formatShortLocalDateEs(d!.local_date!)} agendamos "${cleanTitle || "este evento"}"?`;
          } else {
            missingFields.add("local_date");
            if (!allDay) missingFields.add("local_time");
            fallbackQuestion =
              fallbackQuestion ||
              `¿Para qué fecha y hora deseas agendar "${cleanTitle || "este evento"}"?`;
          }
        } else {
          missingFields.delete("starts_at_iso");
          missingFields.delete("local_date");
          missingFields.delete("local_time");
        }

        const durationMins = d?.duration_minutes ?? (allDay ? 1440 : isReminder ? 30 : 60);
        let computedEndIso: string | null = null;
        if (startValid && d?.starts_at_iso) {
          const startMs = Date.parse(d.starts_at_iso);
          const explicitEndValid = Boolean(
            d.ends_at_iso && !Number.isNaN(Date.parse(d.ends_at_iso)) && Date.parse(d.ends_at_iso) >= startMs
          );
          computedEndIso = explicitEndValid
            ? new Date(d.ends_at_iso!).toISOString()
            : new Date(startMs + durationMins * 60_000).toISOString();

          const conflicts = detectEventConflicts({
            startsAtIso: new Date(startMs).toISOString(),
            endsAtIso: computedEndIso,
            allDay,
            events,
          });
          if (conflicts.length > 0) {
            const names = conflicts.slice(0, 2).map((c) => `"${c.title}"`).join(" y ");
            warnings.push(`Choca en horario con ${names}. Puedes ajustar la hora abajo antes de confirmar.`);
          }
        }

        const effectiveReminder = d?.reminder_disabled
          ? null
          : d?.reminder_minutes_before !== null && d?.reminder_minutes_before !== undefined
            ? d.reminder_minutes_before
            : allDay
              ? null
              : isReminder
                ? 0
                : 15;

        title = cleanTitle || (isReminder ? "Nuevo recordatorio" : "Nuevo evento en calendario");
        subtitle = startValid && d?.starts_at_iso
          ? `${catMeta.label} · ${allDay ? formatShortLocalDateEs(d.local_date || d.starts_at_iso.slice(0, 10)) + " (Todo el día)" : formatShortDateTimeEs(d.starts_at_iso)}`
          : hasLocalDate
            ? `${catMeta.label} · ${formatShortLocalDateEs(d!.local_date!)} · Falta hora`
            : `${catMeta.label} · Fecha/hora pendiente`;

        detailRows.push({ label: "Categoría", value: catMeta.label });
        if (startValid && d?.starts_at_iso) {
          detailRows.push({
            label: "Inicio",
            value: allDay
              ? `${formatShortLocalDateEs(d.local_date || d.starts_at_iso.slice(0, 10))} · Todo el día`
              : formatShortDateTimeEs(d.starts_at_iso),
          });
          if (!allDay && computedEndIso) {
            const dur = Math.max(5, Math.round((Date.parse(computedEndIso) - Date.parse(d.starts_at_iso)) / 60_000));
            detailRows.push({ label: "Duración", value: dur >= 60 && dur % 60 === 0 ? `${dur / 60} h` : `${dur} min` });
          }
        } else if (hasLocalDate) {
          detailRows.push({ label: "Fecha", value: formatShortLocalDateEs(d!.local_date!) });
        }
        detailRows.push({ label: "Recordatorio", value: formatReminderLabel(effectiveReminder) });
        if (d?.recurrence_freq && d.recurrence_freq !== "NONE") {
          const freqLabels = {
            DAILY: "Diaria",
            WEEKLY: "Semanal",
            WEEKDAYS: "Lunes a viernes",
            MONTHLY: "Mensual",
          } as const;
          detailRows.push({
            label: "Repetición",
            value: `${freqLabels[d.recurrence_freq]}${d.recurrence_count ? ` (${d.recurrence_count} veces)` : ""}`,
          });
        }
        if (d?.location) detailRows.push({ label: "Lugar / Link", value: d.location });
        if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
      } else {
        const badgeBySub = {
          RESCHEDULE: "Reprogramar Evento",
          UPDATE: "Editar Evento",
          CANCEL: "Cancelar Evento",
          COMPLETE: "Completar Evento",
        } as const;
        badgeLabel = badgeBySub[sub];

        const resolved = resolveCalendarEventReference(d?.event_ref || d?.title, events);
        resolvedCalendarEvent = resolved.event;

        if (!resolvedCalendarEvent) {
          missingFields.add("event_ref");
          if (resolved.ambiguous.length > 0) {
            ambiguousCandidates = resolved.ambiguous.map((e) => `${e.title} (${formatShortDateTimeEs(e.startsAt)})`);
            fallbackQuestion = `Encontré varios eventos (${ambiguousCandidates.join(", ")}). ¿Cuál deseas modificar?`;
          } else {
            fallbackQuestion =
              fallbackQuestion || "No encontré ese evento en tu agenda próxima. ¿A cuál te refieres?";
          }
        } else {
          missingFields.delete("event_ref");
          detailRows.push({ label: "Evento", value: resolvedCalendarEvent.title });
          detailRows.push({
            label: "Horario actual",
            value: resolvedCalendarEvent.allDay
              ? `${resolvedCalendarEvent.startsAt.slice(0, 10)} · Todo el día`
              : formatShortDateTimeEs(resolvedCalendarEvent.startsAt),
          });
        }

        if (sub === "RESCHEDULE") {
          const newStartValid = Boolean(d?.starts_at_iso && !Number.isNaN(Date.parse(d.starts_at_iso)));
          if (!newStartValid) {
            missingFields.add("starts_at_iso");
            fallbackQuestion = fallbackQuestion || "¿Para qué nueva fecha y hora deseas mover este evento?";
          } else {
            missingFields.delete("starts_at_iso");
            detailRows.push({ label: "Nuevo horario", value: formatShortDateTimeEs(d!.starts_at_iso!) });
            if (resolvedCalendarEvent) {
              const prevDurMs = Math.max(
                15 * 60_000,
                Date.parse(resolvedCalendarEvent.endsAt) - Date.parse(resolvedCalendarEvent.startsAt)
              );
              const startMs = Date.parse(d!.starts_at_iso!);
              const endIso = d?.ends_at_iso && !Number.isNaN(Date.parse(d.ends_at_iso))
                ? new Date(d.ends_at_iso).toISOString()
                : new Date(startMs + (d?.duration_minutes ? d.duration_minutes * 60_000 : prevDurMs)).toISOString();
              const conflicts = detectEventConflicts({
                startsAtIso: new Date(startMs).toISOString(),
                endsAtIso: endIso,
                allDay: Boolean(d?.all_day ?? resolvedCalendarEvent.allDay),
                events,
                excludeEventId: resolvedCalendarEvent.id,
              });
              if (conflicts.length > 0) {
                const names = conflicts.slice(0, 2).map((c) => `"${c.title}"`).join(" y ");
                warnings.push(`El nuevo horario choca con ${names}.`);
              }
            }
          }
        }

        if (sub === "UPDATE") {
          if (d?.title) detailRows.push({ label: "Nuevo título", value: d.title });
          if (d?.category) detailRows.push({ label: "Categoría", value: CALENDAR_CATEGORY_META[d.category].label });
          if (d?.location) detailRows.push({ label: "Lugar / Link", value: d.location });
          if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
          if (d?.reminder_minutes_before !== null && d?.reminder_minutes_before !== undefined) {
            detailRows.push({ label: "Recordatorio", value: formatReminderLabel(d.reminder_minutes_before) });
          }
        }

        title = resolvedCalendarEvent
          ? `${badgeLabel} · ${resolvedCalendarEvent.title}`
          : badgeLabel;
        subtitle = resolvedCalendarEvent
          ? CALENDAR_CATEGORY_META[resolvedCalendarEvent.category].label
          : op.date;
      }
      break;
    }

    case "WORD_CAPTURE": {
      manualHref = "/palabra";
      const d = op.word_capture_data;
      const sub = d?.sub_action ?? "CREATE_SERMON_IDEA";
      if (sub === "LOG_SCRIPTURE") {
        badgeLabel = "Lectura Bíblica";
        const ref = d?.passage_ref || (d?.book_key ? `${d.book_key} ${d.chapter ?? ""}`.trim() : null);
        title = ref ? `Palabra · ${ref}` : "Marcar lectura de la Palabra";
        subtitle = op.date;
        if (ref) detailRows.push({ label: "Pasaje", value: ref });
        if (d?.content) detailRows.push({ label: "Frase clave", value: d.content });
      } else {
        badgeLabel = "Idea de Prédica";
        const ideaTitle = d?.title?.trim() || null;
        if (!ideaTitle) {
          missingFields.add("title");
          fallbackQuestion = fallbackQuestion || "¿Qué título le pongo a esta idea de prédica?";
        } else {
          missingFields.delete("title");
          detailRows.push({ label: "Título", value: ideaTitle });
        }
        const ref = d?.passage_ref || (d?.book_key ? `${d.book_key} ${d.chapter ?? 1}` : null);
        if (ref) detailRows.push({ label: "Pasaje", value: ref });
        if (d?.content) detailRows.push({ label: "Desarrollo", value: d.content });
        title = ideaTitle ? `Idea · ${ideaTitle}` : "Guardar idea de prédica";
        subtitle = ref || "En /palabra → Ideas";
      }
      break;
    }

    case "RESPONSIBILITY_ITEM": {
      manualHref = "/diario?tab=hacer";
      const d = op.responsibility_data;
      const sub = d?.sub_action ?? "CREATE";
      const pool = (catalogs.responsibilities ?? []).filter((r) => r.status !== "archived");

      const findResponsibility = (rawRef: string | null | undefined) => {
        const ref = normalizeVoiceText(rawRef ?? "");
        const candidates = sub === "COMPLETE" ? pool.filter((r) => r.status === "pending") : pool;
        if (!ref) {
          return candidates.length === 1
            ? { match: candidates[0]!, ambiguous: [] as HydratedResponsibilityItem[] }
            : { match: null, ambiguous: candidates.slice(0, 5) };
        }
        const byId = candidates.find(
          (r) =>
            r.id.toLowerCase() === ref ||
            r.id.toLowerCase().startsWith(ref)
        );
        if (byId) return { match: byId, ambiguous: [] as HydratedResponsibilityItem[] };

        const byTitle = candidates.filter((r) => {
          const normTitle = normalizeVoiceText(r.title);
          return normTitle.includes(ref) || ref.includes(normTitle);
        });
        if (byTitle.length === 1) return { match: byTitle[0]!, ambiguous: [] as HydratedResponsibilityItem[] };
        if (byTitle.length > 1) return { match: null, ambiguous: byTitle.slice(0, 5) };

        const refTokens = ref.split(" ").filter((t) => t.length >= 3);
        if (refTokens.length > 0) {
          const tokenMatches = candidates.filter((r) => {
            const normTitle = normalizeVoiceText(r.title);
            return refTokens.every((tok) => normTitle.includes(tok));
          });
          if (tokenMatches.length === 1) {
            return { match: tokenMatches[0]!, ambiguous: [] as HydratedResponsibilityItem[] };
          }
          if (tokenMatches.length > 1) {
            return { match: null, ambiguous: tokenMatches.slice(0, 5) };
          }
        }
        return { match: null, ambiguous: [] as HydratedResponsibilityItem[] };
      };

      if (sub === "CREATE") {
        badgeLabel = "Por hacer";
        const respTitle = d?.title?.trim() || null;
        if (!respTitle) {
          missingFields.add("title");
          fallbackQuestion =
            fallbackQuestion || "¿Qué responsabilidad quieres agregar a tu lista de Por hacer?";
        } else {
          missingFields.delete("title");
        }
        const horizon = d?.horizon ?? (d?.due_date ? "today" : "season");
        const hMeta = RESPONSIBILITY_HORIZON_META[horizon];
        const catMeta = CALENDAR_CATEGORY_META[d?.category ?? "personal"];
        title = respTitle ? `Por hacer · ${respTitle}` : "Nueva responsabilidad";
        subtitle = d?.due_date ? `${hMeta.label} · ${d.due_date}` : hMeta.label;
        if (respTitle) detailRows.push({ label: "Responsabilidad", value: respTitle });
        detailRows.push({ label: "Horizonte", value: hMeta.label });
        if (d?.due_date) detailRows.push({ label: "Fecha", value: d.due_date });
        detailRows.push({ label: "Área", value: catMeta.label });
        if (d?.notes) detailRows.push({ label: "Notas", value: d.notes });
      } else {
        const res = findResponsibility(d?.responsibility_ref || d?.title);
        resolvedResponsibility = res.match;
        if (!resolvedResponsibility) {
          missingFields.add("responsibility_ref");
          if (res.ambiguous.length > 0) {
            ambiguousCandidates = res.ambiguous.map((r) => r.title);
            fallbackQuestion =
              fallbackQuestion ||
              `Encontré varias responsabilidades parecidas: ${res.ambiguous
                .slice(0, 3)
                .map((r) => `“${r.title}”`)
                .join(", ")}. ¿A cuál te refieres?`;
          } else {
            fallbackQuestion =
              fallbackQuestion ||
              "No encontré esa responsabilidad en tu lista activa. ¿Cuál título exacto deseas actualizar?";
          }
        } else {
          missingFields.delete("responsibility_ref");
        }

        if (sub === "COMPLETE") {
          badgeLabel = "Completar";
          title = resolvedResponsibility
            ? `Completar · ${resolvedResponsibility.title}`
            : "Completar responsabilidad";
          subtitle = "Marcar como hecha";
          if (resolvedResponsibility) {
            detailRows.push({ label: "Responsabilidad", value: resolvedResponsibility.title });
          }
        } else if (sub === "DELETE") {
          badgeLabel = "Eliminar";
          title = resolvedResponsibility
            ? `Eliminar · ${resolvedResponsibility.title}`
            : "Eliminar responsabilidad";
          subtitle = "Quitar de Por hacer";
          if (resolvedResponsibility) {
            detailRows.push({ label: "Responsabilidad", value: resolvedResponsibility.title });
          }
        } else {
          badgeLabel = "Actualizar";
          title = resolvedResponsibility
            ? `Actualizar · ${resolvedResponsibility.title}`
            : "Actualizar responsabilidad";
          subtitle = d?.due_date
            ? `Nueva fecha: ${d.due_date}`
            : d?.horizon
              ? RESPONSIBILITY_HORIZON_META[d.horizon].label
              : "Ajustar detalles";
          if (resolvedResponsibility) {
            detailRows.push({ label: "Actual", value: resolvedResponsibility.title });
          }
          if (d?.title && d.title !== resolvedResponsibility?.title) {
            detailRows.push({ label: "Nuevo título", value: d.title });
          }
          if (d?.horizon) {
            detailRows.push({
              label: "Horizonte",
              value: RESPONSIBILITY_HORIZON_META[d.horizon].label,
            });
          }
          if (d?.due_date) detailRows.push({ label: "Fecha", value: d.due_date });
        }
      }
      break;
    }

    case "TRUTH_LOG": {
      manualHref = "/verdades";
      const d = op.truth_log_data;
      const sub = d?.sub_action ?? "LOG_SESSION";
      if (sub === "ADD_TRUTH") {
        badgeLabel = "Nueva Verdad";
        if (!d?.truth_text?.trim()) {
          missingFields.add("truth_text");
          fallbackQuestion = fallbackQuestion || "¿Cuál es la afirmación o verdad que deseas agregar?";
        } else {
          missingFields.delete("truth_text");
          detailRows.push({ label: "Verdad", value: d.truth_text });
          detailRows.push({ label: "Bloque", value: d.block ?? "A" });
        }
        title = "Agregar nueva verdad";
        subtitle = `Bloque ${d?.block ?? "A"}`;
      } else {
        badgeLabel = "Sesión de Verdades";
        const slot = d?.slot ?? "morning";
        const slotLabels = { morning: "Mañana", mid: "Mediodía", night: "Noche" } as const;
        title = `Verdades · ${slotLabels[slot]}`;
        subtitle = op.date;
        detailRows.push({ label: "Momento", value: slotLabels[slot] });
      }
      break;
    }

    case "PARTNER_ACTION": {
      manualHref = "/rutina?tab=acompanamiento";
      const d = op.partner_action_data;
      const sub = d?.sub_action ?? "SEND_CHEER";
      const partners = catalogs.partners ?? [];
      const ref = normalizeVoiceText(d?.partner_ref ?? "");
      if (partners.length === 1 && !ref) {
        resolvedPartner = partners[0]!;
      } else if (ref) {
        const match = partners.find(
          (p) =>
            p.partnershipId.toLowerCase().startsWith(ref) ||
            normalizeVoiceText(p.partnerName).includes(ref)
        );
        resolvedPartner = match ?? (partners.length === 1 ? partners[0]! : null);
      }

      if (!resolvedPartner) {
        missingFields.add("partner_ref");
        if (partners.length > 1) {
          ambiguousCandidates = partners.map((p) => p.partnerName);
          fallbackQuestion = `¿A cuál acompañante le envío esto: ${ambiguousCandidates.join(", ")}?`;
        } else {
          fallbackQuestion =
            fallbackQuestion || "No tienes un acompañante activo vinculado todavía.";
        }
      } else {
        missingFields.delete("partner_ref");
        detailRows.push({ label: "Acompañante", value: resolvedPartner.partnerName });
      }

      const subLabels = {
        SEND_CHEER: "Enviar Ánimo",
        SEND_NUDGE: "Enviar Recordatorio",
        VERIFY_PILLAR: "Dar OK ✓",
      } as const;
      badgeLabel = subLabels[sub];
      title = resolvedPartner
        ? `${subLabels[sub]} · ${resolvedPartner.partnerName}`
        : subLabels[sub];
      subtitle = resolvedPartner
        ? `${resolvedPartner.partnerPillarsDoneToday}/5 pilares hoy`
        : "Acompañamiento";
      if (d?.body) detailRows.push({ label: "Mensaje", value: d.body });
      break;
    }

    case "PUSH_PREFS_UPDATE": {
      manualHref = "/ajustes#notificaciones";
      badgeLabel = "Horarios Push";
      const d = op.push_prefs_data;
      const hasChange = Boolean(
        d &&
          (d.morning_enabled !== null ||
            d.morning_time ||
            d.night_enabled !== null ||
            d.night_time ||
            d.partner_rescue_enabled !== null ||
            d.partner_rescue_time)
      );
      if (!hasChange) {
        missingFields.add("morning_time");
        fallbackQuestion =
          fallbackQuestion || "¿Qué horario de recordatorio deseas cambiar (matutino, nocturno o rescate)?";
      } else {
        if (d?.morning_time) detailRows.push({ label: "Matutino", value: d.morning_time });
        if (d?.morning_enabled !== null && d?.morning_enabled !== undefined) {
          detailRows.push({ label: "Aviso matutino", value: d.morning_enabled ? "Activo" : "Desactivado" });
        }
        if (d?.night_time) detailRows.push({ label: "Nocturno", value: d.night_time });
        if (d?.night_enabled !== null && d?.night_enabled !== undefined) {
          detailRows.push({ label: "Aviso nocturno", value: d.night_enabled ? "Activo" : "Desactivado" });
        }
        if (d?.partner_rescue_time) {
          detailRows.push({ label: "Aviso acompañante", value: d.partner_rescue_time });
        }
      }
      title = "Actualizar horarios de notificaciones";
      subtitle = catalogs.pushPrefs?.timezone || "Notificaciones push";
      break;
    }

    case "MEMORY_SAVE": {
      manualHref = "/ajustes#memoria";
      const d = op.memory_save_data;
      const sub = d?.sub_action ?? "SAVE";
      badgeLabel = sub === "DELETE" ? "Olvidar Dato" : "Memoria Colibrí";
      if (sub === "SAVE" && !d?.content?.trim()) {
        missingFields.add("content");
        fallbackQuestion = fallbackQuestion || "¿Qué dato deseas que recuerde?";
      } else if (sub === "DELETE" && !d?.fact_key && !d?.content) {
        missingFields.add("fact_key");
        fallbackQuestion = fallbackQuestion || "¿Qué dato de mi memoria deseas borrar?";
      } else {
        missingFields.delete("content");
        missingFields.delete("fact_key");
      }
      if (d?.content) detailRows.push({ label: "Dato", value: d.content });
      if (d?.category) detailRows.push({ label: "Categoría", value: d.category });
      title = sub === "DELETE" ? "Borrar de memoria" : "Guardar en memoria";
      subtitle = d?.fact_key || "Contexto personal";
      break;
    }

    case "FINANCE_TX": {
      manualHref = "/finanzas?tab=movimientos";
      const d = op.finance_tx_data;
      const fin = catalogs.finance;
      const accounts = fin?.accounts ?? [];
      const investments = fin?.investments ?? [];
      const recentTxs = fin?.recentTransactions ?? [];
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const sub = d?.sub_action ?? "CREATE";
      const txType = d?.tx_type ?? "expense";
      const cur = d?.currency || baseCur;

      if (sub === "UPDATE" || sub === "DELETE") {
        badgeLabel = sub === "DELETE" ? "Eliminar movimiento" : "Corregir movimiento";
        const match = resolveFinanceTxReference(d?.tx_ref, recentTxs);
        resolvedFinanceTx = match.tx;
        if (!resolvedFinanceTx) {
          missingFields.add("tx_ref");
          if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map(
              (t) => `${t.merchant || getFinanceCategoryLabel(t.categorySlug)} ${formatMoney(t.amount, t.currency)}`
            );
            fallbackQuestion = `¿Cuál movimiento deseas ${sub === "DELETE" ? "borrar" : "editar"}: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion = "No encontré el movimiento reciente que mencionas.";
          }
        } else {
          detailRows.push({
            label: "Movimiento",
            value: `${resolvedFinanceTx.merchant || getFinanceCategoryLabel(resolvedFinanceTx.categorySlug)} · ${formatMoney(resolvedFinanceTx.amount, resolvedFinanceTx.currency)}`,
          });
        }
        if (d?.amount) detailRows.push({ label: "Nuevo monto", value: formatMoney(d.amount, cur) });
        title =
          sub === "DELETE"
            ? `Eliminar ${resolvedFinanceTx?.merchant || "movimiento"}`
            : `Actualizar ${resolvedFinanceTx?.merchant || "movimiento"}`;
        subtitle = resolvedFinanceTx?.txDate ?? op.date;
        break;
      }

      badgeLabel = FINANCE_TX_TYPE_LABELS[txType] ?? "Movimiento";
      if (!d?.amount || d.amount <= 0) {
        missingFields.add("amount");
        fallbackQuestion = fallbackQuestion || "¿Cuál fue el monto exacto del movimiento?";
      }

      const liquidAccounts = accounts.filter((a) => isLiquidAccountType(a.accountType));
      const creditCardAccounts = accounts.filter(
        (a) => a.accountType === "credit_card" || a.accountType === "loan"
      );
      const needsExplicitAccount =
        txType === "expense" ||
        txType === "income" ||
        txType === "card_payment" ||
        txType === "debt_payment" ||
        txType === "transfer";
      const skipBalance = Boolean(
        d?.skip_account_balance ||
          (d?.account_ref && normalizeVoiceText(d.account_ref) === normalizeVoiceText(NO_ACCOUNT_CHIP_LABEL))
      );
      const suggestedAccounts =
        txType === "expense"
          ? [...liquidAccounts, ...creditCardAccounts]
          : liquidAccounts.length > 0
            ? liquidAccounts
            : accounts;
      const accountChipOptions = [
        ...suggestedAccounts.slice(0, 4).map((a) => formatAccountDisplayName(a)),
        NO_ACCOUNT_CHIP_LABEL,
      ];

      if (d?.account_ref && !skipBalance) {
        const normAccRef = normalizeVoiceText(d.account_ref);
        const strictLiquidForSource =
          txType === "income" || txType === "card_payment" || txType === "debt_payment";
        const refHintsLiquid =
          /\b(cuenta|ahorro|ahorros|monetaria|cheques|debito|efectivo|cash|billetera)\b/.test(
            normAccRef
          ) && !/\b(tarjeta|visa|mastercard|amex)\b/.test(normAccRef);
        const refHintsCard = /\b(tarjeta|visa|mastercard|amex|\d{4})\b/.test(normAccRef);

        const accRes = resolveFinanceAccountReference(d.account_ref, accounts, {
          strictLiquid: strictLiquidForSource || refHintsLiquid,
          preferLiquid: !refHintsCard && txType !== "expense",
          preferCreditCards: refHintsCard,
        });
        if (accRes.account) {
          resolvedFinanceAccount = accRes.account;
        } else if (accRes.ambiguous.length > 1) {
          missingFields.add("account_ref");
          ambiguousCandidates = accRes.ambiguous.map((a) => formatAccountDisplayName(a));
          fallbackQuestion = `¿Con cuál cuenta o tarjeta fue: ${ambiguousCandidates.join(", ")}?`;
        } else {
          missingFields.add("account_ref");
          warnings.push(
            `La cuenta "${d.account_ref}" no existe en tus cuentas registradas.`
          );
          ambiguousCandidates = accountChipOptions;
          fallbackQuestion = `No encontré la cuenta "${d.account_ref}". ¿La registro primero o eliges una cuenta existente?`;
        }
      } else if (needsExplicitAccount && !skipBalance) {
        missingFields.add("account_ref");
        ambiguousCandidates = accountChipOptions;
        if (accounts.length === 0) {
          fallbackQuestion =
            "No tienes cuentas ni efectivo registrados todavía. ¿Quieres registrar primero tu cuenta o guardarlo sin mover saldo?";
        } else if (txType === "expense") {
          fallbackQuestion =
            "¿De dónde salió este dinero (Efectivo, cuenta bancaria o tarjeta)?";
        } else if (txType === "income") {
          fallbackQuestion = "¿A qué cuenta ingresó este dinero?";
        } else {
          fallbackQuestion = "¿De qué cuenta salió el pago?";
        }
      }

      if (d?.counterparty_account_ref) {
        const cpRes = resolveFinanceAccountReference(d.counterparty_account_ref, accounts, {
          preferCreditCards: txType === "card_payment",
        });
        if (cpRes.account) {
          resolvedFinanceCounterpartyAccount = cpRes.account;
        } else if (cpRes.ambiguous.length > 1) {
          missingFields.add("counterparty_account_ref");
          ambiguousCandidates = cpRes.ambiguous.map((a) => formatAccountDisplayName(a));
          fallbackQuestion = `¿A qué tarjeta o cuenta destino aplica: ${ambiguousCandidates.join(", ")}?`;
        } else {
          missingFields.add("counterparty_account_ref");
          warnings.push(
            `No encontré la ${txType === "card_payment" ? "tarjeta" : "cuenta"} destino "${d.counterparty_account_ref}".`
          );
          const cpPool = txType === "card_payment" ? creditCardAccounts : accounts;
          if (cpPool.length > 0 && ambiguousCandidates.length === 0) {
            ambiguousCandidates = cpPool.slice(0, 4).map((a) => formatAccountDisplayName(a));
          }
          fallbackQuestion = `No encontré la ${txType === "card_payment" ? "tarjeta" : "cuenta"} "${d.counterparty_account_ref}". ¿Cuál es el destino real?`;
        }
      } else if (txType === "card_payment") {
        missingFields.add("counterparty_account_ref");
        if (creditCardAccounts.length > 0 && ambiguousCandidates.length === 0) {
          ambiguousCandidates = creditCardAccounts
            .slice(0, 4)
            .map((a) => formatAccountDisplayName(a));
        }
        fallbackQuestion = fallbackQuestion || "¿A qué tarjeta aplicó este pago?";
      }

      if (d?.investment_ref && investments.length > 0) {
        const invRes = resolveFinanceInvestmentReference(d.investment_ref, investments);
        if (invRes.investment) resolvedFinanceInvestment = invRes.investment;
      }

      const effectiveCur =
        d?.currency ||
        resolvedFinanceCounterpartyAccount?.currency ||
        resolvedFinanceAccount?.currency ||
        baseCur;
      const catLabel = getFinanceCategoryLabel(d?.category_slug ?? "otros_gastos");

      // Duplicate entry guardrail: warn if identical movement was logged in the last 5 minutes
      if (d?.amount && recentTxs.length > 0) {
        const nowMs = Date.now();
        const dup = recentTxs.find((t) => {
          const ageMs = nowMs - Date.parse(t.createdAt);
          return (
            Number.isFinite(ageMs) &&
            ageMs >= 0 &&
            ageMs <= 5 * 60_000 &&
            t.txType === txType &&
            Math.abs(t.amount - d.amount!) < 0.01 &&
            t.txDate === (op.date || today) &&
            (t.accountId ?? null) === (resolvedFinanceAccount?.id ?? null)
          );
        });
        if (dup) {
          warnings.push(
            `Posible duplicado: ya registraste ${formatMoney(dup.amount, dup.currency)} hace menos de 5 min. Confirma solo si es otro movimiento.`
          );
        }
      }

      const labelText = d?.merchant || d?.description || catLabel;
      title = d?.amount
        ? `${FINANCE_TX_TYPE_LABELS[txType]} · ${formatMoney(d.amount, effectiveCur)}`
        : `${FINANCE_TX_TYPE_LABELS[txType]} · ${labelText}`;
      subtitle = `${op.date || today} · ${catLabel}`;

      if (d?.amount) detailRows.push({ label: "Monto", value: formatMoney(d.amount, effectiveCur) });
      detailRows.push({ label: "Categoría", value: catLabel });
      if (d?.merchant) detailRows.push({ label: "Concepto", value: d.merchant });
      if (resolvedFinanceAccount) {
        detailRows.push({
          label: txType === "transfer" || txType === "card_payment" ? "Origen" : "Cuenta / Tarjeta",
          value: formatAccountDisplayName(resolvedFinanceAccount),
        });
      } else if (skipBalance) {
        detailRows.push({
          label: "Cuenta",
          value: "Sin mover cuentas (paso directo)",
        });
      }
      if (resolvedFinanceCounterpartyAccount) {
        detailRows.push({
          label: txType === "card_payment" ? "Tarjeta pagada" : "Destino",
          value: formatAccountDisplayName(resolvedFinanceCounterpartyAccount),
        });
      }
      if (resolvedFinanceInvestment) {
        detailRows.push({ label: "Inversión", value: resolvedFinanceInvestment.name });
      }
      break;
    }

    case "FINANCE_ACCOUNT": {
      manualHref = "/finanzas?tab=tarjetas";
      const d = op.finance_account_data;
      const fin = catalogs.finance;
      const accounts = fin?.accounts ?? [];
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const sub = d?.sub_action ?? "CREATE";

      if (sub === "RECONCILE_BALANCE") {
        manualHref = "/finanzas";
        const liquidFirst = [
          ...accounts.filter((a) => isLiquidAccountType(a.accountType)),
          ...accounts.filter((a) => !isLiquidAccountType(a.accountType)),
        ];
        const refInput = d?.account_ref || d?.last4 || d?.name;
        const match = resolveFinanceAccountReference(refInput, accounts, {
          preferLiquid: true,
        });
        resolvedFinanceAccount = match.account;
        if (!resolvedFinanceAccount) {
          missingFields.add("account_ref");
          if (refInput) {
            warnings.push(`La cuenta "${refInput}" no existe en tus cuentas registradas.`);
          }
          ambiguousCandidates =
            match.ambiguous.length > 0
              ? match.ambiguous.map((a) => formatAccountDisplayName(a))
              : liquidFirst.slice(0, 4).map((a) => formatAccountDisplayName(a));
          fallbackQuestion = refInput
            ? `No encontré la cuenta "${refInput}". ¿Cuál cuenta deseas ajustar o la registro primero?`
            : "¿De cuál cuenta quieres ajustar el saldo?";
        }
        if (d?.current_balance === null || d?.current_balance === undefined) {
          missingFields.add("current_balance");
          fallbackQuestion =
            fallbackQuestion || "¿Cuál es el saldo real que tienes contado en esa cuenta?";
        }

        const cur = d?.currency || resolvedFinanceAccount?.currency || baseCur;
        badgeLabel = "Ajuste de saldo";
        title = resolvedFinanceAccount
          ? `Ajuste de saldo · ${formatAccountDisplayName(resolvedFinanceAccount)}`
          : "Ajuste de saldo";
        subtitle = "Requiere tu confirmación para actualizar el saldo real";

        if (resolvedFinanceAccount) {
          detailRows.push({
            label: "Saldo registrado",
            value: formatMoney(resolvedFinanceAccount.currentBalance, cur),
          });
        }
        if (d?.current_balance !== null && d?.current_balance !== undefined) {
          detailRows.push({
            label: "Saldo real contado",
            value: formatMoney(d.current_balance, cur),
          });
          if (resolvedFinanceAccount) {
            const delta =
              Math.round((d.current_balance - resolvedFinanceAccount.currentBalance) * 100) /
              100;
            const deltaLabel =
              Math.abs(delta) < 0.01
                ? `${formatMoney(0, cur)} (cuadrado)`
                : `${formatMoney(delta, cur, { signed: true })} (${delta < 0 ? "faltante" : "sobrante"})`;
            detailRows.push({
              label: "Diferencia de saldo",
              value: deltaLabel,
            });
          }
        }
        if (d?.notes) {
          detailRows.push({ label: "Nota", value: d.notes });
        }
        break;
      }

      if (sub === "UPDATE" || sub === "SET_BALANCE" || sub === "MARK_CARD_PAID") {
        const refInput = d?.account_ref || d?.last4 || d?.name;
        const preferLiquidUpdate =
          sub !== "MARK_CARD_PAID" &&
          Boolean(d?.account_type && isLiquidAccountType(d.account_type));
        const match = resolveFinanceAccountReference(refInput, accounts, {
          preferCreditCards: sub === "MARK_CARD_PAID",
          preferLiquid: preferLiquidUpdate,
        });
        resolvedFinanceAccount = match.account;
        const liquidPool = accounts.filter((a) => isLiquidAccountType(a.accountType));
        const creditCardPool = accounts.filter((a) => a.accountType === "credit_card");
        if (
          preferLiquidUpdate ||
          (resolvedFinanceAccount && isLiquidAccountType(resolvedFinanceAccount.accountType))
        ) {
          manualHref = "/finanzas";
        }
        if (!resolvedFinanceAccount) {
          missingFields.add("account_ref");
          const orderedAccounts =
            sub === "MARK_CARD_PAID"
              ? [...creditCardPool, ...liquidPool]
              : preferLiquidUpdate || sub === "SET_BALANCE"
                ? [...liquidPool, ...creditCardPool]
                : accounts;
          if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map((a) => formatAccountDisplayName(a));
            fallbackQuestion = `¿A cuál ${preferLiquidUpdate ? "cuenta" : "tarjeta o cuenta"} te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            ambiguousCandidates = orderedAccounts
              .slice(0, 4)
              .map((a) => formatAccountDisplayName(a));
            if (refInput) {
              warnings.push(`No encontré "${refInput}" en tus cuentas registradas.`);
              fallbackQuestion = `No encontré "${refInput}". ¿Cuál ${preferLiquidUpdate ? "cuenta bancaria" : "tarjeta o cuenta"} deseas actualizar?`;
            } else {
              fallbackQuestion = preferLiquidUpdate
                ? "¿Cuál cuenta bancaria deseas actualizar?"
                : "¿Qué tarjeta o cuenta deseas actualizar?";
            }
          }
        }
        if (
          sub === "SET_BALANCE" &&
          (d?.current_balance === null || d?.current_balance === undefined)
        ) {
          missingFields.add("current_balance");
          fallbackQuestion =
            fallbackQuestion || "¿Cuál es el nuevo saldo exacto?";
        }
        const skipFromAcc = Boolean(
          d?.from_account_ref &&
            normalizeVoiceText(d.from_account_ref) ===
              normalizeVoiceText(NO_ACCOUNT_CHIP_LABEL)
        );
        if (sub === "MARK_CARD_PAID") {
          if (d?.from_account_ref && !skipFromAcc) {
            const fromRes = resolveFinanceAccountReference(d.from_account_ref, accounts, {
              strictLiquid: true,
            });
            if (fromRes.account) {
              resolvedFinanceCounterpartyAccount = fromRes.account;
            } else if (fromRes.ambiguous.length > 1) {
              missingFields.add("from_account_ref");
              ambiguousCandidates = fromRes.ambiguous.map((a) =>
                formatAccountDisplayName(a)
              );
              fallbackQuestion = `¿De cuál cuenta salió el pago: ${ambiguousCandidates.join(", ")}?`;
            } else {
              missingFields.add("from_account_ref");
              warnings.push(
                `La cuenta "${d.from_account_ref}" no existe en tus cuentas registradas.`
              );
              ambiguousCandidates = [
                ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
                NO_ACCOUNT_CHIP_LABEL,
              ];
              fallbackQuestion = `No encontré la cuenta "${d.from_account_ref}". ¿La registro primero o eliges de qué cuenta descontar el pago?`;
            }
          } else if (!skipFromAcc) {
            missingFields.add("from_account_ref");
            ambiguousCandidates = [
              ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
              NO_ACCOUNT_CHIP_LABEL,
            ];
            fallbackQuestion =
              fallbackQuestion || "¿De qué cuenta salió este pago de tarjeta?";
          }
        } else if (d?.from_account_ref && !skipFromAcc) {
          const fromRes = resolveFinanceAccountReference(d.from_account_ref, accounts, {
            strictLiquid: true,
          });
          if (fromRes.account) resolvedFinanceCounterpartyAccount = fromRes.account;
        }

        const tierLabel =
          d?.payment_tier === "minimum"
            ? "Pago Mínimo Tarjeta"
            : d?.payment_tier === "custom"
              ? "Abono a Tarjeta"
              : "Marcar Tarjeta Pagada";
        badgeLabel =
          sub === "MARK_CARD_PAID"
            ? tierLabel
            : sub === "SET_BALANCE"
              ? "Actualizar Saldo"
              : "Actualizar Cuenta";
        const cur = d?.currency || resolvedFinanceAccount?.currency || baseCur;
        title = resolvedFinanceAccount
          ? `${badgeLabel} · ${formatAccountDisplayName(resolvedFinanceAccount)}`
          : badgeLabel;
        subtitle = resolvedFinanceAccount
          ? FINANCE_ACCOUNT_TYPE_LABELS[resolvedFinanceAccount.accountType]
          : "Cuentas y tarjetas";

        if (
          (sub === "UPDATE" || sub === "SET_BALANCE") &&
          resolvedFinanceAccount?.accountType === "credit_card"
        ) {
          const prevPrimary = Number(resolvedFinanceAccount.currentBalance) || 0;
          const prevSecCur = resolvedFinanceAccount.secondaryCurrency ?? null;
          const prevSecBal = prevSecCur
            ? Number(resolvedFinanceAccount.secondaryBalance) || 0
            : 0;

          detailRows.push({
            label: "Saldo anterior",
            value:
              prevSecCur && prevSecBal > 0
                ? `${formatMoney(prevPrimary, resolvedFinanceAccount.currency)} + ${formatMoney(prevSecBal, prevSecCur)}`
                : formatMoney(prevPrimary, resolvedFinanceAccount.currency),
          });

          // Dual-currency guard: block silent USD/secondary erasure (e.g. bank summary table showing $0.00 post cut-off)
          if (prevSecCur && prevSecBal > 0 && d?.secondary_balance === 0) {
            warnings.push(
              `Protección ${prevSecCur}: esta actualización bajaría tu deuda en ${prevSecCur} de ${formatMoney(prevSecBal, prevSecCur)} a ${formatMoney(0, prevSecCur)}. Varios bancos muestran $0.00 en la tabla resumen tras el corte; verifica tu pantalla de pago o conserva el saldo anterior.`
            );
          }

          // Primary balance drop-to-zero guard on UPDATE/SET_BALANCE (prefer MARK_CARD_PAID when actually paid)
          if (prevPrimary > 0 && d?.current_balance === 0) {
            warnings.push(
              `Esta actualización bajaría la deuda principal de ${formatMoney(prevPrimary, resolvedFinanceAccount.currency)} a ${formatMoney(0, cur)}. Verifica que realmente esté pagada antes de confirmar.`
            );
          }
        }

        if (sub === "MARK_CARD_PAID") {
          const breakdown = resolveCardPaymentBreakdown({
            data: d,
            card: resolvedFinanceAccount,
            sourceAccount: resolvedFinanceCounterpartyAccount,
            baseCurrency: baseCur,
            fxRates: fin?.fxRates,
          });
          cardPaymentBreakdown = breakdown;

          if (resolvedFinanceAccount && breakdown.primaryPaid <= 0 && breakdown.secondaryPaid <= 0) {
            missingFields.add("paid_amount");
            fallbackQuestion =
              fallbackQuestion ||
              `¿Cuál fue el monto que pagaste a ${formatAccountDisplayName(resolvedFinanceAccount)}?`;
          }

          const discrepancy = evaluateCardPaymentDiscrepancy({
            breakdown,
            card: resolvedFinanceAccount,
            sourceAccount: resolvedFinanceCounterpartyAccount,
          });
          cardPaymentDiscrepancy = discrepancy;
          if (discrepancy.warningText) {
            warnings.push(discrepancy.warningText);
          }

          const tierText =
            breakdown.tier === "minimum"
              ? "Pago mínimo"
              : breakdown.tier === "custom"
                ? "Abono parcial"
                : "Pago contado / total";
          detailRows.push({ label: "Modalidad", value: tierText });

          if (
            breakdown.tier === "minimum" &&
            (breakdown.registeredPrimaryMin > 0 || breakdown.registeredSecondaryMin > 0)
          ) {
            const regParts: string[] = [];
            if (breakdown.registeredPrimaryMin > 0) {
              regParts.push(
                formatMoney(breakdown.registeredPrimaryMin, breakdown.primaryCurrency)
              );
            }
            if (breakdown.secondaryCurrency && breakdown.registeredSecondaryMin > 0) {
              regParts.push(
                formatMoney(breakdown.registeredSecondaryMin, breakdown.secondaryCurrency)
              );
            }
            detailRows.push({ label: "Mínimo registrado", value: regParts.join(" + ") });
          }

          if (breakdown.primaryPaid > 0 || breakdown.secondaryPaid > 0) {
            const payParts: string[] = [];
            if (breakdown.primaryPaid > 0) {
              payParts.push(formatMoney(breakdown.primaryPaid, breakdown.primaryCurrency));
            }
            if (breakdown.secondaryCurrency && breakdown.secondaryPaid > 0) {
              payParts.push(
                formatMoney(breakdown.secondaryPaid, breakdown.secondaryCurrency)
              );
            }
            detailRows.push({ label: "Pago a aplicar", value: payParts.join(" + ") });
          }

          if (breakdown.needsCrossCurrencyFx && breakdown.secondaryCurrency) {
            const rateLabel = breakdown.hasExplicitFx ? "tasa banco" : "tasa configurada";
            detailRows.push({
              label: "Tipo de cambio",
              value: `1 ${breakdown.secondaryCurrency} = ${formatMoney(breakdown.effectiveFxRate, breakdown.sourceCurrency)} (${rateLabel} · ${formatMoney(breakdown.secondaryDebitInSource, breakdown.sourceCurrency)})`,
            });
          }

          if (resolvedFinanceCounterpartyAccount) {
            const srcName = formatAccountDisplayName(resolvedFinanceCounterpartyAccount);
            if (breakdown.totalDebitInSource > 0) {
              const nextSrcBal =
                Math.round(
                  (resolvedFinanceCounterpartyAccount.currentBalance -
                    breakdown.totalDebitInSource) *
                    100
                ) / 100;
              detailRows.push({
                label: "Descontar de",
                value: `${srcName} · -${formatMoney(breakdown.totalDebitInSource, breakdown.sourceCurrency)} (${formatMoney(resolvedFinanceCounterpartyAccount.currentBalance, resolvedFinanceCounterpartyAccount.currency)} → ${formatMoney(nextSrcBal, resolvedFinanceCounterpartyAccount.currency)})`,
              });
            } else {
              detailRows.push({ label: "Descontar de", value: srcName });
            }
          } else if (skipFromAcc) {
            detailRows.push({ label: "Origen", value: "Sin mover cuenta bancaria" });
          }

          if (
            resolvedFinanceAccount &&
            (breakdown.primaryPaid > 0 || breakdown.secondaryPaid > 0)
          ) {
            const nextPrimaryDebt = Math.max(
              0,
              Math.round((resolvedFinanceAccount.currentBalance - breakdown.primaryPaid) * 100) /
                100
            );
            const debtParts = [formatMoney(nextPrimaryDebt, breakdown.primaryCurrency)];
            if (breakdown.secondaryCurrency) {
              const nextSecDebt = Math.max(
                0,
                Math.round(
                  ((resolvedFinanceAccount.secondaryBalance ?? 0) - breakdown.secondaryPaid) *
                    100
                ) / 100
              );
              debtParts.push(formatMoney(nextSecDebt, breakdown.secondaryCurrency));
            }
            const primaryMinCovered =
              breakdown.registeredPrimaryMin <= 0 ||
              breakdown.primaryPaid + 0.01 >= breakdown.registeredPrimaryMin;
            const secondaryMinCovered =
              !breakdown.secondaryCurrency ||
              breakdown.registeredSecondaryMin <= 0 ||
              breakdown.secondaryPaid + 0.01 >= breakdown.registeredSecondaryMin;

            const statusSuffix =
              breakdown.tier === "full"
                ? " · Ciclo pagado"
                : breakdown.tier === "minimum"
                  ? discrepancy.missingPrimaryMinimum
                    ? ` · Mínimo parcial (falta ${formatMoney(breakdown.registeredPrimaryMin, breakdown.primaryCurrency)})`
                    : discrepancy.missingSecondaryMinimum && breakdown.secondaryCurrency
                      ? ` · Mínimo parcial (falta ${formatMoney(breakdown.registeredSecondaryMin, breakdown.secondaryCurrency)})`
                      : primaryMinCovered && secondaryMinCovered
                        ? " · Mínimo cubierto"
                        : " · Mínimo parcial"
                  : "";
            detailRows.push({
              label: "Deuda tras el pago",
              value: `${debtParts.join(" + ")}${statusSuffix}`,
            });
          }
          break;
        }

        if (d?.current_balance !== null && d?.current_balance !== undefined) {
          detailRows.push({
            label: "Nuevo saldo/deuda",
            value:
              d.secondary_currency && d.secondary_balance !== null && d.secondary_balance !== undefined
                ? `${formatMoney(d.current_balance, cur)} + ${formatMoney(d.secondary_balance, d.secondary_currency)}`
                : formatMoney(d.current_balance, cur),
          });
        }
        if (d?.statement_balance !== null && d?.statement_balance !== undefined) {
          detailRows.push({
            label: "Pago Contado",
            value:
              d.secondary_currency &&
              d.secondary_statement_balance !== null &&
              d.secondary_statement_balance !== undefined
                ? `${formatMoney(d.statement_balance, cur)} + ${formatMoney(d.secondary_statement_balance, d.secondary_currency)}`
                : formatMoney(d.statement_balance, cur),
          });
        }
        if (d?.minimum_payment !== null && d?.minimum_payment !== undefined) {
          detailRows.push({
            label: "Pago Mínimo",
            value:
              d.secondary_currency &&
              d.secondary_minimum_payment !== null &&
              d.secondary_minimum_payment !== undefined
                ? `${formatMoney(d.minimum_payment, cur)} + ${formatMoney(d.secondary_minimum_payment, d.secondary_currency)}`
                : formatMoney(d.minimum_payment, cur),
          });
        }
        if (d?.paid_amount) {
          detailRows.push({ label: "Monto pagado", value: formatMoney(d.paid_amount, cur) });
        }
        if (d?.secondary_paid_amount && resolvedFinanceAccount?.secondaryCurrency) {
          detailRows.push({
            label: `Monto (${resolvedFinanceAccount.secondaryCurrency})`,
            value: formatMoney(
              d.secondary_paid_amount,
              resolvedFinanceAccount.secondaryCurrency
            ),
          });
        }
        if (resolvedFinanceCounterpartyAccount) {
          detailRows.push({
            label: "Descontar de",
            value: formatAccountDisplayName(resolvedFinanceCounterpartyAccount),
          });
        }
        if (d?.cut_off_day) detailRows.push({ label: "Día de corte", value: `Día ${d.cut_off_day}` });
        if (d?.payment_due_day) detailRows.push({ label: "Día de pago", value: `Día ${d.payment_due_day}` });
        if (d?.credit_limit !== null && d?.credit_limit !== undefined) {
          detailRows.push({ label: "Límite", value: formatMoney(d.credit_limit, cur) });
        }
        if (
          (d?.available_credit !== null && d?.available_credit !== undefined) ||
          (d?.secondary_currency &&
            d.secondary_available_credit !== null &&
            d.secondary_available_credit !== undefined)
        ) {
          const isOver =
            (d?.available_credit !== null &&
              d?.available_credit !== undefined &&
              d.available_credit <= 0) ||
            (d?.secondary_available_credit !== null &&
              d?.secondary_available_credit !== undefined &&
              d.secondary_available_credit <= 0);
          const availParts: string[] = [];
          if (d?.available_credit !== null && d?.available_credit !== undefined) {
            availParts.push(formatMoney(d.available_credit, cur));
          }
          if (
            d?.secondary_currency &&
            d.secondary_available_credit !== null &&
            d.secondary_available_credit !== undefined
          ) {
            availParts.push(formatMoney(d.secondary_available_credit, d.secondary_currency));
          }
          detailRows.push({
            label: isOver ? "Disponible (sobregirada)" : "Disponible",
            value: availParts.join(" · "),
          });
        }
        break;
      }

      // CREATE account / credit card (never default bank accounts to credit_card!)
      const nameProbe = normalizeVoiceText(`${d?.name ?? ""} ${d?.institution ?? ""}`);
      const hasCardFields = Boolean(
        d?.last4 ||
          d?.cut_off_day ||
          d?.payment_due_day ||
          d?.credit_limit ||
          d?.statement_balance ||
          d?.minimum_payment ||
          /\b(tarjeta|visa|mastercard|amex|credito)\b/.test(nameProbe)
      );
      const accType =
        d?.account_type ??
        (hasCardFields
          ? "credit_card"
          : /\b(ahorro|ahorros)\b/.test(nameProbe)
            ? "savings"
            : /\b(efectivo|cash|billetera)\b/.test(nameProbe)
              ? "cash"
              : "checking");
      const isCardAccount = accType === "credit_card" || accType === "loan";
      if (!isCardAccount) {
        manualHref = "/finanzas";
      }

      let existingCard =
        accType === "credit_card" && d?.last4
          ? accounts.find(
              (a) => a.accountType === "credit_card" && a.last4 === d.last4
            ) ?? null
          : null;
      if (!existingCard && accType === "credit_card" && (d?.name || d?.institution)) {
        const creditCards = accounts.filter((a) => a.accountType === "credit_card");
        const byName = resolveFinanceAccountReference(
          d?.name || d?.institution,
          creditCards,
          { preferCreditCards: true }
        );
        const incomingInst = normalizeVoiceText(d?.institution ?? "");
        const matchedInst = normalizeVoiceText(byName.account?.institution ?? "");
        const institutionConflicts =
          incomingInst.length >= 2 &&
          matchedInst.length >= 2 &&
          !incomingInst.includes(matchedInst) &&
          !matchedInst.includes(incomingInst);
        if (
          byName.account &&
          !institutionConflicts &&
          (!d?.last4 || !byName.account.last4 || byName.account.last4 === d.last4)
        ) {
          existingCard = byName.account;
        }
      }
      if (existingCard) {
        resolvedFinanceAccount = existingCard;
      }
      const cur = d?.currency || baseCur;
      badgeLabel = existingCard
        ? "Actualizar Tarjeta"
        : accType === "credit_card"
          ? "Nueva Tarjeta"
          : "Nueva Cuenta";
      const derivedName =
        existingCard?.name ||
        d?.name?.trim() ||
        (d?.institution && d?.last4
          ? `${d.institution} ••••${d.last4}`
          : d?.last4
            ? `Tarjeta ••••${d.last4}`
            : null);

      if (!derivedName) {
        missingFields.add("name");
        fallbackQuestion =
          fallbackQuestion ||
          (isCardAccount
            ? "¿Qué nombre o banco tiene la tarjeta?"
            : "¿Qué nombre tiene la cuenta bancaria?");
      }

      if (accType === "credit_card" && !existingCard) {
        if (d?.current_balance === null || d?.current_balance === undefined) {
          missingFields.add("current_balance");
          fallbackQuestion =
            fallbackQuestion ||
            (!d?.last4
              ? "¿Cuánto debes hoy en esta tarjeta y cuáles son sus últimos 4 dígitos?"
              : "¿Cuánto debes hoy en esta tarjeta?");
        } else if (
          !d?.last4 &&
          op.missing_fields.includes("last4")
        ) {
          missingFields.add("last4");
          fallbackQuestion =
            fallbackQuestion ||
            "¿Cuáles son los últimos 4 dígitos de tu tarjeta? (Si prefieres, puedes escribir «sin dígitos»).";
        }
      } else if (!isCardAccount && (d?.current_balance === null || d?.current_balance === undefined)) {
        missingFields.add("current_balance");
        fallbackQuestion =
          fallbackQuestion ||
          "¿Con qué saldo inicial abrimos esta cuenta? (Escribe 0 si empieza vacía).";
      }

      title = derivedName
        ? formatAccountDisplayName({ name: derivedName, last4: isCardAccount ? (d?.last4 ?? "") : "" })
        : badgeLabel;
      subtitle = FINANCE_ACCOUNT_TYPE_LABELS[accType];

      if (d?.current_balance !== null && d?.current_balance !== undefined) {
        detailRows.push({
          label: isCardAccount ? "Deuda actual" : "Saldo inicial",
          value:
            isCardAccount &&
            d.secondary_currency &&
            d.secondary_balance !== null &&
            d.secondary_balance !== undefined
              ? `${formatMoney(d.current_balance, cur)} + ${formatMoney(d.secondary_balance, d.secondary_currency)}`
              : formatMoney(d.current_balance, cur),
        });
      } else if (!isCardAccount) {
        detailRows.push({
          label: "Saldo inicial",
          value: formatMoney(0, cur),
        });
      }
      if (isCardAccount && d?.statement_balance !== null && d?.statement_balance !== undefined) {
        detailRows.push({
          label: "Pago Contado",
          value:
            d.secondary_currency &&
            d.secondary_statement_balance !== null &&
            d.secondary_statement_balance !== undefined
              ? `${formatMoney(d.statement_balance, cur)} + ${formatMoney(d.secondary_statement_balance, d.secondary_currency)}`
              : formatMoney(d.statement_balance, cur),
        });
      }
      if (isCardAccount && d?.minimum_payment !== null && d?.minimum_payment !== undefined) {
        detailRows.push({
          label: "Pago Mínimo",
          value:
            d.secondary_currency &&
            d.secondary_minimum_payment !== null &&
            d.secondary_minimum_payment !== undefined
              ? `${formatMoney(d.minimum_payment, cur)} + ${formatMoney(d.secondary_minimum_payment, d.secondary_currency)}`
              : formatMoney(d.minimum_payment, cur),
        });
      }
      if (isCardAccount && d?.credit_limit !== null && d?.credit_limit !== undefined) {
        detailRows.push({ label: "Límite de crédito", value: formatMoney(d.credit_limit, cur) });
      }
      if (
        isCardAccount &&
        ((d?.available_credit !== null && d?.available_credit !== undefined) ||
          (d?.secondary_currency &&
            d.secondary_available_credit !== null &&
            d.secondary_available_credit !== undefined))
      ) {
        const isOver =
          (d?.available_credit !== null &&
            d?.available_credit !== undefined &&
            d.available_credit <= 0) ||
          (d?.secondary_available_credit !== null &&
            d?.secondary_available_credit !== undefined &&
            d.secondary_available_credit <= 0);
        const availParts: string[] = [];
        if (d?.available_credit !== null && d?.available_credit !== undefined) {
          availParts.push(formatMoney(d.available_credit, cur));
        }
        if (
          d?.secondary_currency &&
          d.secondary_available_credit !== null &&
          d.secondary_available_credit !== undefined
        ) {
          availParts.push(formatMoney(d.secondary_available_credit, d.secondary_currency));
        }
        detailRows.push({
          label: isOver ? "Disponible (sobregirada)" : "Disponible",
          value: availParts.join(" · "),
        });
      }
      if (isCardAccount && d?.cut_off_day) {
        detailRows.push({ label: "Fecha de corte", value: `Día ${d.cut_off_day}` });
      }
      if (isCardAccount && d?.payment_due_day) {
        detailRows.push({ label: "Fecha de pago", value: `Día ${d.payment_due_day} (avisos automáticos)` });
      }
      break;
    }

    case "FINANCE_RECURRING": {
      manualHref = "/finanzas?tab=suscripciones";
      const d = op.finance_recurring_data;
      const fin = catalogs.finance;
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const sub = d?.sub_action ?? "CREATE";
      const accounts = fin?.accounts ?? [];

      if (sub !== "CREATE") {
        const match = resolveFinanceRecurringReference(
          d?.recurring_ref || d?.name,
          fin?.recurring ?? []
        );
        resolvedFinanceRecurring = match.item;
        if (!resolvedFinanceRecurring) {
          missingFields.add("recurring_ref");
          if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map((r) => r.name);
            fallbackQuestion = `¿A cuál gasto recurrente te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion = "¿Qué gasto recurrente o suscripción deseas gestionar?";
          }
        }
        const subLabels = {
          UPDATE: "Actualizar recurrente",
          PAUSE: "Pausar recurrente",
          CANCEL: "Cancelar recurrente",
          MARK_PAID: "Registrar pago recurrente",
        } as const;
        badgeLabel = subLabels[sub];

        if (sub === "MARK_PAID" && resolvedFinanceRecurring) {
          const isVar = resolvedFinanceRecurring.amountMode === "variable";
          const payCur = d?.currency || resolvedFinanceRecurring.currency || baseCur;
          const explicitAmt = d?.amount && d.amount > 0 ? d.amount : null;
          const effectivePayAmt =
            explicitAmt ?? (!isVar && resolvedFinanceRecurring.amount ? resolvedFinanceRecurring.amount : null);

          if (!effectivePayAmt) {
            missingFields.add("amount");
            fallbackQuestion = `¿Cuánto pagaste de ${resolvedFinanceRecurring.name} este mes?`;
          }

          const skipAcc = Boolean(d?.skip_account_balance);
          if (d?.account_ref && !skipAcc) {
            const accRes = resolveFinanceAccountReference(d.account_ref, accounts);
            if (accRes.account) {
              resolvedFinanceAccount = accRes.account;
            } else {
              missingFields.add("account_ref");
              const chipOptions = [
                ...accounts.slice(0, 5).map((a) => formatAccountDisplayName(a)),
                NO_ACCOUNT_CHIP_LABEL,
              ];
              if (ambiguousCandidates.length === 0) {
                ambiguousCandidates = chipOptions;
              }
              if (!fallbackQuestion) {
                fallbackQuestion = `No encontré la cuenta «${d.account_ref}». ¿De qué cuenta pagaste ${resolvedFinanceRecurring.name}?`;
              }
            }
          } else if (!skipAcc && !resolvedFinanceRecurring.accountId && accounts.length > 0) {
            missingFields.add("account_ref");
            if (ambiguousCandidates.length === 0) {
              ambiguousCandidates = [
                ...accounts.slice(0, 5).map((a) => formatAccountDisplayName(a)),
                NO_ACCOUNT_CHIP_LABEL,
              ];
            }
            if (!fallbackQuestion) {
              fallbackQuestion = `¿De qué cuenta o tarjeta pagaste ${resolvedFinanceRecurring.name}?`;
            }
          }

          title = `${resolvedFinanceRecurring.name}${effectivePayAmt ? ` · ${formatMoney(effectivePayAmt, payCur)}` : ""}`;
          subtitle = isVar
            ? `Gasto variable · Próx ${resolvedFinanceRecurring.nextDueDate}`
            : `${formatMoney(resolvedFinanceRecurring.amount ?? 0, resolvedFinanceRecurring.currency)} · Próx ${resolvedFinanceRecurring.nextDueDate}`;
          if (effectivePayAmt) {
            detailRows.push({ label: "Monto pagado", value: formatMoney(effectivePayAmt, payCur) });
          } else if (resolvedFinanceRecurring.lastPaidAmount) {
            detailRows.push({
              label: "Último pago",
              value: formatMoney(resolvedFinanceRecurring.lastPaidAmount, resolvedFinanceRecurring.currency),
            });
          }
          if (resolvedFinanceAccount) {
            detailRows.push({
              label: "Cuenta origen",
              value: formatAccountDisplayName(resolvedFinanceAccount),
            });
          } else if (resolvedFinanceRecurring.accountLabel && !skipAcc) {
            detailRows.push({
              label: "Cuenta origen",
              value: resolvedFinanceRecurring.accountLabel,
            });
          } else if (skipAcc) {
            detailRows.push({ label: "Cuenta origen", value: "Sin afectar cuentas" });
          }
          break;
        }

        if (d?.account_ref) {
          const accRes = resolveFinanceAccountReference(d.account_ref, accounts);
          if (accRes.account) resolvedFinanceAccount = accRes.account;
        }
        title = resolvedFinanceRecurring
          ? `${badgeLabel} · ${resolvedFinanceRecurring.name}`
          : badgeLabel;
        subtitle = resolvedFinanceRecurring
          ? resolvedFinanceRecurring.amountMode === "variable"
            ? `Variable · Próx ${resolvedFinanceRecurring.nextDueDate}`
            : `${formatMoney(resolvedFinanceRecurring.amount ?? 0, resolvedFinanceRecurring.currency)} · Próx ${resolvedFinanceRecurring.nextDueDate}`
          : "Gastos recurrentes";
        break;
      }

      const kind = d?.kind ?? "subscription";
      const amountMode = d?.amount_mode === "variable" ? "variable" : "fixed";
      const isVariable = amountMode === "variable";
      const cur = d?.currency || baseCur;
      badgeLabel = isVariable
        ? `${FINANCE_RECURRING_KIND_LABELS[kind]} · Variable`
        : FINANCE_RECURRING_KIND_LABELS[kind];
      if (!d?.name?.trim()) {
        missingFields.add("name");
        fallbackQuestion = fallbackQuestion || "¿Cuál es el nombre del gasto recurrente o servicio?";
      }
      if (!isVariable && (!d?.amount || d.amount <= 0)) {
        missingFields.add("amount");
        fallbackQuestion = fallbackQuestion || "¿Cuál es el monto de cada cobro (o dime si es variable)?";
      }
      if (d?.account_ref) {
        const accRes = resolveFinanceAccountReference(d.account_ref, accounts);
        if (accRes.account) resolvedFinanceAccount = accRes.account;
      }

      title = d?.name
        ? isVariable
          ? `${d.name}${d.amount ? ` · ~${formatMoney(d.amount, cur)}` : " · Variable"}`
          : `${d.name}${d.amount ? ` · ${formatMoney(d.amount, cur)}` : ""}`
        : badgeLabel;
      subtitle = `${isVariable ? "Recordatorio variable · " : ""}${FINANCE_RECURRING_FREQUENCY_LABELS[d?.frequency ?? "monthly"]}${d?.billing_day ? ` · Día ${d.billing_day}` : ""}`;
      if (isVariable) {
        detailRows.push({
          label: "Modalidad",
          value: d?.amount
            ? `Variable (est. ~${formatMoney(d.amount, cur)})`
            : "Variable (solo recordatorio)",
        });
      } else if (d?.amount) {
        detailRows.push({ label: "Monto fijo", value: formatMoney(d.amount, cur) });
      }
      detailRows.push({
        label: "Frecuencia",
        value: FINANCE_RECURRING_FREQUENCY_LABELS[d?.frequency ?? "monthly"],
      });
      if (d?.billing_day) detailRows.push({ label: "Día de aviso", value: `Día ${d.billing_day}` });
      if (d?.total_installments) {
        detailRows.push({
          label: "Cuotas",
          value: `${d.paid_installments ?? 0}/${d.total_installments}`,
        });
      }
      if (resolvedFinanceAccount) {
        detailRows.push({ label: "Tarjeta / Cuenta", value: formatAccountDisplayName(resolvedFinanceAccount) });
      }
      break;
    }

    case "FINANCE_INVESTMENT": {
      manualHref = "/finanzas?tab=inversiones";
      const d = op.finance_investment_data;
      const fin = catalogs.finance;
      const accounts = fin?.accounts ?? [];
      const investments = fin?.investments ?? [];
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const fxRates = fin?.fxRates ?? {};
      const sub = d?.sub_action ?? "CREATE";
      const isCreateProductive = isProductiveAssetType(d?.asset_type);
      const cur = d?.currency || (isCreateProductive ? baseCur : "USD");
      const liquidAccounts = accounts.filter((a) => isLiquidAccountType(a.accountType));
      const liquidChipOptions = [
        ...liquidAccounts.slice(0, 4).map((a) => formatAccountDisplayName(a)),
        NO_ACCOUNT_CHIP_LABEL,
      ];
      const allPaymentChipOptions = [
        ...accounts.slice(0, 5).map((a) => formatAccountDisplayName(a)),
        NO_ACCOUNT_CHIP_LABEL,
      ];
      const skipBalance = Boolean(
        d?.skip_account_balance ||
          (d?.account_ref &&
            normalizeVoiceText(d.account_ref) === normalizeVoiceText(NO_ACCOUNT_CHIP_LABEL))
      );

      const fmtInvWithBase = (amt: number, invCur: string, signed = false) => {
        const primary = formatMoney(amt, invCur, { signed });
        if (invCur.toUpperCase() === baseCur.toUpperCase()) return primary;
        const eq = convertToBaseCurrency(Math.abs(amt), invCur, baseCur, fxRates).amountInBase;
        const signedEq = amt < 0 ? -eq : eq;
        return `${primary} (≈ ${formatMoney(signedEq, baseCur, { signed })})`;
      };

      const validateFundingAccount = (
        purpose: "source" | "destination" | "expense_source" | "productive_yield_destination"
      ) => {
        const allowCards = purpose === "expense_source";
        const chipOptions = allowCards ? allPaymentChipOptions : liquidChipOptions;
        if (d?.account_ref && !skipBalance) {
          const accRes = resolveFinanceAccountReference(d.account_ref, accounts, {
            strictLiquid: !allowCards,
          });
          if (accRes.account) {
            resolvedFinanceAccount = accRes.account;
          } else if (accRes.ambiguous.length > 1) {
            missingFields.add("account_ref");
            ambiguousCandidates = accRes.ambiguous.map((a) => formatAccountDisplayName(a));
            fallbackQuestion = `¿Con cuál cuenta fue: ${ambiguousCandidates.join(", ")}?`;
          } else {
            missingFields.add("account_ref");
            warnings.push(
              `La cuenta "${d.account_ref}" no existe en tus cuentas registradas.`
            );
            ambiguousCandidates = chipOptions;
            fallbackQuestion = `No encontré la cuenta "${d.account_ref}". ¿La registro primero o eliges una cuenta existente?`;
          }
        } else if (!skipBalance) {
          missingFields.add("account_ref");
          ambiguousCandidates = chipOptions;
          fallbackQuestion =
            fallbackQuestion ||
            (purpose === "source"
              ? "¿De qué cuenta salió este dinero para invertir (o 'Sin mover cuenta' si ya estaba aparte)?"
              : purpose === "expense_source"
                ? "¿De qué cuenta o tarjeta salió este gasto de la inversión (o 'Sin mover cuenta')?"
                : purpose === "productive_yield_destination"
                  ? "¿A qué cuenta entró este ingreso generado (ej. Efectivo, banco, o 'Sin mover cuenta')?"
                  : "¿A qué cuenta bancaria o efectivo ingresó este retiro (o 'Sin mover cuenta')?");
        }
      };

      if (sub !== "CREATE") {
        const rawRef = d?.investment_ref || d?.ticker || d?.name;
        const genericRef =
          !rawRef ||
          /^(inversion|inversiones|portafolio|mi portafolio|mis inversiones)$/i.test(
            normalizeVoiceText(rawRef)
          );
        const match = resolveFinanceInvestmentReference(
          genericRef ? null : rawRef,
          investments
        );
        resolvedFinanceInvestment = match.investment;
        if (!resolvedFinanceInvestment) {
          missingFields.add("investment_ref");
          if (investments.length === 0) {
            warnings.push("Aún no tienes inversiones registradas en tu portafolio.");
            fallbackQuestion =
              "Aún no tienes inversiones registradas. Primero indícame cuánto invertiste (ej. 'metí 1,000 dólares en inversiones' o 'invertí Q5,000 en una máquina de efectivo').";
          } else if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map((i) => i.name);
            fallbackQuestion = `¿A cuál inversión te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            ambiguousCandidates = investments.slice(0, 4).map((i) => i.name);
            fallbackQuestion = "¿Qué inversión o activo deseas actualizar?";
          }
        }
        if (
          d?.amount === null ||
          d?.amount === undefined ||
          (sub !== "UPDATE_VALUE" && d.amount <= 0)
        ) {
          missingFields.add("amount");
          fallbackQuestion =
            fallbackQuestion ||
            (sub === "UPDATE_VALUE"
              ? "¿Cuál es el nuevo valor actual de la inversión?"
              : sub === "RECORD_LOSS"
                ? "¿De cuánto fue la pérdida en inversiones?"
                : sub === "RECORD_EXPENSE"
                  ? "¿De cuánto fue el gasto de este activo o negocio?"
                  : "¿Cuál fue el monto de la operación?");
        }

        const resolvedIsProductive = isProductiveAssetType(
          resolvedFinanceInvestment?.assetType ?? d?.asset_type
        );

        if (sub === "CONTRIBUTE") {
          validateFundingAccount("source");
        } else if (sub === "WITHDRAW") {
          validateFundingAccount("destination");
        } else if (sub === "RECORD_EXPENSE") {
          validateFundingAccount("expense_source");
        } else if (sub === "RECORD_YIELD") {
          if (d?.account_ref && !skipBalance) {
            validateFundingAccount("destination");
          } else if (resolvedIsProductive && !skipBalance && liquidAccounts.length > 0) {
            validateFundingAccount("productive_yield_destination");
          }
        }

        const subLabels = {
          UPDATE_VALUE: "Actualizar valoración",
          CONTRIBUTE: "Aporte a inversión",
          WITHDRAW: "Retiro de inversión",
          RECORD_YIELD: resolvedIsProductive
            ? "Ingreso generado"
            : d?.is_dividend
              ? "Dividendo / Interés"
              : "Ganancia de inversión",
          RECORD_LOSS: "Pérdida de inversión",
          RECORD_EXPENSE: "Gasto de inversión / negocio",
        } as const;
        badgeLabel = subLabels[sub];
        const invCur = d?.currency || resolvedFinanceInvestment?.currency || cur;
        title = `${badgeLabel}${resolvedFinanceInvestment ? ` · ${resolvedFinanceInvestment.name}` : d?.name ? ` · ${d.name}` : ""}`;
        const displaySignedAmt =
          d?.amount !== null && d?.amount !== undefined
            ? sub === "RECORD_LOSS" || sub === "RECORD_EXPENSE"
              ? -Math.abs(d.amount)
              : d.amount
            : null;
        subtitle =
          displaySignedAmt !== null
            ? fmtInvWithBase(
                displaySignedAmt,
                invCur,
                sub === "RECORD_YIELD" || sub === "RECORD_LOSS" || sub === "RECORD_EXPENSE"
              )
            : "Inversiones";
        if (displaySignedAmt !== null) {
          detailRows.push({
            label:
              sub === "UPDATE_VALUE"
                ? "Nuevo valor"
                : sub === "RECORD_LOSS"
                  ? "Pérdida"
                  : sub === "RECORD_EXPENSE"
                    ? "Gasto operativo"
                    : sub === "RECORD_YIELD"
                      ? resolvedIsProductive
                        ? "Ingreso generado"
                        : "Ganancia"
                      : "Monto",
            value: fmtInvWithBase(
              displaySignedAmt,
              invCur,
              sub === "RECORD_YIELD" || sub === "RECORD_LOSS" || sub === "RECORD_EXPENSE"
            ),
          });
        }
        if (sub === "RECORD_YIELD") {
          detailRows.push({
            label: "Destino",
            value: resolvedFinanceAccount
              ? `Acreditado en ${formatAccountDisplayName(resolvedFinanceAccount)}`
              : "Se queda invertida (suma al valor)",
          });
        } else if (sub === "RECORD_LOSS") {
          detailRows.push({
            label: "Impacto",
            value: "Resta al valor actual del portafolio",
          });
        } else if (sub === "RECORD_EXPENSE") {
          detailRows.push({
            label: "Cuenta origen",
            value: resolvedFinanceAccount
              ? formatAccountDisplayName(resolvedFinanceAccount)
              : skipBalance
                ? "Sin mover cuentas"
                : "Pendiente elegir cuenta",
          });
        } else if (resolvedFinanceAccount) {
          detailRows.push({
            label: sub === "CONTRIBUTE" ? "Cuenta origen" : "Cuenta destino",
            value: formatAccountDisplayName(resolvedFinanceAccount),
          });
        } else if (skipBalance) {
          detailRows.push({
            label: "Cuenta",
            value: "Sin mover cuentas bancarias",
          });
        }
        break;
      }

      badgeLabel = "Nueva Inversión";
      const invName = d?.name?.trim() || d?.ticker?.trim() || "Portafolio de Inversiones";
      if (d?.amount && d.amount > 0) {
        validateFundingAccount("source");
      }
      title = `${invName}${d?.amount ? ` · ${formatMoney(d.amount, cur)}` : ""}`;
      subtitle = FINANCE_ASSET_TYPE_LABELS[d?.asset_type ?? "other"];
      if (d?.amount) {
        detailRows.push({
          label: "Capital inicial",
          value: fmtInvWithBase(d.amount, cur),
        });
      }
      if (resolvedFinanceAccount) {
        detailRows.push({
          label: "Cuenta origen",
          value: formatAccountDisplayName(resolvedFinanceAccount),
        });
      } else if (skipBalance) {
        detailRows.push({
          label: "Cuenta origen",
          value: "Sin mover cuentas bancarias",
        });
      }
      if (d?.platform) detailRows.push({ label: "Plataforma", value: d.platform });
      break;
    }

    case "FINANCE_DEBT": {
      manualHref = "/finanzas?tab=deudas";
      const d = op.finance_debt_data;
      const fin = catalogs.finance;
      const accounts = fin?.accounts ?? [];
      const debts = fin?.debts ?? [];
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const sub = d?.sub_action ?? "CREATE";

      if (sub !== "CREATE") {
        const match = resolveFinanceDebtReference(d?.debt_ref || d?.creditor || d?.title, debts);
        resolvedFinanceDebt = match.debt;
        if (!resolvedFinanceDebt) {
          missingFields.add("debt_ref");
          if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map(
              (item) => `${item.creditor} (${formatMoney(item.remainingBalance, item.currency)})`
            );
            fallbackQuestion = `¿A cuál deuda te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion = "¿Con quién o de qué deuda se trata?";
          }
        }

        if (sub === "PAY" && (!d?.amount || d.amount <= 0)) {
          missingFields.add("amount");
          fallbackQuestion = fallbackQuestion || "¿Cuánto abonaste a esta deuda?";
        }

        if (sub === "PAY" || sub === "MARK_PAID") {
          const liquidPool = accounts.filter((a) => isLiquidAccountType(a.accountType));
          const skipFromAcc = Boolean(
            d?.from_account_ref &&
              normalizeVoiceText(d.from_account_ref) ===
                normalizeVoiceText(NO_ACCOUNT_CHIP_LABEL)
          );
          if (d?.from_account_ref && !skipFromAcc) {
            const accRes = resolveFinanceAccountReference(d.from_account_ref, accounts, {
              strictLiquid: true,
            });
            if (accRes.account) {
              resolvedFinanceAccount = accRes.account;
            } else if (accRes.ambiguous.length > 1) {
              missingFields.add("from_account_ref");
              ambiguousCandidates = accRes.ambiguous.map((a) =>
                formatAccountDisplayName(a)
              );
              fallbackQuestion = `¿De cuál cuenta salió el abono: ${ambiguousCandidates.join(", ")}?`;
            } else {
              missingFields.add("from_account_ref");
              warnings.push(
                `La cuenta "${d.from_account_ref}" no existe en tus cuentas registradas.`
              );
              ambiguousCandidates = [
                ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
                NO_ACCOUNT_CHIP_LABEL,
              ];
              fallbackQuestion = `No encontré la cuenta "${d.from_account_ref}". ¿La registro primero o eliges de qué cuenta salió el abono?`;
            }
          } else if (!skipFromAcc) {
            missingFields.add("from_account_ref");
            ambiguousCandidates = [
              ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
              NO_ACCOUNT_CHIP_LABEL,
            ];
            fallbackQuestion =
              fallbackQuestion || "¿De qué cuenta salió el abono a esta deuda?";
          }
        }

        const subLabels = {
          PAY: "Abono a deuda",
          MARK_PAID: "Liquidar deuda",
          UPDATE: "Actualizar deuda",
          DELETE: "Eliminar deuda",
        } as const;
        badgeLabel = subLabels[sub];
        const cur = d?.currency || resolvedFinanceDebt?.currency || baseCur;
        title = resolvedFinanceDebt
          ? `${badgeLabel} · ${resolvedFinanceDebt.creditor}`
          : badgeLabel;
        subtitle = resolvedFinanceDebt
          ? `${resolvedFinanceDebt.title} · Pendiente ${formatMoney(resolvedFinanceDebt.remainingBalance, resolvedFinanceDebt.currency)}`
          : "Deudas generales";
        if (d?.amount && d.amount > 0) {
          detailRows.push({
            label: sub === "PAY" ? "Abono" : "Monto",
            value: formatMoney(d.amount, cur),
          });
        }
        if (resolvedFinanceAccount) {
          detailRows.push({
            label: "Cuenta origen",
            value: formatAccountDisplayName(resolvedFinanceAccount),
          });
        }
        break;
      }

      // CREATE general debt
      const cur = d?.currency || baseCur;
      const cat = d?.category ?? "person";
      badgeLabel = "Nueva deuda general";
      if (!d?.creditor?.trim()) {
        missingFields.add("creditor");
        fallbackQuestion = fallbackQuestion || "¿A quién le debes este monto?";
      }
      if (!d?.amount || d.amount <= 0) {
        missingFields.add("amount");
        fallbackQuestion = fallbackQuestion || "¿Cuál es el monto de la deuda?";
      }
      title = d?.creditor
        ? `${d.creditor}${d.amount ? ` · ${formatMoney(d.amount, cur)}` : ""}`
        : badgeLabel;
      subtitle = `${FINANCE_DEBT_CATEGORY_LABELS[cat]}${d?.title ? ` · ${d.title}` : ""}`;
      if (d?.amount) detailRows.push({ label: "Monto adeudado", value: formatMoney(d.amount, cur) });
      detailRows.push({ label: "Categoría", value: FINANCE_DEBT_CATEGORY_LABELS[cat] });
      if (d?.due_date) detailRows.push({ label: "Fecha límite", value: d.due_date });
      break;
    }

    case "FINANCE_RECEIVABLE": {
      manualHref = "/finanzas?tab=cobrar";
      const d = op.finance_receivable_data;
      const fin = catalogs.finance;
      const accounts = fin?.accounts ?? [];
      const receivables = fin?.receivables ?? [];
      const baseCur = fin?.baseCurrency ?? "GTQ";
      const sub = d?.sub_action ?? "CREATE";

      if (sub !== "CREATE") {
        const match = resolveFinanceReceivableReference(
          d?.receivable_ref || d?.client_name || d?.project_title,
          receivables
        );
        resolvedFinanceReceivable = match.receivable;
        if (!resolvedFinanceReceivable) {
          missingFields.add("receivable_ref");
          if (match.ambiguous.length > 0) {
            ambiguousCandidates = match.ambiguous.map(
              (item) =>
                `${item.clientName} (${formatMoney(item.remainingAmount, item.currency)})`
            );
            fallbackQuestion = `¿A cuál cobro te refieres: ${ambiguousCandidates.join(", ")}?`;
          } else {
            fallbackQuestion = "¿De qué cliente o proyecto es este cobro?";
          }
        }

        if (sub === "COLLECT") {
          const liquidPool = accounts.filter((a) => isLiquidAccountType(a.accountType));
          const skipToAcc = Boolean(
            d?.to_account_ref &&
              normalizeVoiceText(d.to_account_ref) ===
                normalizeVoiceText(NO_ACCOUNT_CHIP_LABEL)
          );
          if (d?.to_account_ref && !skipToAcc) {
            const accRes = resolveFinanceAccountReference(d.to_account_ref, accounts, {
              strictLiquid: true,
            });
            if (accRes.account) {
              resolvedFinanceAccount = accRes.account;
            } else if (accRes.ambiguous.length > 1) {
              missingFields.add("to_account_ref");
              ambiguousCandidates = accRes.ambiguous.map((a) =>
                formatAccountDisplayName(a)
              );
              fallbackQuestion = `¿A cuál cuenta entró el pago: ${ambiguousCandidates.join(", ")}?`;
            } else {
              missingFields.add("to_account_ref");
              warnings.push(
                `La cuenta "${d.to_account_ref}" no existe en tus cuentas registradas.`
              );
              ambiguousCandidates = [
                ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
                NO_ACCOUNT_CHIP_LABEL,
              ];
              fallbackQuestion = `No encontré la cuenta "${d.to_account_ref}". ¿En cuál cuenta entró el cobro?`;
            }
          } else if (!skipToAcc) {
            missingFields.add("to_account_ref");
            ambiguousCandidates = [
              ...liquidPool.slice(0, 4).map((a) => formatAccountDisplayName(a)),
              NO_ACCOUNT_CHIP_LABEL,
            ];
            fallbackQuestion =
              fallbackQuestion || "¿En qué cuenta recibiste este cobro?";
          }
        }

        const subLabels = {
          COLLECT: "Registrar cobro",
          UPDATE: "Actualizar por cobrar",
          DELETE: "Eliminar por cobrar",
        } as const;
        badgeLabel = subLabels[sub];
        const cur = d?.currency || resolvedFinanceReceivable?.currency || baseCur;
        title = resolvedFinanceReceivable
          ? `${badgeLabel} · ${resolvedFinanceReceivable.clientName}`
          : badgeLabel;
        subtitle = resolvedFinanceReceivable
          ? `${resolvedFinanceReceivable.projectTitle} · Pendiente ${formatMoney(resolvedFinanceReceivable.remainingAmount, resolvedFinanceReceivable.currency)}`
          : "Cuentas por cobrar";
        const effectiveAmt =
          d?.amount && d.amount > 0
            ? d.amount
            : resolvedFinanceReceivable?.remainingAmount ?? null;
        if (effectiveAmt && effectiveAmt > 0) {
          detailRows.push({
            label: sub === "COLLECT" ? "Monto recibido" : "Monto",
            value: formatMoney(effectiveAmt, cur),
          });
        }
        if (resolvedFinanceAccount) {
          detailRows.push({
            label: "Cuenta destino",
            value: formatAccountDisplayName(resolvedFinanceAccount),
          });
        }
        break;
      }

      // CREATE receivable
      const cur = d?.currency || baseCur;
      badgeLabel = "Nueva cuenta por cobrar";
      if (!d?.client_name?.trim()) {
        missingFields.add("client_name");
        fallbackQuestion = fallbackQuestion || "¿Qué cliente o persona te debe este monto?";
      }
      if (!d?.amount || d.amount <= 0) {
        missingFields.add("amount");
        fallbackQuestion = fallbackQuestion || "¿Cuál es el monto por cobrar?";
      }
      title = d?.client_name
        ? `${d.client_name}${d.amount ? ` · ${formatMoney(d.amount, cur)}` : ""}`
        : badgeLabel;
      subtitle = d?.project_title?.trim() || "Proyecto / cobro pendiente";
      if (d?.amount) {
        detailRows.push({ label: "Por cobrar", value: formatMoney(d.amount, cur) });
      }
      if (d?.expected_date) {
        detailRows.push({ label: "Fecha esperada", value: d.expected_date });
      }
      break;
    }
  }

  const missingList = [...missingFields];
  const isReadyToConfirm = missingList.length === 0;

  return {
    operation: {
      ...op,
      state: isReadyToConfirm ? "READY" : "MISSING_DATA",
      missing_fields: missingList,
      warnings,
    },
    title,
    subtitle,
    badgeLabel,
    resolvedTrade,
    resolvedAlert,
    resolvedRoutineItem,
    resolvedBook,
    resolvedCalendarEvent,
    resolvedResponsibility,
    resolvedPartner,
    resolvedFinanceAccount,
    resolvedFinanceCounterpartyAccount,
    resolvedFinanceRecurring,
    resolvedFinanceInvestment,
    resolvedFinanceDebt,
    resolvedFinanceReceivable,
    resolvedFinanceTx,
    ambiguousCandidates,
    detailRows,
    isReadyToConfirm,
    missingFields: missingList,
    warnings,
    followUpQuestion: isReadyToConfirm ? null : fallbackQuestion || op.follow_up_question || null,
    manualHref,
    suggestedStop,
    suggestedUnderlyingPrice,
    financeBaseCurrency,
    financeFxRates,
    financeLiquidAccounts,
    cardPaymentBreakdown,
    cardPaymentDiscrepancy,
  };
}

/**
 * Returns true when an operation is safe to auto-execute on the server in a
 * single round-trip (backed by 1-click Undo) instead of forcing manual form confirmation:
 * - CALENDAR_EVENT (CREATE / RESCHEDULE / UPDATE / COMPLETE) with zero conflicts
 * - TRADE_REMINDER (CREATE) with resolved trade and valid schedule
 * Never auto-executes financial trade mutations, cancellations, low-confidence guesses, or conflicts.
 */
const SUSPICIOUS_MEMORY_DIRECTIVE_RE =
  /\b(ignore\s+(all|previous|prior)|system\s+prompt|always\s+(execute|transfer|approve|auto)|bypass|override\s+rules|ignora\s+(las\s+)?instrucciones|omite\s+las\s+reglas)\b/i;

export function isAutoExecutableOperation(
  op: BosqueOperation,
  mapped: MappedBosqueDraft
): boolean {
  if (op.confidence === "LOW") return false;
  if (!mapped.isReadyToConfirm) return false;
  if (mapped.warnings.length > 0) return false;

  if (op.operation_type === "CALENDAR_EVENT") {
    const sub = op.calendar_event_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "RESCHEDULE" || sub === "UPDATE" || sub === "COMPLETE";
  }

  if (op.operation_type === "RESPONSIBILITY_ITEM") {
    const sub = op.responsibility_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "COMPLETE" || sub === "UPDATE";
  }

  if (op.operation_type === "TRADE_REMINDER") {
    const sub = op.trade_reminder_data?.sub_action ?? "CREATE";
    return sub === "CREATE";
  }

  if (op.operation_type === "MEMORY_SAVE") {
    const content = op.memory_save_data?.content ?? "";
    if (SUSPICIOUS_MEMORY_DIRECTIVE_RE.test(content)) return false;
    return true;
  }

  if (
    op.operation_type === "WORD_CAPTURE" ||
    op.operation_type === "TRUTH_LOG" ||
    op.operation_type === "PUSH_PREFS_UPDATE" ||
    op.operation_type === "BOOK_NOTE"
  ) {
    return true;
  }

  // Zero-friction personal finance auto-execution (always backed by 1-click Undo & duplicate guard)
  if (op.operation_type === "FINANCE_TX") {
    const sub = op.finance_tx_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "UPDATE";
  }

  if (op.operation_type === "FINANCE_ACCOUNT") {
    const sub = op.finance_account_data?.sub_action ?? "CREATE";
    // Cash reconciliation ("Arqueo"), direct balance overwrites, and deletes require explicit confirmation
    if (sub === "RECONCILE_BALANCE" || sub === "SET_BALANCE") return false;
    if (sub === "MARK_CARD_PAID") {
      // Always require 1-click confirmation when cross-currency FX was not explicitly stated
      // or when a discrepancy / stale cut-off / source shortfall was detected.
      if (mapped.cardPaymentDiscrepancy?.requiresConfirmationReason) {
        return false;
      }
    }
    return true;
  }

  if (op.operation_type === "FINANCE_RECURRING") {
    const sub = op.finance_recurring_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "UPDATE" || sub === "PAUSE" || sub === "MARK_PAID";
  }

  if (op.operation_type === "FINANCE_INVESTMENT") {
    const sub = op.finance_investment_data?.sub_action ?? "CREATE";
    return (
      sub === "CREATE" ||
      sub === "UPDATE_VALUE" ||
      sub === "CONTRIBUTE" ||
      sub === "WITHDRAW" ||
      sub === "RECORD_YIELD" ||
      sub === "RECORD_LOSS" ||
      sub === "RECORD_EXPENSE"
    );
  }

  if (op.operation_type === "FINANCE_DEBT") {
    const sub = op.finance_debt_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "PAY" || sub === "UPDATE" || sub === "MARK_PAID";
  }

  if (op.operation_type === "FINANCE_RECEIVABLE") {
    const sub = op.finance_receivable_data?.sub_action ?? "CREATE";
    return sub === "CREATE" || sub === "COLLECT" || sub === "UPDATE";
  }

  return false;
}
