import { describe, expect, it } from "vitest";
import { ThinkingLevel } from "@google/genai";
import { resolveContextScope, scopeForSingleOperation } from "../context-scope";
import {
  buildThinkingConfigForModel,
  stripNullDeep,
} from "../../services/agent-router";

describe("resolveContextScope", () => {
  it("hydrates only routines on a focused routine command", () => {
    const scope = resolveContextScope({ message: "Marca hecho agua y luz" });
    expect(scope.routines).toBe(true);
    expect(scope.trading).toBe(false);
    expect(scope.activity).toBe(false);
    expect(scope.reflection).toBe(false);
    expect(scope.spend).toBe(false);
  });

  it("hydrates only activity on a focused software session command", () => {
    const scope = resolveContextScope({
      message: "Registra 60 min de software avanzando mi proyecto",
    });
    expect(scope.activity).toBe(true);
    expect(scope.trading).toBe(false);
    expect(scope.routines).toBe(false);
    expect(scope.reflection).toBe(false);
  });

  it("hydrates spend (and trading exposure) when asking how much was spent", () => {
    const scope = resolveContextScope({
      message: "¿Cuánto llevo gastado en IA este mes?",
    });
    expect(scope.spend).toBe(true);
    expect(scope.routines).toBe(false);
    expect(scope.activity).toBe(false);
    expect(scope.reflection).toBe(false);
  });

  it("uses compact multi-domain overview on broad daily summary questions", () => {
    const scope = resolveContextScope({ message: "¿Cómo voy hoy?" });
    expect(scope.compactOverview).toBe(true);
    expect(scope.trading).toBe(true);
    expect(scope.routines).toBe(true);
    expect(scope.activity).toBe(true);
    expect(scope.reflection).toBe(true);
    expect(scope.calendar).toBe(true);
  });

  it("hydrates only calendar on a focused meeting scheduling command", () => {
    const scope = resolveContextScope({
      message: "Agrega una reunión con Carlos el jueves a las 3pm de empresa",
    });
    expect(scope.calendar).toBe(true);
    expect(scope.trading).toBe(false);
    expect(scope.routines).toBe(false);
    expect(scope.reflection).toBe(false);
  });

  it("hydrates multi-domain vision slices when an image screenshot is attached without explicit domain", () => {
    const scope = resolveContextScope({
      message: "Lee esta captura",
      hasImage: true,
    });
    expect(scope.trading).toBe(true);
    expect(scope.activity).toBe(true);
    expect(scope.calendar).toBe(true);
    expect(scope.reflection).toBe(true);
    expect(scope.palabra).toBe(true);
    expect(scope.compactOverview).toBe(true);
    expect(scope.routines).toBe(false);

    const stravaScope = resolveContextScope({
      message: "Registra esta captura de Strava",
      hasImage: true,
    });
    expect(stravaScope.activity).toBe(true);
    expect(stravaScope.trading).toBe(false);
  });

  it("hydrates focused slices for palabra, partner, settings, and progress intents", () => {
    const palabra = resolveContextScope({
      message: "Anota una idea de prédica sobre Romanos 8",
    });
    expect(palabra.palabra).toBe(true);
    expect(palabra.trading).toBe(false);

    const partner = resolveContextScope({
      message: "Envía un ánimo a mi acompañante",
    });
    expect(partner.partner).toBe(true);
    expect(partner.trading).toBe(false);

    const settings = resolveContextScope({
      message: "Cambia mi recordatorio matutino a las 7am",
    });
    expect(settings.settings).toBe(true);
    expect(settings.trading).toBe(false);

    const progress = resolveContextScope({
      message: "¿Cómo va mi puntaje y racha hoy?",
    });
    expect(progress.progress).toBe(true);
    expect(progress.routines).toBe(true);
  });

  it("forces domain slice matching any open draft in the queue", () => {
    const scope = resolveContextScope({
      message: "nivel 7",
      draftQueueTypes: ["PANIC_LOG"],
    });
    expect(scope.reflection).toBe(true);
    expect(scope.trading).toBe(false);
  });

  it("routes commission, Recurrente/INFILE, and SAT declaration questions to finance without breaking AI spend routing", () => {
    const feesScope = resolveContextScope({
      message: "¿Cuánto he gastado en comisiones este mes?",
    });
    expect(feesScope.finance).toBe(true);
    expect(feesScope.calendar).toBe(false);

    const infileScope = resolveContextScope({
      message: "¿Cuánto me ha cobrado Recurrente e INFILE este año?",
    });
    expect(infileScope.finance).toBe(true);

    const satScope = resolveContextScope({
      message: "¿Ya subí el comprobante de la declaración SAT de diciembre?",
    });
    expect(satScope.finance).toBe(true);
    expect(satScope.calendar).toBe(false);

    // Ensure AI spend question remains scoped to AI spend, not personal finance
    const aiSpend = resolveContextScope({
      message: "¿Cuánto llevo gastado en IA este mes?",
    });
    expect(aiSpend.spend).toBe(true);
    expect(aiSpend.finance).toBe(false);
  });

  it("hydrates activity (and calendar for races) on calisthenics, MTB, body weight, and race questions", () => {
    const mtbScope = resolveContextScope({
      message: "¿Cómo voy físicamente en calistenia y MTB este mes?",
    });
    expect(mtbScope.activity).toBe(true);

    const weightScope = resolveContextScope({
      message: "Registra mi peso actual: 164 libras",
    });
    expect(weightScope.activity).toBe(true);
    expect(weightScope.trading).toBe(false);

    const raceScope = resolveContextScope({
      message: "Tengo una competencia MTB de 50 km y 1400m el próximo mes, ¿llego bien?",
    });
    expect(raceScope.activity).toBe(true);
    expect(raceScope.calendar).toBe(true);
  });

  it("scopes single-operation execution hydration minimally", () => {
    const tradingScope = scopeForSingleOperation("TRADE_CREATE");
    expect(tradingScope.trading).toBe(true);
    expect(tradingScope.routines).toBe(false);
    expect(tradingScope.reflection).toBe(false);

    const bookScope = scopeForSingleOperation("BOOK_NOTE");
    expect(bookScope.reflection).toBe(true);
    expect(bookScope.trading).toBe(false);

    const calScope = scopeForSingleOperation("CALENDAR_EVENT");
    expect(calScope.calendar).toBe(true);
    expect(calScope.trading).toBe(false);

    expect(scopeForSingleOperation("WORD_CAPTURE").palabra).toBe(true);
    expect(scopeForSingleOperation("TRUTH_LOG").reflection).toBe(true);
    expect(scopeForSingleOperation("PARTNER_ACTION").partner).toBe(true);
    expect(scopeForSingleOperation("PUSH_PREFS_UPDATE").settings).toBe(true);
    expect(scopeForSingleOperation("MEMORY_SAVE").trading).toBe(false);
  });
});

describe("agent-router token & thinking helpers", () => {
  it("strips null sibling slots and empty arrays deeply from open drafts", () => {
    const cleaned = stripNullDeep({
      operation_type: "WORK_SESSION",
      missing_fields: [],
      warnings: [],
      trade_create_data: null,
      trade_health_data: null,
      work_session_data: {
        sub_action: "LOG_SESSION",
        minutes: 60,
        deliverable: "Auth",
        notes: null,
      },
    });

    expect(cleaned).toEqual({
      operation_type: "WORK_SESSION",
      work_session_data: {
        sub_action: "LOG_SESSION",
        minutes: 60,
        deliverable: "Auth",
      },
    });
  });

  it("selects model-safe ThinkingConfig without mixing thinkingBudget and thinkingLevel", () => {
    expect(buildThinkingConfigForModel("gemini-3.5-flash-lite")).toEqual({
      thinkingLevel: ThinkingLevel.MINIMAL,
    });
    expect(buildThinkingConfigForModel("gemini-4-neon")).toEqual({
      thinkingLevel: ThinkingLevel.MINIMAL,
    });
    expect(buildThinkingConfigForModel("gemini-2.5-flash-lite")).toEqual({
      thinkingBudget: 0,
    });
    expect(buildThinkingConfigForModel("gemini-2.0-flash-lite")).toBeUndefined();
  });
});
