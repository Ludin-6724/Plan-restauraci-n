import { describe, expect, it } from "vitest";
import {
  applySimulatorCommand,
  computeDebtSnowballPreview,
  computeSimulatorMetrics,
  createInitialSimulatorState,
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
});
