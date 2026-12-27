import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  resolveAppSurface,
  resolveBosqueOrigin,
  resolveFinanceOrigin,
} from "@/lib/pwa/app-surface";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const surface = resolveAppSurface(host);

  if (surface === "colibri") {
    return [];
  }

  const now = new Date();

  if (surface === "finanzas") {
    const origin = resolveFinanceOrigin();
    return [
      {
        url: `${origin}/`,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 1,
      },
      {
        url: `${origin}/terminos`,
        lastModified: now,
        changeFrequency: "monthly",
        priority: 0.4,
      },
    ];
  }

  const origin = resolveBosqueOrigin();
  return [
    {
      url: `${origin}/`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];
}
