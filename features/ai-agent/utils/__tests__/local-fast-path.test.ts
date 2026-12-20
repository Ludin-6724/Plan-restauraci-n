import { describe, expect, it } from "vitest";
import { interpretLocalFollowUp } from "../local-fast-path";

describe("interpretLocalFollowUp (safe <5ms local fast-path)", () => {
  it("resolves short unambiguous confirmations, cancellations, and manual form requests", () => {
    expect(interpretLocalFollowUp("Confirmar").action).toBe("confirm");
    expect(interpretLocalFollowUp("Sí, listo").action).toBe("confirm");
    expect(interpretLocalFollowUp("Cancelar").action).toBe("cancel");
    expect(interpretLocalFollowUp("Descartar borrador").action).toBe("cancel");
    expect(interpretLocalFollowUp("Abrir formulario").action).toBe("modify");
  });

  it("extracts direct numeric patches only for compatible active drafts", () => {
    const healthPatch = interpretLocalFollowUp("$5.10", {
      activeOperationType: "TRADE_HEALTH_CHECK",
    });
    expect(healthPatch.action).toBe("patch");
    expect(healthPatch.patch?.currentOptionPrice).toBe(5.1);

    const exPatch = interpretLocalFollowUp("35 min", {
      activeOperationType: "EXERCISE_LOG",
    });
    expect(exPatch.action).toBe("patch");
    expect(exPatch.patch?.minutes).toBe(35);

    const panicPatch = interpretLocalFollowUp("nivel 7", {
      activeOperationType: "PANIC_LOG",
    });
    expect(panicPatch.action).toBe("patch");
    expect(panicPatch.patch?.intensityBefore).toBe(7);

    const calTime = interpretLocalFollowUp("a las 3pm", {
      activeOperationType: "CALENDAR_EVENT",
    });
    expect(calTime.action).toBe("confirm");
    expect(calTime.patch?.localTime).toBe("15:00");

    const calAllDay = interpretLocalFollowUp("todo el día", {
      activeOperationType: "CALENDAR_EVENT",
    });
    expect(calAllDay.action).toBe("confirm");
    expect(calAllDay.patch?.allDay).toBe(true);
  });

  it("NEVER intercepts negations, corrections, questions, domain verbs, pivots, or long phrases", () => {
    const mustDefer = [
      "No, sí era un recordatorio",
      "Pero espera un momento",
      "Mejor cambia el precio a 5.20",
      "Equivocado, era NVDA",
      "¿Cuánto llevo hoy?",
      "¿Sigue siendo rentable?",
      "Cuál es mi stop",
      "También marca hecho oración",
      "Compré 2 contratos de AAPL",
      "Cierra el trade de AAPL",
      "Recuérdame mañana a las 9:40",
      "Revisa la opción de Apple",
      "Entrené 30 minutos hoy",
      "Anota en mi diario gracias por hoy",
      "Tuve ansiedad nivel 7",
      "Anota en mi libro una idea",
      "Cancela el recordatorio de AAPL",
      "Cuánto llevo gastado",
      "Agenda una reunión mañana a las 10am",
      "Mueve la cita con Carlos al viernes",
      "Sí todo está perfecto pero agrega una nota muy larga para mañana por la mañana",
    ];

    for (const phrase of mustDefer) {
      const result = interpretLocalFollowUp(phrase, {
        activeOperationType: "TRADE_HEALTH_CHECK",
      });
      expect(result.action, `Expected "${phrase}" to defer to LLM`).toBeNull();
    }
  });
});
