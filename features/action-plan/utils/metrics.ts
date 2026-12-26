import type { AssetActionStep } from "../types";
import { ENTREGA_B_BLUEPRINT_KEY } from "./templates";

export const MAX_RECOMMENDED_WEEKLY_FOCUS = 3;

export interface ActionPlanPhaseGroup {
  phaseNumber: number;
  phaseLabel: string;
  steps: AssetActionStep[];
  doneCount: number;
  totalCount: number;
  isComplete: boolean;
}

export interface ActionPlanMetrics {
  totalSteps: number;
  doneSteps: number;
  skippedSteps: number;
  activeSteps: number;
  progressPct: number;
  weeklyFocusActiveSteps: AssetActionStep[];
  weeklyFocusOverLimit: boolean;
  commercialDone: number;
  technicalDone: number;
  contentDone: number;
  financeDone: number;
  /** True when technical execution is outpacing commercial validation/sales. */
  technicalHeavyWarning: string | null;
  phases: ActionPlanPhaseGroup[];
  phase0Complete: boolean;
  unlockedBlueprintKeys: string[];
}

export function sortActionSteps(steps: AssetActionStep[]): AssetActionStep[] {
  return [...steps].sort(
    (a, b) =>
      a.phase_number - b.phase_number ||
      a.sort_order - b.sort_order ||
      a.created_at.localeCompare(b.created_at)
  );
}

/**
 * Pure deterministic metrics and unlock evaluator for an asset action plan.
 */
export function computeActionPlanMetrics(
  stepsInput: AssetActionStep[] | undefined
): ActionPlanMetrics {
  const sorted = sortActionSteps(Array.isArray(stepsInput) ? stepsInput : []);

  let doneSteps = 0;
  let skippedSteps = 0;
  let commercialDone = 0;
  let technicalDone = 0;
  let contentDone = 0;
  let financeDone = 0;

  const weeklyFocusActiveSteps: AssetActionStep[] = [];
  const phaseMap = new Map<number, ActionPlanPhaseGroup>();
  const unlockedSet = new Set<string>();
  const planBlueprintKeys = new Set<string>();

  for (const step of sorted) {
    if (step.unlock_blueprint_key) {
      planBlueprintKeys.add(step.unlock_blueprint_key);
    }

    if (step.status === "done") {
      doneSteps += 1;
      if (step.category === "commercial") commercialDone += 1;
      else if (step.category === "technical") technicalDone += 1;
      else if (step.category === "content") contentDone += 1;
      else if (step.category === "finance") financeDone += 1;

      if (step.unlock_blueprint_key) {
        unlockedSet.add(step.unlock_blueprint_key);
      }
    } else if (step.status === "skipped") {
      skippedSteps += 1;
    } else if (step.is_weekly_focus) {
      weeklyFocusActiveSteps.push(step);
    }

    const existing = phaseMap.get(step.phase_number);
    if (existing) {
      existing.steps.push(step);
      if (step.status !== "skipped") {
        existing.totalCount += 1;
        if (step.status === "done") existing.doneCount += 1;
      }
    } else {
      const isSkipped = step.status === "skipped";
      phaseMap.set(step.phase_number, {
        phaseNumber: step.phase_number,
        phaseLabel: step.phase_label,
        steps: [step],
        doneCount: step.status === "done" ? 1 : 0,
        totalCount: isSkipped ? 0 : 1,
        isComplete: false,
      });
    }
  }

  const phases = [...phaseMap.values()]
    .sort((a, b) => a.phaseNumber - b.phaseNumber)
    .map((p) => ({
      ...p,
      isComplete: p.totalCount > 0 && p.doneCount === p.totalCount,
    }));

  const phase0 = phases.find((p) => p.phaseNumber === 0);
  const phase0Complete = Boolean(phase0 && phase0.isComplete);

  // Completing all of Phase 0 also unlocks Entrega B when this plan references that blueprint
  if (phase0Complete && planBlueprintKeys.has(ENTREGA_B_BLUEPRINT_KEY)) {
    unlockedSet.add(ENTREGA_B_BLUEPRINT_KEY);
  }

  const countableSteps = Math.max(0, sorted.length - skippedSteps);
  const activeSteps = Math.max(0, countableSteps - doneSteps);
  const progressPct =
    countableSteps > 0 ? Math.round((doneSteps / countableSteps) * 100) : 0;

  // Detect developer-trap imbalance: heavy technical work with zero or lagging commercial action
  const completedOrdered = sorted
    .filter((s) => s.status === "done")
    .sort((a, b) => (b.completed_at ?? b.updated_at).localeCompare(a.completed_at ?? a.updated_at));

  let recentTechnicalStreak = 0;
  for (const s of completedOrdered) {
    if (s.category === "technical") recentTechnicalStreak += 1;
    else if (s.category === "commercial" || s.category === "finance") break;
  }

  let technicalHeavyWarning: string | null = null;
  if (technicalDone >= 2 && commercialDone === 0) {
    technicalHeavyWarning =
      "Llevas tareas técnicas completadas sin ninguna acción comercial. Habla con al menos 1 cliente potencial antes de seguir programando.";
  } else if (recentTechnicalStreak >= 3) {
    technicalHeavyWarning = `Llevas ${recentTechnicalStreak} tareas técnicas seguidas sin una acción comercial o de cobro. Equilibra la semana con una conversación de venta.`;
  }

  return {
    totalSteps: countableSteps,
    doneSteps,
    skippedSteps,
    activeSteps,
    progressPct,
    weeklyFocusActiveSteps,
    weeklyFocusOverLimit: weeklyFocusActiveSteps.length > MAX_RECOMMENDED_WEEKLY_FOCUS,
    commercialDone,
    technicalDone,
    contentDone,
    financeDone,
    technicalHeavyWarning,
    phases,
    phase0Complete,
    unlockedBlueprintKeys: [...unlockedSet],
  };
}
