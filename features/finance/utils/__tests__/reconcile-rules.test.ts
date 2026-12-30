import { describe, expect, it } from "vitest";
import {
  buildReconcileTransactionSpec,
  getDefaultReconcileReasonForAccount,
  getReconcileReasonOptionsForDelta,
} from "../reconcile-rules";

const banrural = {
  id: "acc-banrural",
  name: "Ahorros Banrural",
  last4: "",
  currency: "GTQ",
  current_balance: 1852.26,
};

const recurrente = {
  id: "acc-recurrente",
  name: "Cuenta Recurrente",
  last4: "",
  currency: "GTQ",
  current_balance: 250.0,
};

describe("buildReconcileTransactionSpec", () => {
  it("returns null transaction when counted balance matches current balance", () => {
    const res = buildReconcileTransactionSpec({
      account: banrural,
      countedBalance: 1852.26,
      reasonCode: "infile_fel_fee",
    });
    expect(res).toEqual({ delta: 0, spec: null });
  });

  it("maps INFILE FEL fee shortfalls to an impuestos_comisiones expense", () => {
    const res = buildReconcileTransactionSpec({
      account: banrural,
      countedBalance: 1851.76,
      reasonCode: "infile_fel_fee",
      notes: "Certificación automática FEL",
    });

    expect(res.delta).toBe(-0.5);
    expect(res.spec).toMatchObject({
      tx_type: "expense",
      amount: 0.5,
      currency: "GTQ",
      account_id: "acc-banrural",
      counterparty_account_id: null,
      category_slug: "impuestos_comisiones",
      merchant: "INFILE · Registro FEL",
      tags: ["arqueo", "infile", "fel"],
      reason_code: "infile_fel_fee",
    });
    expect(res.spec?.description).toContain("Certificación automática FEL");
  });

  it("maps Recurrente / bank gateway fee shortfalls to an impuestos_comisiones expense", () => {
    const res = buildReconcileTransactionSpec({
      account: recurrente,
      countedBalance: 236.5,
      reasonCode: "gateway_bank_fee",
    });

    expect(res.delta).toBe(-13.5);
    expect(res.spec).toMatchObject({
      tx_type: "expense",
      amount: 13.5,
      account_id: "acc-recurrente",
      category_slug: "impuestos_comisiones",
      tags: ["arqueo", "comision"],
      reason_code: "gateway_bank_fee",
    });
  });

  it("creates an outbound transfer when shortfall reason is account_transfer", () => {
    const res = buildReconcileTransactionSpec({
      account: recurrente,
      countedBalance: 13.5,
      reasonCode: "account_transfer",
      counterpartyAccount: banrural,
      notes: "Liquidación a Banrural",
    });

    expect(res.delta).toBe(-236.5);
    expect(res.spec).toMatchObject({
      tx_type: "transfer",
      amount: 236.5,
      account_id: "acc-recurrente",
      counterparty_account_id: "acc-banrural",
      category_slug: "transferencia",
      tags: ["arqueo", "transferencia"],
      reason_code: "account_transfer",
    });
  });

  it("flips transfer direction automatically when surplus reason is account_transfer", () => {
    const res = buildReconcileTransactionSpec({
      account: banrural,
      countedBalance: 2088.76,
      reasonCode: "account_transfer",
      counterpartyAccount: recurrente,
    });

    expect(res.delta).toBe(236.5);
    expect(res.spec).toMatchObject({
      tx_type: "transfer",
      amount: 236.5,
      account_id: "acc-recurrente",
      counterparty_account_id: "acc-banrural",
      category_slug: "transferencia",
      tags: ["arqueo", "transferencia"],
      reason_code: "account_transfer",
    });
  });

  it("rejects account_transfer without a distinct counterparty account", () => {
    expect(() =>
      buildReconcileTransactionSpec({
        account: banrural,
        countedBalance: 1800,
        reasonCode: "account_transfer",
        counterpartyAccount: null,
      })
    ).toThrow("otra cuenta");

    expect(() =>
      buildReconcileTransactionSpec({
        account: banrural,
        countedBalance: 1800,
        reasonCode: "account_transfer",
        counterpartyAccount: banrural,
      })
    ).toThrow("distinta");
  });

  it("falls back to balance_adjustment for untracked expenses and custom reasons", () => {
    const shortfall = buildReconcileTransactionSpec({
      account: banrural,
      countedBalance: 1840,
      reasonCode: "untracked_expense",
      notes: "Parqueo",
    });
    expect(shortfall.spec?.tx_type).toBe("balance_adjustment");
    expect(shortfall.spec?.category_slug).toBe("ajuste_arqueo");
    expect(shortfall.spec?.tags).toEqual(["arqueo", "faltante"]);

    const surplus = buildReconcileTransactionSpec({
      account: banrural,
      countedBalance: 1860,
      reasonCode: "other",
      notes: "Intereses ganados",
    });
    expect(surplus.spec?.tx_type).toBe("balance_adjustment");
    expect(surplus.spec?.tags).toEqual(["arqueo", "sobrante"]);
  });

  it("filters reason options by direction and suggests smart defaults", () => {
    const shortfallCodes = getReconcileReasonOptionsForDelta(-5).map((o) => o.code);
    expect(shortfallCodes).toContain("infile_fel_fee");
    expect(shortfallCodes).toContain("gateway_bank_fee");
    expect(shortfallCodes).toContain("account_transfer");

    const surplusCodes = getReconcileReasonOptionsForDelta(236.5).map((o) => o.code);
    expect(surplusCodes).toEqual(["account_transfer", "other"]);

    expect(
      getDefaultReconcileReasonForAccount({
        accountName: "Ahorros Banrural",
        delta: -0.5,
      })
    ).toBe("infile_fel_fee");

    expect(
      getDefaultReconcileReasonForAccount({
        accountName: "Cuenta Recurrente",
        institution: "Recurrente",
        delta: -13.5,
      })
    ).toBe("gateway_bank_fee");

    expect(
      getDefaultReconcileReasonForAccount({
        accountName: "Ahorros Banrural",
        delta: 236.5,
      })
    ).toBe("account_transfer");
  });
});
