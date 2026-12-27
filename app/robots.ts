import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import {
  resolveAppSurface,
  resolveBosqueOrigin,
  resolveColibriChatOrigin,
  resolveFinanceOrigin,
} from "@/lib/pwa/app-surface";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const surface = resolveAppSurface(host);

  const origin =
    surface === "finanzas"
      ? resolveFinanceOrigin()
      : surface === "colibri"
        ? resolveColibriChatOrigin()
        : resolveBosqueOrigin();

  if (surface === "colibri") {
    return {
      rules: {
        userAgent: "*",
        disallow: "/",
      },
    };
  }

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/terminos"],
      disallow: [
        "/api/",
        "/auth/",
        "/suscriptores/",
        "/ajustes/",
        "/pago/",
      ],
    },
    sitemap: `${origin}/sitemap.xml`,
  };
}
