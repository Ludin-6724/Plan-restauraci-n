import { describe, expect, it } from "vitest";
import {
  DESKTOP_SIDEBAR_GROUPS,
  FINANCE_NAV_DESTINATIONS,
  PATRIMONIO_SUBTABS,
  formatShortDateEs,
  getColibriSupportLinks,
  getDestinationById,
  isPatrimonioTab,
  resolveFinanceTabParam,
} from "../navigation";

describe("Colibrí SaaS navigation configuration", () => {
  it("groups all finance destinations cleanly across Operación diaria, Patrimonio, Estrategia, and Herramientas", () => {
    const groupedIds = DESKTOP_SIDEBAR_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(groupedIds).toHaveLength(FINANCE_NAV_DESTINATIONS.length);
    expect(groupedIds).toContain("calendario");
    expect(new Set(groupedIds).size).toBe(FINANCE_NAV_DESTINATIONS.length);
    expect(DESKTOP_SIDEBAR_GROUPS.map((g) => g.title)).toEqual([
      "Operación diaria",
      "Cuentas y patrimonio",
      "Estrategia",
      "Herramientas",
    ]);
  });

  it("maps legacy URL aliases and scanCard deep links to valid FinanceTabId values", () => {
    expect(resolveFinanceTabParam(null)).toBe("resumen");
    expect(resolveFinanceTabParam("unknown-tab")).toBe("resumen");
    expect(resolveFinanceTabParam("capital")).toBe("tarjetas");
    expect(resolveFinanceTabParam("calendario")).toBe("calendario");
    expect(resolveFinanceTabParam("deudas", "cobrar")).toBe("cobrar");
    expect(resolveFinanceTabParam("movimientos", null, "card-123")).toBe("tarjetas");
    expect(resolveFinanceTabParam("estrategia")).toBe("estrategia");
  });

  it("identifies Patrimonio sub-tabs accurately for the mobile 5-slot bottom nav", () => {
    for (const id of PATRIMONIO_SUBTABS) {
      expect(isPatrimonioTab(id)).toBe(true);
    }
    expect(isPatrimonioTab("resumen")).toBe(false);
    expect(isPatrimonioTab("movimientos")).toBe(false);
    expect(isPatrimonioTab("calendario")).toBe(false);
    expect(isPatrimonioTab("suscripciones")).toBe(false);
    expect(isPatrimonioTab("estrategia")).toBe(false);
    expect(getDestinationById("calendario").label).toBe("Calendario");
    expect(getDestinationById("calendario").badge).toBe("Incluido");
    expect(getDestinationById("tarjetas").label).toBe("Cuentas y tarjetas");
    expect(getDestinationById("tarjetas").shortLabel).toBe("Cuentas");
    expect(getDestinationById("cobrar").shortLabel).toBe("Cobros");
    expect(getDestinationById("suscripciones").shortLabel).toBe("Pagos fijos");
    expect(formatShortDateEs("2026-05-01")).toContain("2026");
  });

  it("returns empty support links gracefully when env vars are unset", () => {
    const prevWa = process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP;
    const prevEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
    delete process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP;
    delete process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
    try {
      const links = getColibriSupportLinks("Hola");
      expect(links.hasAny).toBe(false);
      expect(links.whatsappUrl).toBeNull();
      expect(links.emailUrl).toBeNull();
    } finally {
      if (prevWa !== undefined) process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP = prevWa;
      if (prevEmail !== undefined) process.env.NEXT_PUBLIC_SUPPORT_EMAIL = prevEmail;
    }
  });
});
