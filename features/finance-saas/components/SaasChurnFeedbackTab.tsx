"use client";

import { useState } from "react";
import {
  Check,
  Download,
  Loader2,
  MessageCircle,
  Sparkles,
} from "lucide-react";
import { formatMoney } from "@/features/finance/types";
import { formatShortDateEs } from "../navigation";
import { buildWhatsAppCancellationFollowupUrl } from "../utils/saas-admin-metrics";
import {
  SAAS_CANCEL_REASON_LABELS,
  type SaasCancelEventKind,
  type SaasCancellationFeedbackAdminView,
  type SaasChurnSummary,
  type SaasFollowupStatus,
} from "../types";

const EVENT_KIND_BADGES: Record<
  SaasCancelEventKind,
  { label: string; cls: string }
> = {
  card_cancel: {
    label: "Canceló tarjeta",
    cls: "border-danger-line bg-danger-soft text-danger-text",
  },
  webhook_cancel: {
    label: "Webhook Recurrente",
    cls: "border-danger-line bg-danger-soft text-danger-text",
  },
  transfer_non_renewal: {
    label: "No renovó transferencia",
    cls: "border-warning-line bg-warning-soft text-warning",
  },
  trial_exit: {
    label: "Salida en prueba",
    cls: "border-line bg-surface-raised text-muted",
  },
  admin_cancel: {
    label: "Cancelado por admin",
    cls: "border-line bg-surface-raised text-muted",
  },
};

const FOLLOWUP_STATUS_LABELS: Record<SaasFollowupStatus, string> = {
  new: "Nuevo",
  contacted: "Contactado",
  recovered: "Recuperado",
  closed: "Cerrado",
};

const FOLLOWUP_STATUS_TONES: Record<SaasFollowupStatus, string> = {
  new: "border-warning-line bg-warning-soft text-warning",
  contacted: "border-primary/40 bg-primary/12 text-primary-bright",
  recovered: "border-success-line bg-success-soft text-success",
  closed: "border-line bg-surface-raised text-muted",
};

interface SaasChurnFeedbackTabProps {
  entries: SaasCancellationFeedbackAdminView[];
  churnSummary: SaasChurnSummary;
  onExportCsv: () => void;
  onUpdated: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SaasChurnFeedbackTab({
  entries,
  churnSummary,
  onExportCsv,
  onUpdated,
  onToast,
}: SaasChurnFeedbackTabProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | SaasFollowupStatus>(
    "all"
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<
    Record<string, SaasFollowupStatus>
  >({});

  const visibleEntries =
    statusFilter === "all"
      ? entries
      : entries.filter((e) => e.owner_followup_status === statusFilter);

  const handleSaveFollowup = async (entry: SaasCancellationFeedbackAdminView) => {
    const nextStatus = statusDrafts[entry.id] ?? entry.owner_followup_status;
    const nextNote =
      noteDrafts[entry.id] !== undefined
        ? noteDrafts[entry.id]!
        : entry.owner_followup_note;

    setSavingId(entry.id);
    setSaveError(null);
    try {
      const res = await fetch(`/api/saas/admin/cancellations/${entry.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          note: nextNote,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) {
        throw new Error(
          body?.error || "No se pudo guardar el estado de seguimiento."
        );
      }
      onToast(
        `Seguimiento actualizado (${FOLLOWUP_STATUS_LABELS[nextStatus]}).`
      );
      await onUpdated();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Error actualizando seguimiento."
      );
    } finally {
      setSavingId(null);
    }
  };

  if (entries.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-surface-soft/45 p-6 text-center space-y-2">
        <p className="text-sm font-semibold text-ink">
          Aún no hay cancelaciones ni feedback de salida registrado
        </p>
        <p className="text-xs text-muted max-w-md mx-auto leading-relaxed">
          Cuando un suscriptor cancele su renovación automática o deje un
          comentario de salida desde Mi Plan, verás aquí su motivo, su nivel de
          uso real y el enlace directo para aprender o darle seguimiento.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Learning KPI Strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 space-y-0.5">
          <p className="text-[11px] text-subtle">Salidas (30 días)</p>
          <p className="text-base font-bold text-ink">
            {churnSummary.cancellationsLast30d}
          </p>
          <p className="text-[10px] text-subtle">
            {churnSummary.totalResponses} históricas · {churnSummary.unreviewedCount} nuevas
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 space-y-0.5">
          <p className="text-[11px] text-subtle">Antigüedad promedio</p>
          <p className="text-base font-bold text-ink">
            {churnSummary.avgTenureDays}d
          </p>
          <p className="text-[10px] text-subtle">días antes de salir</p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 space-y-0.5">
          <p className="text-[11px] text-subtle">Fricción onboarding</p>
          <p
            className={`text-base font-bold ${
              churnSummary.onboardingChurnPct >= 50
                ? "text-warning"
                : "text-ink"
            }`}
          >
            {churnSummary.onboardingChurnPct}%
          </p>
          <p className="text-[10px] text-subtle">
            {churnSummary.onboardingChurnCount} con &lt;5 movs o 0 cuentas
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/50 px-3 py-2.5 space-y-0.5">
          <p className="text-[11px] text-subtle">Volverían (Sí / Tal vez)</p>
          <p className="text-base font-bold text-primary-bright">
            {churnSummary.winBackCandidatesCount}
          </p>
          <p className="text-[10px] text-subtle">candidatos recuperables</p>
        </div>
      </div>

      {/* Top Reasons Breakdown */}
      {churnSummary.reasonBreakdown.length > 0 && (
        <div className="rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
              <Sparkles
                size={13}
                className="text-primary-bright"
                aria-hidden="true"
              />
              <span>Motivos principales de cancelación / salida</span>
            </p>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-medium text-ink hover:border-line-strong transition cursor-pointer"
            >
              <Download size={12} aria-hidden="true" />
              <span>Feedback CSV</span>
            </button>
          </div>

          <div className="space-y-2 tabular-nums">
            {churnSummary.reasonBreakdown.map((bucket) => (
              <div key={bucket.reasonCode} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ink">{bucket.label}</span>
                  <span className="text-muted">
                    {bucket.count} ({bucket.percentage}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-300"
                    style={{ width: `${Math.max(4, bucket.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {(["all", "new", "contacted", "recovered", "closed"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer ${
                  statusFilter === st
                    ? "border-primary bg-primary/14 text-primary-bright font-semibold"
                    : "border-line bg-surface-soft text-muted hover:text-ink"
                }`}
              >
                {st === "all" ? "Todos" : FOLLOWUP_STATUS_LABELS[st]}
              </button>
            )
          )}
        </div>
        <span className="text-[11px] text-subtle tabular-nums">
          Mostrando {visibleEntries.length} de {entries.length}
        </span>
      </div>

      {saveError && (
        <p
          role="alert"
          className="rounded-xl border border-danger-line bg-danger-soft px-3 py-2 text-xs text-danger-text"
        >
          {saveError}
        </p>
      )}

      {/* Chronological Feedback Feed */}
      <ul className="space-y-2.5">
        {visibleEntries.map((entry) => {
          const eventBadge = EVENT_KIND_BADGES[entry.event_kind];
          const reasonLabel =
            SAAS_CANCEL_REASON_LABELS[entry.reason_code] ?? entry.reason_code;
          const isOnboardingExit =
            entry.transactions_count < 5 || entry.accounts_count === 0;
          const draftStatus =
            statusDrafts[entry.id] ?? entry.owner_followup_status;
          const draftNote =
            noteDrafts[entry.id] !== undefined
              ? noteDrafts[entry.id]!
              : entry.owner_followup_note;
          const isDirty =
            draftStatus !== entry.owner_followup_status ||
            draftNote.trim() !== entry.owner_followup_note.trim();
          const isSaving = savingId === entry.id;

          const waFollowupUrl = buildWhatsAppCancellationFollowupUrl({
            customerName: entry.customer_name || entry.customer_email,
            reasonCode: entry.reason_code,
          });

          return (
            <li
              key={entry.id}
              className="rounded-xl border border-line bg-surface-soft/45 p-3.5 space-y-3"
            >
              {/* Header row */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold text-ink truncate">
                      {entry.customer_name || "Cliente"}
                    </p>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${eventBadge.cls}`}
                    >
                      {eventBadge.label}
                    </span>
                    <span className="rounded-full border border-primary/35 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary-bright">
                      {reasonLabel}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FOLLOWUP_STATUS_TONES[entry.owner_followup_status]}`}
                    >
                      {FOLLOWUP_STATUS_LABELS[entry.owner_followup_status]}
                    </span>
                  </div>
                  <p className="text-xs text-muted truncate">
                    {entry.customer_email || "Sin correo"} ·{" "}
                    {formatShortDateEs(entry.created_at)}
                  </p>
                </div>

                <a
                  href={waFollowupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary-bright hover:bg-primary hover:text-on-primary transition shrink-0"
                >
                  <MessageCircle size={12} aria-hidden="true" />
                  <span>WhatsApp empático</span>
                </a>
              </div>

              {/* Verbatim customer comment */}
              {entry.reason_detail ? (
                <blockquote className="rounded-lg border border-line bg-surface-raised px-3 py-2 text-xs text-ink leading-relaxed">
                  “{entry.reason_detail}”
                </blockquote>
              ) : (
                <p className="text-[11px] italic text-subtle">
                  Sin comentario escrito adicional.
                </p>
              )}

              {/* Automatic server-side behavioral usage snapshot */}
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                  Antigüedad: <strong className="text-ink">{entry.tenure_days}d</strong>
                </span>
                <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                  Cuentas: <strong className="text-ink">{entry.accounts_count}</strong>
                </span>
                <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                  Movimientos:{" "}
                  <strong className="text-ink">{entry.transactions_count}</strong>
                </span>
                <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                  IA mes:{" "}
                  <strong className="text-ink">
                    {entry.monthly_chat_used} chat · {entry.monthly_ocr_used} OCR
                  </strong>
                </span>
                <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                  {formatMoney(entry.price_gtq, "GTQ")}/mes
                </span>
                {entry.would_return && (
                  <span className="rounded-md border border-line bg-surface-raised px-2 py-0.5 text-muted">
                    ¿Volvería?:{" "}
                    <strong className="text-ink">
                      {entry.would_return === "yes"
                        ? "Sí"
                        : entry.would_return === "maybe"
                          ? "Tal vez"
                          : "No"}
                    </strong>
                  </span>
                )}
                {isOnboardingExit && (
                  <span className="rounded-md border border-warning-line bg-warning-soft px-2 py-0.5 font-semibold text-warning">
                    Salida temprana (onboarding)
                  </span>
                )}
              </div>

              {/* Founder follow-up status + learning note */}
              <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
                <select
                  aria-label="Estado de seguimiento"
                  value={draftStatus}
                  onChange={(e) =>
                    setStatusDrafts((prev) => ({
                      ...prev,
                      [entry.id]: e.target.value as SaasFollowupStatus,
                    }))
                  }
                  className="input-field !w-auto min-h-9 !py-1 text-xs"
                >
                  {(
                    ["new", "contacted", "recovered", "closed"] as const
                  ).map((st) => (
                    <option key={st} value={st}>
                      {FOLLOWUP_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>

                <input
                  type="text"
                  maxLength={500}
                  value={draftNote}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({
                      ...prev,
                      [entry.id]: e.target.value,
                    }))
                  }
                  placeholder="Aprendizaje o nota privada de seguimiento…"
                  className="input-field flex-1 min-w-[200px] min-h-9 !py-1 text-xs"
                />

                <button
                  type="button"
                  disabled={!isDirty || isSaving}
                  onClick={() => void handleSaveFollowup(entry)}
                  className="btn-primary min-h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {isSaving ? (
                    <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Check size={12} aria-hidden="true" />
                  )}
                  <span>Guardar</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
