import { describe, expect, it } from "vitest";
import {
  bosqueOperationSchema,
  type AgentContextCatalogs,
  type BosqueOperation,
} from "../../types/bosque-operations";
import { normalizeBosqueOperation } from "../prompt-and-schema";
import { buildBosqueActionDraft, isAutoExecutableOperation } from "../map-to-domain";

const CATALOGS: AgentContextCatalogs = {
  today: "2026-12-18",
  coolOffActive: false,
  coolOffReason: "",
  maxRiskPerTradeUsd: 300,
  alerts: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      tradeId: "11111111-1111-4111-8111-111111111111",
      alertType: "CUSTOM_REMINDER",
      status: "PENDING",
      scheduledFor: "2026-12-19T14:40:00.000Z",
      title: "Revisar AAPL apertura NY",
    },
  ],
  books: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      title: "Hábitos Atómicos",
      author: "James Clear",
    },
  ],
  calendarEvents: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      title: "Reunión semanal con equipo",
      startsAt: "2026-12-20T15:00:00.000Z",
      endsAt: "2026-12-20T16:00:00.000Z",
      allDay: false,
      category: "empresa",
      location: "https://meet.google.com/abc",
      notes: "",
      status: "CONFIRMED",
      reminderMinutesBefore: 15,
    },
  ],
  partners: [
    {
      partnershipId: "77777777-7777-4777-8777-777777777777",
      partnerUserId: "88888888-8888-4888-8888-888888888888",
      partnerName: "Carlos",
      role: "owner",
      token: "tok-carlos",
      partnerPillarsDoneToday: 3,
    },
  ],
  trades: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      status: "OPEN",
      strategyType: "LONG_CALL",
      direction: "BULLISH",
      horizon: "SWING",
      longStrike: 260,
      shortStrike: null,
      strikeLabel: "260C",
      expirationDate: "2027-01-15",
      dteAtDecision: 28,
      entryLimitMid: 4.2,
      entryFillPrice: 4.2,
      contractsRecommended: 2,
      contractsOpened: 2,
      partialContractsClosed: 0,
      partialTaken: false,
      underlyingPriceAtEntry: 258.5,
      invalidationUnderlyingPrice: 254.0,
      partialTargetPrice40: 5.88,
      partialTargetPrice50: 6.3,
      lastCheckedOptionPrice: null,
      lastCheckinAt: null,
      realizedPnlUsd: null,
      thesisNotes: "",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      symbol: "NVDA",
      status: "PLANNED",
      strategyType: "LONG_CALL",
      direction: "BULLISH",
      horizon: "SWING",
      longStrike: 145,
      shortStrike: null,
      strikeLabel: "145C",
      expirationDate: "2027-01-15",
      dteAtDecision: 28,
      entryLimitMid: 3.1,
      entryFillPrice: null,
      contractsRecommended: 2,
      contractsOpened: 0,
      partialContractsClosed: 0,
      partialTaken: false,
      underlyingPriceAtEntry: 142.0,
      invalidationUnderlyingPrice: 138.0,
      partialTargetPrice40: 4.34,
      partialTargetPrice50: 4.65,
      lastCheckedOptionPrice: null,
      lastCheckinAt: null,
      realizedPnlUsd: null,
      thesisNotes: "",
    },
  ],
  routineItems: [
    {
      key: "agua_luz",
      label: "Agua + luz",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
    {
      key: "oracion",
      label: "Oración breve y honesta",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
    {
      key: "pilar_gratitud",
      label: "Pilar 2 · Programación de la gratitud (5 min)",
      block: "manana",
      todayStatus: "pending",
      isCustom: false,
    },
  ],
};

describe("bosqueOperationSchema + buildBosqueActionDraft", () => {
  it("enforces discriminated sub-object presence via Zod superRefine", () => {
    const invalid = bosqueOperationSchema.safeParse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar AAPL",
      date: "2026-12-18",
      trade_health_data: null,
    });
    expect(invalid.success).toBe(false);
  });

  it("resolves trade alias ('appl') for TRADE_HEALTH_CHECK and marks READY when price is given", () => {
    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar rentabilidad de AAPL a $5.10",
      date: "2026-12-18",
      trade_health_data: {
        trade_ref: "appl",
        current_option_price: 5.1,
        current_underlying_price: 261,
        user_note: "¿sigue rentable?",
      },
    });

    const draft = buildBosqueActionDraft(op, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.resolvedTrade?.id).toBe("11111111-1111-4111-8111-111111111111");
    expect(draft.missingFields).toHaveLength(0);
  });

  it("detects multi-strike ambiguity when 2 open trades share the same symbol", () => {
    const catalogsWithDup: AgentContextCatalogs = {
      ...CATALOGS,
      trades: [
        ...CATALOGS.trades,
        {
          ...CATALOGS.trades[0]!,
          id: "33333333-3333-4333-8333-333333333333",
          longStrike: 265,
          strikeLabel: "265C",
        },
      ],
    };

    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_HEALTH_CHECK",
      confidence: "HIGH",
      human_summary: "Revisar AAPL",
      date: "2026-12-18",
      trade_health_data: {
        trade_ref: "AAPL",
        current_option_price: 5.1,
      },
    });

    const draft = buildBosqueActionDraft(op, catalogsWithDup);
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("trade_ref");
    expect(draft.ambiguousCandidates).toEqual(["AAPL 260C", "AAPL 265C"]);
  });

  it("blocks inverted BULLISH invalidation stop on CONFIRM_FILL", () => {
    const op: BosqueOperation = bosqueOperationSchema.parse({
      operation_type: "TRADE_UPDATE",
      confidence: "HIGH",
      human_summary: "Confirmar compra NVDA",
      date: "2026-12-18",
      trade_update_data: {
        trade_ref: "NVDA",
        sub_action: "CONFIRM_FILL",
        entry_fill_price: 3.15,
        contracts_opened: 2,
        invalidation_underlying_price: 150.0, // INVALID: above 142 spot for BULLISH
      },
    });

    const draft = buildBosqueActionDraft(op, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("invalidation_underlying_price");
    expect(draft.warnings.length).toBeGreaterThan(0);
  });

  it("resolves routine items accent-insensitively and strips unrelated sub-objects in normalizer", () => {
    const raw = bosqueOperationSchema.parse({
      operation_type: "ROUTINE_LOG",
      confidence: "HIGH",
      human_summary: "Marcar oración hecha",
      date: "2026-12-18",
      routine_data: {
        sub_action: "SET_STATUS",
        item_ref: "oracion",
        status: "done",
      },
      exercise_data: {
        minutes: 30,
      },
    });

    const normalized = normalizeBosqueOperation(raw, "2026-12-18");
    expect(normalized.exercise_data).toBeNull();

    const draft = buildBosqueActionDraft(normalized, CATALOGS);
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.resolvedRoutineItem?.key).toBe("oracion");
  });

  it("maps IBKR order screenshot into TRADE_CREATE, asks for technical stop, and becomes READY once patched", () => {
    const missingStopOp = bosqueOperationSchema.parse({
      state: "MISSING_DATA",
      missing_fields: ["invalidation_underlying_price"],
      operation_type: "TRADE_CREATE",
      confidence: "HIGH",
      human_summary: "Registrar compra AAPL Jan 15 '27 $335 Call (1 ct @ $10.35)",
      date: "2026-12-18",
      trade_create_data: {
        symbol: "aapl",
        option_type: "CALL",
        strike: 335,
        expiration_date: "2027-01-15",
        contracts: 1,
        entry_fill_price: 10.35,
        limit_price: 10.68,
        target_exit_price: 15.49,
        current_option_price: 10.0,
        is_paper_trade: true,
        invalidation_underlying_price: null,
      },
    });

    const normalized = normalizeBosqueOperation(missingStopOp, "2026-12-18");
    expect(normalized.trade_create_data?.symbol).toBe("AAPL");

    const draftMissing = buildBosqueActionDraft(normalized, CATALOGS);
    expect(draftMissing.isReadyToConfirm).toBe(false);
    expect(draftMissing.missingFields).toEqual(["invalidation_underlying_price"]);
    expect(draftMissing.warnings.some((w) => w.includes("Paper Trading"))).toBe(true);
    expect(draftMissing.detailRows.some((r) => r.value.includes("$15.49"))).toBe(true);

    // Simulate user typing technical stop inline on DraftCard or via fast-path
    const patchedOp: BosqueOperation = {
      ...draftMissing.operation,
      trade_create_data: {
        ...draftMissing.operation.trade_create_data!,
        invalidation_underlying_price: 245,
      },
    };
    const draftReady = buildBosqueActionDraft(patchedOp, CATALOGS);
    expect(draftReady.isReadyToConfirm).toBe(true);
    expect(draftReady.missingFields).toHaveLength(0);
    expect(draftReady.title).toBe("Abrir AAPL $335C");
  });

  it("maps TRADE_REMINDER CANCEL and RESCHEDULE against hydrated pending alerts", () => {
    const cancelOp = bosqueOperationSchema.parse({
      operation_type: "TRADE_REMINDER",
      confidence: "HIGH",
      human_summary: "Cancelar recordatorio de AAPL",
      date: "2026-12-18",
      trade_reminder_data: {
        sub_action: "CANCEL",
        trade_ref: "AAPL",
      },
    });
    const cancelDraft = buildBosqueActionDraft(cancelOp, CATALOGS);
    expect(cancelDraft.isReadyToConfirm).toBe(true);
    expect(cancelDraft.resolvedAlert?.id).toBe("44444444-4444-4444-8444-444444444444");

    const rescheduleMissingDate = bosqueOperationSchema.parse({
      operation_type: "TRADE_REMINDER",
      confidence: "HIGH",
      human_summary: "Mover recordatorio de AAPL",
      date: "2026-12-18",
      trade_reminder_data: {
        sub_action: "RESCHEDULE",
        trade_ref: "AAPL",
        scheduled_for_iso: null,
      },
    });
    const resDraft = buildBosqueActionDraft(rescheduleMissingDate, CATALOGS);
    expect(resDraft.isReadyToConfirm).toBe(false);
    expect(resDraft.missingFields).toContain("scheduled_for_iso");
  });

  it("maps PANIC_LOG with high-intensity warning and BOOK_NOTE book resolution", () => {
    const panicOp = bosqueOperationSchema.parse({
      operation_type: "PANIC_LOG",
      confidence: "HIGH",
      human_summary: "Registrar episodio ansiedad nivel 8",
      date: "2026-12-18",
      panic_log_data: {
        intensity_before: 8,
        intensity_after: 4,
        trigger: "estrés laboral",
        helped: "respiración 4-7-8",
      },
    });
    const panicDraft = buildBosqueActionDraft(panicOp, CATALOGS);
    expect(panicDraft.isReadyToConfirm).toBe(true);
    expect(panicDraft.manualHref).toBe("/panico");
    expect(panicDraft.warnings.some((w) => w.includes("/panico"))).toBe(true);

    const bookOp = bosqueOperationSchema.parse({
      operation_type: "BOOK_NOTE",
      confidence: "HIGH",
      human_summary: "Anotar idea en Hábitos Atómicos",
      date: "2026-12-18",
      book_note_data: {
        sub_action: "ADD_NOTE",
        book_ref: "habitos atomicos",
        content: "Los sistemas vencen a las metas aisladas.",
      },
    });
    const bookDraft = buildBosqueActionDraft(bookOp, CATALOGS);
    expect(bookDraft.isReadyToConfirm).toBe(true);
    expect(bookDraft.resolvedBook?.id).toBe("55555555-5555-4555-8555-555555555555");
    expect(bookDraft.manualHref).toBe("/lecturas");
  });

  it("maps CALENDAR_EVENT CREATE with overlap warning, missing-date prompt, and RESCHEDULE resolution", () => {
    const overlapOp = bosqueOperationSchema.parse({
      operation_type: "CALENDAR_EVENT",
      confidence: "HIGH",
      human_summary: "Agendar llamada con cliente",
      date: "2026-12-20",
      calendar_event_data: {
        sub_action: "CREATE",
        title: "Llamada con Carlos",
        starts_at_iso: "2026-12-20T15:30:00.000Z",
        duration_minutes: 45,
        category: "empresa",
        reminder_minutes_before: 30,
      },
    });
    const overlapDraft = buildBosqueActionDraft(overlapOp, CATALOGS);
    expect(overlapDraft.isReadyToConfirm).toBe(true);
    expect(overlapDraft.manualHref).toBe("/calendario");
    expect(overlapDraft.warnings.some((w) => w.includes("Reunión semanal con equipo"))).toBe(true);

    const missingDateOp = bosqueOperationSchema.parse({
      operation_type: "CALENDAR_EVENT",
      confidence: "MEDIUM",
      human_summary: "Agendar dentista",
      date: "2026-12-20",
      calendar_event_data: {
        sub_action: "CREATE",
        title: "Cita dentista",
        starts_at_iso: null,
        category: "salud",
      },
    });
    const missingDraft = buildBosqueActionDraft(missingDateOp, CATALOGS);
    expect(missingDraft.isReadyToConfirm).toBe(false);
    expect(missingDraft.missingFields).toContain("local_date");

    const rescheduleOp = bosqueOperationSchema.parse({
      operation_type: "CALENDAR_EVENT",
      confidence: "HIGH",
      human_summary: "Mover junta de equipo",
      date: "2026-12-21",
      calendar_event_data: {
        sub_action: "RESCHEDULE",
        event_ref: "semanal equipo",
        starts_at_iso: "2026-12-21T16:00:00.000Z",
      },
    });
    const resDraft = buildBosqueActionDraft(rescheduleOp, CATALOGS);
    expect(resDraft.isReadyToConfirm).toBe(true);
    expect(resDraft.resolvedCalendarEvent?.id).toBe("66666666-6666-4666-8666-666666666666");
  });

  it("rescues non-trade personal reminders to CALENDAR_EVENT, preserves local_date, and enables auto-exec when conflict-free", () => {
    const rawMistakenTradeReminder = bosqueOperationSchema.parse({
      operation_type: "TRADE_REMINDER",
      confidence: "HIGH",
      human_summary: "Recordar pagar la luz",
      date: "2026-12-19",
      trade_reminder_data: {
        sub_action: "CREATE",
        trade_ref: null,
        title: "Pagar la luz",
      },
    });
    const rescued = normalizeBosqueOperation(rawMistakenTradeReminder, "2026-12-19", {
      rawMessage: "Recuérdame este domingo a las 2 pm pagar la luz",
      nowIso: "2026-12-20T04:20:00.000Z",
      clientTimezoneOffsetMin: 360,
      knownTradeSymbols: ["AAPL", "NVDA"],
    });
    expect(rescued.operation_type).toBe("CALENDAR_EVENT");
    expect(rescued.calendar_event_data?.local_date).toBe("2026-12-20");
    expect(rescued.calendar_event_data?.local_time).toBe("14:00");
    expect(rescued.calendar_event_data?.starts_at_iso).toBe("2026-12-20T20:00:00.000Z");
    expect(rescued.calendar_event_data?.reminder_minutes_before).toBe(0);
    const rescuedDraft = buildBosqueActionDraft(rescued, CATALOGS);
    expect(rescuedDraft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(rescued, rescuedDraft)).toBe(true);

    // Date-only meeting preserves local_date and asks ONLY for local_time
    const dateOnlyMeeting = normalizeBosqueOperation(
      bosqueOperationSchema.parse({
        operation_type: "CALENDAR_EVENT",
        confidence: "HIGH",
        human_summary: "Reunión con Danilo",
        date: "2026-12-19",
        calendar_event_data: {
          sub_action: "CREATE",
          title: "Reunión con Danilo",
          starts_at_iso: null,
        },
      }),
      "2026-12-19",
      {
        rawMessage: "agenda un evento llamado reunión con Danilo lunes 22 de diciembre de este año",
        nowIso: "2026-12-20T04:20:00.000Z",
        clientTimezoneOffsetMin: 360,
      }
    );
    expect(dateOnlyMeeting.calendar_event_data?.local_date).toBe("2026-12-22");
    const dateOnlyDraft = buildBosqueActionDraft(dateOnlyMeeting, CATALOGS);
    expect(dateOnlyDraft.isReadyToConfirm).toBe(false);
    expect(dateOnlyDraft.missingFields).toEqual(["local_time"]);
    expect(isAutoExecutableOperation(dateOnlyMeeting, dateOnlyDraft)).toBe(false);

    // Regression: Saturday 2026-12-26 21:58 UTC-6 (already Sunday 2026-12-27T03:58Z in UTC).
    // Even if Gemini hallucinates local_date="2026-12-28" (Monday), deterministic Spanish
    // parser overrides with exact local tomorrow "2026-12-27" (Sunday) at 15:00 -> 21:00Z.
    const tomorrowAfterUtcMidnight = normalizeBosqueOperation(
      bosqueOperationSchema.parse({
        operation_type: "CALENDAR_EVENT",
        confidence: "HIGH",
        human_summary: "Ir a Ipal",
        date: "2026-12-28",
        calendar_event_data: {
          sub_action: "CREATE",
          title: "Ir a Ipal",
          local_date: "2026-12-28",
          local_time: "15:00",
          starts_at_iso: "2026-12-28T21:00:00.000Z",
          category: "personal",
        },
      }),
      "2026-12-26",
      {
        rawMessage: "agéndame mañana ir a ipal a las 3 p.m",
        nowIso: "2026-12-27T03:58:22.000Z",
        clientTimezoneOffsetMin: 360,
        operationCount: 1,
      }
    );
    expect(tomorrowAfterUtcMidnight.date).toBe("2026-12-27");
    expect(tomorrowAfterUtcMidnight.calendar_event_data?.local_date).toBe("2026-12-27");
    expect(tomorrowAfterUtcMidnight.calendar_event_data?.local_time).toBe("15:00");
    expect(tomorrowAfterUtcMidnight.calendar_event_data?.starts_at_iso).toBe(
      "2026-12-27T21:00:00.000Z"
    );
  });

  it("maps WORD_CAPTURE, TRUTH_LOG, PARTNER_ACTION, PUSH_PREFS_UPDATE, MEMORY_SAVE, and CREATE_BOOK with proper auto-exec gating", () => {
    const sermonOp = bosqueOperationSchema.parse({
      operation_type: "WORD_CAPTURE",
      confidence: "HIGH",
      human_summary: "Guardar idea de prédica",
      date: "2026-12-20",
      word_capture_data: {
        sub_action: "CREATE_SERMON_IDEA",
        title: "La gracia que sostiene",
        book_key: "romanos",
        chapter: 8,
        content: "Nada nos separa del amor de Cristo.",
      },
    });
    const sermonDraft = buildBosqueActionDraft(sermonOp, CATALOGS);
    expect(sermonDraft.isReadyToConfirm).toBe(true);
    expect(sermonDraft.manualHref).toBe("/palabra");
    expect(isAutoExecutableOperation(sermonOp, sermonDraft)).toBe(true);

    const truthOp = bosqueOperationSchema.parse({
      operation_type: "TRUTH_LOG",
      confidence: "HIGH",
      human_summary: "Registrar sesión de verdades",
      date: "2026-12-20",
      truth_log_data: {
        sub_action: "LOG_SESSION",
        slot: "morning",
      },
    });
    const truthDraft = buildBosqueActionDraft(truthOp, CATALOGS);
    expect(truthDraft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(truthOp, truthDraft)).toBe(true);

    const partnerOp = bosqueOperationSchema.parse({
      operation_type: "PARTNER_ACTION",
      confidence: "HIGH",
      human_summary: "Enviar ánimo a Carlos",
      date: "2026-12-20",
      partner_action_data: {
        sub_action: "SEND_CHEER",
        partner_ref: "Carlos",
        body: "¡Vamos firme hoy!",
      },
    });
    const partnerDraft = buildBosqueActionDraft(partnerOp, CATALOGS);
    expect(partnerDraft.isReadyToConfirm).toBe(true);
    expect(partnerDraft.resolvedPartner?.partnerName).toBe("Carlos");
    expect(isAutoExecutableOperation(partnerOp, partnerDraft)).toBe(false);

    const pushOp = bosqueOperationSchema.parse({
      operation_type: "PUSH_PREFS_UPDATE",
      confidence: "HIGH",
      human_summary: "Mover recordatorio matutino a 07:00",
      date: "2026-12-20",
      push_prefs_data: {
        morning_time: "07:00",
      },
    });
    const pushDraft = buildBosqueActionDraft(pushOp, CATALOGS);
    expect(pushDraft.isReadyToConfirm).toBe(true);
    expect(pushDraft.manualHref).toBe("/ajustes#notificaciones");
    expect(isAutoExecutableOperation(pushOp, pushDraft)).toBe(true);

    const memOp = normalizeBosqueOperation(
      bosqueOperationSchema.parse({
        operation_type: "MEMORY_SAVE",
        confidence: "HIGH",
        human_summary: "Recordar preferencia",
        date: "2026-12-20",
        memory_save_data: {
          sub_action: "SAVE",
          category: "preference",
          fact_key: "Horario Preferido!",
          content: "Prefiero trabajar profundo entre 8:00 y 11:00",
        },
      }),
      "2026-12-20"
    );
    expect(memOp.memory_save_data?.fact_key).toBe("horario_preferido");
    const memDraft = buildBosqueActionDraft(memOp, CATALOGS);
    expect(memDraft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(memOp, memDraft)).toBe(true);

    const createBookOp = bosqueOperationSchema.parse({
      operation_type: "BOOK_NOTE",
      confidence: "HIGH",
      human_summary: "Agregar libro Psicología del Dinero",
      date: "2026-12-20",
      book_note_data: {
        sub_action: "CREATE_BOOK",
        book_title: "La Psicología del Dinero",
        book_author: "Morgan Housel",
        content: "La riqueza es lo que no se ve.",
      },
    });
    const createBookDraft = buildBosqueActionDraft(createBookOp, CATALOGS);
    expect(createBookDraft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(createBookOp, createBookDraft)).toBe(true);
  });

  it("extracts Spanish recurrence frequency and count during CALENDAR_EVENT normalization", () => {
    const normalized = normalizeBosqueOperation(
      bosqueOperationSchema.parse({
        operation_type: "CALENDAR_EVENT",
        confidence: "HIGH",
        human_summary: "Reunión semanal",
        date: "2026-12-21",
        calendar_event_data: {
          sub_action: "CREATE",
          title: "Standup",
          starts_at_iso: "2026-12-21T15:00:00.000Z",
          duration_minutes: 30,
        },
      }),
      "2026-12-20",
      {
        rawMessage: "Agenda standup cada lunes a las 9am por 4 semanas",
        nowIso: "2026-12-20T14:00:00.000Z",
        clientTimezoneOffsetMin: 360,
      }
    );
    expect(normalized.calendar_event_data?.recurrence_freq).toBe("WEEKLY");
    expect(normalized.calendar_event_data?.recurrence_count).toBe(4);
  });

  it("computes missingFields deterministically so inline patches unlock Confirm even if LLM emitted extra/stale missing_fields", () => {
    const exerciseFromLlm = bosqueOperationSchema.parse({
      state: "MISSING_DATA",
      missing_fields: ["minutes", "rpe"],
      operation_type: "EXERCISE_LOG",
      confidence: "HIGH",
      human_summary: "Registrar ejercicio",
      date: "2026-12-20",
      follow_up_question: "¿Cuántos minutos hiciste y qué RPE?",
      exercise_data: {
        minutes: null,
        rpe: 6,
        circuit_done: false,
        walk_only: false,
      },
    });

    const missingDraft = buildBosqueActionDraft(exerciseFromLlm, CATALOGS);
    expect(missingDraft.isReadyToConfirm).toBe(false);
    expect(missingDraft.missingFields).toEqual(["minutes"]);

    // User taps 30m chip on DraftCard -> must immediately unlock Confirm despite LLM's original ["minutes", "rpe"]
    const patchedExercise: BosqueOperation = {
      ...missingDraft.operation,
      exercise_data: {
        ...missingDraft.operation.exercise_data!,
        minutes: 30,
      },
    };
    const readyExercise = buildBosqueActionDraft(patchedExercise, CATALOGS);
    expect(readyExercise.isReadyToConfirm).toBe(true);
    expect(readyExercise.missingFields).toEqual([]);
    expect(readyExercise.followUpQuestion).toBeNull();

    // TRADE_CREATE with extra LLM missing_fields ("expiration_date", "underlying_price") unlocks once core fields + stop are filled
    const tradeFromLlm = bosqueOperationSchema.parse({
      state: "MISSING_DATA",
      missing_fields: [
        "symbol",
        "option_type",
        "strike",
        "expiration_date",
        "contracts",
        "entry_fill_price",
        "invalidation_underlying_price",
      ],
      operation_type: "TRADE_CREATE",
      confidence: "HIGH",
      human_summary: "Registrar trade",
      date: "2026-12-20",
      trade_create_data: {
        symbol: "AAPL",
        option_type: "CALL",
        strike: 260,
        contracts: 1,
        entry_fill_price: 4.5,
        invalidation_underlying_price: 245,
      },
    });
    const readyTrade = buildBosqueActionDraft(tradeFromLlm, CATALOGS);
    expect(readyTrade.isReadyToConfirm).toBe(true);
    expect(readyTrade.missingFields).toEqual([]);
  });

  it("normalizes and maps IBKR Bear Put Spread (auto-fixes swapped legs, computes spread metrics, and pre-fills stop from recent analysis)", () => {
    const catalogsWithAnalysis: AgentContextCatalogs = {
      ...CATALOGS,
      recentAnalyses: [
        {
          id: "99999999-9999-4999-8999-999999999999",
          symbol: "NFLX",
          direction: "BEARISH",
          recommendedStrategy: "BEAR_PUT_SPREAD",
          underlyingPrice: 64.5,
          invalidationUnderlyingPrice: 67.5,
          expirationDate: "2027-01-15",
          longStrike: 64,
          shortStrike: 62,
          createdAt: "2026-12-22T10:00:00.000Z",
        },
      ],
    };

    const rawSpread = bosqueOperationSchema.parse({
      state: "MISSING_DATA",
      operation_type: "TRADE_CREATE",
      confidence: "HIGH",
      human_summary: "Registrar NFLX Bear Put Spread 64/62",
      date: "2026-12-22",
      trade_create_data: {
        symbol: "nflx",
        strategy_type: "BEAR_PUT_SPREAD",
        option_type: "PUT",
        strike: 62, // intentionally swapped to test auto-fix
        short_strike: 64,
        expiration_date: "2027-01-15",
        contracts: 12,
        entry_fill_price: 1.06,
        current_option_price: 1.01,
        invalidation_underlying_price: null,
      },
    });

    const normalized = normalizeBosqueOperation(rawSpread, "2026-12-22", {
      recentAnalyses: catalogsWithAnalysis.recentAnalyses,
    });
    expect(normalized.trade_create_data?.symbol).toBe("NFLX");
    expect(normalized.trade_create_data?.strategy_type).toBe("BEAR_PUT_SPREAD");
    expect(normalized.trade_create_data?.strike).toBe(64);
    expect(normalized.trade_create_data?.short_strike).toBe(62);
    expect(normalized.trade_create_data?.invalidation_underlying_price).toBe(67.5);
    expect(normalized.trade_create_data?.underlying_price).toBe(64.5);

    const draft = buildBosqueActionDraft(normalized, catalogsWithAnalysis, "2026-12-22");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.badgeLabel).toBe("Spread IBKR");
    expect(draft.title).toBe("Abrir NFLX 64/62P");
    expect(draft.subtitle).toContain("Bear Put Spread");
    expect(draft.detailRows.some((r) => r.label === "Máx. ganancia" && r.value.includes("$0.94/acc"))).toBe(true);
    expect(draft.detailRows.some((r) => r.label === "Breakeven" && r.value === "$62.94")).toBe(true);
    expect(draft.suggestedStop?.price).toBe(67.5);
  });

  it("maps simple Put without short_strike and flags debit >= width on invalid spread", () => {
    const simplePut = normalizeBosqueOperation(
      bosqueOperationSchema.parse({
        operation_type: "TRADE_CREATE",
        confidence: "HIGH",
        human_summary: "Registrar NFLX 59 Put",
        date: "2026-12-22",
        trade_create_data: {
          symbol: "NFLX",
          option_type: "PUT",
          strike: 59,
          expiration_date: "2027-01-15",
          contracts: 20,
          entry_fill_price: 0.66,
          current_option_price: 0.68,
          invalidation_underlying_price: 67.5,
        },
      }),
      "2026-12-22"
    );
    expect(simplePut.trade_create_data?.strategy_type).toBe("LONG_PUT");
    expect(simplePut.trade_create_data?.short_strike).toBeNull();
    const simpleDraft = buildBosqueActionDraft(simplePut, CATALOGS, "2026-12-22");
    expect(simpleDraft.isReadyToConfirm).toBe(true);
    expect(simpleDraft.title).toBe("Abrir NFLX $59P");
    expect(simpleDraft.subtitle).toContain("Put Simple");

    const badDebitSpread = bosqueOperationSchema.parse({
      operation_type: "TRADE_CREATE",
      confidence: "HIGH",
      human_summary: "Spread con débito erróneo",
      date: "2026-12-22",
      trade_create_data: {
        symbol: "NFLX",
        strategy_type: "BEAR_PUT_SPREAD",
        option_type: "PUT",
        strike: 64,
        short_strike: 62,
        contracts: 12,
        entry_fill_price: 1272.03,
        invalidation_underlying_price: 67.5,
      },
    });
    const badDraft = buildBosqueActionDraft(badDebitSpread, CATALOGS, "2026-12-22");
    expect(badDraft.warnings.some((w) => w.includes("ancho del spread"))).toBe(true);
  });

  it("builds ready drafts for LOG_BODY_METRIC and SET_RACE_GOAL inside EXERCISE_LOG", () => {
    const weightOp = bosqueOperationSchema.parse({
      operation_type: "EXERCISE_LOG",
      confidence: "HIGH",
      human_summary: "Registrar peso actual",
      date: "2026-12-22",
      exercise_data: {
        sub_action: "LOG_BODY_METRIC",
        weight_value: 164.5,
        weight_unit: "lb",
      },
    });
    const weightDraft = buildBosqueActionDraft(weightOp, CATALOGS, "2026-12-22");
    expect(weightDraft.isReadyToConfirm).toBe(true);
    expect(weightDraft.title).toContain("164.5 lb");

    const raceOp = bosqueOperationSchema.parse({
      operation_type: "EXERCISE_LOG",
      confidence: "HIGH",
      human_summary: "Agendar carrera MTB",
      date: "2026-12-22",
      exercise_data: {
        sub_action: "SET_RACE_GOAL",
        race_title: "Maratón MTB 50K",
        race_date: "2027-02-15",
        distance_km: 50,
        elevation_m: 1400,
      },
    });
    const raceDraft = buildBosqueActionDraft(raceOp, CATALOGS, "2026-12-22");
    expect(raceDraft.isReadyToConfirm).toBe(true);
    expect(raceDraft.title).toContain("Maratón MTB 50K");
    expect(raceDraft.detailRows.some((r) => r.value.includes("50 km"))).toBe(true);

    const stravaOp = bosqueOperationSchema.parse({
      operation_type: "EXERCISE_LOG",
      confidence: "HIGH",
      human_summary: "Vuelta ciclista por la tarde desde Strava",
      date: "2026-12-22",
      exercise_data: {
        sub_action: "LOG_SESSION",
        discipline: "mtb",
        session_title: "Vuelta ciclista por la tarde",
        minutes: 35,
        distance_km: 7.63,
        elevation_m: 138,
        avg_hr_bpm: 150,
        avg_speed_kmh: 12.9,
        calories: 468,
        mtb_location: "San José la Arada, Chiquimula",
        rpe: 7,
      },
    });
    const stravaDraft = buildBosqueActionDraft(stravaOp, CATALOGS, "2026-12-25");
    expect(stravaDraft.isReadyToConfirm).toBe(true);
    expect(stravaDraft.subtitle).toBe("2026-12-22");
    expect(stravaDraft.detailRows.some((r) => r.value.includes("7.63 km"))).toBe(true);
    expect(stravaDraft.detailRows.some((r) => r.value.includes("150 ppm"))).toBe(true);
    expect(stravaDraft.detailRows.some((r) => r.value.includes("12.9 km/h"))).toBe(true);
    expect(stravaDraft.detailRows.some((r) => r.value.includes("468 kcal"))).toBe(true);
    expect(stravaDraft.detailRows.some((r) => r.value.includes("San José la Arada"))).toBe(true);
  });
});
