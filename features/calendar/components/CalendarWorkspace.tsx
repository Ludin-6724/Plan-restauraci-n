"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { addMonths, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import {
  CalendarDays,
  Columns3,
  Gift,
  ListTodo,
  MessageSquare,
  Mic,
  Plus,
  Search,
  X,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { parseLocalDate, todayISO } from "@/lib/plan-calendar";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";
import type { FinanceTabId } from "@/features/finance-saas/navigation";
import {
  formatMoney,
  type FinanceOverviewPayload,
} from "@/features/finance/types";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
  type CalendarEvent,
} from "../types";
import {
  computeSnoozeInterval,
  groupEventsByLocalDay,
} from "../utils/calendar-math";
import {
  buildFinanceCalendarItems,
  mergeCalendarWithFinanceOverlay,
  summarizeCalendarMonth,
} from "../utils/finance-calendar-overlay";
import {
  buildResponsibilityCalendarItems,
  mergeCalendarWithResponsibilities,
  selectUnscheduledHorizonResponsibilities,
  type ResponsibilityCalendarItemMeta,
} from "../utils/responsibilities-calendar-overlay";
import {
  openColibriAssistant,
  useCalendarEvents,
} from "../hooks/use-calendar-events";
import { useResponsibilities } from "@/features/responsibilities/hooks/use-responsibilities";
import type { ResponsibilityItem } from "@/features/responsibilities/types";
import { ResponsibilityEditSheet } from "@/features/responsibilities/components/ResponsibilityEditSheet";
import { EventFormModal } from "./EventFormModal";
import { MonthAgendaView } from "./MonthAgendaView";
import { SeasonResponsibilitiesPanel } from "./SeasonResponsibilitiesPanel";
import { UpcomingListView } from "./UpcomingListView";
import { WeekGridView } from "./WeekGridView";

type CalendarViewMode = "month" | "week" | "upcoming";
type CalendarOriginFilter = "all" | "payments" | "events" | "responsibilities";

const GIFT_BANNER_STORAGE_KEY = "colibri-calendar-gift-banner-dismissed:v1";
const GIFT_BANNER_EVENT = "colibri:calendar-gift-banner-dismissed";

function subscribeGiftBannerDismissed(cb: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(GIFT_BANNER_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(GIFT_BANNER_EVENT, cb);
  };
}

function readGiftBannerDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(GIFT_BANNER_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export interface CalendarWorkspaceProps {
  mode?: "bosque" | "finance-saas";
  financeOverview?: FinanceOverviewPayload | null;
  onNavigateFinanceTab?: (tab: FinanceTabId) => void;
  createTriggerToken?: number;
}

export function CalendarWorkspace({
  mode = "bosque",
  financeOverview = null,
  onNavigateFinanceTab,
  createTriggerToken = 0,
}: CalendarWorkspaceProps = {}) {
  const isSaasMode = mode === "finance-saas";
  const searchParams = useSearchParams();
  const initialDateParam = searchParams.get("date");
  const initialEventId = searchParams.get("event");

  const validInitialDate =
    initialDateParam && /^\d{4}-\d{2}-\d{2}$/.test(initialDateParam)
      ? initialDateParam
      : todayISO();

  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [originFilter, setOriginFilter] = useState<CalendarOriginFilter>("all");
  const [dateState, setDateState] = useState<{
    param: string | null;
    selected: string;
    anchor: Date;
  }>(() => ({
    param: initialDateParam,
    selected: validInitialDate,
    anchor: parseLocalDate(validInitialDate),
  }));
  const selectedDate =
    dateState.param === initialDateParam ? dateState.selected : validInitialDate;
  const anchorDate =
    dateState.param === initialDateParam
      ? dateState.anchor
      : parseLocalDate(validInitialDate);

  const setSelectedDate = (ymd: string) =>
    setDateState({ param: initialDateParam, selected: ymd, anchor: anchorDate });
  const setAnchorDate = (next: Date) =>
    setDateState({ param: initialDateParam, selected: selectedDate, anchor: next });

  const [categoryFilter, setCategoryFilter] = useState<CalendarCategory | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [modalInitialDate, setModalInitialDate] = useState(validInitialDate);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [editingResponsibility, setEditingResponsibility] =
    useState<ResponsibilityItem | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const lastCreateTokenRef = useRef(0);

  const giftBannerDismissed = useSyncExternalStore(
    subscribeGiftBannerDismissed,
    readGiftBannerDismissed,
    () => true
  );

  useEffect(() => {
    if (createTriggerToken > 0 && createTriggerToken !== lastCreateTokenRef.current) {
      lastCreateTokenRef.current = createTriggerToken;
      const timer = window.setTimeout(() => {
        setEditingEvent(null);
        setModalInitialDate(selectedDate);
        setModalOpen(true);
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [createTriggerToken, selectedDate]);

  const rangeWindow = useMemo(() => {
    const from = startOfMonth(subMonths(anchorDate, 1));
    const to = endOfMonth(addMonths(anchorDate, 2));
    return {
      fromIso: from.toISOString(),
      toIso: to.toISOString(),
      fromYmd: format(from, "yyyy-MM-dd"),
      toYmd: format(to, "yyyy-MM-dd"),
    };
  }, [anchorDate]);

  const { events, loading, error, saving, createEvent, updateEvent, deleteEvent } =
    useCalendarEvents(rangeWindow);

  const {
    items: responsibilities,
    saving: respSaving,
    updateResponsibility,
    toggleComplete: toggleResponsibilityComplete,
    deleteResponsibility,
  } = useResponsibilities({ enabled: !isSaasMode });

  const responsibilityById = useMemo(
    () => new Map(responsibilities.map((r) => [r.id, r])),
    [responsibilities]
  );

  const { allMergedEvents, financeMetaByEventId, responsibilityMetaByEventId } =
    useMemo(() => {
      if (isSaasMode) {
        if (!financeOverview) {
          return {
            allMergedEvents: events,
            financeMetaByEventId: {} as Record<
              string,
              ReturnType<typeof buildFinanceCalendarItems>[number]["meta"]
            >,
            responsibilityMetaByEventId: {} as Record<
              string,
              ResponsibilityCalendarItemMeta
            >,
          };
        }
        const projected = buildFinanceCalendarItems(
          financeOverview,
          rangeWindow.fromYmd,
          rangeWindow.toYmd
        );
        const merged = mergeCalendarWithFinanceOverlay(events, projected);
        return {
          allMergedEvents: merged.mergedEvents,
          financeMetaByEventId: merged.financeMetaByEventId,
          responsibilityMetaByEventId: {} as Record<
            string,
            ResponsibilityCalendarItemMeta
          >,
        };
      }

      const projectedResp = buildResponsibilityCalendarItems(
        responsibilities,
        rangeWindow.fromYmd,
        rangeWindow.toYmd,
        todayISO()
      );
      const mergedResp = mergeCalendarWithResponsibilities(events, projectedResp);
      return {
        allMergedEvents: mergedResp.mergedEvents,
        financeMetaByEventId: {} as Record<
          string,
          ReturnType<typeof buildFinanceCalendarItems>[number]["meta"]
        >,
        responsibilityMetaByEventId: mergedResp.responsibilityMetaByEventId,
      };
    }, [
      events,
      financeOverview,
      isSaasMode,
      rangeWindow.fromYmd,
      rangeWindow.toYmd,
      responsibilities,
    ]);

  const unscheduledResponsibilities = useMemo(() => {
    if (isSaasMode) {
      return {
        overdue: [],
        week: [],
        month: [],
        season: [],
        totalCount: 0,
      };
    }
    const q = searchQuery.trim().toLowerCase();
    const filteredResp = responsibilities.filter((r) => {
      if (originFilter === "events") return false;
      if (categoryFilter !== "all" && r.category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.title} ${r.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return selectUnscheduledHorizonResponsibilities(filteredResp, {
      anchorDateYmd: format(anchorDate, "yyyy-MM-dd"),
      todayYmd: todayISO(),
    });
  }, [
    anchorDate,
    categoryFilter,
    isSaasMode,
    originFilter,
    responsibilities,
    searchQuery,
  ]);

  const activeMonthYm = format(anchorDate, "yyyy-MM");
  const monthSummary = useMemo(
    () =>
      isSaasMode
        ? summarizeCalendarMonth(
            allMergedEvents,
            financeMetaByEventId,
            activeMonthYm,
            financeOverview?.preferences?.base_currency || "GTQ"
          )
        : null,
    [activeMonthYm, allMergedEvents, financeMetaByEventId, financeOverview?.preferences?.base_currency, isSaasMode]
  );

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMergedEvents.filter((ev) => {
      if (ev.status === "CANCELLED") return false;
      const isProjectedFinance = Boolean(financeMetaByEventId[ev.id]);
      const isProjectedResp = Boolean(responsibilityMetaByEventId[ev.id]);
      if (originFilter === "payments" && !isProjectedFinance && ev.category !== "finanzas") {
        return false;
      }
      if (originFilter === "responsibilities" && !isProjectedResp) {
        return false;
      }
      if (originFilter === "events" && (isProjectedFinance || isProjectedResp)) {
        return false;
      }
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.title} ${ev.location} ${ev.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    allMergedEvents,
    categoryFilter,
    financeMetaByEventId,
    originFilter,
    responsibilityMetaByEventId,
    searchQuery,
  ]);

  const eventsByDay = useMemo(
    () => groupEventsByLocalDay(filteredEvents),
    [filteredEvents]
  );

  const showToast = (text: string) => {
    setBannerMsg(text);
    window.setTimeout(() => {
      setBannerMsg((prev) => (prev === text ? null : prev));
    }, 3200);
  };

  const handleOpenCreate = (ymd: string = selectedDate) => {
    setEditingEvent(null);
    setModalInitialDate(ymd);
    setModalOpen(true);
  };

  const handleOpenEdit = (ev: CalendarEvent) => {
    const finMeta = financeMetaByEventId[ev.id];
    if (finMeta) {
      onNavigateFinanceTab?.(finMeta.targetTab);
      return;
    }
    const respMeta = responsibilityMetaByEventId[ev.id];
    if (respMeta) {
      const target = responsibilityById.get(respMeta.responsibilityId);
      if (target) setEditingResponsibility(target);
      return;
    }
    setEditingEvent(ev);
    setModalOpen(true);
  };

  const handleToggleComplete = async (ev: CalendarEvent) => {
    const finMeta = financeMetaByEventId[ev.id];
    if (finMeta) {
      onNavigateFinanceTab?.(finMeta.targetTab);
      return;
    }
    const respMeta = responsibilityMetaByEventId[ev.id];
    if (respMeta) {
      const target = responsibilityById.get(respMeta.responsibilityId);
      if (!target) return;
      try {
        const updated = await toggleResponsibilityComplete(target);
        showToast(
          updated.status === "done"
            ? `Completada: ${updated.title}`
            : `Reabierta: ${updated.title}`
        );
      } catch {
        showToast("No se pudo actualizar la responsabilidad.");
      }
      return;
    }
    const nextStatus = ev.status === "COMPLETED" ? "CONFIRMED" : "COMPLETED";
    try {
      await updateEvent(ev.id, { status: nextStatus });
      showToast(
        nextStatus === "COMPLETED"
          ? `Completado: ${ev.title}`
          : `Reabierto: ${ev.title}`
      );
    } catch {
      showToast("No se pudo actualizar el estado del evento.");
    }
  };

  const handleToggleSeasonResponsibility = async (item: ResponsibilityItem) => {
    try {
      const updated = await toggleResponsibilityComplete(item);
      showToast(
        updated.status === "done"
          ? `Completada: ${updated.title}`
          : `Reabierta: ${updated.title}`
      );
    } catch {
      showToast("No se pudo actualizar la responsabilidad.");
    }
  };

  const handleAssignResponsibilityDate = async (
    item: ResponsibilityItem,
    dateYmd: string
  ) => {
    try {
      const nextHorizon = dateYmd === todayISO() ? "today" : item.horizon === "season" ? "month" : item.horizon;
      await updateResponsibility(item.id, {
        due_date: dateYmd,
        horizon: nextHorizon,
      });
      showToast(`Ubicada en el calendario (${dateYmd}): ${item.title}`);
    } catch {
      showToast("No se pudo asignar la fecha en el calendario.");
    }
  };

  const handleSnoozeEvent = async (
    ev: CalendarEvent,
    modeSnooze: "15m" | "60m" | "tomorrow_9am"
  ) => {
    if (financeMetaByEventId[ev.id]) return;
    const next = computeSnoozeInterval({
      currentStartsAtIso: ev.starts_at,
      currentEndsAtIso: ev.ends_at,
      mode: modeSnooze,
    });
    const labels = {
      "15m": "+15 min",
      "60m": "+1 hora",
      tomorrow_9am: "mañana 09:00",
    } as const;
    try {
      await updateEvent(ev.id, {
        starts_at: next.startsAtIso,
        ends_at: next.endsAtIso,
        status: "CONFIRMED",
        reminder_minutes_before: ev.reminder_minutes_before ?? 0,
      });
      showToast(`Pospuesto (${labels[modeSnooze]}): ${ev.title}`);
    } catch {
      showToast("No se pudo posponer el recordatorio.");
    }
  };

  const handleDismissGiftBanner = () => {
    try {
      window.localStorage.setItem(GIFT_BANNER_STORAGE_KEY, "1");
      window.dispatchEvent(new Event(GIFT_BANNER_EVENT));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-3">
      {/* Included Gift Welcome Strip (Colibrí Finanzas SaaS only, dismissible) */}
      {isSaasMode && !giftBannerDismissed && (
        <div className="rounded-2xl border border-line bg-surface-raised px-3.5 py-3 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary-bright">
              <Gift size={16} aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-semibold text-ink">
                Calendario incluido gratis en tu cuenta
              </p>
              <p className="text-xs text-muted leading-relaxed">
                Tus cortes y pagos de tarjetas, gastos fijos, deudas y cobros aparecen aquí automáticamente junto a tus eventos y recordatorios personales, sin gastar tu cuota IA.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismissGiftBanner}
            aria-label="Cerrar aviso del calendario incluido"
            className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Compact Command Bar: Keeps the full calendar grid immediately above the fold */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start lg:gap-4">
          {!isSaasMode && (
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink">
              Calendario
            </h1>
          )}

          {/* View Mode Switcher */}
          <div className="inline-flex rounded-xl border border-line bg-surface-soft/65 p-0.5">
            {(
              [
                { id: "month", label: "Mes", icon: CalendarDays },
                { id: "week", label: "Semana", icon: Columns3 },
                { id: "upcoming", label: "Próximos", icon: ListTodo },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  className={`inline-flex min-h-9 sm:min-h-8 items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    active
                      ? "bg-primary text-on-primary shadow-xs"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Icon size={13} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Origin Quick Filter */}
          {isSaasMode ? (
            <div className="inline-flex rounded-xl border border-line bg-surface-soft/55 p-0.5">
              {(
                [
                  { id: "all", label: "Todo" },
                  { id: "payments", label: "Pagos y cobros" },
                  { id: "events", label: "Eventos" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOriginFilter(opt.id)}
                  className={`min-h-9 sm:min-h-8 rounded-lg px-2.5 text-xs font-medium transition cursor-pointer ${
                    originFilter === opt.id
                      ? "bg-surface-raised text-ink font-semibold shadow-xs"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="inline-flex rounded-xl border border-line bg-surface-soft/55 p-0.5">
              {(
                [
                  { id: "all", label: "Todo" },
                  { id: "events", label: "Eventos" },
                  { id: "responsibilities", label: "Por hacer" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOriginFilter(opt.id)}
                  className={`min-h-9 sm:min-h-8 rounded-lg px-2.5 text-xs font-medium transition cursor-pointer ${
                    originFilter === opt.id
                      ? "bg-surface-raised text-ink font-semibold shadow-xs"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Actions: Dictate to Colibri + Chat + New Event */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => openColibriAssistant({ voice: true })}
            className="flex-1 sm:flex-none inline-flex min-h-10 sm:min-h-9 items-center justify-center gap-1.5 rounded-xl border border-primary/50 bg-primary/14 px-3 py-2 text-xs font-semibold text-ink hover:bg-primary/22 transition cursor-pointer"
          >
            <Mic size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span>Dictar a Colibrí</span>
          </button>
          <button
            type="button"
            onClick={() => openColibriAssistant({ voice: false })}
            title="Abrir chat de Colibrí"
            className="inline-flex min-h-10 sm:min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-soft/70 px-2.5 py-2 text-xs font-medium text-ink hover:border-primary/55 transition cursor-pointer"
          >
            <MessageSquare size={14} className="text-primary-bright shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Chat</span>
          </button>
          <PrimaryButton
            onClick={() => handleOpenCreate(selectedDate)}
            className="min-h-10 sm:min-h-9 !py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus size={14} aria-hidden="true" />
            <span>Nuevo evento</span>
          </PrimaryButton>
        </div>
      </div>

      {/* Compact Monthly Summary Strip for SaaS (Payments · Collections · Personal Events) */}
      {isSaasMode && monthSummary && (
        <div className="grid grid-cols-3 gap-2 tabular-nums">
          <div className="rounded-xl border border-line bg-surface-raised px-3 py-2">
            <span className="block text-[11px] text-muted truncate">
              Pagos del mes
            </span>
            <strong className="block text-sm sm:text-base font-bold text-ink truncate">
              {formatMoney(monthSummary.paymentTotalInBase, monthSummary.baseCurrency)}
            </strong>
            <span className="block text-[10px] text-subtle">
              {monthSummary.paymentCount}{" "}
              {monthSummary.paymentCount === 1 ? "fecha" : "fechas"}
            </span>
          </div>

          <div className="rounded-xl border border-line bg-surface-raised px-3 py-2">
            <span className="block text-[11px] text-muted truncate">
              Cobros esperados
            </span>
            <strong className="block text-sm sm:text-base font-bold text-success truncate">
              {formatMoney(monthSummary.collectionTotalInBase, monthSummary.baseCurrency)}
            </strong>
            <span className="block text-[10px] text-subtle">
              {monthSummary.collectionCount}{" "}
              {monthSummary.collectionCount === 1 ? "cobro" : "cobros"}
            </span>
          </div>

          <div className="rounded-xl border border-line bg-surface-raised px-3 py-2">
            <span className="block text-[11px] text-muted truncate">
              Eventos personales
            </span>
            <strong className="block text-sm sm:text-base font-bold text-ink truncate">
              {monthSummary.personalEventCount}
            </strong>
            <span className="block text-[10px] text-subtle">
              En agenda del mes
            </span>
          </div>
        </div>
      )}

      {/* Single-Row Scrollable Category Pills (with scroll-fade-x) + Compact 16px Search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="calendar-no-scrollbar scroll-fade-x flex items-center gap-1.5 overflow-x-auto pr-6 pb-0.5 min-w-0">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`shrink-0 min-h-11 sm:min-h-8 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
              categoryFilter === "all"
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface-soft/50 text-muted hover:text-ink"
            }`}
          >
            Todos
          </button>
          {CALENDAR_CATEGORIES.map((cat) => {
            const meta = CALENDAR_CATEGORY_META[cat];
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(active ? "all" : cat)}
                style={
                  active
                    ? {
                        borderColor: meta.accentBorder,
                        backgroundColor: meta.tintBg,
                      }
                    : undefined
                }
                className={`shrink-0 min-h-11 sm:min-h-8 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "text-ink"
                    : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.dotColor }}
                />
                {meta.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-56 shrink-0">
          <Search
            size={14}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            aria-label="Buscar evento o lugar"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar evento o lugar..."
            className="input-field min-h-11 sm:min-h-9 !py-1.5 !pl-9 text-base sm:text-xs"
          />
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMsg && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-success-line bg-success-soft px-3.5 py-2.5 text-xs font-semibold text-success flex items-center gap-2"
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-success shrink-0"
          />
          <span>{bannerMsg}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger/40 bg-danger/12 px-3.5 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {/* Main Calendar Canvas */}
      {loading && allMergedEvents.length === 0 ? (
        <GlassCard className="p-8 text-center text-sm text-muted">
          Cargando tu calendario...
        </GlassCard>
      ) : viewMode === "month" ? (
        <MonthAgendaView
          monthAnchor={anchorDate}
          selectedDate={selectedDate}
          highlightedEventId={initialEventId}
          eventsByDay={eventsByDay}
          financeMetaByEventId={financeMetaByEventId}
          responsibilityMetaByEventId={responsibilityMetaByEventId}
          onOpenFinanceTarget={onNavigateFinanceTab}
          onChangeMonth={setAnchorDate}
          onSelectDate={setSelectedDate}
          onCreateForDate={handleOpenCreate}
          onEditEvent={handleOpenEdit}
          onToggleComplete={handleToggleComplete}
          onSnoozeEvent={handleSnoozeEvent}
          onAskColibriVoice={() => openColibriAssistant({ voice: true })}
        />
      ) : viewMode === "week" ? (
        <WeekGridView
          weekAnchor={anchorDate}
          selectedDate={selectedDate}
          highlightedEventId={initialEventId}
          eventsByDay={eventsByDay}
          financeMetaByEventId={financeMetaByEventId}
          responsibilityMetaByEventId={responsibilityMetaByEventId}
          onOpenFinanceTarget={onNavigateFinanceTab}
          onChangeWeek={setAnchorDate}
          onSelectDate={setSelectedDate}
          onCreateForDate={handleOpenCreate}
          onEditEvent={handleOpenEdit}
          onToggleComplete={handleToggleComplete}
          onSnoozeEvent={handleSnoozeEvent}
          onAskColibriVoice={() => openColibriAssistant({ voice: true })}
        />
      ) : (
        <UpcomingListView
          events={filteredEvents}
          financeMetaByEventId={financeMetaByEventId}
          responsibilityMetaByEventId={responsibilityMetaByEventId}
          onOpenFinanceTarget={onNavigateFinanceTab}
          onEditEvent={handleOpenEdit}
          onToggleComplete={handleToggleComplete}
          onAskColibriVoice={() => openColibriAssistant({ voice: true })}
        />
      )}

      {/* Undated / Season Responsibilities Panel (Bosque mode only) */}
      {!isSaasMode && (
        <SeasonResponsibilitiesPanel
          groups={unscheduledResponsibilities}
          onToggleComplete={(item) => void handleToggleSeasonResponsibility(item)}
          onAssignDate={(item, dateYmd) =>
            void handleAssignResponsibilityDate(item, dateYmd)
          }
          onEdit={(item) => setEditingResponsibility(item)}
        />
      )}

      {editingResponsibility && (
        <ResponsibilityEditSheet
          key={`${editingResponsibility.id}-${editingResponsibility.updated_at}`}
          item={editingResponsibility}
          saving={respSaving}
          onSave={async (id, patch) => {
            const updated = await updateResponsibility(id, patch);
            showToast(`Responsabilidad actualizada: ${updated.title}`);
          }}
          onDelete={async (id) => {
            await deleteResponsibility(id);
            showToast("Responsabilidad eliminada.");
          }}
          onClose={() => setEditingResponsibility(null)}
        />
      )}

      {/* Push Notifications Compact Status Card */}
      <PushToggleCard variant={isSaasMode ? "finance" : "bosque"} compact />

      {modalOpen && (
        <EventFormModal
          key={
            editingEvent
              ? `edit-${editingEvent.id}-${editingEvent.updated_at}`
              : `new-${modalInitialDate}`
          }
          open={modalOpen}
          initialDate={modalInitialDate}
          defaultCategory={isSaasMode ? "personal" : "empresa"}
          editingEvent={editingEvent}
          existingEvents={events}
          saving={saving}
          onClose={() => setModalOpen(false)}
          onCreate={async (payload) => {
            const created = await createEvent(payload);
            showToast(`Evento agendado: ${created.title}`);
          }}
          onUpdate={async (eventId, patch) => {
            const updated = await updateEvent(eventId, patch);
            showToast(`Cambios guardados: ${updated.title}`);
          }}
          onDelete={async (eventId, scope) => {
            await deleteEvent(eventId, scope);
            showToast(
              scope === "series"
                ? "Serie recurrente eliminada del calendario."
                : "Evento eliminado del calendario."
            );
          }}
        />
      )}
    </div>
  );
}
