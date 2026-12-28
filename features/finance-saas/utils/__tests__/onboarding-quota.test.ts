import { describe, expect, it } from "vitest";
import {
  ONBOARDING_FREE_ACTION_PREFIX,
  countBillableMonthlyAiUsage,
} from "../../services/saas-service";

describe("countBillableMonthlyAiUsage onboarding exemption", () => {
  it("exempts at most 1 onboarding chat turn and 1 onboarding OCR scan while counting subsequent usage", () => {
    const counts = countBillableMonthlyAiUsage([
      {
        feature_source: "colibri_chat",
        conversation_action: `${ONBOARDING_FREE_ACTION_PREFIX}EXECUTE_OPERATIONS`,
      },
      {
        feature_source: "colibri_chat",
        conversation_action: `${ONBOARDING_FREE_ACTION_PREFIX}SECOND_ATTEMPT`,
      },
      {
        feature_source: "colibri_chat",
        conversation_action: "EXECUTE_OPERATIONS",
      },
      {
        feature_source: "finance_statement_ocr",
        conversation_action: `${ONBOARDING_FREE_ACTION_PREFIX}FINANCE_STATEMENT_OCR`,
      },
      {
        feature_source: "finance_statement_ocr",
        conversation_action: "FINANCE_STATEMENT_OCR",
      },
      {
        feature_source: "finance_stewardship_coach",
        conversation_action: `${ONBOARDING_FREE_ACTION_PREFIX}COACH`,
      },
    ]);

    expect(counts.chatUsed).toBe(2); // 1 free exempted out of 3
    expect(counts.ocrUsed).toBe(1); // 1 free exempted out of 2
    expect(counts.coachUsed).toBe(1); // coach is never exempted
  });
});
