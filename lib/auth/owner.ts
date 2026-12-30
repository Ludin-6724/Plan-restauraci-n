import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

let cachedOwnerUserId: { email: string; userId: string } | null = null;

/**
 * Pure parser for one or more configured Bosque owner email addresses.
 * Supports comma-, semicolon-, or whitespace-separated values across env vars.
 */
export function parseOwnerEmails(
  rawValues: ReadonlyArray<string | null | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of raw.split(/[\s,;]+/)) {
      const normalized = part.trim().toLowerCase();
      if (!normalized || !normalized.includes("@") || seen.has(normalized)) {
        continue;
      }
      seen.add(normalized);
      result.push(normalized);
    }
  }

  return result;
}

/**
 * Normalizes and returns ALL configured Bosque workspace owner emails from server env
 * (`BOSQUE_OWNER_EMAIL` and optional `BOSQUE_OWNER_EMAILS`).
 * Never reads client-editable `user_metadata`.
 */
export function getConfiguredOwnerEmails(): string[] {
  return parseOwnerEmails([
    process.env.BOSQUE_OWNER_EMAIL,
    process.env.BOSQUE_OWNER_EMAILS,
  ]);
}

/**
 * Normalizes and returns the primary configured Bosque workspace owner email from server env.
 * Never reads client-editable `user_metadata`.
 */
export function getConfiguredOwnerEmail(): string | null {
  return getConfiguredOwnerEmails()[0] ?? null;
}

/**
 * Pure helper (also unit-testable) to evaluate whether an authenticated email
 * matches any configured Bosque owner email.
 *
 * Security behavior:
 * - When owner email(s) are configured: ONLY an exact normalized match returns true.
 * - In production (`NODE_ENV === "production"`): ALWAYS fails closed (`false`) if no
 *   owner email is configured, even if `allowWhenUnconfigured` is passed, so no
 *   external SaaS user can ever enter Bosque.
 * - In non-production local dev without env: falls back to `allowWhenUnconfigured`
 *   (defaults to `false`).
 */
export function matchesOwnerEmail(
  userEmail: string | null | undefined,
  ownerEmail: string | readonly string[] | null | undefined,
  options?: { allowWhenUnconfigured?: boolean; nodeEnv?: string }
): boolean {
  const normalizedOwners = Array.isArray(ownerEmail)
    ? parseOwnerEmails(ownerEmail)
    : parseOwnerEmails([ownerEmail as string | null | undefined]);
  const normalizedUser = (userEmail ?? "").trim().toLowerCase();
  const effectiveEnv = options?.nodeEnv ?? process.env.NODE_ENV;
  const isProduction = effectiveEnv === "production";

  if (normalizedOwners.length === 0) {
    if (isProduction) return false;
    return Boolean(options?.allowWhenUnconfigured && normalizedUser);
  }
  if (!normalizedUser) return false;
  return normalizedOwners.includes(normalizedUser);
}

/**
 * Server-only owner check against `BOSQUE_OWNER_EMAIL` and `BOSQUE_OWNER_EMAILS`.
 * Uses `user.email` verified by `supabase.auth.getUser()`.
 */
export function isBosqueOwnerEmail(
  userEmail: string | null | undefined,
  options?: { allowWhenUnconfigured?: boolean; nodeEnv?: string }
): boolean {
  return matchesOwnerEmail(userEmail, getConfiguredOwnerEmails(), options);
}

/**
 * Resolves the owner's Supabase `auth.users.id` (cached in-memory per runtime instance)
 * so SaaS customer signups and transfer proofs can automatically create/collect
 * `finance_receivables` and send Web Push alerts to the owner.
 */
export async function resolveOwnerUserId(): Promise<string | null> {
  const explicitId = (process.env.BOSQUE_OWNER_USER_ID ?? "").trim();
  if (explicitId) return explicitId;

  const ownerEmails = getConfiguredOwnerEmails();
  if (ownerEmails.length === 0) return null;
  const primaryOwnerEmail = ownerEmails[0]!;

  if (cachedOwnerUserId && cachedOwnerUserId.email === primaryOwnerEmail) {
    return cachedOwnerUserId.userId;
  }

  try {
    const admin = createAdminClient();
    const ownerSet = new Set(ownerEmails);
    let fallbackMatch: { email: string; userId: string } | null = null;
    let page = 1;
    const perPage = 200;
    while (page <= 10) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error || !data?.users?.length) break;
      const primaryMatch = data.users.find(
        (u) => (u.email ?? "").trim().toLowerCase() === primaryOwnerEmail
      );
      if (primaryMatch?.id) {
        cachedOwnerUserId = {
          email: primaryOwnerEmail,
          userId: primaryMatch.id,
        };
        return primaryMatch.id;
      }
      if (!fallbackMatch) {
        const secondaryMatch = data.users.find((u) =>
          ownerSet.has((u.email ?? "").trim().toLowerCase())
        );
        if (secondaryMatch?.id) {
          fallbackMatch = {
            email: primaryOwnerEmail,
            userId: secondaryMatch.id,
          };
        }
      }
      if (data.users.length < perPage) break;
      page += 1;
    }
    if (fallbackMatch) {
      cachedOwnerUserId = fallbackMatch;
      return fallbackMatch.userId;
    }
  } catch (err) {
    console.warn(
      "[owner] resolveOwnerUserId failed:",
      err instanceof Error ? err.message : "unknown"
    );
  }

  return null;
}

export function clearOwnerUserIdCache(): void {
  cachedOwnerUserId = null;
}
