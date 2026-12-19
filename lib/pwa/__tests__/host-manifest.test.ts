import { describe, expect, it } from "vitest";
import {
  buildWebManifestForHost,
  isColibriHost,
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
});
