import { describe, expect, it } from "vitest";
import type { FinanceSubscription } from "../../types";
import {
  evaluateQuotaDecision,
  evaluateSubscriptionAccess,
  isInternalDemoEmail,
  matchesOwnerEmail,
} from "../access-rules";
import {
  buildNormalizedTransferReferenceKey,
  computeTransferReferenceHash,
  normalizeBankAlias,
  normalizeReceiptReference,
} from "../receipt-hash";

function makeSub(overrides: Partial<FinanceSubscription> = {}): FinanceSubscription {
  return {
    user_id: "user-client-1",
    plan_code: "trial",
    status: "trialing",
    price_gtq: 49,
    trial_ends_at: "2027-01-08T00:00:00.000Z",
    current_period_end: null,
    provisional_until: null,
    monthly_chat_limit: 30,
    monthly_ocr_limit: 5,
    monthly_coach_limit: 4,
    customer_email: "cliente@ejemplo.com",
    customer_name: "Carlos",
    owner_receivable_id: null,
    created_at: "2026-12-25T00:00:00.000Z",
    updated_at: "2026-12-25T00:00:00.000Z",
    ...overrides,
  };
}

describe("matchesOwnerEmail", () => {
  it("matches case-insensitively and rejects non-owner emails when configured", () => {
    expect(
      matchesOwnerEmail("LudinGuerra6724@gmail.com", "ludinguerra6724@gmail.com")
    ).toBe(true);
    expect(
      matchesOwnerEmail("otro@gmail.com", "ludinguerra6724@gmail.com")
    ).toBe(false);
    expect(matchesOwnerEmail(null, "ludinguerra6724@gmail.com")).toBe(false);
  });

  it("fails closed when owner email is unset unless allowWhenUnconfigured is enabled", () => {
    expect(matchesOwnerEmail("alguien@gmail.com", null)).toBe(false);
    expect(
      matchesOwnerEmail("alguien@gmail.com", null, { allowWhenUnconfigured: true })
    ).toBe(true);
  });
});

describe("isInternalDemoEmail", () => {
  it("identifies internal @colibri-finanzas.local demo accounts and ignores real emails", () => {
    expect(isInternalDemoEmail("demo-videos@colibri-finanzas.local")).toBe(true);
    expect(
      isInternalDemoEmail("  DEMO-TOUR-PREVIEW-123@Colibri-Finanzas.Local ")
    ).toBe(true);
    expect(isInternalDemoEmail("demo-day0-tour@colibri-finanzas.local")).toBe(
      true
    );
    expect(isInternalDemoEmail("henrydiazstunt123@gmail.com")).toBe(false);
    expect(isInternalDemoEmail("")).toBe(false);
    expect(isInternalDemoEmail(null)).toBe(false);
  });
});

describe("receipt-hash anti-replay normalization", () => {
  it("normalizes Guatemalan bank aliases and strips leading zeros/prefixes identically", () => {
    expect(normalizeBankAlias("Banco Industrial (BI en Línea)")).toBe("bi");
    expect(normalizeBankAlias("Bi Movil")).toBe("bi");
    expect(normalizeBankAlias("G&T Continental")).toBe("gyt");
    expect(normalizeReceiptReference("Boleta No. 00048291")).toBe("48291");
    expect(normalizeReceiptReference("Ref-48291")).toBe("48291");

    const h1 = computeTransferReferenceHash({
      bankName: "Banco Industrial",
      referenceNumber: "No. 00048291",
      amountGtq: 49,
    });
    const h2 = computeTransferReferenceHash({
      bankName: "BI en linea",
      referenceNumber: "48291",
      amountGtq: 49.0,
    });
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);

    const kDiff = buildNormalizedTransferReferenceKey({
      bankName: "BI",
      referenceNumber: "48292",
      amountGtq: 49,
    });
    expect(kDiff).toBe("bi|48292|4900");
  });
});

describe("evaluateSubscriptionAccess & evaluateQuotaDecision", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");

  it("grants active trial access with 30/5/4 limits", () => {
    const access = evaluateSubscriptionAccess(makeSub(), now);
    expect(access.hasAiAccess).toBe(true);
    expect(access.effectiveTier).toBe("trial");
    expect(access.limits).toEqual({ chat: 30, ocr: 5, coach: 4 });
  });

  it("grants 48h provisional access after transfer receipt submission", () => {
    const sub = makeSub({
      status: "pending_verification",
      trial_ends_at: "2026-12-20T00:00:00.000Z",
      provisional_until: "2026-12-28T12:00:00.000Z",
      monthly_chat_limit: 40,
      monthly_ocr_limit: 6,
      monthly_coach_limit: 4,
    });
    const access = evaluateSubscriptionAccess(sub, now);
    expect(access.hasAiAccess).toBe(true);
    expect(access.effectiveTier).toBe("provisional");
    expect(access.hoursRemaining).toBe(48);
  });

  it("returns 402 when trial and provisional windows have expired", () => {
    const expiredSub = makeSub({
      status: "past_due",
      trial_ends_at: "2026-12-20T00:00:00.000Z",
      provisional_until: "2026-12-22T00:00:00.000Z",
    });
    const access = evaluateSubscriptionAccess(expiredSub, now);
    expect(access.hasAiAccess).toBe(false);

    const decision = evaluateQuotaDecision({
      isOwner: false,
      access,
      feature: "colibri_chat",
      monthlyUsage: { chatUsed: 0, ocrUsed: 0, coachUsed: 0 },
      resetsAt: "2027-01-01T00:00:00.000Z",
    });
    expect(decision.allowed).toBe(false);
    expect(decision.httpStatus).toBe(402);
  });

  it("returns 429 when monthly feature quota is exhausted, while owner always bypasses", () => {
    const paidSub = makeSub({
      plan_code: "founder",
      status: "active",
      current_period_end: "2027-01-25T00:00:00.000Z",
      monthly_chat_limit: 150,
      monthly_ocr_limit: 20,
      monthly_coach_limit: 10,
    });
    const access = evaluateSubscriptionAccess(paidSub, now);
    expect(access.effectiveTier).toBe("paid");

    const blocked = evaluateQuotaDecision({
      isOwner: false,
      access,
      feature: "finance_statement_ocr",
      monthlyUsage: { chatUsed: 10, ocrUsed: 20, coachUsed: 2 },
      resetsAt: "2027-01-01T00:00:00.000Z",
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.httpStatus).toBe(429);

    const ownerDecision = evaluateQuotaDecision({
      isOwner: true,
      access: null,
      feature: "finance_statement_ocr",
      monthlyUsage: { chatUsed: 999, ocrUsed: 999, coachUsed: 999 },
      resetsAt: "2027-01-01T00:00:00.000Z",
    });
    expect(ownerDecision.allowed).toBe(true);
    expect(ownerDecision.httpStatus).toBe(200);
  });
});
