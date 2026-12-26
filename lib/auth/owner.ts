import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

let cachedOwnerUserId: { email: string; userId: string } | null = null;

/**
 * Normalizes and returns the configured Bosque workspace owner email from server env.
 * Never reads client-editable `user_metadata`.
 */
export function getConfiguredOwnerEmail(): string | null {
  const raw = (process.env.BOSQUE_OWNER_EMAIL ?? "").trim().toLowerCase();
  if (raw && raw.includes("@")) return raw;
  return null;
}

/**
 * Pure helper (also unit-testable) to evaluate whether an authenticated email
 * matches the configured owner email.
 *
 * Security behavior:
 * - When `ownerEmail` is configured: ONLY exact normalized email match returns true.
 * - When `ownerEmail` is unset (single-user local dev without env): falls back to
 *   `allowWhenUnconfigured` (defaults to false for SaaS admin operations, or true
 *   for legacy personal access only when explicitly opted in).
 */
export function matchesOwnerEmail(
  userEmail: string | null | undefined,
  ownerEmail: string | null | undefined,
  options?: { allowWhenUnconfigured?: boolean }
): boolean {
  const normalizedOwner = (ownerEmail ?? "").trim().toLowerCase();
  const normalizedUser = (userEmail ?? "").trim().toLowerCase();
  if (!normalizedOwner) {
    return Boolean(options?.allowWhenUnconfigured && normalizedUser);
  }
  if (!normalizedUser) return false;
  return normalizedUser === normalizedOwner;
}

/**
 * Server-only owner check against `process.env.BOSQUE_OWNER_EMAIL`.
 * Uses `user.email` verified by `supabase.auth.getUser()`.
 */
export function isBosqueOwnerEmail(
  userEmail: string | null | undefined,
  options?: { allowWhenUnconfigured?: boolean }
): boolean {
  return matchesOwnerEmail(userEmail, getConfiguredOwnerEmail(), options);
}

/**
 * Resolves the owner's Supabase `auth.users.id` (cached in-memory per runtime instance)
 * so SaaS customer signups and transfer proofs can automatically create/collect
 * `finance_receivables` and send Web Push alerts to the owner.
 */
export async function resolveOwnerUserId(): Promise<string | null> {
  const explicitId = (process.env.BOSQUE_OWNER_USER_ID ?? "").trim();
  if (explicitId) return explicitId;

  const ownerEmail = getConfiguredOwnerEmail();
  if (!ownerEmail) return null;

  if (cachedOwnerUserId && cachedOwnerUserId.email === ownerEmail) {
    return cachedOwnerUserId.userId;
  }

  try {
    const admin = createAdminClient();
    let page = 1;
    const perPage = 200;
    while (page <= 10) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage,
      });
      if (error || !data?.users?.length) break;
      const match = data.users.find(
        (u) => (u.email ?? "").trim().toLowerCase() === ownerEmail
      );
      if (match?.id) {
        cachedOwnerUserId = { email: ownerEmail, userId: match.id };
        return match.id;
      }
      if (data.users.length < perPage) break;
      page += 1;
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
