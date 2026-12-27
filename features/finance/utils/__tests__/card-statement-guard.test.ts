import { describe, expect, it } from "vitest";
import {
  applyExistingCardDualCurrencyGuard,
  resolveSecondaryGuardSelection,
  type ExistingCardStatementSnapshot,
} from "../card-statement-guard";

const EXISTING_BI_3383: ExistingCardStatementSnapshot = {
  currency: "GTQ",
  current_balance: 2009.61,
  secondary_currency: "USD",
  secondary_balance: 290.26,
  secondary_statement_balance: 290.26,
  secondary_minimum_payment: 73.47,
};

describe("card-statement-guard (dual-currency post cut-off protection)", () => {
  it("preserves existing USD debt when BI summary table shows $0.00 / no secondary currency", () => {
    const res = applyExistingCardDualCurrencyGuard(
      {
        kind: "credit_card",
        currency: "GTQ",
        current_balance: 2009.61,
        secondary_currency: null,
        secondary_balance: 0,
        secondary_statement_balance: null,
        secondary_minimum_payment: null,
      },
      EXISTING_BI_3383
    );

    expect(res.hasSecondary).toBe(true);
    expect(res.secondaryCurrency).toBe("USD");
    expect(res.secondaryBalance).toBe("290.26");
    expect(res.secondaryStatementBalance).toBe("290.26");
    expect(res.secondaryMinimumPayment).toBe("73.47");
    expect(res.secondaryDropGuard).toEqual({
      currency: "USD",
      previousBalance: 290.26,
      previousStatement: 290.26,
      previousMinimum: 73.47,
      capturedBalance: 0,
      mode: "preserved",
    });
    expect(res.primaryDropGuard).toBeNull();
  });

  it("updates cleanly with no false alert when payment detail screen includes real USD debt", () => {
    const res = applyExistingCardDualCurrencyGuard(
      {
        kind: "credit_card",
        currency: "GTQ",
        current_balance: 2009.61,
        secondary_currency: "USD",
        secondary_balance: 290.26,
        secondary_statement_balance: 290.26,
        secondary_minimum_payment: 73.47,
      },
      EXISTING_BI_3383
    );

    expect(res.hasSecondary).toBe(true);
    expect(res.secondaryBalance).toBe("290.26");
    expect(res.secondaryDropGuard).toBeNull();
    expect(res.primaryDropGuard).toBeNull();
  });

  it("allows explicit user override to $0.00 and toggles back to preserved cleanly", () => {
    const guarded = applyExistingCardDualCurrencyGuard(
      {
        kind: "credit_card",
        currency: "GTQ",
        current_balance: 2009.61,
        secondary_currency: "USD",
        secondary_balance: 0,
        secondary_statement_balance: 0,
        secondary_minimum_payment: 0,
      },
      EXISTING_BI_3383
    );
    expect(guarded.secondaryDropGuard).not.toBeNull();

    const confirmedZero = resolveSecondaryGuardSelection(
      guarded.secondaryDropGuard!,
      "confirmed_zero"
    );
    expect(confirmedZero.secondaryBalance).toBe("0");
    expect(confirmedZero.secondaryStatementBalance).toBe("0");
    expect(confirmedZero.secondaryMinimumPayment).toBe("0");
    expect(confirmedZero.secondaryDropGuard.mode).toBe("confirmed_zero");

    const restored = resolveSecondaryGuardSelection(
      confirmedZero.secondaryDropGuard,
      "preserved"
    );
    expect(restored.secondaryBalance).toBe("290.26");
    expect(restored.secondaryMinimumPayment).toBe("73.47");
    expect(restored.secondaryDropGuard.mode).toBe("preserved");
  });

  it("flags primary balance drop-to-zero without blocking when existing card had GTQ debt", () => {
    const res = applyExistingCardDualCurrencyGuard(
      {
        kind: "credit_card",
        currency: "GTQ",
        current_balance: 0,
        secondary_currency: "USD",
        secondary_balance: 290.26,
        secondary_statement_balance: 290.26,
        secondary_minimum_payment: 73.47,
      },
      EXISTING_BI_3383
    );

    expect(res.primaryDropGuard).toEqual({
      currency: "GTQ",
      previousBalance: 2009.61,
    });
    expect(res.secondaryDropGuard).toBeNull();
  });
});
