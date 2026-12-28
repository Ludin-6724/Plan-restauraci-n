import { describe, expect, it } from "vitest";
import {
  SIMULATED_OCR_RECEIPT,
  applySimulatedOcrReceipt,
  applySimulatorCommand,
  computeDebtSnowballPreview,
  computeSimulatorMetrics,
  createInitialSimulatorState,
  formatGtq,
  formatUsd,
  parseSimulatorCommand,
} from "../simulator-engine";

describe("simulator-engine", () => {
  it("parses GTQ card expenses and updates card debt + free 30d liquidity", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);

    const parsed = parseSimulatorCommand("Gasté Q85 en almuerzo con BAC");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.command.kind).toBe("expense");
    expect(parsed.command.currency).toBe("GTQ");
    expect(parsed.command.amount).toBe(85);
    expect(parsed.command.cardId).toBe("bac");
    expect(parsed.command.category).toBe("Alimentación");

    const { nextState, movement } = applySimulatorCommand(
      initial,
      parsed.command,
      "sim-1"
    );
    const after = computeSimulatorMetrics(nextState);

    expect(after.liquidCapitalGtq).toBe(before.liquidCapitalGtq);
    expect(after.totalCardDebtGtq).toBeCloseTo(before.totalCardDebtGtq + 85, 2);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq - 85, 2);
    expect(movement.merchant).toBe("Almuerzo");
  });

  it("parses USD expenses using the configured GTQ exchange rate", () => {
    const parsed = parseSimulatorCommand("Compré $20 en Amazon con BAC");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.command.currency).toBe("USD");
    expect(parsed.command.amount).toBe(20);
    expect(parsed.command.amountGtq).toBeCloseTo(155, 2);
    expect(parsed.command.cardId).toBe("bac");
  });

  it("parses incomes and increases liquid capital + free 30d liquidity", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);

    const parsed = parseSimulatorCommand("Me pagaron Q3,200 del proyecto web");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.command.kind).toBe("income");
    expect(parsed.command.amountGtq).toBe(3200);

    const { nextState } = applySimulatorCommand(initial, parsed.command, "sim-2");
    const after = computeSimulatorMetrics(nextState);

    expect(after.liquidCapitalGtq).toBeCloseTo(before.liquidCapitalGtq + 3200, 2);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq + 3200, 2);
  });

  it("parses card payments reducing both liquid capital and card debt (net 30d neutral)", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);

    const parsed = parseSimulatorCommand("Aboné Q1,200 a mi tarjeta BAC");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.command.kind).toBe("card_payment");
    expect(parsed.command.cardId).toBe("bac");

    const { nextState } = applySimulatorCommand(initial, parsed.command, "sim-3");
    const after = computeSimulatorMetrics(nextState);

    expect(after.liquidCapitalGtq).toBeCloseTo(before.liquidCapitalGtq - 1200, 2);
    expect(after.totalCardDebtGtq).toBeCloseTo(before.totalCardDebtGtq - 1200, 2);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq, 2);
  });

  it("returns a helpful Spanish hint when input has no numeric amount", () => {
    const parsed = parseSimulatorCommand("Hola, quiero probar esto");
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.hint.toLowerCase()).toContain("monto");
  });

  it("calculates real interest and month savings for extra monthly card payments", () => {
    const preview = computeDebtSnowballPreview(3750, 500);
    expect(preview.acceleratedMonths).toBeLessThan(preview.baseMonths);
    expect(preview.monthsSaved).toBeGreaterThan(0);
    expect(preview.interestSavedGtq).toBeGreaterThan(0);
  });

  it("classifies 'Pagué Q350 de internet con mi tarjeta BAC' as an expense, not a card payment", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);
    const parsed = parseSimulatorCommand("Pagué Q350 de internet con mi tarjeta BAC");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.command.kind).toBe("expense");
    expect(parsed.command.cardId).toBe("bac");
    expect(parsed.command.category).toBe("Servicios");
    expect(parsed.command.merchant).toBe("Internet");

    const { nextState } = applySimulatorCommand(initial, parsed.command, "sim-exp-card");
    const after = computeSimulatorMetrics(nextState);
    expect(after.totalCardDebtGtq).toBeCloseTo(before.totalCardDebtGtq + 350, 2);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq - 350, 2);
  });

  it("cascades GTQ card overpayment into USD card balance and caps outflow at settled debt", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);

    // BAC initial debt: Q2,140 + US$120 * 7.75 = Q3,070
    const parsed = parseSimulatorCommand("Aboné Q3,000 a mi tarjeta BAC");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const { nextState } = applySimulatorCommand(initial, parsed.command, "sim-cascade");
    const after = computeSimulatorMetrics(nextState);
    const bac = nextState.cards.find((c) => c.id === "bac")!;

    expect(bac.balanceGtq).toBe(0);
    expect(bac.balanceUsd).toBeLessThan(120);
    expect(after.liquidCapitalGtq).toBeCloseTo(before.liquidCapitalGtq - 3000, 2);
    expect(after.totalCardDebtGtq).toBeCloseTo(before.totalCardDebtGtq - 3000, 1);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq, 1);

    // Paying more than total BAC debt (Q5,000 > Q3,070) must not erase extra capital
    const over = parseSimulatorCommand("Aboné Q5,000 a mi tarjeta BAC");
    expect(over.ok).toBe(true);
    if (!over.ok) return;
    const { nextState: capped } = applySimulatorCommand(initial, over.command, "sim-cap");
    const afterCap = computeSimulatorMetrics(capped);
    expect(afterCap.liquidCapitalGtq).toBeCloseTo(before.liquidCapitalGtq - 3070, 2);
    expect(afterCap.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq, 2);
  });

  it("updates BI Clásica balances and KPIs when applying the simulated OCR receipt", () => {
    const initial = createInitialSimulatorState();
    const before = computeSimulatorMetrics(initial);
    const { nextState, deltaGtq } = applySimulatedOcrReceipt(initial, "ocr-1");
    const after = computeSimulatorMetrics(nextState);
    const bi = nextState.cards.find((c) => c.id === "bi")!;

    expect(bi.balanceGtq).toBe(SIMULATED_OCR_RECEIPT.balanceGtq);
    expect(bi.balanceUsd).toBe(SIMULATED_OCR_RECEIPT.balanceUsd);
    expect(deltaGtq).toBeCloseTo(2040 - 680, 2);
    expect(after.totalCardDebtGtq).toBeCloseTo(before.totalCardDebtGtq + deltaGtq, 2);
    expect(after.freeLiquidity30dGtq).toBeCloseTo(before.freeLiquidity30dGtq - deltaGtq, 2);
    expect(before.totalAvailableGtq).toBe(9250);
    expect(before.totalCommittedGtq).toBe(5700);
    expect(before.dailySafeToSpendGtq).toBeCloseTo(3550 / 30, 2);
    expect(before.recommendedCardName).toBe("BI Clásica");
  });

  it("preserves apostrophes and ampersands in merchants and uses typographic minus", () => {
    const mc = parseSimulatorCommand("Gasté Q85 en McDonald's");
    expect(mc.ok).toBe(true);
    if (mc.ok) expect(mc.command.merchant).toBe("McDonald's");

    const cafe = parseSimulatorCommand("Gasté Q60 en Café & Pan");
    expect(cafe.ok).toBe(true);
    if (cafe.ok) expect(cafe.command.merchant).toBe("Café & Pan");

    expect(formatGtq(-120)).toBe("\u2212Q120.00");
    expect(formatUsd(-15)).toBe("\u2212US$15.00");
  });
});
