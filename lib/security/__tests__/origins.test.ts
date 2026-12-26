import { describe, expect, it } from "vitest";
import {
  isAllowedAppOrigin,
  isTrustedSameSiteNavigationOrPost,
  resolveSafeRequestOrigin,
  sanitizeRelativePath,
} from "../origins";
import { buildBosqueCanonicalUrl } from "@/lib/pwa/host-manifest";

describe("security origins & redirect guards (H-3, M-6)", () => {
  it("allows canonical Bosque, Colibrí, Finanzas, and project-scoped Vercel preview origins", () => {
    expect(isAllowedAppOrigin("https://plan-restauraci-n.vercel.app")).toBe(true);
    expect(isAllowedAppOrigin("https://colibri-bosque.vercel.app")).toBe(true);
    expect(isAllowedAppOrigin("https://finanzas-colibri.vercel.app")).toBe(true);
    expect(
      isAllowedAppOrigin("https://plan-restauraci-n-git-feat-test.vercel.app")
    ).toBe(true);
  });

  it("rejects arbitrary external or attacker-controlled origins", () => {
    expect(isAllowedAppOrigin("https://evil.com")).toBe(false);
    expect(isAllowedAppOrigin("https://plan-restauraci-n.vercel.app.evil.com")).toBe(false);
    expect(isAllowedAppOrigin("https://other-project.vercel.app")).toBe(false);
    expect(isAllowedAppOrigin("javascript:alert(1)")).toBe(false);
  });

  it("ignores spoofed x-forwarded-host in resolveSafeRequestOrigin", () => {
    const req = new Request("https://plan-restauraci-n.vercel.app/auth/confirm", {
      headers: {
        "x-forwarded-host": "evil.example.com",
        "x-forwarded-proto": "https",
      },
    });
    expect(resolveSafeRequestOrigin(req)).toBe("https://plan-restauraci-n.vercel.app");
  });

  it("sanitizes relative redirect paths and blocks open redirects", () => {
    expect(sanitizeRelativePath("/finanzas?tab=tarjetas")).toBe("/finanzas?tab=tarjetas");
    expect(sanitizeRelativePath("//evil.com/phish")).toBe("/");
    expect(sanitizeRelativePath("/\\evil.com")).toBe("/");
    expect(sanitizeRelativePath("https://evil.com")).toBe("/");
    expect(sanitizeRelativePath("/ok\r\nSet-Cookie: a=b")).toBe("/");
  });

  it("blocks cross-site Sec-Fetch-Site or untrusted Origin on handoff", () => {
    const crossSite = new Request("https://plan-restauraci-n.vercel.app/api/auth/colibri-handoff", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
        origin: "https://evil.com",
      },
    });
    expect(isTrustedSameSiteNavigationOrPost(crossSite)).toBe(false);

    const sameOrigin = new Request("https://plan-restauraci-n.vercel.app/api/auth/colibri-handoff", {
      method: "POST",
      headers: {
        "sec-fetch-site": "same-origin",
        origin: "https://plan-restauraci-n.vercel.app",
      },
    });
    expect(isTrustedSameSiteNavigationOrPost(sameOrigin)).toBe(true);
  });

  it("prevents external URL injection in buildBosqueCanonicalUrl", () => {
    expect(buildBosqueCanonicalUrl("/calendario?date=2026-12-25")).toBe(
      "https://plan-restauraci-n.vercel.app/calendario?date=2026-12-25"
    );
    expect(buildBosqueCanonicalUrl("https://evil.com/steal")).toBe(
      "https://plan-restauraci-n.vercel.app/"
    );
  });
});
