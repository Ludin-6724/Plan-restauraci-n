import { describe, expect, it } from "vitest";
import type { AssetActionStep } from "../../types";
import { computeActionPlanMetrics } from "../metrics";
import {
  ENTREGA_B_BLUEPRINT_KEY,
  SAAS_FINANCE_GT_TEMPLATE,
  getBlueprintByKey,
} from "../templates";

function makeStep(overrides: Partial<AssetActionStep> = {}): AssetActionStep {
  return {
    id: overrides.id ?? "step-1",
    plan_id: "plan-1",
    user_id: "user-1",
    phase_number: 0,
    phase_label: "Fase 0 · Validación directa (Q0)",
    title: "Paso de prueba",
    hint: "",
    category: "commercial",
    status: "pending",
    is_weekly_focus: false,
    unlock_blueprint_key: null,
    evidence_note: "",
    sort_order: 1,
    completed_at: null,
    created_at: "2026-12-25T10:00:00.000Z",
    updated_at: "2026-12-25T10:00:00.000Z",
    ...overrides,
  };
}

describe("SAAS_FINANCE_GT_TEMPLATE & blueprint registry", () => {
  it("provides Phase 0 through Phase 4 with at most 3 initial weekly focus steps", () => {
    const focusSteps = SAAS_FINANCE_GT_TEMPLATE.steps.filter((s) => s.is_weekly_focus);
    expect(focusSteps.length).toBe(3);

    const phases = new Set(SAAS_FINANCE_GT_TEMPLATE.steps.map((s) => s.phase_number));
    expect([...phases].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(SAAS_FINANCE_GT_TEMPLATE.target_price_gtq).toBe(49);
    expect(SAAS_FINANCE_GT_TEMPLATE.target_clients).toBe(10);
  });

  it("exposes a complete Entrega B blueprint with deliverables and ready prompt", () => {
    const bp = getBlueprintByKey(ENTREGA_B_BLUEPRINT_KEY);
    expect(bp).not.toBeNull();
    expect(bp!.deliverables.length).toBeGreaterThanOrEqual(5);
    expect(bp!.verificationChecklist.length).toBeGreaterThanOrEqual(3);
    expect(bp!.readyPrompt).toContain("Entrega B");
  });
});

describe("computeActionPlanMetrics", () => {
  it("keeps Entrega B locked while Phase 0 validation gate is pending", () => {
    const steps: AssetActionStep[] = SAAS_FINANCE_GT_TEMPLATE.steps.map((s, idx) =>
      makeStep({
        id: `s-${idx}`,
        phase_number: s.phase_number,
        phase_label: s.phase_label,
        title: s.title,
        category: s.category,
        is_weekly_focus: s.is_weekly_focus,
        unlock_blueprint_key: s.unlock_blueprint_key ?? null,
        sort_order: s.sort_order,
      })
    );

    const m = computeActionPlanMetrics(steps);
    expect(m.progressPct).toBe(0);
    expect(m.phase0Complete).toBe(false);
    expect(m.unlockedBlueprintKeys).toEqual([]);
    expect(m.weeklyFocusActiveSteps).toHaveLength(3);
    expect(m.weeklyFocusOverLimit).toBe(false);
    expect(m.technicalHeavyWarning).toBeNull();
  });

  it("unlocks Entrega B immediately when the Phase 0 validation gate step is checked done", () => {
    const steps: AssetActionStep[] = [
      makeStep({ id: "p0-1", phase_number: 0, status: "pending", sort_order: 1 }),
      makeStep({
        id: "p0-gate",
        phase_number: 0,
        status: "done",
        unlock_blueprint_key: ENTREGA_B_BLUEPRINT_KEY,
        completed_at: "2026-12-26T12:00:00.000Z",
        sort_order: 2,
      }),
    ];

    const m = computeActionPlanMetrics(steps);
    expect(m.unlockedBlueprintKeys).toContain(ENTREGA_B_BLUEPRINT_KEY);
    expect(m.phase0Complete).toBe(false);
    expect(m.commercialDone).toBe(1);
  });

  it("unlocks Entrega B when every non-skipped step in Phase 0 is done", () => {
    const steps: AssetActionStep[] = [
      makeStep({ id: "p0-1", phase_number: 0, status: "done", sort_order: 1 }),
      makeStep({ id: "p0-2", phase_number: 0, status: "skipped", sort_order: 2 }),
      makeStep({
        id: "p1-1",
        phase_number: 1,
        phase_label: "Fase 1 · Entrega B",
        category: "technical",
        status: "pending",
        unlock_blueprint_key: ENTREGA_B_BLUEPRINT_KEY,
        sort_order: 1,
      }),
    ];

    const m = computeActionPlanMetrics(steps);
    expect(m.phase0Complete).toBe(true);
    expect(m.unlockedBlueprintKeys).toContain(ENTREGA_B_BLUEPRINT_KEY);
  });

  it("warns when technical tasks are completed without commercial execution", () => {
    const steps: AssetActionStep[] = [
      makeStep({
        id: "t1",
        category: "technical",
        status: "done",
        completed_at: "2026-12-25T11:00:00.000Z",
      }),
      makeStep({
        id: "t2",
        category: "technical",
        status: "done",
        completed_at: "2026-12-25T12:00:00.000Z",
      }),
    ];

    const m = computeActionPlanMetrics(steps);
    expect(m.technicalDone).toBe(2);
    expect(m.commercialDone).toBe(0);
    expect(m.technicalHeavyWarning).not.toBeNull();
  });

  it("flags weekly focus over limit when more than 3 active steps are starred", () => {
    const steps = [1, 2, 3, 4].map((n) =>
      makeStep({ id: `f-${n}`, is_weekly_focus: true, sort_order: n })
    );
    const m = computeActionPlanMetrics(steps);
    expect(m.weeklyFocusActiveSteps).toHaveLength(4);
    expect(m.weeklyFocusOverLimit).toBe(true);
  });
});
