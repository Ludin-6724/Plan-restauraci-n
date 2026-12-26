import { createClient } from "@/lib/supabase/server";
import type {
  ActionPlanStatus,
  ActionStepCategory,
  ActionStepStatus,
  AssetActionPlan,
  AssetActionPlanWithSteps,
  AssetActionStep,
} from "../types";
import { SAAS_FINANCE_GT_TEMPLATE } from "../utils/templates";

function toPlan(row: Record<string, unknown>): AssetActionPlan {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description ?? ""),
    target_price_gtq:
      row.target_price_gtq !== null && row.target_price_gtq !== undefined
        ? Number(row.target_price_gtq)
        : null,
    target_clients:
      row.target_clients !== null && row.target_clients !== undefined
        ? Number(row.target_clients)
        : null,
    status: String(row.status ?? "active") as ActionPlanStatus,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function toStep(row: Record<string, unknown>): AssetActionStep {
  return {
    id: String(row.id),
    plan_id: String(row.plan_id),
    user_id: String(row.user_id),
    phase_number: Number(row.phase_number ?? 0),
    phase_label: String(row.phase_label ?? ""),
    title: String(row.title ?? ""),
    hint: String(row.hint ?? ""),
    category: String(row.category ?? "commercial") as ActionStepCategory,
    status: String(row.status ?? "pending") as ActionStepStatus,
    is_weekly_focus: Boolean(row.is_weekly_focus),
    unlock_blueprint_key:
      typeof row.unlock_blueprint_key === "string" && row.unlock_blueprint_key.trim()
        ? row.unlock_blueprint_key.trim()
        : null,
    evidence_note: String(row.evidence_note ?? ""),
    sort_order: Number(row.sort_order ?? 0),
    completed_at:
      typeof row.completed_at === "string" ? row.completed_at : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || "activo"}-${suffix}`;
}

export async function listActionPlansWithSteps(
  userId: string
): Promise<AssetActionPlanWithSteps[]> {
  const sb = await createClient();
  const [plansRes, stepsRes] = await Promise.all([
    sb
      .from("asset_action_plans")
      .select("*")
      .eq("user_id", userId)
      .neq("status", "archived")
      .order("created_at", { ascending: true }),
    sb
      .from("asset_action_steps")
      .select("*")
      .eq("user_id", userId)
      .order("phase_number", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (plansRes.error) {
    throw new Error(`No se pudieron cargar los planes de acción: ${plansRes.error.message}`);
  }
  if (stepsRes.error) {
    throw new Error(`No se pudieron cargar los pasos del plan: ${stepsRes.error.message}`);
  }

  const stepsByPlan = new Map<string, AssetActionStep[]>();
  for (const raw of (stepsRes.data ?? []) as Array<Record<string, unknown>>) {
    const step = toStep(raw);
    const list = stepsByPlan.get(step.plan_id) ?? [];
    list.push(step);
    stepsByPlan.set(step.plan_id, list);
  }

  return ((plansRes.data ?? []) as Array<Record<string, unknown>>).map((raw) => {
    const plan = toPlan(raw);
    return {
      ...plan,
      steps: stepsByPlan.get(plan.id) ?? [],
    };
  });
}

export async function createOrGetSaasFinanceTemplatePlan(
  userId: string
): Promise<{ plan: AssetActionPlanWithSteps; created: boolean }> {
  const sb = await createClient();

  const existingRes = await sb
    .from("asset_action_plans")
    .select("*")
    .eq("user_id", userId)
    .eq("slug", SAAS_FINANCE_GT_TEMPLATE.slug)
    .maybeSingle();

  if (existingRes.error) {
    throw new Error(`No se pudo verificar el plan existente: ${existingRes.error.message}`);
  }

  if (existingRes.data) {
    const plan = toPlan(existingRes.data as Record<string, unknown>);
    const stepsRes = await sb
      .from("asset_action_steps")
      .select("*")
      .eq("plan_id", plan.id)
      .eq("user_id", userId)
      .order("phase_number", { ascending: true })
      .order("sort_order", { ascending: true });

    if (stepsRes.error) {
      throw new Error(`No se pudieron cargar los pasos: ${stepsRes.error.message}`);
    }

    return {
      plan: {
        ...plan,
        steps: ((stepsRes.data ?? []) as Array<Record<string, unknown>>).map(toStep),
      },
      created: false,
    };
  }

  const insertPlanRes = await sb
    .from("asset_action_plans")
    .insert({
      user_id: userId,
      slug: SAAS_FINANCE_GT_TEMPLATE.slug,
      title: SAAS_FINANCE_GT_TEMPLATE.title,
      description: SAAS_FINANCE_GT_TEMPLATE.description,
      target_price_gtq: SAAS_FINANCE_GT_TEMPLATE.target_price_gtq,
      target_clients: SAAS_FINANCE_GT_TEMPLATE.target_clients,
      status: "active",
    })
    .select("*")
    .single();

  if (insertPlanRes.error || !insertPlanRes.data) {
    throw new Error(
      `No se pudo crear el plan SaaS Finanzas: ${insertPlanRes.error?.message ?? "error"}`
    );
  }

  const plan = toPlan(insertPlanRes.data as Record<string, unknown>);
  const stepRows = SAAS_FINANCE_GT_TEMPLATE.steps.map((s) => ({
    plan_id: plan.id,
    user_id: userId,
    phase_number: s.phase_number,
    phase_label: s.phase_label,
    title: s.title,
    hint: s.hint,
    category: s.category,
    status: "pending" as const,
    is_weekly_focus: s.is_weekly_focus,
    unlock_blueprint_key: s.unlock_blueprint_key ?? null,
    evidence_note: "",
    sort_order: s.sort_order,
  }));

  const insertStepsRes = await sb
    .from("asset_action_steps")
    .insert(stepRows)
    .select("*");

  if (insertStepsRes.error) {
    throw new Error(
      `Plan creado, pero falló la carga de pasos iniciales: ${insertStepsRes.error.message}`
    );
  }

  return {
    plan: {
      ...plan,
      steps: ((insertStepsRes.data ?? []) as Array<Record<string, unknown>>).map(toStep),
    },
    created: true,
  };
}

export async function createCustomActionPlan(
  userId: string,
  input: {
    title: string;
    description?: string;
    target_price_gtq?: number | null;
    target_clients?: number | null;
  }
): Promise<AssetActionPlanWithSteps> {
  const sb = await createClient();
  const slug = slugifyTitle(input.title);

  const res = await sb
    .from("asset_action_plans")
    .insert({
      user_id: userId,
      slug,
      title: input.title.trim(),
      description: (input.description ?? "").trim(),
      target_price_gtq: input.target_price_gtq ?? null,
      target_clients: input.target_clients ?? null,
      status: "active",
    })
    .select("*")
    .single();

  if (res.error || !res.data) {
    throw new Error(
      `No se pudo crear el plan de acción: ${res.error?.message ?? "error"}`
    );
  }

  const plan = toPlan(res.data as Record<string, unknown>);

  // Seed one starter commercial validation step so the user starts with action immediately
  const starterRes = await sb
    .from("asset_action_steps")
    .insert({
      plan_id: plan.id,
      user_id: userId,
      phase_number: 0,
      phase_label: "Fase 0 · Validación directa",
      title: "Validar el dolor y disposición de pago con 5 clientes reales",
      hint: "Antes de programar de más, confirma que al menos 3 personas pagarían por resolver este problema.",
      category: "commercial",
      status: "pending",
      is_weekly_focus: true,
      sort_order: 1,
    })
    .select("*");

  return {
    ...plan,
    steps: ((starterRes.data ?? []) as Array<Record<string, unknown>>).map(toStep),
  };
}

export async function createActionStep(
  userId: string,
  input: {
    plan_id: string;
    phase_number: number;
    phase_label: string;
    title: string;
    hint?: string;
    category: ActionStepCategory;
    is_weekly_focus?: boolean;
  }
): Promise<AssetActionStep> {
  const sb = await createClient();

  const maxRes = await sb
    .from("asset_action_steps")
    .select("sort_order")
    .eq("plan_id", input.plan_id)
    .eq("user_id", userId)
    .eq("phase_number", input.phase_number)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextOrder =
    maxRes.data && typeof maxRes.data.sort_order === "number"
      ? maxRes.data.sort_order + 1
      : 1;

  const res = await sb
    .from("asset_action_steps")
    .insert({
      plan_id: input.plan_id,
      user_id: userId,
      phase_number: input.phase_number,
      phase_label: input.phase_label.trim(),
      title: input.title.trim(),
      hint: (input.hint ?? "").trim(),
      category: input.category,
      status: "pending",
      is_weekly_focus: Boolean(input.is_weekly_focus),
      sort_order: nextOrder,
    })
    .select("*")
    .single();

  if (res.error || !res.data) {
    throw new Error(
      `No se pudo agregar la acción al plan: ${res.error?.message ?? "error"}`
    );
  }

  return toStep(res.data as Record<string, unknown>);
}

export async function updateActionStep(
  userId: string,
  stepId: string,
  patch: {
    title?: string;
    hint?: string;
    category?: ActionStepCategory;
    status?: ActionStepStatus;
    is_weekly_focus?: boolean;
    evidence_note?: string;
  }
): Promise<AssetActionStep> {
  const sb = await createClient();

  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) payload.title = patch.title.trim();
  if (patch.hint !== undefined) payload.hint = patch.hint.trim();
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.is_weekly_focus !== undefined) payload.is_weekly_focus = patch.is_weekly_focus;
  if (patch.evidence_note !== undefined) payload.evidence_note = patch.evidence_note.trim();
  if (patch.status !== undefined) {
    payload.status = patch.status;
    payload.completed_at = patch.status === "done" ? new Date().toISOString() : null;
  }

  const res = await sb
    .from("asset_action_steps")
    .update(payload)
    .eq("id", stepId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (res.error) {
    throw new Error(`No se pudo actualizar la acción: ${res.error.message}`);
  }
  if (!res.data) {
    throw new Error("No se encontró la acción solicitada.");
  }

  return toStep(res.data as Record<string, unknown>);
}

export async function deleteActionStep(
  userId: string,
  stepId: string
): Promise<void> {
  const sb = await createClient();
  const res = await sb
    .from("asset_action_steps")
    .delete()
    .eq("id", stepId)
    .eq("user_id", userId);

  if (res.error) {
    throw new Error(`No se pudo eliminar la acción: ${res.error.message}`);
  }
}
