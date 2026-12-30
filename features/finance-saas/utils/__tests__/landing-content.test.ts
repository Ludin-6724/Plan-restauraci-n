import { describe, expect, it } from "vitest";
import {
  COLIBRI_COMPARISON_ROWS,
  COLIBRI_HOW_IT_WORKS_STEPS,
  COLIBRI_LANDING_FAQ_ITEMS,
  buildColibriPaymentMethods,
  translateAuthErrorEs,
} from "../landing-content";

describe("landing-content", () => {
  it("documents both Recurrente card billing and 48h transfer provisional pass accurately", () => {
    const paymentFaq = COLIBRI_LANDING_FAQ_ITEMS.find((i) => i.id === "payment-methods");
    expect(paymentFaq?.a).toContain("Recurrente");
    expect(paymentFaq?.a).toContain("48 horas");
    expect(paymentFaq?.a).toContain("0%");
    expect(COLIBRI_COMPARISON_ROWS).toHaveLength(5);
  });

  it("translates raw Supabase English auth errors to actionable Spanish", () => {
    expect(translateAuthErrorEs("Email rate limit exceeded")).toContain("60 segundos");
    expect(translateAuthErrorEs("Unable to validate email address: invalid format")).toContain(
      "correo no parece válido"
    );
    expect(translateAuthErrorEs("Failed to fetch")).toContain("conexión");
    expect(translateAuthErrorEs("Escribe un correo válido.")).toBe("Escribe un correo válido.");
  });

  it("exposes 3 how-it-works scrollytelling steps and distinct card vs bank transfer flows", () => {
    expect(COLIBRI_HOW_IT_WORKS_STEPS).toHaveLength(3);
    expect(COLIBRI_HOW_IT_WORKS_STEPS.map((s) => s.videoId)).toEqual([
      "receipt-photo",
      "voice-recurring",
      "reports",
    ]);

    const methods = buildColibriPaymentMethods({
      transferPriceGtq: 100,
      cardPriceGtq: 110,
    });
    expect(methods.card.priceGtq).toBe(110);
    expect(methods.transfer.priceGtq).toBe(100);
    expect(methods.card.steps).toHaveLength(3);
    expect(methods.transfer.steps).toHaveLength(3);
    expect(methods.transfer.summary).toContain("48 horas");
  });
});
