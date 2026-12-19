import { describe, expect, it } from "vitest";
import {
  bosqueOperationSchema,
  type AgentContextCatalogs,
  type BosqueOperation,
} from "../../types/bosque-operations";
import { normalizeBosqueOperation } from "../prompt-and-schema";
import { buildBosqueActionDraft } from "../map-to-domain";

const CATALOGS: AgentContextCatalogs = {
  today: "2026-12-18",
  coolOffActive: false,
  coolOffReason: "",
  maxRiskPerTradeUsd: 300,
  alerts: [],
  trades: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      status: "OPEN",
      strategyType: "LONG_CALL",
      direction: "BULLISH",
      horizon: "SWING",
      longStrike: 260,
      shortStrike: null,
      strikeLabel: "260C",
      expirationDate: "2027-01-15",
      dteAtDecision: 28,
      entryLimitMid: 4.2,
      entryFillPrice: 4.2,
      contractsRecommended: 2,
      contractsOpened: 2,
      partialContractsClosed: 0,
      partialTaken: false,
      underlyingPriceAtEntry: 258.5,
      invalidationUnderlyingPrice: 254.0,
      partialTargetPrice40: 5.88,
      partialTargetPrice50: 6.3,
      lastCheckedOptionPrice: null,
      lastCheckinAt: null,
      realizedPnlUsd: null,
      thesisNotes: "",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      symbol: "NVDA",
      status: "PLANNED",
      strategyType: "LONG_CALL",
      direction: "BULLISH",
      horizon: "SWING",
      longStrike: 145,
      shortStrike: null,
      strikeLabel: "145C",
      expirationDate: "2027-01-15",
      dteAtDecision: 28,
      entryLimitMid: 3.1,
      entryFillPrice: null,
      contractsRecommended: 2,
      contractsOpened: 0,
      partialContractsClosed: 0,
      partialTaken: false,
      underlyingPriceAtEntry: 142.0,
      invalidationUnderlyingPrice: 138.0,
      partialTargetPrice40: 4.34,
      partialTargetPrice50: 4.65,
      lastCheckedOptionPrice: null,
      lastCheckinAt: null,
      realizedPnlUsd: null,
      thesisNotes: "",
    },
  ],
  routineItems: [
    {
      key: "agua_luz",
      label: "Agua + luz",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
    {
      key: "oracion",
      label: "Oración breve y honesta",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
    {
      key: "pilar_gratitud",
      label: "Pilar 2 · Programación de la gratitud (5 min)",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
  ],
};

describe("bosqueOperationSchema + buildBosqueActionDraft", () => {
  it("enforces discriminated sub-object presence via Zod superRefine", () => {
    const invalid = bosqueOperationSchema.safeParse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar AAPL",
      date: "2026-12-18",
      trade_health_data: null,
    });
    expect(invalid.success).toBe(false);
  });

  it("resolves trade alias ('appl') for TRADE_HEALTH_CHECK and marks READY when price is given", () => {
    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar rentabilidad de AAPL a $5.10",
      date: "2026-12-18",
      trade_health_data: {
        trade_ref: "appl",
        current_option_price: 5.1,
        current_underlying_price: 261,
        user_note: "¿sigue rentable?",
      },
    });

    const draft = buildBosqueActionDraft(op, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.resolvedTrade?.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(draft.missingFields).toHaveLength(0);
  });

  it("detects multi-strike ambiguity when 2 open trades share the same symbol", () => {
    const catalogsWithDup: AgentContextCatalogs = {
      ...CATALOGS,
      trades: [
        ...CATALOGS.trades,
        {
          ...CATALOGS.trades[0]!,
          id: "33333333-3333-4333-8333-333333333333",
          longStrike: 265,
          strikeLabel: "265C",
        },
      ],
    };

    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar AAPL",
      date: "2026-12-18",
      trade_health_data: {
        trade_ref: "AAPL",
        current_option_price: 5.1,
      },
    });

    const draft = buildBosqueActionDraft(op, catalogsWithDup);
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("trade_ref");
    expect(draft.ambiguousCandidates).toEqual(["AAPL 260C", "AAPL 265C"]);
  });

  it("blocks inverted BULLISH invalidation stop on CONFIRM_FILL", () => {
    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_UPDATE",
      confidence: "HIGH",
      human_summary: "Confirmar compra NVDA",
      date: "2026-12-18",
      trade_update_data: {
        trade_ref: "NVDA",
        sub_action: "CONFIRM_FILL",
        entry_fill_price: 3.15,
        contracts_opened: 2,
        invalidation_underlying_price: 150.0, // INVALID: above 142 spot for BULLISH
      },
    });

    const draft = buildBosqueActionDraft(op, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("invalidation_underlying_price");
    expect(draft.warnings.length).toBeGreaterThan(0);
  });

  it("resolves routine items accent-insensitively and strips unrelated sub-objects in normalizer", () => {
    const raw = bosqueOperationSchema.parse({
      operation_type: "ROUTINE_LOG",
      confidence: "HIGH",
      human_summary: "Marcar oración hecha",
      date: "2026-12-18",
      routine_data: {
        sub_action: "SET_STATUS",
        item_ref: "oracion",
        status: "done",
      },
      exercise_data: {
        minutes: 30,
      },
    });

    const normalized = normalizeBosqueOperation(raw, "2026-12-18");
    expect(normalized.exercise_data).toBeNull();

    const draft = buildBosqueActionDraft(normalized, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.resolvedRoutineItem?.key).toBe("oracion");
  });

  it("maps IBKR order screenshot into TRADE_CREATE, asks for technical stop, and becomes READY once patched", () => {
    const missingStopOp = bosqueOperationSchema.parse({
      state: "MISSING_DATA",
      missing_fields: ["invalidation_underlying_price"],
      operation_type: "TRADE_CREATE",
      confidence: "HIGH",
      human_summary: "Registrar compra AAPL Jan 15 '27 $335 Call (1 ct @ $10.35)",
      date: "2026-12-18",
      trade_create_data: {
        symbol: "aapl",
        option_type: "CALL",
        strike: 335,
        expiration_date: "2027-01-15",
        contracts: 1,
        entry_fill_price: 10.35,
        limit_price: 10.68,
        target_exit_price: 15.49,
        current_option_price: 10.0,
        is_paper_trade: true,
        invalidation_underlying_price: null,
      },
    });

    const normalized = normalizeBosqueOperation(missingStopOp, "2026-12-18");
    expect(normalized.trade_create_data?.symbol).toBe("AAPL");

    const draftMissing = buildBosqueActionDraft(normalized, CATALOGS);
    expect(draftMissing.isReadyToConfirm).toBe(false);
    expect(draftMissing.missingFields).toEqual(["invalidation_underlying_price"]);
    expect(draftMissing.warnings.some((w) => w.includes("Paper Trading"))).toBe(true);
    expect(draftMissing.detailRows.some((r) => r.value.includes("$15.49"))).toBe(true);

    // Simulate user typing technical stop inline on DraftCard or via fast-path
    const patchedOp: BosqueOperation = {
      ...draftMissing.operation,
      trade_create_data: {
        ...draftMissing.operation.trade_create_data!,
        invalidation_underlying_price: 245,
      },
    };
    const draftReady = buildBosqueActionDraft(patchedOp, CATALOGS);
    expect(draftReady.isReadyToConfirm).toBe(true);
    expect(draftReady.missingFields).toHaveLength(0);
    expect(draftReady.title).toBe("Abrir AAPL $335C");
  });
});
