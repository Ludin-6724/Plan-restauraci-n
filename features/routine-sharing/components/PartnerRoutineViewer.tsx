"use client";

import { useMemo, useState } from "react";
import { BLOCK_ORDER, BLOCK_TITLES, type RoutineBlock } from "@/lib/seeds/content";
import { formatDisplayDate, todayISO } from "@/lib/plan-calendar";
import { GlassCard } from "@/components/ui/Glass";
import { Bell, Sparkles } from "lucide-react";
import {
  CHEER_PRESETS,
  type DailyRoutineRecord,
  type DaySummary,
  type InteractionKind,
  type RoutineInteraction,
  type RoutineItemRecord,
} from "../types";
import { RoutineStatusIcon, SevenDayStrip, statusLabelEs } from "./RoutineStatusBadge";

export function PartnerRoutineViewer({
  partnerName,
  partnerUserId,
  items,
  entries,
  week,
  streak,
  selectedDate,
  onSelectDate,
  interactions,
  onInteract,
}: {
  partnerName: string;
  partnerUserId: string | null;
  items: RoutineItemRecord[];
  entries: DailyRoutineRecord[];
  week: DaySummary[];
  streak: number;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  interactions: RoutineInteraction[];
  onInteract: (params: {
    targetUserId: string;
    date: string;
    kind: InteractionKind;
    body?: string;
    emoji?: string;
    itemKey?: string | null;
  }) => Promise<void>;
}) {
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const today = todayISO();
  const isToday = selectedDate === today;

  const byKey = useMemo(
    () =>
      new Map(
        entries
          .filter((e) => e.date === selectedDate)
          .map((e) => [e.item_key, e])
      ),
    [entries, selectedDate]
  );

  const activeItems = useMemo(() => items.filter((i) => i.is_active), [items]);
  const doneCount = useMemo(
    () =>
      activeItems.filter((i) => {
        const s = byKey.get(i.item_key)?.status;
        return s === "done" || s === "partial";
      }).length,
    [activeItems, byKey]
  );
  const pct = activeItems.length > 0 ? Math.round((doneCount / activeItems.length) * 100) : 0;

  const nudgedKeysToday = useMemo(() => {
    const set = new Set<string>();
    interactions.forEach((int) => {
      if (
        int.kind === "nudge" &&
        int.date === selectedDate &&
        int.target_user_id === partnerUserId &&
        int.item_key
      ) {
        set.add(int.item_key);
      }
    });
    return set;
  }, [interactions, selectedDate, partnerUserId]);

  const sendQuick = async (
    key: string,
    kind: InteractionKind,
    emoji: string,
    body: string,
    itemKey: string | null = null
  ) => {
    if (!partnerUserId) return;
    setBusyKey(key);
    setFeedbackMsg(null);
    try {
      await onInteract({
        targetUserId: partnerUserId,
        date: selectedDate,
        kind,
        emoji,
        body,
        itemKey,
      });
      setFeedbackMsg(
        kind === "nudge" ? "Recordatorio suave enviado." : `${emoji} Ánimo enviado a ${partnerName}.`
      );
      setTimeout(() => setFeedbackMsg(null), 2500);
    } catch (e) {
      setFeedbackMsg(e instanceof Error ? e.message : "No se pudo enviar.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
              Rutina compartida (solo lectura)
            </p>
            <h2 className="text-lg font-semibold text-ink mt-0.5">
              Rutina de {partnerName}
            </h2>
            <p className="text-xs text-subtle capitalize">{formatDisplayDate(selectedDate)}</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-semibold text-ink leading-none">{pct}%</p>
            <p className="text-xs text-subtle mt-1">
              {doneCount}/{activeItems.length} hábitos
            </p>
          </div>
        </div>

        <div className="h-2 rounded-full bg-surface-soft overflow-hidden">
          <div
            className="h-full rounded-full bg-primary-bright transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        <SevenDayStrip
          week={week}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
          streak={streak}
        />

        {partnerUserId && (
          <div className="pt-2 border-t border-line space-y-2">
            <p className="text-[11px] text-subtle">Enviar ánimo rápido:</p>
            <div className="flex flex-wrap gap-1.5">
              {CHEER_PRESETS.map((preset) => (
                <button
                  key={preset.emoji}
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void sendQuick(
                      `cheer-${preset.emoji}`,
                      "cheer",
                      preset.emoji,
                      preset.label,
                      null
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border border-line bg-surface-raised hover:border-primary-bright/60 text-ink transition active:scale-95"
                >
                  <span>{preset.emoji}</span>
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
            {feedbackMsg && (
              <p className="text-xs text-primary-bright">{feedbackMsg}</p>
            )}
          </div>
        )}
      </GlassCard>

      {activeItems.length === 0 ? (
        <GlassCard>
          <p className="text-sm text-muted">
            {partnerName} aún no ha creado hábitos en su rutina compartida. Cuando los agregue, aparecerán aquí en tiempo real.
          </p>
        </GlassCard>
      ) : (
        BLOCK_ORDER.map((block: RoutineBlock) => {
          const blockItems = activeItems.filter((i) => i.block === block);
          if (blockItems.length === 0) return null;
          return (
            <GlassCard key={block} className="space-y-2">
              <h3 className="text-sm font-semibold text-ink tracking-wide">
                {BLOCK_TITLES[block]}
              </h3>
              <div className="space-y-1.5">
                {blockItems.map((item) => {
                  const status = byKey.get(item.item_key)?.status ?? "pending";
                  const alreadyNudged = nudgedKeysToday.has(item.item_key);
                  return (
                    <div
                      key={item.id}
                      className={`check-row justify-between gap-2 ${
                        status === "done" ? "done" : status === "partial" ? "partial" : ""
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className="mt-0.5">
                          <RoutineStatusIcon status={status} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-ink font-medium leading-snug">
                            {item.label}
                          </p>
                          {item.description && (
                            <p className="text-xs text-subtle">{item.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10px] uppercase tracking-wide text-subtle hidden sm:inline">
                          {statusLabelEs(status)}
                        </span>

                        {partnerUserId && status === "done" && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void sendQuick(
                                `item-cheer-${item.item_key}`,
                                "cheer",
                                "👏",
                                `¡Bien por completar "${item.label}"!`,
                                item.item_key
                              )
                            }
                            title={`Felicitar por "${item.label}"`}
                            className="p-1.5 rounded-lg border border-line bg-surface-raised hover:border-primary-bright text-xs transition"
                          >
                            <Sparkles size={13} className="text-primary-bright" />
                          </button>
                        )}

                        {partnerUserId && isToday && status === "pending" && (
                          <button
                            type="button"
                            disabled={busyKey !== null || alreadyNudged}
                            onClick={() =>
                              void sendQuick(
                                `nudge-${item.item_key}`,
                                "nudge",
                                "🔔",
                                `¿Cómo vas con "${item.label}"? ¡Ánimo!`,
                                item.item_key
                              )
                            }
                            title={
                              alreadyNudged
                                ? "Ya enviaste recordatorio hoy"
                                : `Enviar recordatorio suave sobre "${item.label}"`
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] transition ${
                              alreadyNudged
                                ? "border-line text-subtle opacity-60 cursor-default"
                                : "border-line bg-surface-raised hover:border-primary-bright text-muted hover:text-ink"
                            }`}
                          >
                            <Bell size={12} />
                            <span>{alreadyNudged ? "Recordado" : "Recordar"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          );
        })
      )}
    </div>
  );
}
