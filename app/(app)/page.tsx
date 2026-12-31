"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useData, useRoutineCompletion, useStreak } from "@/lib/data-context";
import {
  formatDisplayDate,
  phaseForDay,
  phaseLabel,
  planDayNumber,
  todayISO,
  weekdayIndex,
} from "@/lib/plan-calendar";
import {
  BASE_ROUTINE_KEY_SET,
  MORNING_PILLAR_KEYS,
  PHASE_MILESTONES,
  allRoutineItemsFor,
  purposeForWeekday,
  type MorningPillarKey,
  type RoutineBlock,
} from "@/lib/seeds/content";
import { getPack } from "@/lib/packs";
import { purposeLabelFor, tradingEnabledFor } from "@/lib/purpose";
import { isAutoRoutineKey } from "@/lib/routine-sync";
import { GlassCard, PageHeader } from "@/components/ui/Glass";
import { syncCustomRoutineItemNow, syncRoutineStatusNow } from "@/lib/supabase/cloud";
import { notifyPartnersPillarsCompleted } from "@/features/notifications/push-client";
import { MorningCompassCard } from "@/features/morning-ritual/components/MorningCompassCard";
import { AddHabitModal } from "@/features/morning-ritual/components/AddHabitModal";
import { CalendarQuickCard } from "@/features/calendar/components/CalendarQuickCard";
import { syncMorningActionToCalendar } from "@/features/calendar/hooks/use-calendar-events";
import { FinanceQuickCard } from "@/features/finance/components/FinanceQuickCard";
import { SoftwareQuickCard } from "@/features/software/components/SoftwareQuickCard";
import { ResponsibilitiesQuickCard } from "@/features/responsibilities/components/ResponsibilitiesQuickCard";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Circle,
  HeartPulse,
  Minus,
  Plus,
  Sunrise,
  TrendingUp,
} from "lucide-react";
import { computeDailyScore } from "@/lib/scoring";
import {
  averageScore,
  pillarStatus,
  primaryActionFromReasons,
  scoreBarClass,
  scoresForLastDays,
} from "@/lib/home-insights";

const MORNING_ESSENTIAL_SET = new Set<string>(MORNING_PILLAR_KEYS);

const ESSENTIAL_SHORT_LABELS: Record<MorningPillarKey, string> = {
  pilar_despertar: "1. Despertar",
  pilar_gratitud: "2. Gratitud",
  pilar_visualizacion: "3. Visualizar",
  pilar_accion: "4. Acción",
  pilar_identidad: "5. Identidad",
};

function scoreLevelLabel(score: number): string {
  if (score >= 75) return "nivel alto";
  if (score >= 45) return "nivel medio";
  return "nivel bajo";
}

export default function DashboardPage() {
  const { data, setRoutineStatus, saveMorningRitual, addCustomRoutineItem } = useData();
  const [addHabitOpen, setAddHabitOpen] = useState(false);
  const [showAllHabits, setShowAllHabits] = useState(false);
  const [selectedSparkDate, setSelectedSparkDate] = useState<string | null>(null);

  const today = todayISO();
  const dayNum = planDayNumber(data.profile.plan_start_date, today);
  const phase = phaseForDay(dayNum);
  const completion = useRoutineCompletion(today);
  const streak = useStreak();
  const tradingEnabled = tradingEnabledFor(data.profile.settings);
  const dynLabel = purposeLabelFor(data.profile.settings);
  const purpose = purposeForWeekday(weekdayIndex(today), tradingEnabled);

  const milestones = data.phase_milestones.filter((m) => m.phase === phase);
  const milestonesDone = milestones.filter((m) => m.done).length;
  const milestoneDefs =
    phase <= 3 ? PHASE_MILESTONES[phase as 1 | 2 | 3] : [];

  const last14 = useMemo(() => scoresForLastDays(data, 14), [data]);
  const last7 = last14.slice(-7);
  const prev7 = last14.slice(0, 7);
  const avg7 = averageScore(last7);
  const avgPrev7 = averageScore(prev7);
  const weekDelta =
    avg7 != null && avgPrev7 != null && prev7.some((s) => s.score > 0) ? avg7 - avgPrev7 : null;

  const todayScore =
    last7[last7.length - 1] ?? computeDailyScore(data, today, null);

  const scoringAreas = pillarStatus(todayScore);
  const scoringAreasDone = scoringAreas.filter((p) => p.done).length;

  const purposeHref =
    purpose === "trading" ? "/trading" : purpose === "rest" ? "/palabra" : "/software";

  const action = primaryActionFromReasons(todayScore.reasons_down, purposeHref, dynLabel);

  const seasonPhrase =
    data.profile.settings.season_phrase?.trim() ||
    getPack(data.profile.settings.content_pack_id).season_phrase;

  const allItems = useMemo(
    () => allRoutineItemsFor(data.custom_routine_items),
    [data.custom_routine_items]
  );

  const todayRoutineByKey = new Map(
    data.routines.filter((r) => r.date === today).map((r) => [r.item_key, r])
  );

  const essentialsDoneCount = MORNING_PILLAR_KEYS.filter((k) => {
    const s = todayRoutineByKey.get(k)?.status;
    return s === "done" || s === "partial";
  }).length;

  const firstPendingEssential =
    MORNING_PILLAR_KEYS.find((k) => todayRoutineByKey.get(k)?.status !== "done") ??
    "pilar_despertar";

  const todayMorningEntry = (data.morning_rituals ?? []).find((m) => m.date === today);

  // Inline optional and custom habits ordered with custom & pending items first
  const inlineHabits = [...allItems.filter((item) => !MORNING_ESSENTIAL_SET.has(item.key))].sort(
    (a, b) => {
      const aCustom = !BASE_ROUTINE_KEY_SET.has(a.key) ? 0 : 1;
      const bCustom = !BASE_ROUTINE_KEY_SET.has(b.key) ? 0 : 1;
      const aDone = todayRoutineByKey.get(a.key)?.status === "done" ? 1 : 0;
      const bDone = todayRoutineByKey.get(b.key)?.status === "done" ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      if (aCustom !== bCustom) return aCustom - bCustom;
      return 0;
    }
  );

  const pendingInlineHabits = inlineHabits.filter(
    (item) => todayRoutineByKey.get(item.key)?.status !== "done"
  );

  const visibleInlineHabits = showAllHabits
    ? inlineHabits
    : pendingInlineHabits.slice(0, 5);

  const toggleEssential = (key: MorningPillarKey) => {
    const cur = todayRoutineByKey.get(key)?.status ?? "pending";
    const next = cur === "done" ? "pending" : "done";
    const prevDone = MORNING_PILLAR_KEYS.filter(
      (k) => todayRoutineByKey.get(k)?.status === "done"
    ).length;
    setRoutineStatus(today, key, next);
    void syncRoutineStatusNow(today, key, "manana", next, todayRoutineByKey.get(key)?.notes ?? "");
    if (next === "done" && cur !== "done" && prevDone === 4) {
      void notifyPartnersPillarsCompleted();
    }
  };

  const toggleInlineHabit = (key: string, block: RoutineBlock) => {
    const cur = todayRoutineByKey.get(key)?.status ?? "pending";
    const next = cur === "done" ? "pending" : "done";
    setRoutineStatus(today, key, next);
    void syncRoutineStatusNow(today, key, block, next, todayRoutineByKey.get(key)?.notes ?? "");
  };

  const handleAddHabit = (input: {
    block: RoutineBlock;
    label: string;
    description: string;
    shareWithPartner: boolean;
  }) => {
    const created = addCustomRoutineItem(input);
    void syncCustomRoutineItemNow({
      itemKey: created.key,
      block: created.block,
      label: created.label,
      description: created.description,
      shareWithPartner: created.shareWithPartner,
      isActive: true,
    });
  };

  const selectedSparkDay =
    last7.find((s) => s.date === selectedSparkDate) ?? last7[last7.length - 1] ?? todayScore;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Hola, ${data.profile.name || "amigo"}`}
        subtitle={formatDisplayDate(today)}
      />

      {/* Actionable Hoy workspace: 5 daily essentials + inline optional/custom habits + add habit */}
      <GlassCard className="border-primary/40 space-y-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
                <Sunrise size={13} aria-hidden="true" /> Esenciales de hoy
              </p>
              <h2 className="text-base font-semibold text-ink mt-0.5">
                {essentialsDoneCount === 5
                  ? "¡Completaste tus 5 esenciales hoy!"
                  : `${essentialsDoneCount}/5 esenciales completados`}
              </h2>
            </div>
            <Link
              href="/rutina?tab=habitos"
              className="inline-flex min-h-11 items-center text-xs text-primary-bright hover:underline shrink-0"
            >
              Rutina ({completion.done}/{completion.total})
            </Link>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {MORNING_PILLAR_KEYS.map((key) => {
              const done = todayRoutineByKey.get(key)?.status === "done";
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleEssential(key)}
                  aria-pressed={done}
                  title="Toca para marcar o desmarcar rápido"
                  className={`pillar-chip cursor-pointer transition active:scale-95 ${
                    done ? "pillar-chip--done" : "pillar-chip--todo"
                  }`}
                >
                  {done ? (
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  ) : (
                    <Circle size={12} aria-hidden="true" />
                  )}
                  <span>{ESSENTIAL_SHORT_LABELS[key]}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Link
              href={
                essentialsDoneCount === 5
                  ? "/rutina"
                  : `/rutina?pilar=${firstPendingEssential}`
              }
              className="btn-primary w-full sm:w-auto !py-2.5 !px-4 text-xs"
            >
              <span>
                {essentialsDoneCount === 5
                  ? "Abrir modo guiado"
                  : `Continuar ${ESSENTIAL_SHORT_LABELS[firstPendingEssential]}`}
              </span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setAddHabitOpen(true)}
              className="btn-secondary min-h-11 !py-2 !px-3.5 text-xs font-medium"
            >
              <Plus size={14} aria-hidden="true" />
              <span>+ Hábito</span>
            </button>
          </div>
        </div>

        {/* Inline optional and custom habits */}
        <div className="border-t border-line pt-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Hábitos pendientes y personales</h3>
              <p className="text-[11px] text-subtle">
                {pendingInlineHabits.length === 0
                  ? "Todos los hábitos de hoy están marcados."
                  : `${pendingInlineHabits.length} pendiente${pendingInlineHabits.length === 1 ? "" : "s"} de ${inlineHabits.length}`}
              </p>
            </div>
            {inlineHabits.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllHabits((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs text-primary-bright hover:bg-hover transition shrink-0"
              >
                <span>
                  {showAllHabits
                    ? "Solo pendientes"
                    : `Ver todos (${inlineHabits.length})`}
                </span>
                {showAllHabits ? (
                  <ChevronUp size={14} aria-hidden="true" />
                ) : (
                  <ChevronDown size={14} aria-hidden="true" />
                )}
              </button>
            )}
          </div>

          {visibleInlineHabits.length > 0 ? (
            <div className="space-y-1.5">
              {visibleInlineHabits.map((item) => {
                const status = todayRoutineByKey.get(item.key)?.status ?? "pending";
                const isDone = status === "done";
                const isPartial = status === "partial";
                const isCustom = !BASE_ROUTINE_KEY_SET.has(item.key);
                const auto = isAutoRoutineKey(item.key);

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleInlineHabit(item.key, item.block)}
                    aria-pressed={isDone}
                    className={`check-row w-full text-left items-center !py-2.5 ${
                      isDone ? "done" : isPartial ? "partial" : ""
                    }`}
                  >
                    {isDone ? (
                      <Check size={17} className="text-primary-bright shrink-0" aria-hidden="true" />
                    ) : isPartial ? (
                      <Minus size={17} className="text-warning shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle size={17} className="text-subtle shrink-0" aria-hidden="true" />
                    )}
                    <span className="flex-1 min-w-0">
                      <span
                        className={`block text-sm font-medium leading-snug ${
                          isDone ? "text-muted line-through" : "text-ink"
                        }`}
                      >
                        {item.label}
                      </span>
                      {item.description && (
                        <span className="block text-[11px] text-subtle truncate">
                          {item.description}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {isCustom && (
                        <span className="tag tag--muted !normal-case !tracking-normal !text-[10px]">
                          Propio
                        </span>
                      )}
                      {auto && (
                        <span className="tag tag--accent !normal-case !tracking-normal !text-[10px]">
                          Auto
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-primary-bright">
              ¡Excelente ritmo! Puedes ver todos tus hábitos o agregar uno nuevo.
            </p>
          )}
        </div>
      </GlassCard>

      {todayMorningEntry && (
        <MorningCompassCard
          entry={todayMorningEntry}
          allPillarsDone={essentialsDoneCount === 5}
          compact
          onToggleAction={(actionId) => {
            const nextActions = todayMorningEntry.p4_actions.map((a) =>
              a.id === actionId ? { ...a, completed: !a.completed } : a
            );
            saveMorningRitual({
              ...todayMorningEntry,
              p4_actions: nextActions,
            });
            const toggled = nextActions.find((a) => a.id === actionId);
            if (toggled && toggled.action.trim() && /^\d{2}:\d{2}$/.test(toggled.time.trim())) {
              void syncMorningActionToCalendar({ date: today, action: toggled });
            }
          }}
        />
      )}

      {/* Quick access cards */}
      <FinanceQuickCard />
      <ResponsibilitiesQuickCard />
      <CalendarQuickCard />
      <SoftwareQuickCard />

      {/* Consolidated compact summary card: Puntaje, racha, fase & accessible 7-day sparkline */}
      <GlassCard className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-subtle font-semibold">
              Resumen de avance
            </p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <p className="text-3xl font-bold text-ink tabular-nums">
                {todayScore.score}
                <span className="text-sm font-normal text-subtle">/100</span>
              </p>
              <span className="text-xs text-muted">Puntaje hoy</span>
              {todayScore.delta !== 0 && (
                <span
                  className={`text-xs font-medium ${
                    todayScore.delta > 0 ? "text-primary-bright" : "text-danger-text"
                  }`}
                >
                  {todayScore.delta > 0 ? `↑ +${todayScore.delta}` : `↓ ${todayScore.delta}`} vs ayer
                </span>
              )}
            </div>
          </div>
          <Link
            href="/progreso"
            className="shrink-0 inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary-bright underline"
          >
            <TrendingUp size={14} aria-hidden="true" /> Ver progreso
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Racha ≥80%" value={`${streak}d`} accent />
          <Stat label="Día del plan" value={String(dayNum)} />
          <Stat label="Áreas hoy" value={`${scoringAreasDone}/${scoringAreas.length}`} accent />
        </div>

        <div className="rounded-xl border border-line bg-surface-soft/35 px-3 py-2 space-y-0.5">
          <p className="text-xs font-semibold text-spiritual">{phaseLabel(phase)}</p>
          {phase <= 3 && milestoneDefs.length > 0 && (
            <p className="text-[11px] text-subtle">
              Hitos de fase: {milestonesDone}/{milestoneDefs.length}
              {milestonesDone < milestoneDefs.length ? " · revisa en Progreso" : " · fase en buen ritmo"}
            </p>
          )}
        </div>

        {/* Accessible 7-day sparkline with interactive bar buttons */}
        <div className="space-y-1.5">
          <div className="flex items-end gap-1.5 h-16" role="group" aria-label="Puntaje de los últimos 7 días">
            {last7.map((s) => {
              const h = Math.max(12, (s.score / 100) * 100);
              const isToday = s.date === today;
              const isSelected = selectedSparkDay?.date === s.date;
              const level = scoreLevelLabel(s.score);
              const dayLabel = isToday ? `${s.date} (hoy)` : s.date;
              return (
                <button
                  key={s.date}
                  type="button"
                  onClick={() => setSelectedSparkDate(s.date)}
                  aria-label={`${dayLabel}: puntaje ${s.score} de 100, ${level}`}
                  aria-pressed={isSelected}
                  title={`${dayLabel}: ${s.score}/100 (${level})`}
                  className="flex-1 min-w-0 h-full flex items-end group focus-visible:outline-none"
                >
                  <span
                    className={`w-full rounded-t transition ${scoreBarClass(s.score)} ${
                      isSelected
                        ? "ring-2 ring-primary-bright opacity-100"
                        : isToday
                          ? "ring-1 ring-primary-bright/60 opacity-95"
                          : "opacity-80 group-hover:opacity-100"
                    }`}
                    style={{ height: `${h}%` }}
                  />
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
            <span>
              {selectedSparkDay.date === today ? "Hoy" : selectedSparkDay.date}:{" "}
              <strong className="text-ink">{selectedSparkDay.score}/100</strong>{" "}
              ({scoreLevelLabel(selectedSparkDay.score)})
            </span>
            <span>
              Promedio 7d:{" "}
              <strong className="text-ink">{avg7 != null ? avg7 : "—"}</strong>
              {weekDelta != null && weekDelta !== 0 && (
                <span
                  className={`ml-1.5 ${
                    weekDelta > 0 ? "text-primary-bright" : "text-danger-text"
                  }`}
                >
                  ({weekDelta > 0 ? `+${weekDelta}` : weekDelta} vs sem. ant.)
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Scoring pillars quick links */}
        <div className="border-t border-line pt-3 space-y-2">
          <p className="text-xs font-medium text-muted">Áreas del puntaje hoy</p>
          <div className="flex flex-wrap gap-1.5">
            {scoringAreas.map((p) => {
              const href = p.key === "proposito" ? purposeHref : p.href;
              return (
                <Link
                  key={p.key}
                  href={href}
                  className={`pillar-chip ${p.done ? "pillar-chip--done" : "pillar-chip--todo"}`}
                >
                  {p.done ? (
                    <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  ) : (
                    <Circle size={12} aria-hidden="true" />
                  )}
                  {p.label}
                  {p.key === "rutina" && (
                    <span className="opacity-80">{completion.percent}%</span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>

        {/* Next concrete step to raise today's score */}
        {todayScore.reasons_down.length > 0 && (
          <div className="border-t border-line pt-3 space-y-2.5">
            <p className="text-xs font-semibold text-ink">Para subir tu puntaje hoy</p>
            <ul className="space-y-1">
              {todayScore.reasons_down.slice(0, 2).map((r) => (
                <li key={r} className="text-xs text-danger-text flex gap-2">
                  <span className="shrink-0">·</span>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
            <Link href={action.href} className="btn-primary w-full sm:w-auto text-xs !py-2.5 !px-4">
              {action.label}
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        )}
      </GlassCard>

      <GlassCard className="card-spiritual space-y-2">
        <p className="text-xs uppercase tracking-widest text-spiritual">Frase de temporada</p>
        <p className="text-sm sm:text-base leading-relaxed text-ink italic">{seasonPhrase}</p>
      </GlassCard>

      <Link href="/panico" className="block">
        <div className="panic-cta rounded-2xl p-4 flex items-center gap-3">
          <HeartPulse className="shrink-0" size={28} aria-hidden="true" />
          <div>
            <p className="font-semibold">Estoy en pánico</p>
            <p className="text-xs opacity-80">Protocolo de 10 minutos · un toque</p>
          </div>
        </div>
      </Link>

      <p className="text-[11px] text-subtle text-center pb-4">
        No sustituye atención médica. No cambies medicación sin tu profesional de salud.
      </p>

      <AddHabitModal
        open={addHabitOpen}
        onClose={() => setAddHabitOpen(false)}
        onAdd={handleAddHabit}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface-soft/40 px-3 py-2">
      <p className="text-[10px] text-subtle uppercase tracking-wide">{label}</p>
      <p className={`text-lg sm:text-xl font-bold tabular-nums ${accent ? "text-primary-bright" : "text-ink"}`}>
        {value}
      </p>
    </div>
  );
}
