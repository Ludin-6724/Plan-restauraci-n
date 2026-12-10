"use client";

import { useMemo, useState } from "react";
import { BLOCK_ORDER, BLOCK_TITLES, type RoutineBlock } from "@/lib/seeds/content";
import { formatDisplayDate, todayISO } from "@/lib/plan-calendar";
import { GlassCard } from "@/components/ui/Glass";
import { Bell, CheckCircle2, Sparkles } from "lucide-react";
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
  myUserId,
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
  onToggleVerify,
}: {
  myUserId: string;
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
    itemLabel?: string;
  }) => Promise<void>;
  onToggleVerify: (params: {
    targetUserId: string;
    date: string;
    itemKey?: string | null;
    itemLabel?: string;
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

  const verifiedKeysByMe = useMemo(() => {
    const set = new Set<string>();
    interactions.forEach((int) => {
      if (
        int.kind === "verify" &&
        int.author_id === myUserId &&
        int.date === selectedDate &&
        int.target_user_id === partnerUserId
      ) {
        set.add(int.item_key ?? "__day__");
      }
    });
    return set;
  }, [interactions, myUserId, selectedDate, partnerUserId]);

  const dayVerifiedByMe = verifiedKeysByMe.has("__day__");
  const allCompleted = activeItems.length > 0 && doneCount >= activeItems.length;
  const dayAlreadyNudged = useMemo(
    () =>
      interactions.some(
        (int) =>
          int.kind === "nudge" &&
          int.date === selectedDate &&
          int.target_user_id === partnerUserId &&
          !int.item_key
      ),
    [interactions, selectedDate, partnerUserId]
  );

  const handleToggleOk = async (itemKey: string | null, itemLabel?: string) => {
    if (!partnerUserId) return;
    const key = `ok-${itemKey ?? "day"}`;
    setBusyKey(key);
    setFeedbackMsg(null);
    try {
      const wasVerified = verifiedKeysByMe.has(itemKey ?? "__day__");
      await onToggleVerify({
        targetUserId: partnerUserId,
        date: selectedDate,
        itemKey,
        itemLabel,
      });
      setFeedbackMsg(
        wasVerified
          ? "Visto bueno retirado."
          : itemLabel
            ? `✓ OK registrado en «${itemLabel}».`
            : `✓ OK registrado para el día de ${partnerName}.`
      );
      setTimeout(() => setFeedbackMsg(null), 2500);
    } catch (e) {
      setFeedbackMsg(e instanceof Error ? e.message : "No se pudo actualizar el OK.");
    } finally {
      setBusyKey(null);
    }
  };

  const sendQuick = async (
    key: string,
    kind: InteractionKind,
    emoji: string,
    body: string,
    itemKey: string | null = null,
    itemLabel?: string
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
        itemLabel,
      });
      setFeedbackMsg(
        kind === "nudge"
          ? `💪 Ánimo enviado a ${partnerName}.`
          : `${emoji} Ánimo enviado a ${partnerName}.`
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
          <div className="pt-2 border-t border-line space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px] text-subtle">
                {allCompleted
                  ? "¡Completó todos sus pilares! Ya puedes darle OK ✓ al día."
                  : "Da OK ✓ en cada pilar completado o anímale en los pendientes."}
              </p>
              {allCompleted || dayVerifiedByMe ? (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void handleToggleOk(null)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition active:scale-95 ${
                    dayVerifiedByMe
                      ? "border-primary-bright bg-primary/24 text-ink"
                      : "border-primary/45 bg-primary/14 text-ink hover:bg-primary/22"
                  }`}
                >
                  <CheckCircle2 size={14} className="text-primary-bright" />
                  {dayVerifiedByMe ? "✓ OK dado al día" : "Dar OK al día ✓"}
                </button>
              ) : (
                isToday && (
                  <button
                    type="button"
                    disabled={busyKey !== null || dayAlreadyNudged}
                    onClick={() =>
                      void sendQuick(
                        "nudge-day",
                        "nudge",
                        "💪",
                        `¡Ánimo ${partnerName}! Aún estás a tiempo de completar tus pilares de hoy.`,
                        null
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                      dayAlreadyNudged
                        ? "border-line text-subtle opacity-60 cursor-default"
                        : "border-primary/40 bg-primary/10 text-ink hover:bg-primary/20 active:scale-95"
                    }`}
                  >
                    <Bell size={13} className="text-primary-bright" />
                    {dayAlreadyNudged ? "Ánimo enviado hoy" : "Animar a completar hoy 💪"}
                  </button>
                )
              )}
            </div>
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
                  const isCompleted = status === "done" || status === "partial";
                  const alreadyNudged = nudgedKeysToday.has(item.item_key);
                  const isOk = verifiedKeysByMe.has(item.item_key);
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

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                        <span className="text-[10px] uppercase tracking-wide text-subtle hidden sm:inline">
                          {statusLabelEs(status)}
                        </span>

                        {/* OK ✓ only enabled when the pillar/item is completed (or to toggle off an existing OK) */}
                        {partnerUserId && (isCompleted || isOk) && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleToggleOk(item.item_key, item.label)}
                            title={
                              isOk
                                ? `Quitar OK en "${item.label}"`
                                : `Dar visto bueno (OK) en "${item.label}"`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition active:scale-95 ${
                              isOk
                                ? "border-primary-bright bg-primary/24 text-ink"
                                : "border-primary/45 bg-primary/14 hover:bg-primary/24 text-ink"
                            }`}
                          >
                            <CheckCircle2
                              size={12}
                              className="text-primary-bright"
                            />
                            <span>{isOk ? "OK ✓" : "Dar OK ✓"}</span>
                          </button>
                        )}

                        {partnerUserId && isCompleted && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void sendQuick(
                                `item-cheer-${item.item_key}`,
                                "cheer",
                                "👏",
                                `¡Bien por completar "${item.label}"!`,
                                item.item_key,
                                item.label
                              )
                            }
                            title={`Felicitar por "${item.label}"`}
                            className="p-1.5 rounded-lg border border-line bg-surface-raised hover:border-primary-bright text-xs transition"
                          >
                            <Sparkles size={13} className="text-primary-bright" />
                          </button>
                        )}

                        {/* When NOT completed yet: offer Encourage / Remind instead of OK */}
                        {partnerUserId && !isCompleted && isToday && (
                          <button
                            type="button"
                            disabled={busyKey !== null || alreadyNudged}
                            onClick={() =>
                              void sendQuick(
                                `nudge-${item.item_key}`,
                                "nudge",
                                "💪",
                                `¡Ánimo con "${item.label}"! Tú puedes completarlo hoy.`,
                                item.item_key,
                                item.label
                              )
                            }
                            title={
                              alreadyNudged
                                ? "Ya enviaste ánimo hoy"
                                : `Animar a completar "${item.label}"`
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition ${
                              alreadyNudged
                                ? "border-line text-subtle opacity-60 cursor-default"
                                : "border-line bg-surface-raised hover:border-primary-bright text-ink active:scale-95"
                            }`}
                          >
                            <Bell size={12} className={alreadyNudged ? "" : "text-primary-bright"} />
                            <span>{alreadyNudged ? "Animado" : "Animar 💪"}</span>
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
