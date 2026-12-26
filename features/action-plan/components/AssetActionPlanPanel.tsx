"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Circle,
  ClipboardCheck,
  Copy,
  FileText,
  Lock,
  Plus,
  Rocket,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import {
  GlassCard,
  PrimaryButton,
  SecondaryButton,
  TextInput,
} from "@/components/ui/Glass";
import {
  ACTION_STEP_CATEGORIES,
  ACTION_STEP_CATEGORY_LABELS,
  type ActionPlanBlueprint,
  type ActionStepCategory,
  type AssetActionPlanWithSteps,
  type AssetActionStep,
} from "../types";
import {
  MAX_RECOMMENDED_WEEKLY_FOCUS,
  computeActionPlanMetrics,
} from "../utils/metrics";
import {
  ENTREGA_B_BLUEPRINT_KEY,
  getBlueprintByKey,
} from "../utils/templates";

function categoryBadgeClass(category: ActionStepCategory): string {
  switch (category) {
    case "commercial":
      return "border-success-line bg-success-soft text-success";
    case "finance":
      return "border-info-line bg-info-soft text-info";
    case "content":
      return "border-warning-line bg-warning-soft text-warning";
    case "technical":
      return "border-line bg-surface-raised text-muted";
  }
}

function BlueprintCard({
  blueprint,
  justUnlocked,
  containerRef,
}: {
  blueprint: ActionPlanBlueprint;
  justUnlocked: boolean;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const [expanded, setExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(blueprint.readyPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      ref={containerRef}
      className="rounded-2xl border border-primary/50 bg-surface-raised p-3.5 sm:p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success">
              <Rocket size={12} />
              {blueprint.badge}
            </span>
            {justUnlocked && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/45 bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary-bright">
                <Sparkles size={11} />
                Recién desbloqueado
              </span>
            )}
          </div>
          <h3 className="text-sm sm:text-base font-semibold text-ink leading-snug">
            {blueprint.title}
          </h3>
          <p className="text-xs text-muted leading-relaxed">{blueprint.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="shrink-0 rounded-lg border border-line bg-surface-soft p-1.5 text-muted hover:text-ink transition"
          aria-label={expanded ? "Contraer plan Entrega B" : "Expandir plan Entrega B"}
        >
          <ChevronDown
            size={15}
            className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      <div className="rounded-xl border border-line bg-surface-soft/65 px-3 py-2 text-xs text-ink leading-relaxed">
        {blueprint.economicsNote}
      </div>

      {expanded && (
        <div className="space-y-3 pt-1">
          <p className="text-xs text-muted leading-relaxed">{blueprint.summary}</p>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Pasos técnicos para ejecutar la Entrega B
            </p>
            <ol className="space-y-2">
              {blueprint.deliverables.map((item) => (
                <li
                  key={item.id}
                  className="rounded-xl border border-line bg-surface-soft/55 px-3 py-2.5 space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-ink">{item.title}</span>
                    <span className="rounded-md border border-line bg-surface-raised px-1.5 py-0.5 text-[10px] font-mono text-subtle">
                      {item.scope}
                    </span>
                  </div>
                  <p className="text-xs text-muted leading-relaxed">{item.detail}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-subtle">
              Verificación antes de dar acceso a clientes
            </p>
            <ul className="space-y-1 text-xs text-muted">
              {blueprint.verificationChecklist.map((check) => (
                <li key={check} className="flex items-start gap-1.5">
                  <Check size={13} className="mt-0.5 shrink-0 text-success" />
                  <span>{check}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-line bg-surface-soft/60 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Prompt listo para arrancar la Entrega B en chat
              </span>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary bg-primary px-3 py-1 text-xs font-semibold text-on-primary transition active:scale-95"
              >
                {copied ? <ClipboardCheck size={13} /> : <Copy size={13} />}
                {copied ? "Copiado" : "Copiar prompt"}
              </button>
            </div>
            <p className="text-[11px] text-muted leading-relaxed select-all">
              {blueprint.readyPrompt}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface StepRowProps {
  step: AssetActionStep;
  busy: boolean;
  onToggleDone: (step: AssetActionStep) => void;
  onToggleFocus: (step: AssetActionStep) => void;
  onSaveEvidence: (step: AssetActionStep, note: string) => void;
  onDelete: (step: AssetActionStep) => void;
}

function StepRow({
  step,
  busy,
  onToggleDone,
  onToggleFocus,
  onSaveEvidence,
  onDelete,
}: StepRowProps) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(step.evidence_note);
  const isDone = step.status === "done";

  const handleOpenNote = () => {
    setNoteDraft(step.evidence_note);
    setEditingNote((v) => !v);
  };

  const handleCommitNote = () => {
    onSaveEvidence(step, noteDraft);
    setEditingNote(false);
  };

  return (
    <li
      className={`rounded-xl border px-3 py-2.5 transition ${
        isDone
          ? "border-success-line/60 bg-success-soft/35"
          : "border-line bg-surface-soft/55"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleDone(step)}
          aria-label={
            isDone
              ? `Marcar pendiente: ${step.title}`
              : `Marcar completada: ${step.title}`
          }
          className={`mt-0.5 shrink-0 inline-flex h-5 w-5 items-center justify-center rounded-md border transition active:scale-90 ${
            isDone
              ? "border-success-solid bg-success-solid text-on-solid"
              : "border-line-strong bg-surface-raised text-transparent hover:border-primary"
          }`}
        >
          {isDone ? <Check size={13} strokeWidth={3} /> : <Circle size={10} />}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${categoryBadgeClass(
                step.category
              )}`}
            >
              {ACTION_STEP_CATEGORY_LABELS[step.category]}
            </span>
            {step.unlock_blueprint_key && !isDone && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary-bright">
                <Rocket size={10} />
                Desbloquea Entrega B
              </span>
            )}
          </div>

          <p
            className={`text-sm leading-snug ${
              isDone ? "line-through text-muted" : "text-ink font-medium"
            }`}
          >
            {step.title}
          </p>

          {step.hint && !isDone && (
            <p className="text-xs text-subtle leading-relaxed">{step.hint}</p>
          )}

          {step.evidence_note && !editingNote && (
            <p className="rounded-lg border border-line bg-surface-raised/70 px-2.5 py-1.5 text-xs text-muted leading-relaxed">
              <span className="font-semibold text-ink">Evidencia: </span>
              {step.evidence_note}
            </p>
          )}

          {editingNote && (
            <div className="pt-1 space-y-1.5">
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Ej. Demo con Carlos: le gustó el OCR bimoneda y confirmó Q49/mes…"
                className="input-field min-h-[60px] text-xs"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCommitNote}
                  className="rounded-full border border-primary bg-primary px-3 py-1 text-xs font-semibold text-on-primary transition active:scale-95"
                >
                  Guardar evidencia
                </button>
                <button
                  type="button"
                  onClick={() => setEditingNote(false)}
                  className="text-xs text-subtle hover:text-ink"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!isDone && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleFocus(step)}
              title={
                step.is_weekly_focus
                  ? "Quitar del foco de esta semana"
                  : "Fijar en foco de esta semana"
              }
              aria-label={
                step.is_weekly_focus
                  ? "Quitar del foco semanal"
                  : "Fijar en foco semanal"
              }
              className={`rounded-lg border p-1.5 transition active:scale-95 ${
                step.is_weekly_focus
                  ? "border-warning-line bg-warning-soft text-warning"
                  : "border-transparent text-subtle hover:border-line hover:text-ink"
              }`}
            >
              <Star
                size={13}
                fill={step.is_weekly_focus ? "currentColor" : "none"}
              />
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handleOpenNote}
            title="Agregar o editar nota de evidencia"
            aria-label="Editar evidencia"
            className={`rounded-lg border p-1.5 transition active:scale-95 ${
              step.evidence_note
                ? "border-line bg-surface-raised text-primary-bright"
                : "border-transparent text-subtle hover:border-line hover:text-ink"
            }`}
          >
            <FileText size={13} />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDelete(step)}
            title="Eliminar acción"
            aria-label="Eliminar acción"
            className="rounded-lg border border-transparent p-1.5 text-subtle hover:border-danger-line hover:bg-danger-soft hover:text-danger-text transition active:scale-95"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </li>
  );
}

export function AssetActionPlanPanel() {
  const [plans, setPlans] = useState<AssetActionPlanWithSteps[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [openPhases, setOpenPhases] = useState<Record<number, boolean>>({ 0: true });
  const [justUnlockedKey, setJustUnlockedKey] = useState<string | null>(null);
  const blueprintRef = useRef<HTMLDivElement | null>(null);

  // Collapsible forms
  const [showNewPlanForm, setShowNewPlanForm] = useState(false);
  const [newPlanTitle, setNewPlanTitle] = useState("");
  const [newPlanPrice, setNewPlanPrice] = useState("49");
  const [newPlanClients, setNewPlanClients] = useState("10");

  const [showNewStepForm, setShowNewStepForm] = useState(false);
  const [newStepTitle, setNewStepTitle] = useState("");
  const [newStepCategory, setNewStepCategory] =
    useState<ActionStepCategory>("commercial");
  const [newStepPhase, setNewStepPhase] = useState("0");
  const [newStepFocus, setNewStepFocus] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/action-plans", { cache: "no-store" });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error || "No se pudo cargar el plan de acción.");
        }
        const data = (await res.json()) as { plans?: AssetActionPlanWithSteps[] };
        const list = Array.isArray(data.plans) ? data.plans : [];
        if (cancelled) return;
        setPlans(list);
        setSelectedPlanId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : (list[0]?.id ?? null)
        );
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Error cargando planes de acción."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) ?? plans[0] ?? null,
    [plans, selectedPlanId]
  );

  const metrics = useMemo(
    () => computeActionPlanMetrics(activePlan?.steps),
    [activePlan?.steps]
  );

  const unlockedBlueprints = useMemo(
    () =>
      metrics.unlockedBlueprintKeys
        .map((k) => getBlueprintByKey(k))
        .filter((b): b is ActionPlanBlueprint => Boolean(b)),
    [metrics.unlockedBlueprintKeys]
  );

  const hasEntregaBGate = useMemo(
    () =>
      Boolean(
        activePlan?.steps.some(
          (s) => s.unlock_blueprint_key === ENTREGA_B_BLUEPRINT_KEY
        )
      ),
    [activePlan?.steps]
  );

  const handleSeedTemplate = async () => {
    setMutating(true);
    setError(null);
    try {
      const res = await fetch("/api/action-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "template",
          templateKey: "saas-finanzas-gt",
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        plan?: AssetActionPlanWithSteps;
        error?: string;
      } | null;
      if (!res.ok || !body?.plan) {
        throw new Error(body?.error || "No se pudo cargar la plantilla.");
      }
      const createdPlan = body.plan;
      setPlans((prev) => {
        const exists = prev.some((p) => p.id === createdPlan.id);
        return exists
          ? prev.map((p) => (p.id === createdPlan.id ? createdPlan : p))
          : [...prev, createdPlan];
      });
      setSelectedPlanId(createdPlan.id);
      setOpenPhases({ 0: true });
      setStatusNotice("Plan SaaS Finanzas (Guatemala) cargado y listo para ejecutar.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear el plan.");
    } finally {
      setMutating(false);
    }
  };

  const handleCreateCustomPlan = async () => {
    if (!newPlanTitle.trim()) return;
    setMutating(true);
    setError(null);
    try {
      const parsedPrice = Number(newPlanPrice);
      const parsedClients = Number(newPlanClients);
      const res = await fetch("/api/action-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "custom",
          title: newPlanTitle.trim(),
          target_price_gtq:
            Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : null,
          target_clients:
            Number.isFinite(parsedClients) && parsedClients >= 0
              ? Math.round(parsedClients)
              : null,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        plan?: AssetActionPlanWithSteps;
        error?: string;
      } | null;
      if (!res.ok || !body?.plan) {
        throw new Error(body?.error || "No se pudo crear el nuevo activo.");
      }
      const created = body.plan;
      setPlans((prev) => [...prev, created]);
      setSelectedPlanId(created.id);
      setNewPlanTitle("");
      setShowNewPlanForm(false);
      setOpenPhases({ 0: true });
      setStatusNotice("Nuevo plan de activo creado.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error creando activo.");
    } finally {
      setMutating(false);
    }
  };

  const patchStepInState = (updated: AssetActionStep) => {
    setPlans((prev) =>
      prev.map((p) =>
        p.id === updated.plan_id
          ? {
              ...p,
              steps: p.steps.map((s) => (s.id === updated.id ? updated : s)),
            }
          : p
      )
    );
  };

  const handleMutateStep = async (
    step: AssetActionStep,
    patch: Partial<
      Pick<
        AssetActionStep,
        "status" | "is_weekly_focus" | "evidence_note"
      >
    >
  ) => {
    if (!activePlan) return;
    const prevUnlocked = new Set(metrics.unlockedBlueprintKeys);
    const optimisticStep: AssetActionStep = {
      ...step,
      ...patch,
      completed_at:
        patch.status === "done"
          ? new Date().toISOString()
          : patch.status
            ? null
            : step.completed_at,
    };

    const nextSteps = activePlan.steps.map((s) =>
      s.id === step.id ? optimisticStep : s
    );
    const nextMetrics = computeActionPlanMetrics(nextSteps);
    const newlyUnlocked = nextMetrics.unlockedBlueprintKeys.find(
      (k) => !prevUnlocked.has(k)
    );

    // Optimistic update
    patchStepInState(optimisticStep);
    setMutating(true);
    setError(null);

    if (newlyUnlocked) {
      setJustUnlockedKey(newlyUnlocked);
      setOpenPhases((prev) => ({ ...prev, 1: true }));
      setStatusNotice(
        "Validación marcada. Se desbloqueó tu plan completo para ejecutar la Entrega B."
      );
      requestAnimationFrame(() => {
        blueprintRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }

    try {
      const res = await fetch(`/api/action-plans/steps/${step.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const body = (await res.json().catch(() => null)) as {
        step?: AssetActionStep;
        error?: string;
      } | null;
      if (!res.ok || !body?.step) {
        throw new Error(body?.error || "No se pudo guardar el cambio.");
      }
      patchStepInState(body.step);
    } catch (err) {
      // Revert optimistic update on failure
      patchStepInState(step);
      setError(
        err instanceof Error ? err.message : "No se pudo actualizar la acción."
      );
    } finally {
      setMutating(false);
    }
  };

  const handleToggleDone = (step: AssetActionStep) => {
    const nextStatus = step.status === "done" ? "pending" : "done";
    void handleMutateStep(step, { status: nextStatus });
  };

  const handleToggleFocus = (step: AssetActionStep) => {
    void handleMutateStep(step, { is_weekly_focus: !step.is_weekly_focus });
  };

  const handleSaveEvidence = (step: AssetActionStep, note: string) => {
    void handleMutateStep(step, { evidence_note: note });
  };

  const handleDeleteStep = async (step: AssetActionStep) => {
    setMutating(true);
    setError(null);
    const snapshot = plans;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === step.plan_id
          ? { ...p, steps: p.steps.filter((s) => s.id !== step.id) }
          : p
      )
    );
    try {
      const res = await fetch(`/api/action-plans/steps/${step.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "No se pudo eliminar la acción.");
      }
    } catch (err) {
      setPlans(snapshot);
      setError(err instanceof Error ? err.message : "Error eliminando acción.");
    } finally {
      setMutating(false);
    }
  };

  const handleAddStep = async () => {
    if (!activePlan || !newStepTitle.trim()) return;
    const phaseNumber = Math.max(0, Math.min(20, Number(newStepPhase) || 0));
    const existingPhase = metrics.phases.find((p) => p.phaseNumber === phaseNumber);
    const phaseLabel =
      existingPhase?.phaseLabel || `Fase ${phaseNumber} · Ejecución`;

    setMutating(true);
    setError(null);
    try {
      const res = await fetch("/api/action-plans/steps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: activePlan.id,
          phase_number: phaseNumber,
          phase_label: phaseLabel,
          title: newStepTitle.trim(),
          category: newStepCategory,
          is_weekly_focus: newStepFocus,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        step?: AssetActionStep;
        error?: string;
      } | null;
      if (!res.ok || !body?.step) {
        throw new Error(body?.error || "No se pudo agregar la acción.");
      }
      const createdStep = body.step;
      setPlans((prev) =>
        prev.map((p) =>
          p.id === activePlan.id
            ? { ...p, steps: [...p.steps, createdStep] }
            : p
        )
      );
      setNewStepTitle("");
      setShowNewStepForm(false);
      setOpenPhases((prev) => ({ ...prev, [phaseNumber]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error agregando acción.");
    } finally {
      setMutating(false);
    }
  };

  if (loading) {
    return (
      <GlassCard className="space-y-3 animate-pulse">
        <div className="h-4 w-48 rounded bg-surface-soft" />
        <div className="h-16 w-full rounded-xl bg-surface-soft" />
      </GlassCard>
    );
  }

  return (
    <GlassCard className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-ink flex items-center gap-1.5">
            <Rocket size={15} className="text-primary-bright shrink-0" />
            Plan de Acción · Activos
          </h2>
          <p className="text-xs text-subtle mt-0.5">
            Un esfuerzo a la vez: valida clientes reales antes de construir de más.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {plans.length > 0 && (
            <button
              type="button"
              onClick={() => setShowNewPlanForm((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-xs font-medium text-muted hover:text-ink transition"
            >
              <Plus size={12} />
              Nuevo activo
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {statusNotice && (
        <div className="rounded-xl border border-success-line bg-success-soft px-3 py-2 text-xs text-success flex items-center justify-between gap-2">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-[11px] font-semibold underline shrink-0"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Optional new custom asset form */}
      {showNewPlanForm && (
        <div className="rounded-xl border border-line bg-surface-soft/55 p-3 space-y-2.5">
          <p className="text-xs font-semibold text-ink">Crear plan para otro activo / negocio</p>
          <TextInput
            label="Nombre del activo"
            value={newPlanTitle}
            onChange={setNewPlanTitle}
            placeholder="Ej. Sistema de reservas para negocios locales"
          />
          <div className="grid grid-cols-2 gap-2">
            <TextInput
              label="Precio mensual meta (Q)"
              type="number"
              value={newPlanPrice}
              onChange={setNewPlanPrice}
            />
            <TextInput
              label="Clientes meta inicial"
              type="number"
              value={newPlanClients}
              onChange={setNewPlanClients}
            />
          </div>
          <div className="flex items-center gap-2">
            <PrimaryButton
              disabled={mutating || !newPlanTitle.trim()}
              onClick={handleCreateCustomPlan}
            >
              Crear plan
            </PrimaryButton>
            <SecondaryButton onClick={() => setShowNewPlanForm(false)}>
              Cancelar
            </SecondaryButton>
          </div>
        </div>
      )}

      {/* Empty state: 1-click starter template */}
      {!activePlan ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface-soft/40 p-4 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">
              Convierte tu módulo de Finanzas en tu primer activo
            </p>
            <p className="text-xs text-muted leading-relaxed">
              Precio mínimo sano en Guatemala: <strong className="text-ink">Q49/mes</strong>{" "}
              (fundador) o <strong className="text-ink">Q69–Q79/mes</strong> (estándar).
              Costo IA máximo con cuotas: <strong className="text-ink">~Q3.67/usuario/mes</strong>.
              Equilibrio comercial: <strong className="text-ink">10 clientes</strong>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton disabled={mutating} onClick={handleSeedTemplate}>
              {mutating ? "Cargando plan…" : "Cargar plan SaaS Finanzas (Guatemala)"}
            </PrimaryButton>
            <SecondaryButton
              disabled={mutating}
              onClick={() => setShowNewPlanForm(true)}
            >
              Crear otro activo
            </SecondaryButton>
          </div>
        </div>
      ) : (
        <>
          {/* Multi-plan switcher */}
          {plans.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {plans.map((p) => {
                const selected = p.id === activePlan.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPlanId(p.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      selected
                        ? "border-primary bg-primary text-on-primary"
                        : "border-line bg-surface-soft text-muted hover:text-ink"
                    }`}
                  >
                    {p.title}
                  </button>
                );
              })}
            </div>
          )}

          {/* Plan summary + unit economics + Commercial vs Technical balance */}
          <div className="rounded-xl border border-line bg-surface-soft/50 p-3 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">{activePlan.title}</p>
                {activePlan.description && (
                  <p className="text-xs text-muted mt-0.5 leading-relaxed">
                    {activePlan.description}
                  </p>
                )}
              </div>
              <span className="tag tag--accent shrink-0 tabular-nums">
                {metrics.doneSteps}/{metrics.totalSteps} ({metrics.progressPct}%)
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${metrics.progressPct}%` }}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <div className="rounded-lg border border-line bg-surface-raised/65 px-2.5 py-1.5">
                <p className="text-[10px] uppercase tracking-wider text-subtle">
                  Comercial + Cobro
                </p>
                <p className="text-sm font-bold text-success tabular-nums mt-0.5">
                  {metrics.commercialDone + metrics.financeDone}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-surface-raised/65 px-2.5 py-1.5">
                <p className="text-[10px] uppercase tracking-wider text-subtle">
                  Técnico + Contenido
                </p>
                <p className="text-sm font-bold text-ink tabular-nums mt-0.5">
                  {metrics.technicalDone + metrics.contentDone}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-surface-raised/65 px-2.5 py-1.5">
                <p className="text-[10px] uppercase tracking-wider text-subtle">
                  Meta inicial
                </p>
                <p className="text-sm font-bold text-primary-bright tabular-nums mt-0.5">
                  {activePlan.target_price_gtq && activePlan.target_clients
                    ? `Q${Math.round(
                        activePlan.target_price_gtq * activePlan.target_clients
                      )}/m`
                    : activePlan.target_price_gtq
                      ? `Q${activePlan.target_price_gtq}/m`
                      : "—"}
                </p>
              </div>
            </div>
          </div>

          {/* Commercial vs Technical discipline alert */}
          {metrics.technicalHeavyWarning && (
            <div className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2.5 flex items-start gap-2 text-xs text-warning">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <p className="leading-relaxed">{metrics.technicalHeavyWarning}</p>
            </div>
          )}

          {/* UNLOCKED BLUEPRINTS (Entrega B pops here automatically upon checking Phase 0 gate) */}
          {unlockedBlueprints.map((bp) => (
            <BlueprintCard
              key={bp.key}
              blueprint={bp}
              justUnlocked={justUnlockedKey === bp.key}
              containerRef={
                bp.key === ENTREGA_B_BLUEPRINT_KEY ? blueprintRef : undefined
              }
            />
          ))}

          {/* Weekly focus section (max 3 active) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle flex items-center gap-1.5">
                <Star size={12} className="text-warning" fill="currentColor" />
                Foco de esta semana ({metrics.weeklyFocusActiveSteps.length}/
                {MAX_RECOMMENDED_WEEKLY_FOCUS})
              </h3>
              {metrics.weeklyFocusOverLimit && (
                <span className="text-[11px] text-warning font-medium">
                  Demasiados focos activos: deja máximo {MAX_RECOMMENDED_WEEKLY_FOCUS}.
                </span>
              )}
            </div>

            {metrics.weeklyFocusActiveSteps.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line px-3 py-2.5 text-xs text-subtle">
                Marca la estrella en 1 a 3 acciones abajo para enfocarte solo en eso esta semana.
              </p>
            ) : (
              <ul className="space-y-2">
                {metrics.weeklyFocusActiveSteps.map((step) => (
                  <StepRow
                    key={`focus-${step.id}`}
                    step={step}
                    busy={mutating}
                    onToggleDone={handleToggleDone}
                    onToggleFocus={handleToggleFocus}
                    onSaveEvidence={handleSaveEvidence}
                    onDelete={handleDeleteStep}
                  />
                ))}
              </ul>
            )}
          </div>

          {/* Locked teaser for Entrega B until Phase 0 check is marked */}
          {hasEntregaBGate && unlockedBlueprints.length === 0 && (
            <div className="rounded-xl border border-dashed border-primary/40 bg-primary/5 px-3 py-2.5 flex items-start gap-2 text-xs text-muted">
              <Lock size={14} className="mt-0.5 shrink-0 text-primary-bright" />
              <p className="leading-relaxed">
                <strong className="text-ink">Plan de Entrega B en espera:</strong>{" "}
                cuando marques el check de validación de Fase 0 (3 a 5 &quot;sí&quot; reales),
                aquí se desplegará automáticamente el plan técnico completo y el prompt listo
                para ejecutar el aislamiento PWA y las cuotas de IA.
              </p>
            </div>
          )}

          {/* Phases accordion */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Fases del plan
              </h3>
              <button
                type="button"
                onClick={() => setShowNewStepForm((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary-bright hover:underline"
              >
                <Plus size={12} />
                Agregar acción
              </button>
            </div>

            {showNewStepForm && (
              <div className="rounded-xl border border-line bg-surface-soft/60 p-3 space-y-2.5">
                <TextInput
                  label="Nueva acción concreta"
                  value={newStepTitle}
                  onChange={setNewStepTitle}
                  placeholder="Ej. Llamar a 3 amigos con tarjeta bimoneda para demo"
                />
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">Categoría</span>
                    <select
                      value={newStepCategory}
                      onChange={(e) =>
                        setNewStepCategory(e.target.value as ActionStepCategory)
                      }
                      className="input-field !py-2 text-xs"
                    >
                      {ACTION_STEP_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {ACTION_STEP_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-muted">Fase</span>
                    <select
                      value={newStepPhase}
                      onChange={(e) => setNewStepPhase(e.target.value)}
                      className="input-field !py-2 text-xs"
                    >
                      {metrics.phases.length > 0 ? (
                        metrics.phases.map((ph) => (
                          <option key={ph.phaseNumber} value={String(ph.phaseNumber)}>
                            {ph.phaseLabel}
                          </option>
                        ))
                      ) : (
                        <option value="0">Fase 0 · Validación</option>
                      )}
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newStepFocus}
                    onChange={(e) => setNewStepFocus(e.target.checked)}
                    className="accent-primary"
                  />
                  Incluir en Foco de esta semana
                </label>
                <div className="flex items-center gap-2">
                  <PrimaryButton
                    disabled={mutating || !newStepTitle.trim()}
                    onClick={handleAddStep}
                  >
                    Guardar acción
                  </PrimaryButton>
                  <SecondaryButton onClick={() => setShowNewStepForm(false)}>
                    Cancelar
                  </SecondaryButton>
                </div>
              </div>
            )}

            {metrics.phases.map((phase) => {
              const isOpen = Boolean(openPhases[phase.phaseNumber]);
              return (
                <div
                  key={phase.phaseNumber}
                  className="rounded-xl border border-line bg-surface-soft/35 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpenPhases((prev) => ({
                        ...prev,
                        [phase.phaseNumber]: !prev[phase.phaseNumber],
                      }))
                    }
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-hover transition"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-ink truncate">
                        {phase.phaseLabel}
                      </span>
                      <span
                        className={`shrink-0 ${
                          phase.isComplete ? "tag tag--ok" : "tag tag--muted"
                        }`}
                      >
                        {phase.doneCount}/{phase.totalCount}
                      </span>
                    </div>
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-muted transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <ul className="space-y-2 border-t border-line px-2.5 py-2.5">
                      {phase.steps.map((step) => (
                        <StepRow
                          key={step.id}
                          step={step}
                          busy={mutating}
                          onToggleDone={handleToggleDone}
                          onToggleFocus={handleToggleFocus}
                          onSaveEvidence={handleSaveEvidence}
                          onDelete={handleDeleteStep}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </GlassCard>
  );
}
