import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveOwnerUserId } from "@/lib/auth/owner";
import { isWebPushConfigured, sendPushToUser } from "@/lib/push/web-push";
import { logAiUsageSafely } from "@/features/ai-agent/services/usage-service";
import { getEligibleFinanceCronUserIds } from "@/features/finance-saas/services/saas-service";
import {
  getFinanceOverview,
  saveFinanceCoachReport,
} from "@/features/finance/services/finance-repository";
import { generateStewardshipBriefing } from "@/features/finance/services/stewardship-coach";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

function todayInGuatemala(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guatemala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "01";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const executionId = metadata.executionId || `sched-${Date.now()}`;
  const now = new Date();
  const today = todayInGuatemala(now);

  const admin = createAdminClient();
  const [prefsRes, accUsersRes, debtUsersRes] = await Promise.all([
    admin.from("finance_preferences").select("user_id, stewardship_enabled"),
    admin.from("finance_accounts").select("user_id").eq("is_active", true),
    admin.from("finance_debts").select("user_id").eq("status", "active"),
  ]);

  const disabledSet = new Set<string>();
  const userIds = new Set<string>();

  for (const row of (prefsRes.data ?? []) as Array<{
    user_id: string;
    stewardship_enabled?: boolean | null;
  }>) {
    if (row.stewardship_enabled === false) {
      disabledSet.add(row.user_id);
    } else {
      userIds.add(row.user_id);
    }
  }
  for (const row of (accUsersRes.data ?? []) as Array<{ user_id: string }>) {
    if (!disabledSet.has(row.user_id)) userIds.add(row.user_id);
  }
  for (const row of (debtUsersRes.data ?? []) as Array<{ user_id: string }>) {
    if (!disabledSet.has(row.user_id)) userIds.add(row.user_id);
  }

  let processed = 0;
  let skippedDuplicate = 0;
  let failed = 0;
  const pushReady = isWebPushConfigured();
  const [eligibleUserIds, ownerUserId] = await Promise.all([
    getEligibleFinanceCronUserIds(userIds),
    resolveOwnerUserId(),
  ]);

  const eligibleList = [...eligibleUserIds];
  const BATCH_SIZE = 3;

  for (let i = 0; i < eligibleList.length; i += BATCH_SIZE) {
    const batch = eligibleList.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (userId) => {
        try {
          const overview = await getFinanceOverview({ userId, today });
          const hasAnyData =
            overview.accounts.length > 0 ||
            overview.debts.length > 0 ||
            overview.recurring.length > 0;
          if (!hasAnyData) return;

          const isSaasCustomer = userId !== ownerUserId;
          const coachRes = await generateStewardshipBriefing({
            overview,
            isSaasCustomer,
          });
          const saved = await saveFinanceCoachReport({
            userId,
            triggerKind: "scheduled",
            snapshot: coachRes.snapshot,
            briefing: coachRes.briefing,
            executionId,
          });

          if (!saved) {
            skippedDuplicate += 1;
            return;
          }

          if (coachRes.usage) {
            await logAiUsageSafely({
              userId,
              status: "ok",
              featureSource: "finance_stewardship_coach",
              conversationAction: "FINANCE_STEWARDSHIP_SCHEDULED",
              operationsCount: coachRes.briefing.priorityActions.length,
              usage: coachRes.usage,
              hasImage: false,
            });
          }

          if (pushReady) {
            const topAction = coachRes.briefing.priorityActions[0];
            const pushBody = topAction
              ? `${coachRes.briefing.headline} · Prioridad #1: ${topAction.title} (${topAction.amountLabel}).`
              : coachRes.briefing.headline;
            await sendPushToUser(userId, {
              title: `Plan financiero · ${coachRes.snapshot.stage.shortTitle}`,
              body: pushBody.slice(0, 220),
              url: "/finanzas?tab=estrategia",
              tag: `finance-stewardship-${today}`,
              urgency: "normal",
              actionLabel: "Ver plan",
            }).catch(() => undefined);
          }

          processed += 1;
        } catch {
          failed += 1;
        }
      })
    );
  }

  metric("finance.stewardship.scheduled_run", 1, {
    outcome: failed > 0 && processed === 0 ? "error" : "success",
  });
  metric(
    "finance.stewardship.scheduled_duration_ms",
    Math.round(performance.now() - startedAt),
    { processed: String(Math.min(processed, 20)) }
  );

  console.log(
    JSON.stringify({
      event: "finance_stewardship_schedule_done",
      executionId,
      today,
      processed,
      skippedDuplicate,
      failed,
    })
  );
});
