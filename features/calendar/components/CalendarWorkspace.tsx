"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addMonths, endOfMonth, startOfMonth, subMonths } from "date-fns";
import {
  CalendarDays,
  Columns3,
  ListTodo,
  Mic,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { GlassCard, PageHeader, PrimaryButton } from "@/components/ui/Glass";
import { parseLocalDate, todayISO } from "@/lib/plan-calendar";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";
import {
  CALENDAR_CATEGORIES,
  CALENDAR_CATEGORY_META,
  type CalendarCategory,
  type CalendarEvent,
} from "../types";
import { groupEventsByLocalDay } from "../utils/calendar-math";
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
  const [dateState, setDateState] = useState<{ param: string | null; selected: string; anchor: Date }>(() => ({
    param: initialDateParam,
    selected: validInitialDate,
    anchor: parseLocalDate(validInitialDate),
  }));
  const selectedDate =
    dateState.param === initialDateParam ? dateState.selected : validInitialDate;
  const anchorDate =
    dateState.param === initialDateParam ? dateState.anchor : parseLocalDate(validInitialDate);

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

  // Fetch generous 3-month rolling window around anchorDate so month/week/upcoming stay instant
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

  return (
    <div className="space-y-4">
      <PageHeader
        title="Calendario"
        subtitle="Planifica tu empresa y tu vida en un solo lugar. Pídele a Colibrí que agende, mueva o te recuerde cualquier reunión."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openColibriAssistant({ voice: true })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/50 bg-primary/14 px-3 py-2 text-xs font-semibold text-ink hover:bg-primary/22 transition"
            >
              <Mic size={14} className="text-primary-bright" />
              <span>Dictar a Colibrí</span>
            </button>
            <PrimaryButton
              onClick={() => handleOpenCreate(selectedDate)}
              className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <Plus size={14} />
              <span>Nuevo evento</span>
            </PrimaryButton>
          </div>
        }
      />

      {/* Colibri Conversational Strip */}
      <GlassCard className="border-primary/35 !py-3 !px-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <Sparkles size={16} className="text-primary-bright shrink-0 mt-0.5" />
          <p className="text-xs text-muted leading-relaxed">
            Prueba decirle a <strong className="text-ink">Colibrí</strong>:{" "}
            <span className="italic text-ink/90">
              “Agrega reunión con el equipo el lunes a las 9am y recuérdame 30 min antes”
            </span>{" "}
            o{" "}
            <span className="italic text-ink/90">“¿Qué tengo libre el jueves?”</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => openColibriAssistant({ voice: false })}
          className="shrink-0 self-start sm:self-auto rounded-lg border border-line bg-surface-soft px-2.5 py-1.5 text-xs font-medium text-ink hover:border-primary/60 transition"
        >
          Abrir chat
        </button>
      </GlassCard>

      {/* Toolbar: View Switcher + Search + Category Filter */}
      <div className="space-y-2.5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-xl border border-line bg-surface-soft/60 p-1 self-start">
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
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-primary text-white shadow-xs"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar reunión, lugar o nota..."
              className="input-field !py-1.5 !pl-8 text-xs"
            />
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
              categoryFilter === "all"
                ? "border-primary bg-primary text-white"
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
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  active
                    ? "text-ink"
                    : "border-line bg-surface-soft/50 text-muted hover:text-ink"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.dotColor }}
                />
                {meta.label}
              </button>
            );
          })}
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

      {/* Main Calendar View */}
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
          onAskColibriVoice={() => openColibriAssistant({ voice: true })}
        />
      ) : viewMode === "week" ? (
        <WeekGridView
          weekAnchor={anchorDate}
          selectedDate={selectedDate}
          eventsByDay={eventsByDay}
          onChangeWeek={setAnchorDate}
          onSelectDate={setSelectedDate}
          onCreateForDate={handleOpenCreate}
          onEditEvent={handleOpenEdit}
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
        key={editingEvent ? `edit-${editingEvent.id}-${editingEvent.updated_at}` : `new-${modalInitialDate}`}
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
        onDelete={async (eventId) => {
          await deleteEvent(eventId);
          showToast("Evento eliminado del calendario.");
        }}
      />
      )}
    </div>
  );
}
