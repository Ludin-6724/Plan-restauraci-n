import { describe, expect, it } from "vitest";
import {
  buildWebManifestForHost,
  isColibriHost,
  isFinanceHost,
  normalizeHostHeader,
} from "../host-manifest";

describe("host-manifest", () => {
  it("normalizes forwarded host chains and detects colibri hostnames", () => {
    expect(normalizeHostHeader("colibri-bosque.vercel.app, internal.proxy")).toBe(
      "colibri-bosque.vercel.app"
    );
    expect(isColibriHost("colibri-bosque.vercel.app")).toBe(true);
    expect(isColibriHost("COLIBRI.example.com")).toBe(true);
    expect(isColibriHost("plan-restauraci-n.vercel.app")).toBe(false);
    expect(isColibriHost(null)).toBe(false);
  });

  it("builds independent Colibrí WebAPK manifest for colibri-bosque.vercel.app", () => {
    const manifest = buildWebManifestForHost("colibri-bosque.vercel.app");

    expect(manifest.id).toBe("/?app=colibri");
    expect(manifest.name).toBe("Colibrí");
    expect(manifest.short_name).toBe("Colibrí");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sizes: "192x192", type: "image/png", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", type: "image/png", purpose: "any" }),
        expect.objectContaining({ sizes: "512x512", type: "image/png", purpose: "maskable" }),
      ])
    );
  });

  it("builds Bosque manifest for the primary domain with distinct id", () => {
    const manifest = buildWebManifestForHost("plan-restauraci-n.vercel.app");

    expect(manifest.id).toBe("/");
    expect(manifest.name).toBe("Bosque de Restauración");
    expect(manifest.short_name).toBe("Bosque");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
  });

  it("detects finanzas hosts and builds dedicated Colibrí Finanzas SaaS manifest", () => {
    expect(isFinanceHost("finanzas-colibri.vercel.app")).toBe(true);
    expect(isFinanceHost("FINANZAS.ejemplo.com")).toBe(true);
    expect(isFinanceHost("plan-restauraci-n.vercel.app")).toBe(false);

    const manifest = buildWebManifestForHost("finanzas-colibri.vercel.app");
    expect(manifest.id).toBe("/?app=finanzas");
    expect(manifest.name).toBe("Colibrí Finanzas");
    expect(manifest.short_name).toBe("Finanzas");
    expect(manifest.start_url).toBe("/finanzas?source=pwa");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#0c0e11");
    expect(manifest.background_color).toBe("#0c0e11");
    expect(manifest.icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          src: "/icons/colibri-apple-touch-180.png?v=4",
          sizes: "180x180",
          type: "image/png",
        }),
      ])
    );
  });
});
