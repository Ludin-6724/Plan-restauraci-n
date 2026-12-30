export const FINANCE_ACCOUNT_TYPES = [
  "checking",
  "savings",
  "cash",
  "credit_card",
  "investment",
  "loan",
] as const;
export type FinanceAccountType = (typeof FINANCE_ACCOUNT_TYPES)[number];

export const FINANCE_ACCOUNT_TYPE_LABELS: Record<FinanceAccountType, string> = {
  checking: "Cuenta monetaria / débito",
  savings: "Cuenta de ahorro",
  cash: "Efectivo",
  credit_card: "Tarjeta de crédito",
  investment: "Cuenta de inversión",
  loan: "Préstamo / deuda",
};

export const FINANCE_TX_TYPES = [
  "expense",
  "income",
  "transfer",
  "card_payment",
  "debt_payment",
  "balance_adjustment",
  "investment_buy",
  "investment_sell",
  "investment_yield",
  "investment_loss",
  "investment_expense",
] as const;
export type FinanceTxType = (typeof FINANCE_TX_TYPES)[number];

export const FINANCE_TX_TYPE_LABELS: Record<FinanceTxType, string> = {
  expense: "Gasto",
  income: "Ingreso",
  transfer: "Transferencia",
  card_payment: "Pago de tarjeta",
  debt_payment: "Abono a deuda",
  balance_adjustment: "Ajuste de saldo",
  investment_buy: "Aporte a inversión",
  investment_sell: "Retiro de inversión",
  investment_yield: "Ganancia / ingreso de inversión",
  investment_loss: "Pérdida de inversión",
  investment_expense: "Gasto de inversión / negocio",
};

export const FINANCE_DEBT_CATEGORIES = [
  "person",
  "loan",
  "service_bill",
  "tax",
  "business",
  "other",
] as const;
export type FinanceDebtCategory = (typeof FINANCE_DEBT_CATEGORIES)[number];

export const FINANCE_DEBT_CATEGORY_LABELS: Record<FinanceDebtCategory, string> = {
  person: "Persona / familiar",
  loan: "Préstamo",
  service_bill: "Servicio / factura",
  tax: "Impuesto / SAT",
  business: "Negocio / proveedor",
  other: "Otra deuda",
};

export const FINANCE_DEBT_STATUSES = ["active", "paid", "forgiven"] as const;
export type FinanceDebtStatus = (typeof FINANCE_DEBT_STATUSES)[number];

export const FINANCE_RECEIVABLE_CATEGORIES = [
  "project",
  "retainer",
  "sale",
  "personal_loan",
  "reimbursement",
  "other",
] as const;
export type FinanceReceivableCategory = (typeof FINANCE_RECEIVABLE_CATEGORIES)[number];

export const FINANCE_RECEIVABLE_CATEGORY_LABELS: Record<
  FinanceReceivableCategory,
  string
> = {
  project: "Proyecto / desarrollo",
  retainer: "Mensualidad / soporte",
  sale: "Venta / producto",
  personal_loan: "Préstamo a persona",
  reimbursement: "Reembolso",
  other: "Otro cobro",
};

export const FINANCE_RECEIVABLE_STATUSES = [
  "pending",
  "partial",
  "collected",
  "cancelled",
] as const;
export type FinanceReceivableStatus = (typeof FINANCE_RECEIVABLE_STATUSES)[number];

export const FINANCE_RECURRING_KINDS = [
  "subscription",
  "bill",
  "installment",
  "income",
] as const;
export type FinanceRecurringKind = (typeof FINANCE_RECURRING_KINDS)[number];

export const FINANCE_RECURRING_KIND_LABELS: Record<FinanceRecurringKind, string> = {
  subscription: "Suscripción",
  bill: "Servicio / Recibo",
  installment: "Cuota / Visacuota",
  income: "Ingreso recurrente",
};

export const FINANCE_RECURRING_AMOUNT_MODES = ["fixed", "variable"] as const;
export type FinanceRecurringAmountMode = (typeof FINANCE_RECURRING_AMOUNT_MODES)[number];

export const FINANCE_RECURRING_AMOUNT_MODE_LABELS: Record<FinanceRecurringAmountMode, string> = {
  fixed: "Fijo",
  variable: "Variable (recordatorio)",
};

export const FINANCE_RECURRING_FREQUENCIES = [
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
export type FinanceRecurringFrequency = (typeof FINANCE_RECURRING_FREQUENCIES)[number];

export const FINANCE_RECURRING_FREQUENCY_LABELS: Record<FinanceRecurringFrequency, string> = {
  weekly: "Semanal",
  biweekly: "Quincenal",
  monthly: "Mensual",
  quarterly: "Trimestral",
  yearly: "Anual",
};

export const FINANCE_RECURRING_STATUSES = [
  "active",
  "paused",
  "completed",
  "cancelled",
] as const;
export type FinanceRecurringStatus = (typeof FINANCE_RECURRING_STATUSES)[number];

export const FINANCE_INVESTMENT_ASSET_TYPES = [
  "stock",
  "etf",
  "crypto",
  "fixed_income",
  "real_estate",
  "business",
  "equipment",
  "fund",
  "other",
] as const;
export type FinanceInvestmentAssetType = (typeof FINANCE_INVESTMENT_ASSET_TYPES)[number];

export const FINANCE_ASSET_TYPE_LABELS: Record<FinanceInvestmentAssetType, string> = {
  stock: "Acciones",
  etf: "ETFs / Índices",
  crypto: "Criptomonedas",
  fixed_income: "Plazo fijo / Renta fija",
  real_estate: "Bienes raíces",
  business: "Negocio / Participación",
  equipment: "Maquinaria / Equipo productivo",
  fund: "Fondo de inversión",
  other: "Otra inversión",
};

export function isProductiveAssetType(assetType: FinanceInvestmentAssetType | string | null | undefined): boolean {
  return assetType === "equipment" || assetType === "business" || assetType === "real_estate";
}

export const FINANCE_TX_SOURCES = [
  "MANUAL",
  "AGENT",
  "AGENT_OCR",
  "RECURRING",
] as const;
export type FinanceTxSource = (typeof FINANCE_TX_SOURCES)[number];

export const FINANCE_INVOICE_SOURCES = [
  "",
  "subscription",
  "development",
  "other",
] as const;
export type FinanceInvoiceSource = (typeof FINANCE_INVOICE_SOURCES)[number];

export const FINANCE_INVOICE_SOURCE_LABELS: Record<
  Exclude<FinanceInvoiceSource, "">,
  string
> = {
  development: "Desarrollo / servicio",
  subscription: "Suscripción",
  other: "Otro facturado",
};

export const SAT_TAX_REGIMES = [
  "pequeno_contribuyente",
  "regimen_general",
  "opcional_simplificado",
  "custom",
] as const;
export type SatTaxRegime = (typeof SAT_TAX_REGIMES)[number];

export const SAT_TAX_REGIME_LABELS: Record<SatTaxRegime, string> = {
  pequeno_contribuyente: "Pequeño Contribuyente (5%)",
  regimen_general: "Régimen General (IVA + ISR)",
  opcional_simplificado: "Opcional Simplificado ISR",
  custom: "Personalizado",
};

export const SAT_DECLARATION_STATUSES = [
  "pending",
  "declared",
  "paid",
] as const;
export type SatDeclarationStatus = (typeof SAT_DECLARATION_STATUSES)[number];

export const RECURRENTE_INVOICE_MODES = [
  "all_card_charges",
  "only_with_fel",
] as const;
export type RecurrenteInvoiceMode = (typeof RECURRENTE_INVOICE_MODES)[number];

export const COMMON_CURRENCIES = ["GTQ", "USD", "MXN", "EUR"] as const;

export interface FinanceCategoryDef {
  slug: string;
  name: string;
  kind: "expense" | "income" | "investment";
  keywords: string[];
}

export const DEFAULT_FINANCE_CATEGORIES: FinanceCategoryDef[] = [
  // Expenses
  {
    slug: "comida",
    name: "Comida y restaurantes",
    kind: "expense",
    keywords: [
      "comida",
      "almuerzo",
      "cena",
      "desayuno",
      "restaurante",
      "pizza",
      "hamburguesa",
      "tacos",
      "pollo",
      "sushi",
      "delivery",
      "pedidosya",
      "uber eats",
      "mcdonalds",
      "campero",
      "shuco",
    ],
  },
  {
    slug: "supermercado",
    name: "Supermercado",
    kind: "expense",
    keywords: [
      "super",
      "supermercado",
      "despensa",
      "walmart",
      "paiz",
      "la torre",
      "pricesmart",
      "mercado",
      "verduras",
      "frutas",
      "abarrotes",
    ],
  },
  {
    slug: "cafe_antojos",
    name: "Café y antojos",
    kind: "expense",
    keywords: [
      "cafe",
      "cafeteria",
      "starbucks",
      "barista",
      "postre",
      "helado",
      "panaderia",
      "snack",
      "antojo",
    ],
  },
  {
    slug: "transporte",
    name: "Transporte y gasolina",
    kind: "expense",
    keywords: [
      "gasolina",
      "combustible",
      "diesel",
      "uber",
      "taxi",
      "parqueo",
      "estacionamiento",
      "peaje",
      "taller",
      "llantas",
      "aceite",
      "carro",
      "moto",
      "bus",
    ],
  },
  {
    slug: "vivienda",
    name: "Vivienda y servicios",
    kind: "expense",
    keywords: [
      "alquiler",
      "renta",
      "hipoteca",
      "luz",
      "eegsa",
      "energia",
      "electrica",
      "electricidad",
      "agua",
      "gas",
      "internet",
      "cable",
      "telefono",
      "celular",
      "tigo",
      "claro",
      "condominio",
      "mantenimiento",
      "recibo",
    ],
  },
  {
    slug: "suscripciones",
    name: "Suscripciones y software",
    kind: "expense",
    keywords: [
      "suscripcion",
      "netflix",
      "spotify",
      "youtube",
      "icloud",
      "apple",
      "google one",
      "chatgpt",
      "openai",
      "claude",
      "cursor",
      "vercel",
      "supabase",
      "github",
      "dominio",
      "hosting",
      "prime",
      "disney",
      "hbo",
      "max",
    ],
  },
  {
    slug: "salud",
    name: "Salud y farmacia",
    kind: "expense",
    keywords: [
      "farmacia",
      "medicina",
      "medicamento",
      "doctor",
      "medico",
      "consulta",
      "dentista",
      "laboratorio",
      "psicologo",
      "terapia",
      "seguro medico",
      "gimnasio",
      "gym",
      "suplemento",
    ],
  },
  {
    slug: "familia",
    name: "Familia y hogar",
    kind: "expense",
    keywords: [
      "familia",
      "esposa",
      "esposo",
      "hijos",
      "colegio",
      "escuela",
      "hogar",
      "limpieza",
      "mascota",
    ],
  },
  {
    slug: "generosidad",
    name: "Generosidad y donaciones",
    kind: "expense",
    keywords: ["diezmo", "ofrenda", "iglesia", "donacion", "ayuda", "caridad", "regalo"],
  },
  {
    slug: "educacion",
    name: "Educación y libros",
    kind: "expense",
    keywords: ["curso", "libro", "libros", "universidad", "taller", "certificacion", "clase"],
  },
  {
    slug: "entretenimiento",
    name: "Entretenimiento y viajes",
    kind: "expense",
    keywords: ["cine", "concierto", "salida", "viaje", "hotel", "vuelo", "vacaciones", "juego"],
  },
  {
    slug: "personal",
    name: "Ropa y cuidado personal",
    kind: "expense",
    keywords: ["ropa", "zapatos", "barbero", "peluqueria", "corte de pelo", "perfume", "higiene"],
  },
  {
    slug: "trabajo_negocio",
    name: "Trabajo y negocio",
    kind: "expense",
    keywords: ["oficina", "equipo", "laptop", "herramienta", "publicidad", "contador", "cliente"],
  },
  {
    slug: "impuestos_comisiones",
    name: "Impuestos y comisiones",
    kind: "expense",
    keywords: ["impuesto", "sat", "iva", "isr", "comision", "anualidad", "interes", "mora"],
  },
  {
    slug: "cuotas_deudas",
    name: "Cuotas y préstamos",
    kind: "expense",
    keywords: ["cuota", "visacuota", "prestamo", "financiamiento", "abono"],
  },
  {
    slug: "otros_gastos",
    name: "Otros gastos",
    kind: "expense",
    keywords: [],
  },
  // Income
  {
    slug: "trabajo_proyecto",
    name: "Trabajo / proyecto",
    kind: "income",
    keywords: [
      "trabajo",
      "proyecto",
      "freelance",
      "consultoria",
      "desarrollo",
      "software",
      "cliente",
      "honorarios",
      "factura",
      "pagina",
      "app",
    ],
  },
  {
    slug: "salario",
    name: "Salario / nómina",
    kind: "income",
    keywords: ["salario", "sueldo", "quincena", "nomina", "bono", "aguinaldo", "bono 14"],
  },
  {
    slug: "ganancia_inversion",
    name: "Ganancia de inversiones",
    kind: "income",
    keywords: [
      "ganancia",
      "inversion",
      "inversiones",
      "utilidad",
      "trading",
      "ibkr",
      "acciones",
      "etf",
      "cripto",
      "plusvalia",
      "rendimiento",
    ],
  },
  {
    slug: "dividendos_intereses",
    name: "Dividendos e intereses",
    kind: "income",
    keywords: ["dividendo", "dividendos", "interes", "intereses", "plazo fijo", "cupon"],
  },
  {
    slug: "negocio_ventas",
    name: "Negocio / ventas",
    kind: "income",
    keywords: ["venta", "ventas", "negocio", "tienda", "comision"],
  },
  {
    slug: "reembolso",
    name: "Reembolso",
    kind: "income",
    keywords: ["reembolso", "devolucion", "reintegro", "me devolvieron"],
  },
  {
    slug: "otros_ingresos",
    name: "Otros ingresos",
    kind: "income",
    keywords: [],
  },
  // Investment & Transfer internal types
  {
    slug: "aporte_inversion",
    name: "Aporte a inversión",
    kind: "investment",
    keywords: ["aporte", "inverti", "compre acciones", "compre etf", "compre cripto"],
  },
  {
    slug: "retiro_inversion",
    name: "Retiro de inversión",
    kind: "investment",
    keywords: ["retiro", "vendi inversion", "rescate"],
  },
  {
    slug: "pago_tarjeta",
    name: "Pago de tarjeta",
    kind: "investment",
    keywords: ["pago tarjeta", "pague la tarjeta", "abono tarjeta"],
  },
  {
    slug: "transferencia",
    name: "Transferencia interna",
    kind: "investment",
    keywords: ["transferencia", "transferi", "pase dinero", "movi dinero"],
  },
  {
    slug: "ajuste_arqueo",
    name: "Ajuste de saldo",
    kind: "investment",
    keywords: ["arqueo", "cuadre", "ajuste saldo", "faltante", "sobrante"],
  },
  {
    slug: "perdida_inversion",
    name: "Pérdida de inversión",
    kind: "investment",
    keywords: ["perdida", "perdi", "drawdown", "perdida inversion"],
  },
  {
    slug: "gasto_inversion",
    name: "Gasto de inversión / negocio",
    kind: "investment",
    keywords: ["gasto maquina", "repuesto", "insumos", "mantenimiento maquina", "gasto negocio"],
  },
];

export const FINANCE_CATEGORY_MAP = new Map<string, FinanceCategoryDef>(
  DEFAULT_FINANCE_CATEGORIES.map((c) => [c.slug, c])
);

const LEGACY_CATEGORY_FALLBACK_LABELS: Record<string, string> = {
  alimentacion: "Alimentación",
  comida: "Alimentación",
  rendimientos: "Rendimientos",
  inversiones: "Inversiones",
  educacion: "Educación",
  tecnologia: "Tecnología",
  prestamos: "Préstamos",
  credito: "Crédito",
  otros: "Otros",
};

export function getFinanceCategoryLabel(
  slug: string,
  customCategories?: Array<{ slug: string; name: string }>
): string {
  const custom = customCategories?.find((c) => c.slug === slug);
  if (custom) return custom.name;
  const known = FINANCE_CATEGORY_MAP.get(slug)?.name;
  if (known) return known;
  const normalized = slug.trim().toLowerCase();
  const legacy = LEGACY_CATEGORY_FALLBACK_LABELS[normalized];
  if (legacy) return legacy;
  const readable = slug.replace(/_/g, " ").trim();
  return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : "Otros";
}

export const ONBOARDING_GOALS = ["spending", "debt", "grow", "explore"] as const;
export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number];

export interface FinancePreferences {
  user_id: string;
  base_currency: string;
  fx_rates: Record<string, number>;
  default_expense_account_id: string | null;
  reminder_hour_local: string;
  default_card_reminder_days: number[];
  default_sub_reminder_days: number[];
  sync_due_dates_to_calendar: boolean;
  weekly_digest_enabled?: boolean;
  weekly_digest_day?: 0 | 1;
  monthly_essential_expenses?: number;
  emergency_fund_months?: number;
  giving_pct?: number;
  stewardship_enabled?: boolean;
  sat_tax_enabled?: boolean;
  sat_tax_regime?: SatTaxRegime;
  sat_tax_rate_pct?: number;
  sat_reminder_days?: number[];
  recurrente_holding_account_id?: string | null;
  recurrente_invoice_mode?: RecurrenteInvoiceMode;
  onboarding_tour_version?: number | null;
  onboarding_tour_completed_at?: string | null;
  onboarding_goal?: OnboardingGoal | null;
  onboarding_free_chat_used_at?: string | null;
  onboarding_free_ocr_used_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FinanceAccount {
  id: string;
  user_id: string;
  name: string;
  account_type: FinanceAccountType;
  institution: string;
  last4: string;
  currency: string;
  current_balance: number;
  available_credit?: number | null;
  secondary_currency?: string | null;
  secondary_balance?: number;
  secondary_available_credit?: number | null;
  secondary_statement_balance?: number | null;
  secondary_minimum_payment?: number | null;
  credit_limit: number | null;
  statement_balance: number | null;
  minimum_payment: number | null;
  monthly_interest_rate_pct?: number | null;
  cut_off_day: number | null;
  payment_due_day: number | null;
  reminder_days_before: number[];
  cut_off_reminder_enabled: boolean;
  last_paid_cycle_key: string;
  last_paid_min_cycle_key?: string;
  last_statement_captured_at?: string | null;
  notes: string;
  is_default: boolean;
  is_favorite?: boolean;
  sort_order?: number;
  color_key?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type CardUrgency =
  | "paid"
  | "due_today"
  | "urgent_48h"
  | "upcoming_5d"
  | "safe"
  | "unconfigured";

export interface CreditCardCycleStatus {
  nextCutOffDate: string | null;
  lastCutOffDate: string | null;
  nextDueDate: string | null;
  daysUntilCutOff: number | null;
  daysUntilDue: number | null;
  cycleKey: string | null;
  isPaidThisCycle: boolean;
  isMinimumPaidThisCycle: boolean;
  needsFreshStatementCapture: boolean;
  amountDueEstimate: number;
  minimumDueEstimate: number;
  secondaryAmountDueEstimate: number;
  secondaryMinimumDueEstimate: number;
  utilizationPct: number | null;
  urgency: CardUrgency;
  daysOfFinancingIfBuyToday: number | null;
}

export interface FinanceAccountWithCycle extends FinanceAccount {
  cycle: CreditCardCycleStatus | null;
  balanceInBase: number;
}

export interface FinanceCategoryRow {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  kind: "expense" | "income" | "investment";
  monthly_budget: number | null;
  is_archived: boolean;
}

export const FINANCE_SAVINGS_GOAL_STATUSES = [
  "active",
  "completed",
  "paused",
] as const;
export type FinanceSavingsGoalStatus =
  (typeof FINANCE_SAVINGS_GOAL_STATUSES)[number];

export interface FinanceSavingsGoal {
  id: string;
  user_id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  currency: string;
  target_date: string | null;
  linked_account_id: string | null;
  status: FinanceSavingsGoalStatus;
  notes: string;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinanceSavingsGoalWithMetrics extends FinanceSavingsGoal {
  targetInBase: number;
  currentInBase: number;
  remainingInBase: number;
  progressPct: number;
  daysUntilTarget: number | null;
  suggestedMonthlyInBase: number | null;
}

export interface FinanceInvestment {
  id: string;
  user_id: string;
  account_id: string | null;
  name: string;
  ticker: string;
  asset_type: FinanceInvestmentAssetType;
  platform: string;
  currency: string;
  quantity: number;
  avg_cost_unit: number;
  invested_capital: number;
  current_value: number;
  realized_gains: number;
  dividends_received: number;
  operating_expenses: number;
  expected_monthly_yield?: number | null;
  yield_payout_day?: number | null;
  target_allocation_pct: number | null;
  last_valued_at: string;
  notes: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FinanceInvestmentMonthlyPoint {
  month: string; // YYYY-MM
  label: string; // Short localized month label (e.g. "Dic")
  grossYield: number;
  expensesAndLosses: number;
  netCashflow: number;
  paidToAccounts: number;
  contributions: number;
  withdrawals: number;
}

export interface FinanceInvestmentWithMetrics extends FinanceInvestment {
  isProductive: boolean;
  unrealizedGain: number;
  operatingCashflowNet: number;
  totalReturn: number;
  roiPct: number | null;
  paybackPct: number | null;
  investedCapitalInBase: number;
  currentValueInBase: number;
  operatingExpensesInBase: number;
  operatingCashflowNetInBase: number;
  totalReturnInBase: number;
  // Monthly cashflow & payback intelligence (independent of personal spending)
  monthGrossYield: number;
  monthExpensesAndLosses: number;
  monthNetCashflow: number;
  monthPaidToAccounts: number;
  monthGrossYieldInBase: number;
  monthNetCashflowInBase: number;
  monthPaidToAccountsInBase: number;
  avgMonthlyNet: number;
  avgMonthlyNetInBase: number;
  activeMonthsCount: number;
  expectedMonthlyYieldInBase: number | null;
  remainingToPayback: number;
  remainingToPaybackInBase: number;
  estimatedPaybackMonths: number | null;
  monthlyYieldOnCostPct: number | null;
  monthlyHistory: FinanceInvestmentMonthlyPoint[];
}

export interface FinanceRecurringItem {
  id: string;
  user_id: string;
  account_id: string | null;
  kind: FinanceRecurringKind;
  name: string;
  amount: number | null;
  amount_mode: FinanceRecurringAmountMode;
  last_paid_amount: number | null;
  currency: string;
  category_slug: string;
  frequency: FinanceRecurringFrequency;
  billing_day: number | null;
  next_due_date: string;
  reminder_days_before: number[];
  auto_log: boolean;
  total_installments: number | null;
  paid_installments: number;
  last_paid_date: string | null;
  notes: string;
  status: FinanceRecurringStatus;
  created_at: string;
  updated_at: string;
}

export interface FinanceRecurringPaymentRecord {
  id: string;
  tx_date: string;
  amount: number;
  currency: string;
  amount_in_base: number;
  account_id: string | null;
  account_label: string | null;
  description: string;
}

export interface FinanceRecurringWithMetrics extends FinanceRecurringItem {
  isVariable: boolean;
  effectiveAmount: number;
  isEstimated: boolean;
  daysUntilDue: number;
  monthlyNormalizedInBase: number;
  amountInBase: number;
  accountLabel: string | null;
  recentPayments?: FinanceRecurringPaymentRecord[];
}

export interface FinanceDebt {
  id: string;
  user_id: string;
  creditor: string;
  title: string;
  category: FinanceDebtCategory;
  currency: string;
  original_amount: number;
  remaining_balance: number;
  due_date: string | null;
  monthly_payment: number | null;
  reminder_days_before: number[];
  status: FinanceDebtStatus;
  notes: string;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinanceDebtWithMetrics extends FinanceDebt {
  remainingInBase: number;
  originalInBase: number;
  paidAmount: number;
  progressPct: number;
  daysUntilDue: number | null;
}

export interface FinanceReceivable {
  id: string;
  user_id: string;
  client_name: string;
  project_title: string;
  category: FinanceReceivableCategory;
  currency: string;
  original_amount: number;
  received_amount: number;
  remaining_amount: number;
  expected_date: string | null;
  status: FinanceReceivableStatus;
  reminder_days_before: number[];
  notes: string;
  is_invoiced?: boolean;
  invoice_source?: FinanceInvoiceSource;
  collected_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FinanceReceivableWithMetrics extends FinanceReceivable {
  remainingInBase: number;
  originalInBase: number;
  receivedInBase: number;
  progressPct: number;
  daysUntilExpected: number | null;
}

export interface FinanceTransaction {
  id: string;
  user_id: string;
  tx_type: FinanceTxType;
  amount: number;
  currency: string;
  fx_rate_to_base: number;
  amount_in_base: number;
  tx_date: string;
  account_id: string | null;
  counterparty_account_id: string | null;
  investment_id: string | null;
  recurring_item_id: string | null;
  debt_id: string | null;
  receivable_id?: string | null;
  category_slug: string;
  merchant: string;
  description: string;
  tags: string[];
  is_invoiced?: boolean;
  invoice_source?: FinanceInvoiceSource;
  invoice_reference?: string;
  metadata?: Record<string, unknown>;
  source: FinanceTxSource;
  created_at: string;
  updated_at: string;
}

export interface FinanceSatDeclaration {
  id: string;
  user_id: string;
  period_month: string; // YYYY-MM
  invoiced_subscriptions_gtq: number;
  invoiced_developments_gtq: number;
  invoiced_other_gtq: number;
  total_invoiced_gtq: number;
  tax_rate_pct: number;
  estimated_tax_gtq: number;
  paid_tax_gtq: number | null;
  status: SatDeclarationStatus;
  sat_form_reference: string;
  declared_at: string | null;
  tax_tx_id: string | null;
  receipt_storage_path: string;
  receipt_file_name: string;
  receipt_mime_type: string;
  receipt_uploaded_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface FinanceSatMonthlySummary {
  periodMonth: string; // YYYY-MM
  periodLabel: string; // e.g. "Diciembre 2026"
  invoicedSubscriptionsGtq: number;
  invoicedDevelopmentsGtq: number;
  invoicedOtherGtq: number;
  totalInvoicedGtq: number;
  uninvoicedIncomeGtq: number;
  invoicedTxCount: number;
  taxRatePct: number;
  estimatedTaxGtq: number;
  status: SatDeclarationStatus;
  paidTaxGtq: number | null;
  satFormReference: string;
  declaredAt: string | null;
  declaration: FinanceSatDeclaration | null;
}

export interface FinanceSatOverview {
  enabled: boolean;
  regime: SatTaxRegime;
  taxRatePct: number;
  reminderDays: number[];
  recurrenteInvoiceMode: RecurrenteInvoiceMode;
  recurrenteAccountId: string | null;
  recurrenteAccountName: string | null;
  recurrentePendingWithdrawalGtq: number;
  currentMonth: FinanceSatMonthlySummary;
  previousMonth: FinanceSatMonthlySummary;
  recentDeclarations: FinanceSatDeclaration[];
}

export interface FinanceCategoryAggregate {
  slug: string;
  name: string;
  kind: "expense" | "income";
  totalInBase: number;
  txCount: number;
  sharePct: number;
  monthlyBudget: number | null;
}

export interface FinanceUpcomingObligation {
  id: string;
  kind: "card_payment" | "card_cutoff" | "recurring_due" | "debt_due";
  title: string;
  subtitle: string;
  dueDate: string;
  daysUntil: number;
  amount: number;
  currency: string;
  amountInBase: number;
  secondaryAmount?: number | null;
  secondaryCurrency?: string | null;
  minimumAmount?: number | null;
  secondaryMinimumAmount?: number | null;
  isMinimumPaid?: boolean;
  needsFreshCapture?: boolean;
  isVariable?: boolean;
  amountMode?: FinanceRecurringAmountMode;
  lastPaidAmount?: number | null;
  urgency: "due_today" | "urgent_48h" | "upcoming_5d" | "safe";
  isPaid: boolean;
  targetId: string;
  cycleKey: string | null;
}

export interface FinanceCurrencyDebtBreakdown {
  currency: string;
  nativeTotal: number;
  equivalentInBase: number;
  fxRateToBase: number;
}

export const STEWARDSHIP_STAGE_CODES = [
  "CRISIS_STABILIZATION",
  "CARD_ELIMINATION",
  "PEOPLE_DEBTS",
  "EMERGENCY_BUFFER",
  "WEALTH_BUILDING",
  "OPTIONS_TRADING_READY",
] as const;
export type StewardshipStageCode = (typeof STEWARDSHIP_STAGE_CODES)[number];

export interface StewardshipStageMeta {
  code: StewardshipStageCode;
  stageNumber: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  shortTitle: string;
  goalSummary: string;
}

export interface PriorityPaymentItem {
  id: string;
  rank: number;
  bucket:
    | "card_minimum"
    | "card_overlimit"
    | "recurring_essential"
    | "person_installment"
    | "card_contado"
    | "card_principal"
    | "person_snowball";
  targetKind: "card" | "debt" | "recurring";
  targetId: string;
  label: string;
  amountInBase: number;
  dueDate: string | null;
  daysUntil: number | null;
  reason: string;
}

export interface StewardshipInvestingGate {
  etfStocksUnlocked: boolean;
  optionsRealCapitalUnlocked: boolean;
  paperTradingRecommended: boolean;
  remainingDebtToUnlockInBase: number;
  remainingEmergencyToUnlockInBase: number;
  suggestedRealOptionsCapInBase: number;
  overallProgressPct: number;
  gateMessage: string;
}

export interface StewardshipSnapshot {
  asOfDate: string;
  baseCurrency: string;
  stage: StewardshipStageMeta;
  nextStageMilestone: string;
  monthlyEssentialExpenses: number;
  essentialReserveTargetInBase: number;
  emergencyFundTargetInBase: number;
  givingPct: number;
  liquidAssetsInBase: number;
  totalCardDebtInBase: number;
  totalGeneralDebtInBase: number;
  totalDebtInBase: number;
  hasOverLimitCards: boolean;
  obligations14dInBase: number;
  unpaidCardMinimums30dInBase: number;
  unpaidCardContado30dInBase: number;
  freeCashAbove14dInBase: number;
  priorityQueue: PriorityPaymentItem[];
  investingGate: StewardshipInvestingGate;
}

export interface IncomeAllocationStep {
  id: string;
  order: number;
  bucket:
    | "giving"
    | "essential_reserve"
    | "card_minimum"
    | "recurring_essential"
    | "person_installment"
    | "card_overlimit"
    | "card_contado"
    | "card_principal"
    | "person_snowball"
    | "emergency_fund"
    | "etf_stocks"
    | "options_capital";
  label: string;
  targetKind: "giving" | "reserve" | "card" | "debt" | "recurring" | "investment" | "options";
  targetId: string | null;
  allocatedInBase: number;
  remainingCashAfterInBase: number;
  impactNote: string;
}

export interface IncomeAllocationPlan {
  incomingAmountInBase: number;
  isNewIncome: boolean;
  givingPctApplied: number;
  totalAllocatedInBase: number;
  unallocatedRemainderInBase: number;
  steps: IncomeAllocationStep[];
}

export type SpendGuardVerdict =
  | "NO_RECOMENDADO"
  | "SOLO_SI_GENERA_INGRESO"
  | "APROBADO_CON_CAUTELA";

export interface SpendGuardResult {
  amountInBase: number;
  verdict: SpendGuardVerdict;
  headline: string;
  reason: string;
  suggestedAlternative: string;
  liquidBeforeInBase: number;
  liquidAfterInBase: number;
  obligations14dInBase: number;
  safetyMarginAfterInBase: number;
}

export interface FinanceCoachBriefing {
  headline: string;
  stewardshipPerspective: string;
  priorityActions: Array<{
    title: string;
    amountLabel: string;
    why: string;
  }>;
  watchouts: string[];
  incomeMilestone: string;
}

export interface FinanceCoachReport {
  id: string;
  user_id: string;
  trigger_kind: "scheduled" | "manual" | "income_event";
  stage_code: StewardshipStageCode;
  execution_id: string | null;
  snapshot: StewardshipSnapshot;
  briefing: FinanceCoachBriefing;
  created_at: string;
}

export interface TradingBridgeSummary {
  openTradesCount: number;
  openPremiumUsd: number;
  openPremiumInBase: number;
  monthRealizedPnlUsd: number;
  monthRealizedPnlInBase: number;
  allTimeRealizedPnlUsd: number;
  allTimeRealizedPnlInBase: number;
}

export interface FinanceMonthlyCashflowPoint {
  month: string; // YYYY-MM
  label: string; // Short localized month label (e.g. "Dic")
  incomeInBase: number;
  expenseInBase: number;
  debtPaymentsInBase: number;
  netInBase: number;
}

export interface FinanceOverviewPayload {
  month: string; // YYYY-MM
  today: string; // YYYY-MM-DD
  preferences: FinancePreferences;
  accounts: FinanceAccountWithCycle[];
  categories: FinanceCategoryRow[];
  transactions: FinanceTransaction[];
  recurring: FinanceRecurringWithMetrics[];
  investments: FinanceInvestmentWithMetrics[];
  debts: FinanceDebtWithMetrics[];
  receivables?: FinanceReceivableWithMetrics[];
  savingsGoals?: FinanceSavingsGoalWithMetrics[];
  previousMonthExpenseByCategory?: Record<string, number>;
  tradingBridge: TradingBridgeSummary;
  upcomingObligations: FinanceUpcomingObligation[];
  monthlyTrend?: FinanceMonthlyCashflowPoint[];
  bestCardToday: {
    accountId: string;
    name: string;
    last4: string;
    daysOfFinancing: number;
    nextCutOffDate: string;
  } | null;
  summary: {
    monthIncomeInBase: number;
    monthExpenseInBase: number;
    monthInvestmentYieldInBase: number;
    monthNetCashflowInBase: number;
    monthDebtPaymentsInBase: number;
    monthRealCashflowInBase: number;
    liquidAssetsInBase: number;
    totalCardDebtInBase: number;
    totalLoanDebtInBase: number;
    totalGeneralDebtInBase: number;
    totalDebtInBase: number;
    totalReceivablesInBase?: number;
    receivables30dInBase?: number;
    totalCardContadoInBase: number;
    totalCardMinimumInBase: number;
    debtByCurrency: FinanceCurrencyDebtBreakdown[];
    totalInvestmentsValueInBase: number;
    totalInvestmentsCostInBase: number;
    totalInvestmentsReturnInBase: number;
    monthlyRecurringExpensesInBase: number;
    monthlyFixedRecurringInBase?: number;
    monthlyVariableEstimateInBase?: number;
    monthlyRecurringIncomeInBase: number;
    upcomingUnpaid30dInBase: number;
    projectedFreeLiquidityInBase: number;
    monthReconciliationNetInBase?: number;
    monthInvestmentGainsInBase?: number;
    monthInvestmentLossesInBase?: number;
    monthInvestmentExpensesInBase?: number;
    monthInvestmentNetPnlInBase?: number;
    portfolioAvgMonthlyCashflowInBase?: number;
    portfolioExpectedMonthlyCashflowInBase?: number;
    portfolioCumulativeCashflowNetInBase?: number;
    portfolioMonthPaidToAccountsInBase?: number;
    netWorthInBase: number;
  };
  expensesByCategory: FinanceCategoryAggregate[];
  incomeByCategory: FinanceCategoryAggregate[];
  satOverview?: FinanceSatOverview;
}

export function normalizeCurrencyCode(raw?: string | null, fallback = "GTQ"): string {
  const clean = (raw ?? "").trim().toUpperCase();
  if (!clean) return fallback;
  if (clean === "Q" || clean === "QUETZAL" || clean === "QUETZALES" || clean === "GTQ") {
    return "GTQ";
  }
  if (clean === "$" || clean === "DOLAR" || clean === "DOLARES" || clean === "USD") {
    return "USD";
  }
  if (clean === "MXN" || clean === "PESO" || clean === "PESOS") {
    return "MXN";
  }
  if (clean === "EUR" || clean === "EURO" || clean === "EUROS" || clean === "€") {
    return "EUR";
  }
  if (/^[A-Z]{3}$/.test(clean)) return clean;
  return fallback;
}

export function currencySymbol(currency: string): string {
  const code = currency.trim().toUpperCase();
  if (code === "GTQ") return "Q";
  if (code === "USD") return "$";
  if (code === "MXN") return "MX$";
  if (code === "EUR") return "€";
  return `${code} `;
}

export function formatMoney(
  amount: number,
  currency = "GTQ",
  options?: { signed?: boolean; compact?: boolean }
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? "-" : options?.signed && safe > 0 ? "+" : "";
  const abs = Math.abs(safe);
  const sym = currencySymbol(currency);

  if (options?.compact && abs >= 10_000) {
    const formatted = new Intl.NumberFormat("es-GT", {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(abs);
    return `${sign}${sym}${formatted}`;
  }

  const formatted = new Intl.NumberFormat("es-GT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}${sym}${formatted}`;
}

export function formatAccountDisplayName(account: {
  name: string;
  last4?: string;
}): string {
  const last4 = (account.last4 ?? "").trim();
  if (!last4) return account.name;
  if (account.name.includes(last4)) return account.name;
  return `${account.name} ••••${last4}`;
}
