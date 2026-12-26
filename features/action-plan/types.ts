export const ACTION_PLAN_STATUSES = [
  "active",
  "paused",
  "completed",
  "archived",
] as const;
export type ActionPlanStatus = (typeof ACTION_PLAN_STATUSES)[number];

export const ACTION_STEP_CATEGORIES = [
  "commercial",
  "technical",
  "content",
  "finance",
] as const;
export type ActionStepCategory = (typeof ACTION_STEP_CATEGORIES)[number];

export const ACTION_STEP_STATUSES = [
  "pending",
  "in_progress",
  "done",
  "skipped",
] as const;
export type ActionStepStatus = (typeof ACTION_STEP_STATUSES)[number];

export const ACTION_STEP_CATEGORY_LABELS: Record<ActionStepCategory, string> = {
  commercial: "Comercial",
  technical: "Técnico",
  content: "Contenido",
  finance: "Finanzas",
};

export const ACTION_STEP_STATUS_LABELS: Record<ActionStepStatus, string> = {
  pending: "Pendiente",
  in_progress: "En curso",
  done: "Completada",
  skipped: "Omitida",
};

export interface AssetActionPlan {
  id: string;
  user_id: string;
  slug: string;
  title: string;
  description: string;
  target_price_gtq: number | null;
  target_clients: number | null;
  status: ActionPlanStatus;
  created_at: string;
  updated_at: string;
}

export interface AssetActionStep {
  id: string;
  plan_id: string;
  user_id: string;
  phase_number: number;
  phase_label: string;
  title: string;
  hint: string;
  category: ActionStepCategory;
  status: ActionStepStatus;
  is_weekly_focus: boolean;
  unlock_blueprint_key: string | null;
  evidence_note: string;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AssetActionPlanWithSteps extends AssetActionPlan {
  steps: AssetActionStep[];
}

export interface ActionBlueprintDeliverable {
  id: string;
  title: string;
  scope: string;
  detail: string;
}

export interface ActionPlanBlueprint {
  key: string;
  badge: string;
  title: string;
  subtitle: string;
  summary: string;
  economicsNote: string;
  deliverables: ActionBlueprintDeliverable[];
  verificationChecklist: string[];
  readyPrompt: string;
}
