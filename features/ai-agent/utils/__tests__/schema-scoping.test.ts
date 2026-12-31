import { describe, expect, it } from "vitest";
import {
  resolveContextScope,
  resolveFinanceSaasAgentScope,
  type AgentContextScope,
} from "../context-scope";
import {
  BOSQUE_AGENT_RESPONSE_SCHEMA,
  MAX_CONSTRAINED_SCHEMA_OPS,
  MAX_CONSTRAINED_SCHEMA_PROPERTIES,
  STATIC_AGENT_RULES,
  buildAgentResponseSchema,
  buildScopedAgentRules,
  countSchemaProperties,
  normalizeBosqueOperation,
} from "../prompt-and-schema";
import { isSchemaTooComplexError } from "../../services/agent-router";
import { bosqueOperationSchema } from "../../types/bosque-operations";

describe("Gemini scoped responseSchema builder & FSM guardrails", () => {
  it("documents that the full monolithic schema exceeds the constrained FSM budget", () => {
    const fullCount = countSchemaProperties(BOSQUE_AGENT_RESPONSE_SCHEMA);
    expect(fullCount).toBeGreaterThan(MAX_CONSTRAINED_SCHEMA_PROPERTIES);
  });

  it("produces a compact scoped schema for pending Vercel subscription debt messages", () => {
    const scope = resolveContextScope({
      message: "tengo una deuda pendiente de 30 dólares en Vercel",
    });
    expect(scope.finance).toBe(true);
    expect(scope.compactOverview).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.schema).toBeDefined();
    expect(built.activeOperations.length).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_OPS
    );
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );
    expect(built.activeOperations).toContain("FINANCE_RECURRING");
    expect(built.activeOperations).toContain("FINANCE_ACCOUNT");
    expect(built.activeOperations).toContain("FINANCE_DEBT");
    expect(built.activeOperations).toContain("MEMORY_SAVE");

    const opProps = built.schema?.properties?.operations?.items?.properties ?? {};
    expect(opProps.finance_recurring_data).toBeDefined();
    expect(opProps.finance_account_data).toBeDefined();
    expect(opProps.finance_debt_data).toBeDefined();
    expect(opProps.memory_save_data).toBeDefined();
    expect(opProps.trade_create_data).toBeUndefined();
    expect(opProps.calendar_event_data).toBeUndefined();
    expect(opProps.book_note_data).toBeUndefined();
  });

  it("keeps single-domain trading, calendar, reflection, and spend scopes within FSM budget", () => {
    const messages = [
      "Compré 10 calls de NVDA strike 140 vencimiento enero",
      "Recuérdame mañana a las 3pm llamar al contador",
      "Hoy tuve un episodio de ansiedad nivel 7 antes de la reunión",
      "¿Cuántos tokens de Gemini he consumido este mes?",
    ];

    for (const message of messages) {
      const scope = resolveContextScope({ message });
      const built = buildAgentResponseSchema(scope);
      expect(built.mode).toBe("scoped");
      expect(built.schema).toBeDefined();
      expect(built.activeOperations.length).toBeLessThanOrEqual(
        MAX_CONSTRAINED_SCHEMA_OPS
      );
      expect(built.propertyCount).toBeLessThanOrEqual(
        MAX_CONSTRAINED_SCHEMA_PROPERTIES
      );
      expect(built.activeOperations).toContain("MEMORY_SAVE");
    }
  });

  it("switches to json_only mode for compactOverview and untagged multimodal captures", () => {
    const overviewScope = resolveContextScope({ message: "¿Cómo voy hoy?" });
    expect(overviewScope.compactOverview).toBe(true);
    const overviewBuilt = buildAgentResponseSchema(overviewScope);
    expect(overviewBuilt.mode).toBe("json_only");
    expect(overviewBuilt.schema).toBeUndefined();

    const imageScope = resolveContextScope({
      message: "Registra esto",
      hasImage: true,
    });
    expect(imageScope.compactOverview).toBe(true);
    const imageBuilt = buildAgentResponseSchema(imageScope);
    expect(imageBuilt.mode).toBe("json_only");
    expect(imageBuilt.schema).toBeUndefined();
  });

  it("drops to json_only when combined multi-domain scopes exceed the op/property budget", () => {
    const heavyScope: AgentContextScope = {
      trading: true,
      routines: true,
      activity: true,
      reflection: true,
      calendar: true,
      responsibilities: true,
      palabra: false,
      partner: false,
      settings: false,
      progress: false,
      spend: false,
      finance: true,
      compactOverview: false,
    };

    const built = buildAgentResponseSchema(heavyScope);
    expect(built.mode).toBe("json_only");
    expect(built.schema).toBeUndefined();
  });

  it("detects Gemini FSM state-limit 400 errors and ignores unrelated failures", () => {
    const exactGeminiError = new Error(
      '{"error":{"code":400,"message":"The specified schema produces a constraint that has too many states for serving. Typical causes of this error are schemas with lots of text","status":"INVALID_ARGUMENT"}}'
    );
    expect(isSchemaTooComplexError(exactGeminiError)).toBe(true);
    expect(isSchemaTooComplexError(new Error("503 Service Unavailable"))).toBe(false);
    expect(isSchemaTooComplexError(new Error("400 Invalid API key"))).toBe(false);
  });

  it("accepts omitted confidence/date in JSON-only responses and normalizes them safely", () => {
    const parsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_RECURRING",
      human_summary: "Suscripción pendiente Vercel $30 USD",
      finance_recurring_data: {
        sub_action: "CREATE",
        kind: "subscription",
        name: "Vercel",
        amount: 30,
        currency: "USD",
      },
    });

    expect(parsed.confidence).toBe("MEDIUM");
    expect(parsed.date).toBe("");

    const normalized = normalizeBosqueOperation(parsed, "2026-12-24", {
      rawMessage: "tengo una deuda pendiente de 30 dólares en Vercel",
    });
    expect(normalized.date).toBe("2026-12-24");
    expect(normalized.finance_recurring_data?.currency).toBe("USD");
    expect(normalized.finance_recurring_data?.category_slug).toBe("suscripciones");
  });

  it("keeps Banrural savings account creation in finance-only scoped mode even after mentioning 'capital'", () => {
    const scope = resolveContextScope({
      message: "Registra que tengo Q77.15 en cuenta de ahorros banrural.",
      recentHistoryText: "Regsita que tengo Q200 en efectivo en mi capital",
    });
    expect(scope.finance).toBe(true);
    expect(scope.trading).toBe(false);
    expect(scope.compactOverview).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.schema).toBeDefined();
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );
  });

  it("coerces Flash-Lite sentinel zeroes and Spanish account_type aliases without parse_error", () => {
    const parsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_ACCOUNT",
      human_summary: "Crear cuenta de ahorros Banrural con Q77.15",
      missing_fields: null,
      warnings: null,
      finance_account_data: {
        sub_action: "CREATE",
        name: "Cuenta de Ahorros Banrural",
        account_type: "ahorros",
        institution: "Banrural",
        currency: "GTQ",
        current_balance: 77.15,
        credit_limit: 0,
        cut_off_day: 0,
        payment_due_day: 0,
        paid_amount: 0,
      },
    });

    expect(parsed.missing_fields).toEqual([]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.finance_account_data?.account_type).toBe("savings");
    expect(parsed.finance_account_data?.cut_off_day).toBeNull();
    expect(parsed.finance_account_data?.payment_due_day).toBeNull();
    expect(parsed.finance_account_data?.paid_amount).toBeNull();
    expect(parsed.finance_account_data?.current_balance).toBe(77.15);
  });

  it("does not trigger Calendar scope on 'cuenta llamada ...' and recovers savings account name/type", () => {
    const msg = "apertura a la cuenta llamada ahorros del banrural";
    const scope = resolveContextScope({ message: msg });
    expect(scope.finance).toBe(true);
    expect(scope.calendar).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.schema).toBeDefined();

    // Even if an LLM returns an empty finance_account_data shell, normalizer recovers name + savings type
    const rawParsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_ACCOUNT",
      human_summary: "Aperturar cuenta Ahorros del Banrural",
      finance_account_data: {
        sub_action: "CREATE",
        name: null,
        account_type: null,
        cut_off_day: 15,
        payment_due_day: 5,
      },
    });
    const normalized = normalizeBosqueOperation(rawParsed, "2026-12-24", {
      rawMessage: msg,
    });
    expect(normalized.finance_account_data?.name).toBe("Ahorros del Banrural");
    expect(normalized.finance_account_data?.account_type).toBe("savings");
    expect(normalized.finance_account_data?.cut_off_day).toBeNull();
    expect(normalized.finance_account_data?.payment_due_day).toBeNull();
  });

  it("keeps investment gain/loss turns in finance-only scoped mode and validates RECORD_LOSS", () => {
    const scope = resolveContextScope({
      message: "Esta semana en inversiones me generó 150 dólares de pérdida",
    });
    expect(scope.finance).toBe(true);
    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );

    const parsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_INVESTMENT",
      human_summary: "Pérdida semanal de $150 USD en inversiones",
      finance_investment_data: {
        sub_action: "RECORD_LOSS",
        amount: 150,
        currency: "USD",
      },
    });
    expect(parsed.finance_investment_data?.sub_action).toBe("RECORD_LOSS");
    expect(parsed.finance_investment_data?.amount).toBe(150);
  });

  it("enforces required core keys on all 5 FINANCE_* schemas and shrinks prompt rules on finance-only scope", () => {
    const scope = resolveContextScope({
      message: "agrega 77.15 a mi cuenta de ahorro banrural",
    });
    expect(scope.finance).toBe(true);
    expect(scope.trading).toBe(false);
    expect(scope.calendar).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.propertyCount).toBeLessThanOrEqual(MAX_CONSTRAINED_SCHEMA_PROPERTIES);

    const opProps = built.schema?.properties?.operations?.items?.properties ?? {};
    for (const field of [
      "finance_tx_data",
      "finance_account_data",
      "finance_recurring_data",
      "finance_investment_data",
      "finance_debt_data",
    ]) {
      const req = opProps[field]?.required ?? [];
      expect(req.length).toBeGreaterThanOrEqual(5);
      expect(req).toContain("sub_action");
    }

    const scopedRules = buildScopedAgentRules(scope);
    expect(scopedRules.length).toBeLessThan(STATIC_AGENT_RULES.length * 0.7);
    expect(scopedRules).toContain('"FINANCE_TX"');
    expect(scopedRules).toContain('"FINANCE_ACCOUNT"');
    expect(scopedRules).not.toContain('"TRADE_CREATE"');
    expect(scopedRules).not.toContain('"CALENDAR_EVENT"');
    expect(scopedRules).not.toContain('"BOOK_NOTE"');
  });

  it("recovers hollow SET_BALANCE payloads and converts additive deposit phrases to FINANCE_TX income without falsely guessing unmentioned accounts", () => {
    const knownAccounts = [
      {
        id: "a90e9be9-35fb-4585-8521-70739ac32f7e",
        name: "Ahorros Banrural",
        accountType: "savings" as const,
        institution: "",
        last4: "",
        currency: "GTQ",
        currentBalance: 100,
        creditLimit: null,
        statementBalance: null,
        cutOffDay: null,
        paymentDueDay: null,
        nextDueDate: null,
        daysUntilDue: null,
        isPaidThisCycle: false,
        isDefault: false,
      },
      {
        id: "284cbc3b-360f-448e-b68f-0a1f08f513d1",
        name: "Banrural Sueña Visa",
        accountType: "credit_card" as const,
        institution: "Banrural",
        last4: "",
        currency: "GTQ",
        currentBalance: 4703.38,
        creditLimit: 6400,
        statementBalance: 4703.38,
        cutOffDay: 5,
        paymentDueDay: 31,
        nextDueDate: "2026-12-31",
        daysUntilDue: 7,
        isPaidThisCycle: false,
        isDefault: false,
      },
      {
        id: "8a0399b9-37f7-4911-9ab2-c3e3ebccca23",
        name: "Efectivo",
        accountType: "cash" as const,
        institution: "",
        last4: "",
        currency: "GTQ",
        currentBalance: 200,
        creditLimit: null,
        statementBalance: null,
        cutOffDay: null,
        paymentDueDay: null,
        nextDueDate: null,
        daysUntilDue: null,
        isPaidThisCycle: false,
        isDefault: false,
      },
    ];

    // 1) Exact hollow payload observed from Gemini Flash-Lite on additive phrase
    const hollowParsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_ACCOUNT",
      human_summary: "Agregar Q77.15 a la cuenta Ahorros Banrural",
      finance_account_data: {
        sub_action: "SET_BALANCE",
        account_type: "savings",
        account_ref: null,
        name: null,
        currency: null,
        current_balance: null,
      },
    });
    const additiveNormalized = normalizeBosqueOperation(hollowParsed, "2026-12-24", {
      rawMessage: "agrega 77.15 a mi cuenta de ahorro banrural",
      knownFinanceAccounts: knownAccounts,
    });
    expect(additiveNormalized.operation_type).toBe("FINANCE_TX");
    expect(additiveNormalized.finance_account_data).toBeNull();
    expect(additiveNormalized.finance_tx_data?.tx_type).toBe("income");
    expect(additiveNormalized.finance_tx_data?.amount).toBe(77.15);
    expect(additiveNormalized.finance_tx_data?.currency).toBe("GTQ");
    expect(additiveNormalized.finance_tx_data?.account_ref).toBe("Ahorros Banrural");

    // 2) Explicit absolute phrase stays SET_BALANCE with recovered account & balance
    const absoluteNormalized = normalizeBosqueOperation(hollowParsed, "2026-12-24", {
      rawMessage: "pon el saldo de mi cuenta de ahorro banrural en 77.15",
      knownFinanceAccounts: knownAccounts,
    });
    expect(absoluteNormalized.operation_type).toBe("FINANCE_ACCOUNT");
    expect(absoluteNormalized.finance_account_data?.sub_action).toBe("SET_BALANCE");
    expect(absoluteNormalized.finance_account_data?.account_ref).toBe("Ahorros Banrural");
    expect(absoluteNormalized.finance_account_data?.current_balance).toBe(77.15);
    expect(absoluteNormalized.finance_account_data?.currency).toBe("GTQ");

    // 3) Unmentioned account on expense stays null so UI still asks the user
    const expenseParsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_TX",
      human_summary: "Gasto Q35 en café",
      finance_tx_data: {
        sub_action: "CREATE",
        tx_type: "expense",
        amount: 35,
        currency: "GTQ",
        merchant: "Café",
        account_ref: null,
      },
    });
    const expenseNormalized = normalizeBosqueOperation(expenseParsed, "2026-12-24", {
      rawMessage: "gasté 35 en café",
      knownFinanceAccounts: knownAccounts,
    });
    expect(expenseNormalized.finance_tx_data?.account_ref).toBeNull();
  });

  it("includes lean FINANCE_RECEIVABLE inside the 120-property FSM budget and normalizes CREATE/COLLECT", () => {
    const scope = resolveContextScope({
      message: "Registra que me deben Q3,500 por cobrar de un trabajo",
    });
    expect(scope.finance).toBe(true);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.schema).toBeDefined();
    expect(built.activeOperations).toContain("FINANCE_RECEIVABLE");
    expect(built.activeOperations.length).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_OPS
    );
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );

    const parsed = bosqueOperationSchema.parse({
      operation_type: "FINANCE_RECEIVABLE",
      human_summary: "Cuenta por cobrar Juan Q3,500",
      finance_receivable_data: {
        sub_action: "CREATE",
        client_name: "Juan",
        project_title: "App web",
        amount: 3500,
        currency: "GTQ",
        expected_date: "2027-01-15",
      },
    });
    const normalized = normalizeBosqueOperation(parsed, "2026-12-25");
    expect(normalized.operation_type).toBe("FINANCE_RECEIVABLE");
    expect(normalized.finance_receivable_data?.client_name).toBe("Juan");
    expect(normalized.finance_receivable_data?.amount).toBe(3500);
    expect(normalized.finance_receivable_data?.expected_date).toBe("2027-01-15");
  });

  it("keeps the 2-minute weekly financial close ritual in fast finance-only scoped mode", () => {
    const scope = resolveContextScope({
      message:
        "Iniciemos mi cierre financiero semanal rápido: revisemos mis saldos líquidos, gastos variables pendientes, pagos de los próximos 7 días y cobros por recibir.",
    });
    expect(scope.finance).toBe(true);
    expect(scope.reflection).toBe(false);
    expect(scope.calendar).toBe(false);
    expect(scope.activity).toBe(false);
    expect(scope.compactOverview).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );
  });

  it("isolates Colibrí Finanzas SaaS static prompt rules from Bosque, IBKR, biblical, and owner jargon", () => {
    const financeOnlyScope: AgentContextScope = {
      trading: false,
      routines: false,
      activity: false,
      reflection: false,
      calendar: false,
      responsibilities: false,
      palabra: false,
      partner: false,
      settings: false,
      progress: false,
      spend: false,
      finance: true,
      compactOverview: false,
    };
    const saasRules = buildScopedAgentRules(financeOnlyScope, {
      isSaasCustomer: true,
    });
    expect(saasRules).toContain("Colibrí Finanzas");
    expect(saasRules).toContain("FINANCE_TX");
    expect(saasRules).toContain("FINANCE_ACCOUNT");
    expect(saasRules).toContain("ONBOARDING GUIADO");
    expect(saasRules).toContain("last4");
    expect(saasRules).not.toMatch(/Bosque de Restauración/i);
    expect(saasRules).not.toMatch(/IBKR|TRADING_EXPOSURE|operar opciones/i);
    expect(saasRules).not.toMatch(/WORD_CAPTURE|pasaje bíblico|santuario_nocturno|mayordomía/i);
    expect(saasRules).not.toMatch(/arqueo de caja/i);
  });

  it("activates responsibilities + calendar within FSM budget for '¿qué responsabilidades tengo hoy por hacer?' and keeps SaaS isolated", () => {
    const scope = resolveContextScope({
      message: "¿qué responsabilidades tengo hoy por hacer?",
    });
    expect(scope.responsibilities).toBe(true);
    expect(scope.calendar).toBe(true);
    expect(scope.finance).toBe(false);

    const built = buildAgentResponseSchema(scope);
    expect(built.mode).toBe("scoped");
    expect(built.schema).toBeDefined();
    expect(built.activeOperations).toContain("RESPONSIBILITY_ITEM");
    expect(built.activeOperations).toContain("CALENDAR_EVENT");
    expect(built.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );

    const saasScope = resolveFinanceSaasAgentScope({
      message: "¿qué responsabilidades tengo hoy por hacer?",
    });
    expect(saasScope.responsibilities).toBe(false);
  });

  it("enables CALENDAR_EVENT on demand for SaaS customers while keeping Bosque modules isolated and pure finance turns within schema budget", () => {
    const pureExpenseScope = resolveFinanceSaasAgentScope({
      message: "Gasté Q85 en almuerzo con efectivo",
    });
    expect(pureExpenseScope.finance).toBe(true);
    expect(pureExpenseScope.calendar).toBe(false);
    expect(pureExpenseScope.trading).toBe(false);
    expect(pureExpenseScope.routines).toBe(false);
    expect(pureExpenseScope.palabra).toBe(false);

    const builtFinance = buildAgentResponseSchema(pureExpenseScope);
    expect(builtFinance.mode).toBe("scoped");
    expect(builtFinance.propertyCount).toBeLessThanOrEqual(
      MAX_CONSTRAINED_SCHEMA_PROPERTIES
    );

    const pureCalendarScope = resolveFinanceSaasAgentScope({
      message: "Recuérdame mañana a las 3 pm llamar al contador",
    });
    expect(pureCalendarScope.calendar).toBe(true);
    expect(pureCalendarScope.finance).toBe(false);
    expect(pureCalendarScope.trading).toBe(false);

    const builtCal = buildAgentResponseSchema(pureCalendarScope);
    expect(builtCal.mode).toBe("scoped");
    expect(builtCal.activeOperations).toContain("CALENDAR_EVENT");

    const saasCalRules = buildScopedAgentRules(pureCalendarScope, {
      isSaasCustomer: true,
    });
    expect(saasCalRules).toContain("CALENDAR_EVENT");
    expect(saasCalRules).toContain("Calendario integrado");
    expect(saasCalRules).not.toMatch(/IBKR|TRADE_REMINDER|Bosque de Restauración/i);
  });
});
