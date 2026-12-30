"use client";

/**
 * Updates URL query parameters shallowly via History API (`pushState` / `replaceState`).
 *
 * Next.js 16 natively integrates `window.history.pushState` and `window.history.replaceState`
 * with `useSearchParams()` and `usePathname()` WITHOUT triggering a dynamic Server Component
 * (RSC) network round-trip. Using this for in-workspace tab, month, and filter transitions keeps
 * deep links and browser Back/Forward history intact while making navigation instantaneous (<16ms).
 */
export function updateFinanceUrlShallow(
  mutate: (params: URLSearchParams) => void,
  mode: "push" | "replace" = "push"
): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(window.location.href);
    mutate(url.searchParams);
    const qs = url.searchParams.toString();
    const nextHref = qs ? `${url.pathname}?${qs}` : url.pathname;
    const currentHref = `${window.location.pathname}${window.location.search}`;
    if (nextHref === currentHref) return nextHref;

    if (mode === "push") {
      window.history.pushState(null, "", nextHref);
    } else {
      window.history.replaceState(null, "", nextHref);
    }
    return nextHref;
  } catch {
    return null;
  }
}
