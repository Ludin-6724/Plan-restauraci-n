import { isAllowedAppOrigin } from "@/lib/security/origins";
import {
  isColibriHost,
  isFinanceHost,
  resolveBosqueOrigin,
} from "./host-manifest";

/**
 * The three independent apps served from the same Vercel deployment, selected by hostname:
 * - `bosque`   → plan-restauraci-n.vercel.app (full personal app)
 * - `colibri`  → colibri-bosque.vercel.app (owner-only Colibrí chat)
 * - `finanzas` → finanzas-colibri.vercel.app (Colibrí Finanzas SaaS)
 */
export type AppSurface = "bosque" | "colibri" | "finanzas";

export const DEFAULT_COLIBRI_CHAT_ORIGIN = "https://colibri-bosque.vercel.app";
export const DEFAULT_FINANCE_ORIGIN = "https://finanzas-colibri.vercel.app";

export { resolveBosqueOrigin };

export function resolveAppSurface(hostHeader: string | null | undefined): AppSurface {
  if (isFinanceHost(hostHeader)) return "finanzas";
  if (isColibriHost(hostHeader)) return "colibri";
  return "bosque";
}

function resolveAllowedOrigin(
  candidates: Array<string | undefined>,
  fallback: string
): string {
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        isAllowedAppOrigin(parsed.origin)
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid env values and keep looking
    }
  }
  return fallback;
}

/** Canonical origin of the owner-only Colibrí chat PWA. */
export function resolveColibriChatOrigin(): string {
  return resolveAllowedOrigin(
    [process.env.NEXT_PUBLIC_COLIBRI_CHAT_URL, process.env.NEXT_PUBLIC_COLIBRI_URL],
    DEFAULT_COLIBRI_CHAT_ORIGIN
  );
}

/** Canonical origin of the Colibrí Finanzas SaaS PWA (payments, card updates, customer emails). */
export function resolveFinanceOrigin(): string {
  return resolveAllowedOrigin([process.env.NEXT_PUBLIC_FINANCE_URL], DEFAULT_FINANCE_ORIGIN);
}

/** Bosque personal routes that must never render on the Colibrí Finanzas host. */
export const BOSQUE_PRIVATE_PATHS = [
  "/rutina",
  "/diario",
  "/palabra",
  "/panico",
  "/santidad",
  "/trading",
  "/software",
  "/lecturas",
  "/verdades",
  "/ejercicio",
  "/tablero",
  "/progreso",
  "/archivo",
  "/calendario",
  "/acompanar",
] as const;

/** App pages that must never render on the Colibrí chat host (chat-only app). */
const COLIBRI_CHAT_BLOCKED_PATHS = [
  ...BOSQUE_PRIVATE_PATHS,
  "/finanzas",
  "/suscriptores",
  "/ajustes",
  "/pago",
] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export type HostRoutingDecision =
  | { type: "next" }
  | { type: "rewrite"; pathname: string }
  | { type: "redirect"; pathname: string; preserveSearchWithTab?: string };

/**
 * Determines whether the authenticated AppShell MUST render `ColibriSaasShell`
 * instead of Bosque (`AppNav` / `<Onboarding />`).
 *
 * Invariants:
 * - Any non-owner customer (`!isOwner`) ALWAYS gets `ColibriSaasShell` on every host
 *   (never Bosque, never Bosque `<Onboarding />`).
 * - Any authenticated visit on a dedicated Colibrí Finanzas host
 *   (`finanzas-colibri.vercel.app`) ALWAYS gets `ColibriSaasShell`, even when signed
 *   in with a Bosque owner email, because `DataProvider` skips Bosque hydration on
 *   dedicated finance hosts (`onboarding_done: false`).
 * - Bosque (`plan-restauraci-n.vercel.app`) renders Bosque ONLY for verified owners.
 */
export function shouldRenderColibriSaasShell(params: {
  isOwner: boolean;
  isDedicatedFinanceHost: boolean;
}): boolean {
  return !params.isOwner || params.isDedicatedFinanceHost;
}

/**
 * Pure host routing rules used by `proxy.ts` (unit-testable without Next.js).
 * Never intended for `/auth/*`, `/api/*`, static assets, `sw.js`, the manifest or
 * `/colibri/share-target` (those are excluded by the proxy matcher).
 */
export function resolveHostRouting(
  hostHeader: string | null | undefined,
  pathname: string
): HostRoutingDecision {
  const surface = resolveAppSurface(hostHeader);

  if (surface === "finanzas") {
    if (pathname === "/") return { type: "rewrite", pathname: "/finanzas" };
    if (pathname === "/calendario" || pathname.startsWith("/calendario/")) {
      return {
        type: "redirect",
        pathname: "/finanzas",
        preserveSearchWithTab: "calendario",
      };
    }
    if (matchesPrefix(pathname, BOSQUE_PRIVATE_PATHS)) {
      return { type: "redirect", pathname: "/finanzas" };
    }
    return { type: "next" };
  }

  if (surface === "colibri") {
    if (pathname === "/") return { type: "rewrite", pathname: "/colibri" };
    if (matchesPrefix(pathname, COLIBRI_CHAT_BLOCKED_PATHS)) {
      return { type: "redirect", pathname: "/" };
    }
    return { type: "next" };
  }

  return { type: "next" };
}
