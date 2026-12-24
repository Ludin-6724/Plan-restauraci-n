import { describe, expect, it } from "vitest";
import { resolveContextScope, type AgentContextScope } from "../context-scope";
import {
  BOSQUE_AGENT_RESPONSE_SCHEMA,
  MAX_CONSTRAINED_SCHEMA_OPS,
  MAX_CONSTRAINED_SCHEMA_PROPERTIES,
  buildAgentResponseSchema,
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
});
