const DEFAULT_BOSQUE_ORIGIN = "https://plan-restauraci-n.vercel.app";
const DEFAULT_COLIBRI_ORIGIN = "https://colibri-bosque.vercel.app";

const PROJECT_PREVIEW_ORIGIN_RE =
  /^https:\/\/(?:plan-restauraci-n|colibri-bosque|finanzas-[a-z0-9-]+)(?:-[a-z0-9-]+)?\.vercel\.app$/i;

const LOCAL_DEV_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export function getConfiguredAllowedOrigins(): Set<string> {
  const allowed = new Set<string>([
    DEFAULT_BOSQUE_ORIGIN,
    DEFAULT_COLIBRI_ORIGIN,
  ]);
  const envCandidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_COLIBRI_URL,
    process.env.NEXT_PUBLIC_COLIBRI_CHAT_URL,
    process.env.NEXT_PUBLIC_FINANCE_URL,
    ...(process.env.NEXT_PUBLIC_FINANCE_HOSTS ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
  ];
  for (const candidate of envCandidates) {
    const normalized = normalizeOrigin(candidate);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

/**
 * Validates that an origin belongs strictly to Bosque, Colibrí, configured
 * deployment env URLs, project-scoped Vercel preview URLs, or local dev.
 */
export function isAllowedAppOrigin(rawOrigin: string | null | undefined): boolean {
  const normalized = normalizeOrigin(rawOrigin);
  if (!normalized) return false;
  if (getConfiguredAllowedOrigins().has(normalized)) return true;
  if (PROJECT_PREVIEW_ORIGIN_RE.test(normalized)) return true;
  if (process.env.NODE_ENV !== "production" && LOCAL_DEV_ORIGIN_RE.test(normalized)) {
    return true;
  }
  return false;
}

/**
 * Resolves the canonical safe origin for a request, never trusting arbitrary
 * `x-forwarded-host` or `host` headers outside the project's allowlist.
 */
export function resolveSafeRequestOrigin(
  request: Request,
  fallbackOrigin?: string
): string {
  const forwardedHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]!
    .trim();
  const rawProto = (
    request.headers.get("x-forwarded-proto") ||
    ""
  )
    .split(",")[0]!
    .trim()
    .toLowerCase();
  const proto = rawProto === "http" ? "http" : "https";

  if (forwardedHost) {
    const candidate = `${proto}://${forwardedHost}`;
    if (isAllowedAppOrigin(candidate)) {
      return new URL(candidate).origin;
    }
  }

  try {
    const reqOrigin = new URL(request.url).origin;
    if (isAllowedAppOrigin(reqOrigin)) {
      return reqOrigin;
    }
  } catch {
    /* ignore */
  }

  if (fallbackOrigin && isAllowedAppOrigin(fallbackOrigin)) {
    return new URL(fallbackOrigin).origin;
  }

  return normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL) ?? DEFAULT_BOSQUE_ORIGIN;
}

/**
 * Strictly validates a relative navigation path (prevents protocol-relative
 * `//evil.com`, backslash confusion, and control-character open redirects).
 */
export function sanitizeRelativePath(
  raw: string | null | undefined,
  fallback = "/"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "https://bosque.internal");
    if (parsed.origin !== "https://bosque.internal") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates that an incoming mutation request is not a cross-site CSRF trigger.
 * Accepts same-origin requests and blocks explicit `cross-site` Sec-Fetch-Site
 * or disallowed Origin headers.
 */
export function isTrustedSameSiteNavigationOrPost(request: Request): boolean {
  const secFetchSite = (request.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (secFetchSite && secFetchSite === "cross-site") {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader && originHeader !== "null") {
    if (!isAllowedAppOrigin(originHeader)) {
      return false;
    }
  }

  return true;
}
