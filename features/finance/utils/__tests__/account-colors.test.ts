import { describe, expect, it } from "vitest";
import {
  ACCOUNT_COLOR_KEYS,
  getTransactionCategoryTone,
  isValidAccountColorKey,
  normalizeAccountColorKey,
  resolveAccountColorKey,
} from "../account-colors";

describe("account-colors utilities", () => {
  it("validates and normalizes curated color keys safely", () => {
    for (const key of ACCOUNT_COLOR_KEYS) {
      expect(isValidAccountColorKey(key)).toBe(true);
      expect(normalizeAccountColorKey(`  ${key.toUpperCase()}  `)).toBe(key);
    }
    expect(isValidAccountColorKey("neon-pink")).toBe(false);
    expect(normalizeAccountColorKey("invalid")).toBe("");
    expect(normalizeAccountColorKey(null)).toBe("");
  });

  it("prioritizes explicit user-chosen color_key over automatic bank/type inference", () => {
    expect(
      resolveAccountColorKey({
        color_key: "plum",
        account_type: "savings",
        institution: "Banrural",
        name: "Ahorros Banrural",
      })
    ).toBe("plum");
  });

  it("infers sensible Guatemalan bank and account-type defaults when color_key is empty", () => {
    expect(
      resolveAccountColorKey({
        color_key: "",
        account_type: "savings",
        institution: "Banrural",
        name: "Ahorros Banrural",
      })
    ).toBe("emerald");

    expect(
      resolveAccountColorKey({
        color_key: "",
        account_type: "checking",
        institution: "Recurrente",
        name: "Cuenta Recurrente",
      })
    ).toBe("indigo");

    expect(
      resolveAccountColorKey({
        color_key: "",
        account_type: "credit_card",
        institution: "BAC Credomatic",
        name: "BAC Clásica",
      })
    ).toBe("crimson");

    expect(
      resolveAccountColorKey({
        color_key: "",
        account_type: "checking",
        institution: "Banco Industrial",
        name: "Monetaria BI",
      })
    ).toBe("ocean");

    expect(
      resolveAccountColorKey({
        color_key: "",
        account_type: "cash",
        institution: "",
        name: "Efectivo",
      })
    ).toBe("amber");
  });

  it("returns distinct semantic token classes for income, transfer, and expense categories", () => {
    expect(getTransactionCategoryTone("trabajo_proyecto", "income").accentTextClass).toBe(
      "text-success"
    );
    expect(getTransactionCategoryTone("suscripciones", "expense").accentTextClass).toBe(
      "text-info"
    );
    expect(getTransactionCategoryTone("impuestos_comisiones", "expense").accentTextClass).toBe(
      "text-warning"
    );
    expect(getTransactionCategoryTone("salud", "expense").accentTextClass).toBe(
      "text-danger-text"
    );
    expect(getTransactionCategoryTone("pago_tarjeta", "card_payment").accentTextClass).toBe(
      "text-brand-accent"
    );
  });
});
