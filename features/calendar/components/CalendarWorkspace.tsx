"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addMonths, endOfMonth, startOfMonth, subMonths } from "date-fns";
import {
  CalendarDays,
  Columns3,
  ListTodo,
  MessageSquare,
  Mic,
  Plus,
  Search,
} from "lucide-react";
import { GlassCard, PrimaryButton } from "@/components/ui/Glass";
import { parseLocalDate, todayISO } from "@/lib/plan-calendar";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";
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
  openColibriAssistant,
  useCalendarEvents,
} from "../hooks/use-calendar-events";
import { EventFormModal } from "./EventFormModal";
import { MonthAgendaView } from "./MonthAgendaView";
import { UpcomingListView } from "./UpcomingListView";
import { WeekGridView } from "./WeekGridView";

type CalendarViewMode = "month" | "week" | "upcoming";

export function CalendarWorkspace() {
  const searchParams = useSearchParams();
  const initialDateParam = searchParams.get("date");
  const initialEventId = searchParams.get("event");

  const validInitialDate =
    initialDateParam && /^\d{4}-\d{2}-\d{2}$/.test(initialDateParam)
      ? initialDateParam
      : todayISO();

  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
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
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const rangeWindow = useMemo(() => {
    const from = startOfMonth(subMonths(anchorDate, 1));
    const to = endOfMonth(addMonths(anchorDate, 2));
    return {
      fromIso: from.toISOString(),
      toIso: to.toISOString(),
    };
  }, [anchorDate]);

  const { events, loading, error, saving, createEvent, updateEvent, deleteEvent } =
    useCalendarEvents(rangeWindow);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (ev.status === "CANCELLED") return false;
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (q) {
        const hay = `${ev.title} ${ev.location} ${ev.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, categoryFilter, searchQuery]);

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
    setEditingEvent(ev);
    setModalOpen(true);
  };

  const handleToggleComplete = async (ev: CalendarEvent) => {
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

  const handleSnoozeEvent = async (
    ev: CalendarEvent,
    mode: "15m" | "60m" | "tomorrow_9am"
  ) => {
    const next = computeSnoozeInterval({
      currentStartsAtIso: ev.starts_at,
      currentEndsAtIso: ev.ends_at,
      mode,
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
      showToast(`Pospuesto (${labels[mode]}): ${ev.title}`);
    } catch {
      showToast("No se pudo posponer el recordatorio.");
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Command Bar: Keeps the full calendar grid immediately above the fold */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start lg:gap-4">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-ink">
            Calendario
          </h1>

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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-primary text-on-primary shadow-xs"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions: Dictate to Colibri + Chat + New Event */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => openColibriAssistant({ voice: true })}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-primary/50 bg-primary/14 px-3 py-2 text-xs font-semibold text-ink hover:bg-primary/22 transition"
          >
            <Mic size={14} className="text-primary-bright shrink-0" />
            <span>Dictar a Colibrí</span>
          </button>
          <button
            type="button"
            onClick={() => openColibriAssistant({ voice: false })}
            title="Abrir chat de Colibrí"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-soft/70 px-2.5 py-2 text-xs font-medium text-ink hover:border-primary/55 transition"
          >
            <MessageSquare size={14} className="text-primary-bright shrink-0" />
            <span className="hidden sm:inline">Chat</span>
          </button>
          <PrimaryButton
            onClick={() => handleOpenCreate(selectedDate)}
            className="!py-2 !px-3.5 text-xs inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <Plus size={14} />
            <span>Nuevo</span>
          </PrimaryButton>
        </div>
      </div>

      {/* Single-Row Scrollable Category Pills + Compact Search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="calendar-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 min-w-0">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition ${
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
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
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
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar evento o lugar..."
            className="input-field !py-1.5 !pl-8 text-xs"
          />
        </div>
      </div>

      {/* Feedback Banner */}
      {bannerMsg && (
        <div className="rounded-xl border border-primary/40 bg-primary/14 px-3.5 py-2 text-xs font-medium text-ink">
          {bannerMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger/40 bg-danger/12 px-3.5 py-2 text-xs text-danger-text">
          {error}
        </div>
      )}

      {/* Main Calendar Canvas */}
      {loading && events.length === 0 ? (
        <GlassCard className="p-8 text-center text-sm text-muted">
          Cargando tu calendario...
        </GlassCard>
      ) : viewMode === "month" ? (
        <MonthAgendaView
          monthAnchor={anchorDate}
          selectedDate={selectedDate}
          highlightedEventId={initialEventId}
          eventsByDay={eventsByDay}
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
          onEditEvent={handleOpenEdit}
          onToggleComplete={handleToggleComplete}
          onAskColibriVoice={() => openColibriAssistant({ voice: true })}
        />
      )}

      {/* Push Notifications Compact Status Card */}
      <PushToggleCard compact />

      {modalOpen && (
        <EventFormModal
          key={
            editingEvent
              ? `edit-${editingEvent.id}-${editingEvent.updated_at}`
              : `new-${modalInitialDate}`
          }
          open={modalOpen}
          initialDate={modalInitialDate}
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
