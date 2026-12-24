import { describe, expect, it } from "vitest";
import { resolveContextScope } from "../context-scope";
import {
  buildBosqueActionDraft,
  isAutoExecutableOperation,
  resolveFinanceAccountReference,
} from "../map-to-domain";
import { normalizeBosqueOperation } from "../prompt-and-schema";
import type {
  AgentContextCatalogs,
  BosqueOperation,
} from "../../types/bosque-operations";

const BASE_CATALOGS: AgentContextCatalogs = {
  today: "2026-12-22",
  trades: [],
  alerts: [],
  routineItems: [],
  coolOffActive: false,
  coolOffReason: "",
  maxRiskPerTradeUsd: 200,
  finance: {
    baseCurrency: "GTQ",
    fxRates: { USD: 7.75 },
    accounts: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "BAC Visa",
        accountType: "credit_card",
        institution: "BAC",
        last4: "4532",
        currency: "GTQ",
        currentBalance: 4200,
        creditLimit: 15000,
        statementBalance: 3500,
        cutOffDay: 15,
        paymentDueDay: 5,
        nextDueDate: "2027-01-05",
        daysUntilDue: 14,
        isPaidThisCycle: false,
        isDefault: false,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        name: "Cuenta BI",
        accountType: "checking",
        institution: "Banco Industrial",
        last4: "",
        currency: "GTQ",
        currentBalance: 12000,
        creditLimit: null,
        statementBalance: null,
        cutOffDay: null,
        paymentDueDay: null,
        nextDueDate: null,
        daysUntilDue: null,
        isPaidThisCycle: false,
        isDefault: true,
      },
    ],
    recurring: [],
    investments: [],
    recentTransactions: [],
    summaryLines: [],
  },
};

describe("Colibrí personal finance integration", () => {
  it("routes personal finance queries to finance scope without colliding with AI token spend", () => {
    const foodScope = resolveContextScope({
      message: "Gasté 85 quetzales en almuerzo con la tarjeta 4532",
    });
    expect(foodScope.finance).toBe(true);
    expect(foodScope.spend).toBe(false);

    const cardScope = resolveContextScope({
      message: "Tengo una deuda de 4200 en la tarjeta terminación 4532, corta el 15 y pago el 5",
    });
    expect(cardScope.finance).toBe(true);

    const aiSpendScope = resolveContextScope({
      message: "¿Cuántos tokens de Gemini he consumido este mes?",
    });
    expect(aiSpendScope.spend).toBe(true);
    expect(aiSpendScope.finance).toBe(false);
  });

  it("matches credit cards cleanly by last4 digits and bank aliases", () => {
    const accounts = BASE_CATALOGS.finance!.accounts;
    expect(resolveFinanceAccountReference("4532", accounts).account?.id).toBe(
      "11111111-1111-4111-8111-111111111111"
    );
    expect(resolveFinanceAccountReference("terminacion 4532", accounts).account?.name).toBe(
      "BAC Visa"
    );
    expect(resolveFinanceAccountReference("BI", accounts).account?.name).toBe("Cuenta BI");
  });

  it("normalizes and auto-executes a clear expense on card last4", () => {
    const rawOp: BosqueOperation = {
      state: "READY",
      missing_fields: [],
      follow_up_question: null,
      operation_type: "FINANCE_TX",
      confidence: "HIGH",
      human_summary: "Almuerzo Q85 en BAC Visa 4532",
      date: "2026-12-22",
      warnings: [],
      trade_create_data: null,
      trade_health_data: null,
      trade_reminder_data: null,
      trade_update_data: null,
      routine_data: null,
      exercise_data: null,
      work_session_data: null,
      journal_data: null,
      panic_log_data: null,
      book_note_data: null,
      calendar_event_data: null,
      word_capture_data: null,
      truth_log_data: null,
      partner_action_data: null,
      push_prefs_data: null,
      memory_save_data: null,
      finance_tx_data: {
        sub_action: "CREATE",
        tx_ref: null,
        tx_type: "expense",
        amount: 85,
        currency: "quetzales",
        category_slug: null,
        merchant: "Almuerzo",
        description: null,
        account_ref: "4532",
        counterparty_account_ref: null,
        investment_ref: null,
      },
      finance_account_data: null,
      finance_recurring_data: null,
      finance_investment_data: null,
    };

    const normalized = normalizeBosqueOperation(rawOp, "2026-12-22", {
      rawMessage: "gasté 85 quetzales en almuerzo con la 4532",
    });
    expect(normalized.finance_tx_data?.currency).toBe("GTQ");
    expect(normalized.finance_tx_data?.category_slug).toBe("comida");

    const draft = buildBosqueActionDraft(normalized, BASE_CATALOGS, "2026-12-22");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.resolvedFinanceAccount?.last4).toBe("4532");
    expect(isAutoExecutableOperation(normalized, draft)).toBe(true);
  });

  it("blocks auto-execution and warns when an identical transaction was logged within 5 minutes", () => {
    const catalogsWithRecent: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        recentTransactions: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            txType: "expense",
            amount: 85,
            currency: "GTQ",
            amountInBase: 85,
            txDate: "2026-12-22",
            categorySlug: "comida",
            merchant: "Almuerzo",
            description: "",
            accountId: "11111111-1111-4111-8111-111111111111",
            accountLabel: "BAC Visa ••••4532",
            createdAt: new Date(Date.now() - 60_000).toISOString(),
          },
        ],
      },
    };

    const op = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_TX",
        confidence: "HIGH",
        human_summary: "Almuerzo Q85",
        date: "2026-12-22",
        warnings: [],
        trade_create_data: null,
        trade_health_data: null,
        trade_reminder_data: null,
        trade_update_data: null,
        routine_data: null,
        exercise_data: null,
        work_session_data: null,
        journal_data: null,
        panic_log_data: null,
        book_note_data: null,
        calendar_event_data: null,
        word_capture_data: null,
        truth_log_data: null,
        partner_action_data: null,
        push_prefs_data: null,
        memory_save_data: null,
        finance_tx_data: {
          sub_action: "CREATE",
          tx_ref: null,
          tx_type: "expense",
          amount: 85,
          currency: "GTQ",
          category_slug: "comida",
          merchant: "Almuerzo",
          description: null,
          account_ref: "4532",
          counterparty_account_ref: null,
          investment_ref: null,
        },
        finance_account_data: null,
        finance_recurring_data: null,
        finance_investment_data: null,
      },
      "2026-12-22"
    );

    const draft = buildBosqueActionDraft(op, catalogsWithRecent, "2026-12-22");
    expect(draft.warnings.length).toBeGreaterThan(0);
    expect(isAutoExecutableOperation(op, draft)).toBe(false);
  });

  it("requires confirmation for DELETE/CANCEL operations instead of auto-executing", () => {
    const deleteOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_TX",
        confidence: "HIGH",
        human_summary: "Eliminar último gasto",
        date: "2026-12-22",
        warnings: [],
        trade_create_data: null,
        trade_health_data: null,
        trade_reminder_data: null,
        trade_update_data: null,
        routine_data: null,
        exercise_data: null,
        work_session_data: null,
        journal_data: null,
        panic_log_data: null,
        book_note_data: null,
        calendar_event_data: null,
        word_capture_data: null,
        truth_log_data: null,
        partner_action_data: null,
        push_prefs_data: null,
        memory_save_data: null,
        finance_tx_data: {
          sub_action: "DELETE",
          tx_ref: "ultimo",
          tx_type: "expense",
          amount: null,
          currency: null,
          category_slug: null,
          merchant: null,
          description: null,
          account_ref: null,
          counterparty_account_ref: null,
          investment_ref: null,
        },
        finance_account_data: null,
        finance_recurring_data: null,
        finance_investment_data: null,
      },
      "2026-12-22"
    );

    const catalogsWithTx: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        recentTransactions: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            txType: "expense",
            amount: 50,
            currency: "GTQ",
            amountInBase: 50,
            txDate: "2026-12-22",
            categorySlug: "comida",
            merchant: "Café",
            description: "",
            accountId: null,
            accountLabel: null,
            createdAt: "2026-12-22T12:00:00.000Z",
          },
        ],
      },
    };

    const draft = buildBosqueActionDraft(deleteOp, catalogsWithTx, "2026-12-22");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(deleteOp, draft)).toBe(false);
  });

  it("routes SaaS pending subscription bills like Vercel ($30 USD) cleanly to finance scope and READY recurring draft", () => {
    const vercelScope = resolveContextScope({
      message: "Tengo una deuda pendiente de 30 dólares en Vercel",
    });
    expect(vercelScope.finance).toBe(true);

    const recurringOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_RECURRING",
        confidence: "HIGH",
        human_summary: "Suscripción Vercel $30 USD",
        date: "2026-12-24",
        warnings: [],
        trade_create_data: null,
        trade_health_data: null,
        trade_reminder_data: null,
        trade_update_data: null,
        routine_data: null,
        exercise_data: null,
        work_session_data: null,
        journal_data: null,
        panic_log_data: null,
        book_note_data: null,
        calendar_event_data: null,
        word_capture_data: null,
        truth_log_data: null,
        partner_action_data: null,
        push_prefs_data: null,
        memory_save_data: null,
        finance_tx_data: null,
        finance_account_data: null,
        finance_recurring_data: {
          sub_action: "CREATE",
          recurring_ref: null,
          kind: "subscription",
          name: "Vercel",
          amount: 30,
          currency: "USD",
          category_slug: null,
          account_ref: null,
          frequency: "monthly",
          billing_day: null,
          next_due_date: null,
          total_installments: null,
          paid_installments: null,
          auto_log: null,
          notes: "Deuda pendiente de suscripción",
        },
        finance_investment_data: null,
      },
      "2026-12-24"
    );

    expect(recurringOp.finance_recurring_data?.category_slug).toBe("suscripciones");
    const draft = buildBosqueActionDraft(recurringOp, BASE_CATALOGS, "2026-12-24");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.title).toContain("Vercel");
    expect(draft.title).toContain("$30");
  });
});
