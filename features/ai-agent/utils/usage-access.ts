/**
 * Controls visibility and management of personal AI token/credit telemetry.
 *
 * - When `AI_USAGE_ADMIN_EMAILS` is explicitly configured (comma-separated),
 *   strictly restricts access to listed operator emails.
 * - In production (`NODE_ENV === "production"`), fails closed when unset so
 *   non-operator accounts in multi-tenant deployments cannot view internal AI
 *   cost/model telemetry.
 * - In local development/test when unset, allows the signed-in developer to
 *   inspect only their own RLS-scoped usage (`user_id = auth.uid()`).
 *
 * Enforced on BOTH the server-side GET loader AND the PUT budget-mutation handler.
 */
export function isAiUsageAdminAllowlistConfigured(): boolean {
  return (process.env.AI_USAGE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean).length > 0;
}

export function canViewAiUsagePanel(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const allowlist = (process.env.AI_USAGE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length === 0) {
    return process.env.NODE_ENV !== "production";
  }

  return allowlist.includes(normalized);
}
