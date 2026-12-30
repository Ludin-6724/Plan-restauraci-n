import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_COLIBRI_CHAT_ORIGIN,
  DEFAULT_FINANCE_ORIGIN,
  resolveAppSurface,
  resolveColibriChatOrigin,
  resolveFinanceOrigin,
  resolveHostRouting,
  shouldRenderColibriSaasShell,
} from "../app-surface";

const BOSQUE = "plan-restauraci-n.vercel.app";
const COLIBRI = "colibri-bosque.vercel.app";
const FINANZAS = "finanzas-colibri.vercel.app";

describe("app-surface", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("detects the three production apps, previews and localhost", () => {
    expect(resolveAppSurface(BOSQUE)).toBe("bosque");
    expect(resolveAppSurface(COLIBRI)).toBe("colibri");
    expect(resolveAppSurface(FINANZAS)).toBe("finanzas");
    expect(resolveAppSurface(`${COLIBRI}, internal.proxy`)).toBe("colibri");
    expect(resolveAppSurface("colibri-bosque-git-main-team.vercel.app")).toBe("colibri");
    expect(resolveAppSurface("localhost:3000")).toBe("bosque");
    expect(resolveAppSurface(null)).toBe("bosque");
  });

  it("keeps the Colibrí chat host chat-only", () => {
    expect(resolveHostRouting(COLIBRI, "/")).toEqual({ type: "rewrite", pathname: "/colibri" });
    expect(resolveHostRouting(COLIBRI, "/colibri")).toEqual({ type: "next" });
    expect(resolveHostRouting(COLIBRI, "/terminos")).toEqual({ type: "next" });
    for (const path of ["/rutina", "/finanzas", "/suscriptores", "/ajustes", "/trading/123", "/pago/exito"]) {
      expect(resolveHostRouting(COLIBRI, path)).toEqual({ type: "redirect", pathname: "/" });
    }
  });

  it("keeps Colibrí Finanzas isolated from Bosque personal routes", () => {
    expect(resolveHostRouting(FINANZAS, "/")).toEqual({ type: "rewrite", pathname: "/finanzas" });
    expect(resolveHostRouting(FINANZAS, "/calendario")).toEqual({
      type: "redirect",
      pathname: "/finanzas",
      preserveSearchWithTab: "calendario",
    });
    expect(resolveHostRouting(FINANZAS, "/diario")).toEqual({ type: "redirect", pathname: "/finanzas" });
    expect(resolveHostRouting(FINANZAS, "/rutina/hoy")).toEqual({ type: "redirect", pathname: "/finanzas" });
    expect(resolveHostRouting(FINANZAS, "/colibri")).toEqual({ type: "next" });
    expect(resolveHostRouting(FINANZAS, "/finanzas")).toEqual({ type: "next" });
    expect(resolveHostRouting(FINANZAS, "/pago/exito")).toEqual({ type: "next" });
  });

  it("never intercepts Bosque routes", () => {
    for (const path of ["/", "/rutina", "/finanzas", "/suscriptores", "/colibri"]) {
      expect(resolveHostRouting(BOSQUE, path)).toEqual({ type: "next" });
    }
  });

  it("resolves chat and finance origins independently and ignores disallowed env values", () => {
    expect(resolveColibriChatOrigin()).toBe(DEFAULT_COLIBRI_CHAT_ORIGIN);
    expect(resolveFinanceOrigin()).toBe(DEFAULT_FINANCE_ORIGIN);

    vi.stubEnv("NEXT_PUBLIC_COLIBRI_CHAT_URL", "not a url");
    vi.stubEnv("NEXT_PUBLIC_FINANCE_URL", "javascript:alert(1)");
    expect(resolveColibriChatOrigin()).toBe(DEFAULT_COLIBRI_CHAT_ORIGIN);
    expect(resolveFinanceOrigin()).toBe(DEFAULT_FINANCE_ORIGIN);

    // Admin-configured custom domains are trusted (they are part of the allowlist by design)
    vi.stubEnv("NEXT_PUBLIC_COLIBRI_CHAT_URL", "https://chat.colibri.example/path");
    expect(resolveColibriChatOrigin()).toBe("https://chat.colibri.example");

    vi.stubEnv("NEXT_PUBLIC_FINANCE_URL", "https://finanzas-colibri.vercel.app/finanzas");
    expect(resolveFinanceOrigin()).toBe(DEFAULT_FINANCE_ORIGIN);
  });

  it("forces ColibriSaasShell on dedicated finance hosts (even for owner) and for all non-owners everywhere", () => {
    // Owner on Bosque host -> stays in Bosque
    expect(
      shouldRenderColibriSaasShell({
        isOwner: true,
        isDedicatedFinanceHost: false,
      })
    ).toBe(false);

    // Owner on finanzas-colibri.vercel.app -> MUST mount ColibriSaasShell (never Bosque <Onboarding />)
    expect(
      shouldRenderColibriSaasShell({
        isOwner: true,
        isDedicatedFinanceHost: true,
      })
    ).toBe(true);

    // Non-owner customer -> ALWAYS ColibriSaasShell on every host
    expect(
      shouldRenderColibriSaasShell({
        isOwner: false,
        isDedicatedFinanceHost: true,
      })
    ).toBe(true);
    expect(
      shouldRenderColibriSaasShell({
        isOwner: false,
        isDedicatedFinanceHost: false,
      })
    ).toBe(true);
  });
});
