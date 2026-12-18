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
});
