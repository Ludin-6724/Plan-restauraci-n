/**
 * Restricts visibility and management of internal AI token/credit telemetry
 * strictly to designated platform operator accounts configured via
 * `AI_USAGE_ADMIN_EMAILS` (comma-separated).
 *
 * Enforced on BOTH the server-side GET loader AND the PUT budget-mutation handler.
 */
export function canViewAiUsagePanel(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const allowlist = (process.env.AI_USAGE_ADMIN_EMAILS ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length === 0) {
    return false;
  }

  return allowlist.includes(normalized);
}
