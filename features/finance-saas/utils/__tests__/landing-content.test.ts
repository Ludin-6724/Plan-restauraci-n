import { describe, expect, it } from "vitest";
import {
  COLIBRI_COMPARISON_ROWS,
  COLIBRI_LANDING_FAQ_ITEMS,
  translateAuthErrorEs,
} from "../landing-content";

describe("landing-content", () => {
  it("documents both Recurrente card billing and 48h transfer provisional pass accurately", () => {
    const paymentFaq = COLIBRI_LANDING_FAQ_ITEMS.find((i) => i.id === "payment-methods");
    expect(paymentFaq?.a).toContain("Recurrente");
    expect(paymentFaq?.a).toContain("48 horas");
    expect(paymentFaq?.a).toContain("0%");
    expect(COLIBRI_COMPARISON_ROWS).toHaveLength(4);
  });

  it("translates raw Supabase English auth errors to actionable Spanish", () => {
    expect(translateAuthErrorEs("Email rate limit exceeded")).toContain("60 segundos");
    expect(translateAuthErrorEs("Unable to validate email address: invalid format")).toContain(
      "correo no parece válido"
    );
    expect(translateAuthErrorEs("Failed to fetch")).toContain("conexión");
    expect(translateAuthErrorEs("Escribe un correo válido.")).toBe("Escribe un correo válido.");
  });
});
