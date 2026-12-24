import { describe, expect, it } from "vitest";
import { normalizeExtractedStatementPayload } from "../statement-vision-extractor";

describe("statement-vision-extractor normalization", () => {
  it("normalizes a Banco Industrial bimonetary (Q + US$) credit card into a single unified item", () => {
    const normalized = normalizeExtractedStatementPayload(
      {
        source_institution: "Banco Industrial",
        summary_note: "Tarjeta Visa bimoneda BI en Línea",
        extraction_confidence: "high",
        items: [
          {
            kind: "credit_card",
            name: "BI Visa",
            institution: "Banco Industrial",
            last4: "4487-XXXX-XXXX-3383",
            currency: "Q",
            current_balance: 1768.16,
            available_credit: -890.24,
            statement_balance: 1270.94,
            minimum_payment: 4.83,
            credit_limit: null,
            secondary_currency: "US$",
            secondary_balance: 290.26,
            secondary_available_credit: -111.28,
            secondary_statement_balance: 280.15,
            secondary_minimum_payment: 38.36,
            cut_off_day: 25,
            payment_due_day: 19,
            notes: "Sobregirada",
          },
        ],
      },
      "GTQ"
    );

    expect(normalized.sourceInstitution).toBe("Banco Industrial");
    expect(normalized.extractionConfidence).toBe("high");
    expect(normalized.items).toHaveLength(1);

    const card = normalized.items[0]!;
    expect(card.kind).toBe("credit_card");
    expect(card.account_type).toBe("credit_card");
    expect(card.last4).toBe("3383");
    expect(card.currency).toBe("GTQ");
    expect(card.current_balance).toBe(1768.16);
    expect(card.available_credit).toBe(-890.24);
    expect(card.statement_balance).toBe(1270.94);
    expect(card.minimum_payment).toBe(4.83);
    expect(card.secondary_currency).toBe("USD");
    expect(card.secondary_balance).toBe(290.26);
    expect(card.secondary_available_credit).toBe(-111.28);
    expect(card.secondary_statement_balance).toBe(280.15);
    expect(card.secondary_minimum_payment).toBe(38.36);
    expect(card.cut_off_day).toBe(25);
    expect(card.payment_due_day).toBe(19);
  });

  it("drops secondary currency when secondary balances are zero or duplicate the primary currency", () => {
    const normalized = normalizeExtractedStatementPayload(
      {
        extraction_confidence: "medium",
        items: [
          {
            kind: "credit_card",
            name: "BAC Mastercard",
            last4: "9012",
            currency: "GTQ",
            current_balance: 2500,
            statement_balance: 2500,
            minimum_payment: 125,
            secondary_currency: "USD",
            secondary_balance: 0,
            secondary_statement_balance: 0,
            secondary_minimum_payment: 0,
            cut_off_day: 15,
            payment_due_day: 5,
          },
          {
            kind: "credit_card",
            name: "Promerica USD",
            last4: "5544",
            currency: "USD",
            current_balance: 300,
            secondary_currency: "USD",
            secondary_balance: 300,
          },
        ],
      },
      "GTQ"
    );

    expect(normalized.items).toHaveLength(2);
    expect(normalized.items[0]!.secondary_currency).toBeNull();
    expect(normalized.items[0]!.secondary_balance).toBe(0);
    expect(normalized.items[1]!.secondary_currency).toBeNull();
    expect(normalized.items[1]!.secondary_balance).toBe(0);
  });

  it("normalizes bank accounts and debts safely while rejecting out-of-range days and invalid dates", () => {
    const normalized = normalizeExtractedStatementPayload(
      {
        source_institution: "Banrural",
        extraction_confidence: "high",
        items: [
          {
            kind: "bank_account",
            name: "Monetaria Personal",
            account_type: "checking",
            currency: "GTQ",
            current_balance: 14500.5,
          },
          {
            kind: "debt",
            name: "Préstamo Vehículo",
            debt_category: "loan",
            currency: "GTQ",
            current_balance: 32000,
            minimum_payment: 1850,
            due_date: "2027-01-15",
            cut_off_day: 42,
            payment_due_day: 0,
          },
          {
            kind: "debt",
            name: "SAT Trimestral",
            debt_category: "tax",
            currency: "GTQ",
            current_balance: 950,
            due_date: "15/01/2027",
          },
        ],
      },
      "GTQ"
    );

    expect(normalized.items).toHaveLength(3);
    expect(normalized.items[0]!.account_type).toBe("checking");
    expect(normalized.items[0]!.current_balance).toBe(14500.5);
    expect(normalized.items[0]!.institution).toBe("Banrural");

    expect(normalized.items[1]!.kind).toBe("debt");
    expect(normalized.items[1]!.due_date).toBe("2027-01-15");
    expect(normalized.items[1]!.cut_off_day).toBeNull();
    expect(normalized.items[1]!.payment_due_day).toBeNull();

    // Non-ISO date strings are nulled out safely
    expect(normalized.items[2]!.due_date).toBeNull();
  });

  it("defensively merges two partial scrolled screenshots of the same Banrural mobile card into one complete item", () => {
    const normalized = normalizeExtractedStatementPayload(
      {
        source_institution: "Banrural",
        extraction_confidence: "high",
        items: [
          {
            // Screen 1 (top): name, Saldo al corte, Saldo al día, Disponible, dates
            kind: "credit_card",
            name: "Banrural Sueña Visa",
            institution: "Banrural",
            currency: "GTQ",
            current_balance: 4703.38,
            statement_balance: 4703.38,
            available_credit: -261.7,
            secondary_currency: "USD",
            secondary_balance: 244.79,
            secondary_statement_balance: 244.79,
            secondary_available_credit: -32.71,
            cut_off_day: 5,
            payment_due_day: 31,
          },
          {
            // Screen 2 (scrolled down): same dates + Pago mínimo + Límite de crédito
            kind: "credit_card",
            name: "Tarjeta de crédito",
            institution: "Banrural",
            currency: "GTQ",
            current_balance: 0,
            minimum_payment: 645,
            credit_limit: 6400,
            secondary_currency: "USD",
            secondary_balance: 0,
            secondary_minimum_payment: 25,
            cut_off_day: 5,
            payment_due_day: 31,
          },
        ],
      },
      "GTQ"
    );

    expect(normalized.items).toHaveLength(1);
    const card = normalized.items[0]!;
    expect(card.name).toBe("Banrural Sueña Visa");
    expect(card.institution).toBe("Banrural");
    expect(card.current_balance).toBe(4703.38);
    expect(card.statement_balance).toBe(4703.38);
    expect(card.available_credit).toBe(-261.7);
    expect(card.minimum_payment).toBe(645);
    expect(card.credit_limit).toBe(6400);
    expect(card.secondary_currency).toBe("USD");
    expect(card.secondary_balance).toBe(244.79);
    expect(card.secondary_statement_balance).toBe(244.79);
    expect(card.secondary_available_credit).toBe(-32.71);
    expect(card.secondary_minimum_payment).toBe(25);
    expect(card.cut_off_day).toBe(5);
    expect(card.payment_due_day).toBe(31);
  });
});
