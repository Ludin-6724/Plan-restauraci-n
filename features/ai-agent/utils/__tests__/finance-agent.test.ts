import { describe, expect, it } from "vitest";
import { resolveContextScope } from "../context-scope";
import {
  NO_ACCOUNT_CHIP_LABEL,
  buildBosqueActionDraft,
  isAutoExecutableOperation,
  resolveFinanceAccountReference,
} from "../map-to-domain";
import {
  buildAgentResponseSchema,
  buildScopedAgentRules,
  normalizeBosqueOperation,
} from "../prompt-and-schema";
import {
  bosqueOperationSchema,
  type AgentContextCatalogs,
  type BosqueOperation,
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
    debts: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        creditor: "Carlos",
        title: "Préstamo reparación carro",
        category: "person",
        currency: "GTQ",
        originalAmount: 2500,
        remainingBalance: 2500,
        dueDate: "2027-01-15",
        status: "active",
      },
    ],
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
        skip_account_balance: false,
      },
      finance_account_data: null,
      finance_recurring_data: null,
      finance_investment_data: null,
      finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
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
          skip_account_balance: false,
        },
        finance_account_data: null,
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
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
          skip_account_balance: false,
        },
        finance_account_data: null,
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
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
          amount_mode: "fixed",
          name: "Vercel",
          amount: 30,
          currency: "USD",
          category_slug: null,
          account_ref: null,
          skip_account_balance: false,
          frequency: "monthly",
          billing_day: null,
          next_due_date: null,
          total_installments: null,
          paid_installments: null,
          auto_log: null,
          notes: "Deuda pendiente de suscripción",
        },
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    expect(recurringOp.finance_recurring_data?.category_slug).toBe("suscripciones");
    const draft = buildBosqueActionDraft(recurringOp, BASE_CATALOGS, "2026-12-24");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.title).toContain("Vercel");
    expect(draft.title).toContain("$30");
  });

  it("routes capital actual & general debts to finance scope and creates/pays FINANCE_DEBT cleanly", () => {
    const capScope = resolveContextScope({
      message: "Mi capital actual es Q15,000 en mi cuenta BI",
    });
    expect(capScope.finance).toBe(true);

    const debtScope = resolveContextScope({
      message: "Le debo Q2,500 a Carlos y le aboné Q500 desde mi cuenta BI",
    });
    expect(debtScope.finance).toBe(true);

    const createDebtOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_DEBT",
        confidence: "HIGH",
        human_summary: "Deuda con María Q800",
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
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: {
          sub_action: "CREATE",
          debt_ref: null,
          creditor: "María",
          title: "Préstamo personal",
          category: "person",
          amount: 800,
          currency: "GTQ",
          due_date: "2027-01-20",
          from_account_ref: null,
          notes: null,
        },
        finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const createDraft = buildBosqueActionDraft(createDebtOp, BASE_CATALOGS, "2026-12-24");
    expect(createDraft.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(createDebtOp, createDraft)).toBe(true);
    expect(createDraft.title).toContain("María");

    const payDebtOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_DEBT",
        confidence: "HIGH",
        human_summary: "Abono Q500 a Carlos desde cuenta BI",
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
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: {
          sub_action: "PAY",
          debt_ref: "Carlos",
          creditor: null,
          title: null,
          category: "person",
          amount: 500,
          currency: "GTQ",
          due_date: null,
          from_account_ref: "BI",
          notes: null,
        },
        finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const payDraft = buildBosqueActionDraft(payDebtOp, BASE_CATALOGS, "2026-12-24");
    expect(payDraft.isReadyToConfirm).toBe(true);
    expect(payDraft.resolvedFinanceDebt?.id).toBe(
      "44444444-4444-4444-8444-444444444444"
    );
    expect(payDraft.resolvedFinanceAccount?.name).toBe("Cuenta BI");
    expect(isAutoExecutableOperation(payDebtOp, payDraft)).toBe(true);
  });

  it("asks where money went/came from instead of silently auto-assigning an account when omitted", () => {
    const incomeOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_TX",
        confidence: "HIGH",
        human_summary: "Ingreso Q3,500 por proyecto de software",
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
        finance_tx_data: {
          sub_action: "CREATE",
          tx_ref: null,
          tx_type: "income",
          amount: 3500,
          currency: "GTQ",
          category_slug: "trabajo_proyecto",
          merchant: "Proyecto cliente",
          description: null,
          account_ref: null,
          counterparty_account_ref: null,
          investment_ref: null,
          skip_account_balance: false,
        },
        finance_account_data: null,
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const draft = buildBosqueActionDraft(incomeOp, BASE_CATALOGS, "2026-12-24");
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("account_ref");
    expect(draft.ambiguousCandidates).toContain("Cuenta BI");
    expect(draft.ambiguousCandidates).toContain(NO_ACCOUNT_CHIP_LABEL);
    expect(isAutoExecutableOperation(incomeOp, draft)).toBe(false);

    // Explicit pass-through (skip_account_balance=true) IS ready without touching accounts
    const passThroughOp = {
      ...incomeOp,
      finance_tx_data: { ...incomeOp.finance_tx_data!, skip_account_balance: true },
    };
    const passDraft = buildBosqueActionDraft(passThroughOp, BASE_CATALOGS, "2026-12-24");
    expect(passDraft.isReadyToConfirm).toBe(true);
    expect(passDraft.resolvedFinanceAccount).toBeNull();
  });

  it("detects missing bank accounts, disambiguates Banrural savings vs credit card, and requires authorization for Arqueo de caja", () => {
    const catalogsMixed: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        accounts: [
          {
            id: "10101010-1010-4010-8010-101010101010",
            name: "Efectivo",
            accountType: "cash",
            institution: "",
            last4: "",
            currency: "GTQ",
            currentBalance: 200,
            creditLimit: null,
            statementBalance: null,
            cutOffDay: null,
            paymentDueDay: null,
            nextDueDate: null,
            daysUntilDue: null,
            isPaidThisCycle: false,
            isDefault: false,
          },
          {
            id: "20202020-2020-4020-8020-202020202020",
            name: "Cuenta de Ahorros Banrural",
            accountType: "savings",
            institution: "Banrural",
            last4: "",
            currency: "GTQ",
            currentBalance: 77.15,
            creditLimit: null,
            statementBalance: null,
            cutOffDay: null,
            paymentDueDay: null,
            nextDueDate: null,
            daysUntilDue: null,
            isPaidThisCycle: false,
            isDefault: false,
          },
          {
            id: "30303030-3030-4030-8030-303030303030",
            name: "Banco Industrial Visa",
            accountType: "credit_card",
            institution: "Banco Industrial",
            last4: "3383",
            currency: "GTQ",
            currentBalance: 1768.16,
            creditLimit: null,
            statementBalance: 1270.94,
            cutOffDay: 25,
            paymentDueDay: 19,
            nextDueDate: "2027-01-19",
            daysUntilDue: 26,
            isPaidThisCycle: false,
            isDefault: false,
          },
          {
            id: "40404040-4040-4040-8040-404040404040",
            name: "Banrural Sueña Visa",
            accountType: "credit_card",
            institution: "Banrural",
            last4: "",
            currency: "GTQ",
            currentBalance: 4703.38,
            secondaryCurrency: "USD",
            secondaryBalance: 244.79,
            creditLimit: 6400,
            statementBalance: 4703.38,
            minimumPayment: 645,
            cutOffDay: 5,
            paymentDueDay: 31,
            nextDueDate: "2026-12-31",
            daysUntilDue: 7,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
      },
    };

    // 1) "Cuenta BI" bank account does NOT exist (only BI credit card exists) -> must warn & stop
    const missingBankPayOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Pagar mínimo Banrural Sueña desde cuenta BI",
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
        finance_account_data: {
          sub_action: "MARK_CARD_PAID",
          account_ref: "Banrural Sueña",
          name: null,
          account_type: "credit_card",
          institution: null,
          last4: null,
          currency: "GTQ",
          current_balance: null,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: "minimum",
          paid_amount: 645,
          secondary_paid_amount: null,
          from_account_ref: "cuenta BI",
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const missingBankDraft = buildBosqueActionDraft(
      missingBankPayOp,
      catalogsMixed,
      "2026-12-24"
    );
    expect(missingBankDraft.isReadyToConfirm).toBe(false);
    expect(missingBankDraft.missingFields).toContain("from_account_ref");
    expect(missingBankDraft.resolvedFinanceAccount?.name).toBe("Banrural Sueña Visa");
    expect(missingBankDraft.resolvedFinanceCounterpartyAccount).toBeNull();
    expect(missingBankDraft.warnings[0]).toContain("no existe");

    // 2) Paying from "Banrural" disambiguates to savings account, NOT credit card
    const validBanruralPayOp = {
      ...missingBankPayOp,
      finance_account_data: {
        ...missingBankPayOp.finance_account_data!,
        from_account_ref: "ahorros Banrural",
      },
    };
    const validBanruralDraft = buildBosqueActionDraft(
      validBanruralPayOp,
      catalogsMixed,
      "2026-12-24"
    );
    expect(validBanruralDraft.isReadyToConfirm).toBe(true);
    expect(validBanruralDraft.resolvedFinanceAccount?.name).toBe("Banrural Sueña Visa");
    expect(validBanruralDraft.resolvedFinanceCounterpartyAccount?.name).toBe(
      "Cuenta de Ahorros Banrural"
    );

    // 3) Arqueo de caja (RECONCILE_BALANCE) computes exact shortfall delta and NEVER auto-executes
    const arqueoOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Arqueo de caja en Efectivo a Q140",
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
        finance_account_data: {
          sub_action: "RECONCILE_BALANCE",
          account_ref: "Efectivo",
          name: null,
          account_type: "cash",
          institution: null,
          last4: null,
          currency: "GTQ",
          current_balance: 140,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: "Gastos menores sin anotar",
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const arqueoDraft = buildBosqueActionDraft(arqueoOp, catalogsMixed, "2026-12-24");
    expect(arqueoDraft.isReadyToConfirm).toBe(true);
    expect(arqueoDraft.badgeLabel).toBe("Ajuste de saldo");
    expect(
      arqueoDraft.detailRows.some(
        (r) => r.label === "Diferencia de saldo" && r.value.includes("faltante")
      )
    ).toBe(true);
    expect(isAutoExecutableOperation(arqueoOp, arqueoDraft)).toBe(false);
  });

  it("preserves negative available_credit on FINANCE_ACCOUNT and matches existing Banrural card without last4", () => {
    const catalogsWithBanrural: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        accounts: [
          ...BASE_CATALOGS.finance!.accounts,
          {
            id: "55555555-5555-4555-8555-555555555555",
            name: "Banrural Sueña Visa",
            accountType: "credit_card",
            institution: "Banrural",
            last4: "",
            currency: "GTQ",
            currentBalance: 4703.38,
            secondaryCurrency: "USD",
            secondaryBalance: 244.79,
            creditLimit: 6400,
            statementBalance: 4703.38,
            cutOffDay: 5,
            paymentDueDay: 31,
            nextDueDate: "2026-12-31",
            daysUntilDue: 7,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
      },
    };

    const op = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Actualizar Banrural Sueña Visa sobregirada",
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
        finance_account_data: {
          sub_action: "CREATE",
          account_ref: null,
          name: "Banrural Sueña Visa",
          account_type: "credit_card",
          institution: "Banrural",
          last4: null,
          currency: "GTQ",
          current_balance: 4703.38,
          credit_limit: 6400,
          available_credit: -261.7,
          statement_balance: 4703.38,
          minimum_payment: 645,
          secondary_currency: "USD",
          secondary_balance: 244.79,
          secondary_available_credit: -32.71,
          secondary_statement_balance: 244.79,
          secondary_minimum_payment: 25,
          cut_off_day: 5,
          payment_due_day: 31,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    expect(op.finance_account_data?.available_credit).toBe(-261.7);
    expect(op.finance_account_data?.secondary_available_credit).toBe(-32.71);

    const draft = buildBosqueActionDraft(op, catalogsWithBanrural, "2026-12-24");
    expect(draft.badgeLabel).toBe("Actualizar Tarjeta");
    expect(draft.resolvedFinanceAccount?.id).toBe(
      "55555555-5555-4555-8555-555555555555"
    );
    expect(
      draft.detailRows.some((r) => r.label === "Disponible (sobregirada)")
    ).toBe(true);
  });

  it("opens a savings bank account cleanly without credit-card cut-off/payment fields or initial balance", () => {
    const op = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Apertura cuenta Ahorros Banrural",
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
        finance_account_data: {
          sub_action: "CREATE",
          account_ref: null,
          name: "Ahorros Banrural",
          account_type: null,
          institution: "Banrural",
          last4: null,
          currency: "GTQ",
          current_balance: null,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24",
      { rawMessage: "apertura una cuenta llamada ahorros del banrural" }
    );

    expect(op.finance_account_data?.account_type).toBe("savings");
    const draft = buildBosqueActionDraft(op, BASE_CATALOGS, "2026-12-24");
    expect(draft.isReadyToConfirm).toBe(true);
    expect(draft.badgeLabel).toBe("Nueva Cuenta");
    expect(draft.subtitle).toBe("Cuenta de ahorro");
    expect(draft.manualHref).toBe("/finanzas");
    expect(draft.detailRows.some((r) => r.label === "Saldo inicial")).toBe(true);
    expect(draft.detailRows.some((r) => r.label === "Fecha de corte")).toBe(false);
    expect(isAutoExecutableOperation(op, draft)).toBe(true);
  });

  it("handles USD investment deposits with GTQ preview, asks funding account, and supports RECORD_YIELD and RECORD_LOSS", () => {
    // 1) Deposit $1,000 USD without naming funding account -> defaults to Portafolio de Inversiones, shows Q7,750, asks source account
    const createInvOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_INVESTMENT",
        confidence: "HIGH",
        human_summary: "Invertir $1,000 USD",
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
        finance_recurring_data: null,
        finance_investment_data: {
          sub_action: "CREATE",
          investment_ref: null,
          name: null,
          ticker: null,
          asset_type: "other",
          platform: null,
          currency: "USD",
          amount: 1000,
          quantity: null,
          unit_price: null,
          account_ref: null,
          skip_account_balance: false,
          is_dividend: false,
          notes: null,
        },
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const createDraft = buildBosqueActionDraft(createInvOp, BASE_CATALOGS, "2026-12-24");
    expect(createDraft.title).toContain("Portafolio de Inversiones");
    expect(createDraft.missingFields).toContain("account_ref");
    expect(createDraft.ambiguousCandidates).toContain(NO_ACCOUNT_CHIP_LABEL);
    expect(
      createDraft.detailRows.some(
        (r) => r.label === "Capital inicial" && r.value.includes("Q7,750.00")
      )
    ).toBe(true);

    // 2) Weekly loss -$150 USD auto-matches single investment and shows USD + GTQ
    const catalogsWithInv: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        investments: [
          {
            id: "77777777-7777-4777-8777-777777777777",
            name: "Portafolio de Inversiones",
            ticker: "",
            assetType: "other",
            platform: "IBKR",
            currency: "USD",
            investedCapital: 1000,
            currentValue: 1400,
            realizedGains: 0,
            dividendsReceived: 0,
            roiPct: 40,
          },
        ],
      },
    };

    const lossOp = normalizeBosqueOperation(
      {
        ...createInvOp,
        human_summary: "Pérdida semanal de $150 USD en inversiones",
        finance_investment_data: {
          ...createInvOp.finance_investment_data!,
          sub_action: "RECORD_LOSS",
          amount: 150,
          currency: "USD",
        },
      },
      "2026-12-24"
    );

    const lossDraft = buildBosqueActionDraft(lossOp, catalogsWithInv, "2026-12-24");
    expect(lossDraft.isReadyToConfirm).toBe(true);
    expect(lossDraft.resolvedFinanceInvestment?.id).toBe(
      "77777777-7777-4777-8777-777777777777"
    );
    expect(lossDraft.badgeLabel).toBe("Pérdida de inversión");
    expect(lossDraft.subtitle).toContain("Q1,162.50");
    expect(isAutoExecutableOperation(lossOp, lossDraft)).toBe(true);

    // 3) Recording a loss when 0 investments exist -> warns clearly
    const emptyLossDraft = buildBosqueActionDraft(lossOp, BASE_CATALOGS, "2026-12-24");
    expect(emptyLossDraft.isReadyToConfirm).toBe(false);
    expect(emptyLossDraft.warnings.length).toBeGreaterThan(0);
  });

  it("populates 1-click existing account chips and requires balance on SET_BALANCE drafts missing fields", () => {
    const emptySetBalanceOp = normalizeBosqueOperation(
      {
        state: "MISSING_DATA",
        missing_fields: ["account_ref"],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "MEDIUM",
        human_summary: "Actualizar saldo de cuenta",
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
        finance_account_data: {
          sub_action: "SET_BALANCE",
          account_ref: null,
          name: null,
          account_type: "savings",
          institution: null,
          last4: null,
          currency: "GTQ",
          current_balance: null,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-24"
    );

    const draft = buildBosqueActionDraft(emptySetBalanceOp, BASE_CATALOGS, "2026-12-24");
    expect(draft.isReadyToConfirm).toBe(false);
    expect(draft.missingFields).toContain("account_ref");
    expect(draft.missingFields).toContain("current_balance");
    expect(draft.ambiguousCandidates[0]).toBe("Cuenta BI");
    expect(draft.ambiguousCandidates).toContain("BAC Visa ••••4532");
    expect(draft.manualHref).toBe("/finanzas");
    expect(draft.followUpQuestion).toContain("cuenta bancaria");

    // End-to-end: recovered additive deposit auto-executes cleanly against existing savings account
    const catalogsWithBanruralSavings: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        accounts: [
          ...BASE_CATALOGS.finance!.accounts,
          {
            id: "a90e9be9-35fb-4585-8521-70739ac32f7e",
            name: "Ahorros Banrural",
            accountType: "savings",
            institution: "",
            last4: "",
            currency: "GTQ",
            currentBalance: 0,
            creditLimit: null,
            statementBalance: null,
            cutOffDay: null,
            paymentDueDay: null,
            nextDueDate: null,
            daysUntilDue: null,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
      },
    };
    const recoveredDeposit = normalizeBosqueOperation(emptySetBalanceOp, "2026-12-24", {
      rawMessage: "agrega 77.15 a mi cuenta de ahorro banrural",
      knownFinanceAccounts: catalogsWithBanruralSavings.finance!.accounts,
    });
    const depositDraft = buildBosqueActionDraft(
      recoveredDeposit,
      catalogsWithBanruralSavings,
      "2026-12-24"
    );
    expect(recoveredDeposit.operation_type).toBe("FINANCE_TX");
    expect(depositDraft.isReadyToConfirm).toBe(true);
    expect(depositDraft.resolvedFinanceAccount?.name).toBe("Ahorros Banrural");
    expect(isAutoExecutableOperation(recoveredDeposit, depositDraft)).toBe(true);
  });

  it("supports fixed and variable recurring expenses (reminder-only creation + variable monthly MARK_PAID)", () => {
    // 1) Scope detects household utility & recurring phrases
    for (const phrase of [
      "Registra un nuevo gasto recurrente de energía eléctrica variable el día 15",
      "Agrega mi plan de teléfono celular cada 10",
      "Registra alquiler de Q3500 el día 1",
    ]) {
      const scope = resolveContextScope({ message: phrase });
      expect(scope.finance).toBe(true);
    }

    // 2) Variable recurring expense WITHOUT amount is READY immediately and disables auto_log
    const variableCreate = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_RECURRING",
        confidence: "HIGH",
        human_summary: "Recordatorio mensual variable de energía eléctrica (día 15)",
        date: "2026-12-25",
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
          amount_mode: "variable",
          name: "Energía eléctrica",
          amount: null,
          currency: "GTQ",
          category_slug: null,
          account_ref: null,
          skip_account_balance: false,
          frequency: "monthly",
          billing_day: 15,
          next_due_date: null,
          total_installments: null,
          paid_installments: null,
          auto_log: true,
          notes: null,
        },
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-25",
      { rawMessage: "Registra energía eléctrica como gasto recurrente variable el 15" }
    );

    expect(variableCreate.finance_recurring_data?.kind).toBe("bill");
    expect(variableCreate.finance_recurring_data?.amount_mode).toBe("variable");
    expect(variableCreate.finance_recurring_data?.auto_log).toBe(false);
    expect(variableCreate.finance_recurring_data?.category_slug).toBe("vivienda");

    const variableDraft = buildBosqueActionDraft(variableCreate, BASE_CATALOGS, "2026-12-25");
    expect(variableDraft.isReadyToConfirm).toBe(true);
    expect(variableDraft.missingFields).toEqual([]);
    expect(isAutoExecutableOperation(variableCreate, variableDraft)).toBe(true);

    // 3) Fixed recurring expense WITHOUT amount still requires amount
    const fixedMissingAmount = normalizeBosqueOperation(
      {
        ...variableCreate,
        human_summary: "Alquiler mensual",
        finance_recurring_data: {
          ...variableCreate.finance_recurring_data!,
          amount_mode: "fixed",
          name: "Alquiler",
          amount: null,
          billing_day: 1,
        },
      },
      "2026-12-25"
    );
    const fixedDraft = buildBosqueActionDraft(fixedMissingAmount, BASE_CATALOGS, "2026-12-25");
    expect(fixedDraft.isReadyToConfirm).toBe(false);
    expect(fixedDraft.missingFields).toContain("amount");

    // 4) MARK_PAID on a variable recurring item requires actual amount and account when unlinked
    const catalogsWithVariableBill: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        recurring: [
          {
            id: "55555555-5555-4555-8555-555555555555",
            kind: "bill",
            amountMode: "variable",
            name: "Energía eléctrica",
            amount: null,
            lastPaidAmount: 420,
            currency: "GTQ",
            frequency: "monthly",
            nextDueDate: "2027-01-15",
            daysUntilDue: 21,
            status: "active",
            accountId: null,
            accountLabel: null,
            totalInstallments: null,
            paidInstallments: 1,
          },
        ],
      },
    };

    const payWithoutAmount = normalizeBosqueOperation(
      {
        ...variableCreate,
        human_summary: "Marcar pagada energía eléctrica",
        finance_recurring_data: {
          ...variableCreate.finance_recurring_data!,
          sub_action: "MARK_PAID",
          recurring_ref: "energía eléctrica",
          amount: null,
          account_ref: null,
        },
      },
      "2026-12-25"
    );
    const missingPayDraft = buildBosqueActionDraft(
      payWithoutAmount,
      catalogsWithVariableBill,
      "2026-12-25"
    );
    expect(missingPayDraft.isReadyToConfirm).toBe(false);
    expect(missingPayDraft.missingFields).toContain("amount");
    expect(missingPayDraft.missingFields).toContain("account_ref");

    // 5) MARK_PAID with actual amount + account is READY and auto-executable
    const payComplete = normalizeBosqueOperation(
      {
        ...payWithoutAmount,
        human_summary: "Pago energía eléctrica Q485 desde Cuenta BI",
        finance_recurring_data: {
          ...payWithoutAmount.finance_recurring_data!,
          amount: 485,
          account_ref: "Cuenta BI",
        },
      },
      "2026-12-25"
    );
    const readyPayDraft = buildBosqueActionDraft(
      payComplete,
      catalogsWithVariableBill,
      "2026-12-25"
    );
    expect(readyPayDraft.isReadyToConfirm).toBe(true);
    expect(readyPayDraft.resolvedFinanceRecurring?.id).toBe(
      "55555555-5555-4555-8555-555555555555"
    );
    expect(readyPayDraft.resolvedFinanceAccount?.name).toBe("Cuenta BI");
    expect(isAutoExecutableOperation(payComplete, readyPayDraft)).toBe(true);
  });

  it("recovers billing_day from 'cada 7 del mes', avoids double-counting arrears, and converts unpaid 'debo de pagar' FINANCE_TX into FINANCE_DEBT", () => {
    const userPrompt =
      "Agrega el gasto recurrente de Vercel, con un precio de 30 dólares mensuales, y se cobra cada 7 del mes. Solo que en este caso voy atrasado con el mes actual, o sea que, antes del 7 debo de pagar 60 dólares.";

    // 1) Recurring op with omitted billing_day recovers day=7 and keeps next_due_date on the real next occurrence (Jan 7)
    const vercelRec = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_RECURRING",
        confidence: "HIGH",
        human_summary: "Gasto recurrente Vercel $30/mes",
        date: "2026-12-25",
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
          amount_mode: "fixed",
          name: "Vercel",
          amount: 30,
          currency: "USD",
          category_slug: null,
          account_ref: null,
          skip_account_balance: false,
          frequency: "monthly",
          billing_day: null,
          next_due_date: null,
          total_installments: null,
          paid_installments: null,
          auto_log: null,
          notes: null,
        },
        finance_investment_data: null,
        finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-25",
      { rawMessage: userPrompt }
    );
    expect(vercelRec.finance_recurring_data?.billing_day).toBe(7);
    expect(vercelRec.finance_recurring_data?.next_due_date).toBe("2027-01-07");

    // 2) Normal recurring without arrears gets next_due_date = 2027-01-07
    const normalVercelRec = normalizeBosqueOperation(
      {
        ...vercelRec,
        finance_recurring_data: {
          ...vercelRec.finance_recurring_data!,
          billing_day: null,
          next_due_date: null,
        },
      },
      "2026-12-25",
      { rawMessage: "Agrega el gasto recurrente de Vercel de 30 dólares cada 7 del mes" }
    );
    expect(normalVercelRec.finance_recurring_data?.billing_day).toBe(7);
    expect(normalVercelRec.finance_recurring_data?.next_due_date).toBe("2027-01-07");

    // 3) Misclassified FINANCE_TX ($60) for unpaid "antes del 7 debo de pagar 60 dólares" is converted to FINANCE_DEBT (service_bill)
    const misclassifiedTx = normalizeBosqueOperation(
      {
        ...vercelRec,
        operation_type: "FINANCE_TX",
        human_summary: "Gasto $60 Vercel",
        missing_fields: ["account_ref"],
        finance_recurring_data: null,
        finance_tx_data: {
          sub_action: "CREATE",
          tx_ref: null,
          tx_type: "expense",
          amount: 60,
          currency: "USD",
          category_slug: "suscripciones",
          merchant: "Vercel",
          description: null,
          account_ref: null,
          counterparty_account_ref: null,
          investment_ref: null,
          skip_account_balance: false,
        },
      },
      "2026-12-25",
      { rawMessage: userPrompt }
    );
    expect(misclassifiedTx.operation_type).toBe("FINANCE_DEBT");
    expect(misclassifiedTx.finance_tx_data).toBeNull();
    expect(misclassifiedTx.finance_debt_data?.category).toBe("service_bill");
    expect(misclassifiedTx.finance_debt_data?.creditor).toBe("Vercel");
    expect(misclassifiedTx.finance_debt_data?.amount).toBe(60);
    expect(misclassifiedTx.finance_debt_data?.currency).toBe("USD");
    expect(misclassifiedTx.finance_debt_data?.due_date).toBe("2027-01-07");
    const debtDraft = buildBosqueActionDraft(misclassifiedTx, BASE_CATALOGS, "2026-12-25");
    expect(debtDraft.isReadyToConfirm).toBe(true);

    // 4) Past-tense paid expense MUST remain FINANCE_TX (not converted to debt)
    const paidTx = normalizeBosqueOperation(
      {
        ...vercelRec,
        operation_type: "FINANCE_TX",
        human_summary: "Pago Vercel $60",
        finance_recurring_data: null,
        finance_tx_data: {
          sub_action: "CREATE",
          tx_ref: null,
          tx_type: "expense",
          amount: 60,
          currency: "USD",
          category_slug: "suscripciones",
          merchant: "Vercel",
          description: null,
          account_ref: "Cuenta BI",
          counterparty_account_ref: null,
          investment_ref: null,
          skip_account_balance: false,
        },
      },
      "2026-12-25",
      { rawMessage: "Ya pagué 60 dólares de Vercel desde mi cuenta BI" }
    );
    expect(paidTx.operation_type).toBe("FINANCE_TX");
    expect(paidTx.finance_debt_data).toBeNull();
  });

  it("handles atomic investment withdrawals and full productive asset (machine) lifecycle via Colibrí", () => {
    // 1) Scope detects machine & productive asset phrases
    for (const phrase of [
      "Invertí Q5,000 en una máquina de café y lo tomé de efectivo",
      "Hoy la máquina me generó Q350 en efectivo",
      "Hoy la máquina me gastó Q100 en repuestos de efectivo",
      "Retiré 200 dólares de las inversiones a mi cuenta BI",
    ]) {
      expect(resolveContextScope({ message: phrase }).finance).toBe(true);
    }

    const catalogsWithCashAndMachine: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        accounts: [
          ...BASE_CATALOGS.finance!.accounts,
          {
            id: "33333333-3333-4333-8333-333333333333",
            name: "Efectivo",
            accountType: "cash",
            institution: "",
            last4: "",
            currency: "GTQ",
            currentBalance: 10000,
            creditLimit: null,
            statementBalance: null,
            cutOffDay: null,
            paymentDueDay: null,
            nextDueDate: null,
            daysUntilDue: null,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
        investments: [
          {
            id: "66666666-6666-4666-8666-666666666666",
            name: "Máquina de café",
            ticker: "",
            assetType: "equipment",
            platform: "",
            currency: "GTQ",
            investedCapital: 5000,
            currentValue: 5000,
            realizedGains: 0,
            dividendsReceived: 0,
            operatingExpenses: 0,
            operatingCashflowNet: 0,
            paybackPct: 0,
            roiPct: 0,
          },
          {
            id: "77777777-7777-4777-8777-777777777777",
            name: "Portafolio IBKR",
            ticker: "",
            assetType: "stock",
            platform: "IBKR",
            currency: "USD",
            investedCapital: 1000,
            currentValue: 1400,
            realizedGains: 0,
            dividendsReceived: 0,
            operatingExpenses: 0,
            operatingCashflowNet: 0,
            paybackPct: 0,
            roiPct: 40,
          },
        ],
      },
    };

    const emptyBaseOp: BosqueOperation = {
      state: "READY",
      missing_fields: [],
      follow_up_question: null,
      operation_type: "FINANCE_INVESTMENT",
      confidence: "HIGH",
      human_summary: "Inversión máquina",
      date: "2026-12-25",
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
      finance_recurring_data: null,
      finance_investment_data: null,
      finance_debt_data: null,
      finance_receivable_data: null,
      responsibility_data: null,
    };

    // 2) Creating a machine defaults to asset_type='equipment' and currency='GTQ'
    const createMachine = normalizeBosqueOperation(
      {
        ...emptyBaseOp,
        finance_investment_data: {
          sub_action: "CREATE",
          investment_ref: null,
          name: "Máquina de café",
          ticker: null,
          asset_type: null,
          platform: null,
          currency: null,
          amount: 5000,
          quantity: null,
          unit_price: null,
          account_ref: "Efectivo",
          skip_account_balance: false,
          is_dividend: false,
          notes: null,
        },
      },
      "2026-12-25",
      { rawMessage: "Invertí Q5,000 en una máquina de café y lo tomé de efectivo" }
    );
    expect(createMachine.finance_investment_data?.asset_type).toBe("equipment");
    expect(createMachine.finance_investment_data?.currency).toBe("GTQ");
    const createDraft = buildBosqueActionDraft(createMachine, catalogsWithCashAndMachine, "2026-12-25");
    expect(createDraft.isReadyToConfirm).toBe(true);
    expect(createDraft.resolvedFinanceAccount?.name).toBe("Efectivo");

    // 3) Recording machine income ("la máquina" matches "Máquina de café") -> prompts account when missing, READY when "Efectivo" given
    const machineYieldNoAccount = normalizeBosqueOperation(
      {
        ...emptyBaseOp,
        finance_investment_data: {
          sub_action: "RECORD_YIELD",
          investment_ref: "la máquina",
          name: null,
          ticker: null,
          asset_type: null,
          platform: null,
          currency: "GTQ",
          amount: 350,
          quantity: null,
          unit_price: null,
          account_ref: null,
          skip_account_balance: false,
          is_dividend: false,
          notes: null,
        },
      },
      "2026-12-25",
      { rawMessage: "Hoy la máquina me generó Q350" }
    );
    const yieldMissingAcc = buildBosqueActionDraft(
      machineYieldNoAccount,
      catalogsWithCashAndMachine,
      "2026-12-25"
    );
    expect(yieldMissingAcc.resolvedFinanceInvestment?.name).toBe("Máquina de café");
    expect(yieldMissingAcc.isReadyToConfirm).toBe(false);
    expect(yieldMissingAcc.missingFields).toContain("account_ref");

    const machineYieldCash = {
      ...machineYieldNoAccount,
      finance_investment_data: {
        ...machineYieldNoAccount.finance_investment_data!,
        account_ref: "Efectivo",
      },
    };
    const yieldReady = buildBosqueActionDraft(
      machineYieldCash,
      catalogsWithCashAndMachine,
      "2026-12-25"
    );
    expect(yieldReady.isReadyToConfirm).toBe(true);
    expect(yieldReady.resolvedFinanceAccount?.name).toBe("Efectivo");
    expect(isAutoExecutableOperation(machineYieldCash, yieldReady)).toBe(true);

    // 4) Recording machine operating expense (allows cash OR credit card)
    const machineExpense = normalizeBosqueOperation(
      {
        ...emptyBaseOp,
        finance_investment_data: {
          sub_action: "RECORD_EXPENSE",
          investment_ref: "la máquina",
          name: null,
          ticker: null,
          asset_type: null,
          platform: null,
          currency: "GTQ",
          amount: 100,
          quantity: null,
          unit_price: null,
          account_ref: "4532",
          skip_account_balance: false,
          is_dividend: false,
          notes: "Repuestos",
        },
      },
      "2026-12-25",
      { rawMessage: "Hoy la máquina me gastó Q100 en repuestos con la tarjeta 4532" }
    );
    const expenseDraft = buildBosqueActionDraft(
      machineExpense,
      catalogsWithCashAndMachine,
      "2026-12-25"
    );
    expect(expenseDraft.isReadyToConfirm).toBe(true);
    expect(expenseDraft.resolvedFinanceInvestment?.name).toBe("Máquina de café");
    expect(expenseDraft.resolvedFinanceAccount?.name).toBe("BAC Visa");
    expect(isAutoExecutableOperation(machineExpense, expenseDraft)).toBe(true);

    // 5) Withdrawing from IBKR to Cuenta BI resolves both sides atomically
    const withdrawOp = normalizeBosqueOperation(
      {
        ...emptyBaseOp,
        finance_investment_data: {
          sub_action: "WITHDRAW",
          investment_ref: "IBKR",
          name: null,
          ticker: null,
          asset_type: null,
          platform: null,
          currency: "USD",
          amount: 200,
          quantity: null,
          unit_price: null,
          account_ref: "Cuenta BI",
          skip_account_balance: false,
          is_dividend: false,
          notes: null,
        },
      },
      "2026-12-25",
      { rawMessage: "Retiré 200 dólares de IBKR a mi cuenta BI" }
    );
    const withdrawDraft = buildBosqueActionDraft(
      withdrawOp,
      catalogsWithCashAndMachine,
      "2026-12-25"
    );
    expect(withdrawDraft.isReadyToConfirm).toBe(true);
    expect(withdrawDraft.resolvedFinanceInvestment?.name).toBe("Portafolio IBKR");
    expect(withdrawDraft.resolvedFinanceAccount?.name).toBe("Cuenta BI");
    expect(isAutoExecutableOperation(withdrawOp, withdrawDraft)).toBe(true);
  });

  it("routes multi-currency upcoming commitments questions to finance scope and injects deterministic guardrails", () => {
    const scope = resolveContextScope({
      message:
        "Sumando los gastos recurrentes y suscripciones, tarjetas, y todo cuánto dinero tengo que tener para inicios del otro mes?",
    });
    expect(scope.finance).toBe(true);
    expect(scope.compactOverview).toBe(false);

    const rules = buildScopedAgentRules(scope);
    expect(rules).toContain("FINANCE_UPCOMING_TOTALS");
    expect(rules).toContain("TARJETAS BIMONETARIAS SON ADITIVAS");
    expect(rules).toContain("CONTADO VS MÍNIMO");

    const schemaBuilt = buildAgentResponseSchema(scope);
    expect(schemaBuilt.mode).toBe("scoped");
  });

  it("guides new credit card creation by requesting debt balance and last 4 digits until supplied", () => {
    const partialCardOp = normalizeBosqueOperation(
      {
        state: "MISSING_DATA",
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Nueva tarjeta Visa BI",
        date: "2026-12-26",
        missing_fields: ["current_balance", "last4"],
        warnings: [],
        follow_up_question: null,
        trade_create_data: null,
        trade_update_data: null,
        trade_health_data: null,
        trade_reminder_data: null,
        routine_data: null,
        exercise_data: null,
        work_session_data: null,
        journal_data: null,
        panic_log_data: null,
        book_note_data: null,
        calendar_event_data: null,
        truth_log_data: null,
        word_capture_data: null,
        partner_action_data: null,
        push_prefs_data: null,
        memory_save_data: null,
        finance_tx_data: null,
        finance_account_data: {
          sub_action: "CREATE",
          account_ref: null,
          account_type: "credit_card",
          name: "Visa BI",
          institution: "Banco Industrial",
          last4: null,
          currency: "GTQ",
          current_balance: null,
          credit_limit: null,
          available_credit: null,
          statement_balance: null,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
        finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-26"
    );

    const partialDraft = buildBosqueActionDraft(partialCardOp, BASE_CATALOGS, "2026-12-26");
    expect(partialDraft.isReadyToConfirm).toBe(false);
    expect(partialDraft.missingFields).toContain("current_balance");
    expect(partialDraft.followUpQuestion).toMatch(/últimos 4 dígitos/i);

    const completeCardOp = normalizeBosqueOperation(
      {
        ...partialCardOp,
        state: "READY",
        missing_fields: [],
        finance_account_data: {
          ...partialCardOp.finance_account_data!,
          last4: "9876",
          current_balance: 3200,
          cut_off_day: 15,
          payment_due_day: 5,
        },
      },
      "2026-12-26"
    );

    const completeDraft = buildBosqueActionDraft(completeCardOp, BASE_CATALOGS, "2026-12-26");
    expect(completeDraft.isReadyToConfirm).toBe(true);
    expect(completeDraft.title).toContain("9876");
    expect(completeDraft.detailRows.some((r) => r.label === "Deuda actual")).toBe(true);
  });

  it("blocks silent USD debt erasure on dual-currency credit cards when UPDATE proposes secondary_balance=0", () => {
    const dualCurrencyCatalogs: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        ...BASE_CATALOGS.finance!,
        accounts: [
          ...BASE_CATALOGS.finance!.accounts,
          {
            id: "acc-bi-3383",
            name: "BI Visa",
            institution: "Banco Industrial",
            accountType: "credit_card",
            currency: "GTQ",
            currentBalance: 2009.61,
            statementBalance: 2009.61,
            minimumPayment: 702.05,
            secondaryCurrency: "USD",
            secondaryBalance: 290.26,
            secondaryStatementBalance: 290.26,
            secondaryMinimumPayment: 73.47,
            creditLimit: null,
            cutOffDay: 25,
            paymentDueDay: 19,
            last4: "3383",
            nextDueDate: "2027-01-19",
            daysUntilDue: 24,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
      },
    };

    const zeroUsdOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Actualizar BI Visa 3383",
        date: "2026-12-26",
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
        finance_account_data: {
          sub_action: "UPDATE",
          account_ref: "3383",
          name: "BI Visa",
          account_type: "credit_card",
          institution: "Banco Industrial",
          last4: "3383",
          currency: "GTQ",
          current_balance: 2009.61,
          credit_limit: null,
          available_credit: -1131.69,
          statement_balance: 2009.61,
          minimum_payment: 702.05,
          secondary_currency: "USD",
          secondary_balance: 0,
          secondary_available_credit: 0,
          secondary_statement_balance: 0,
          secondary_minimum_payment: 0,
          cut_off_day: 25,
          payment_due_day: 19,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: null,
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: null,
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
        finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-26"
    );

    const guardedDraft = buildBosqueActionDraft(zeroUsdOp, dualCurrencyCatalogs, "2026-12-26");
    expect(guardedDraft.detailRows.some((r) => r.label === "Saldo anterior" && r.value.includes("290.26"))).toBe(true);
    expect(guardedDraft.warnings.some((w) => /Protección USD/i.test(w))).toBe(true);
    expect(isAutoExecutableOperation(zeroUsdOp, guardedDraft)).toBe(false);

    // Preserving USD by setting secondary_balance=null clears the USD warning
    const preservedUsdOp = {
      ...zeroUsdOp,
      finance_account_data: {
        ...zeroUsdOp.finance_account_data!,
        secondary_balance: null,
        secondary_statement_balance: null,
        secondary_minimum_payment: null,
      },
    };
    const preservedDraft = buildBosqueActionDraft(preservedUsdOp, dualCurrencyCatalogs, "2026-12-26");
    expect(preservedDraft.warnings).toEqual([]);
  });

  it("auto-fills registered bimonetary minimums, strips snapshot noise, and confirms bank FX (Screenshot 1 & 2 flows)", () => {
    const banruralCatalogs: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      today: "2026-12-29",
      finance: {
        ...BASE_CATALOGS.finance!,
        fxRates: { USD: 7.75 },
        accounts: [
          {
            id: "284cbc3b-360f-448e-b68f-0a1f08f513d1",
            name: "Banrural Sueña Visa",
            accountType: "credit_card",
            institution: "Banrural",
            last4: "",
            currency: "GTQ",
            currentBalance: 4703.38,
            secondaryCurrency: "USD",
            secondaryBalance: 244.79,
            secondaryStatementBalance: 244.79,
            secondaryMinimumPayment: 25,
            creditLimit: 6400,
            statementBalance: 4703.38,
            minimumPayment: 645,
            cutOffDay: 5,
            paymentDueDay: 31,
            nextDueDate: "2026-12-31",
            daysUntilDue: 2,
            isPaidThisCycle: false,
            isMinimumPaidThisCycle: false,
            needsFreshStatementCapture: false,
            monthExpensesPrimary: 150,
            monthExpensesSecondary: 0,
            isDefault: false,
          },
          {
            id: "a90e9be9-35fb-4585-8521-70739ac32f7e",
            name: "Ahorros Banrural",
            accountType: "savings",
            institution: "Banrural",
            last4: "",
            currency: "GTQ",
            currentBalance: 4290.65,
            creditLimit: null,
            statementBalance: null,
            minimumPayment: null,
            cutOffDay: null,
            paymentDueDay: null,
            nextDueDate: null,
            daysUntilDue: null,
            isPaidThisCycle: false,
            isDefault: false,
          },
        ],
      },
    };

    // 1) Screenshot 1: Dictation without explicit amounts or FX rate -> fills Q645 + $25, strips 4703.38 snapshot noise, requires 1-click FX confirmation
    const rawDictationOp = normalizeBosqueOperation(
      {
        state: "READY",
        missing_fields: [],
        follow_up_question: null,
        operation_type: "FINANCE_ACCOUNT",
        confidence: "LOW",
        human_summary: "Pago mínimo tarjeta Banrural desde Ahorros Banrural",
        date: "2026-12-29",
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
        finance_account_data: {
          sub_action: "MARK_CARD_PAID",
          account_ref: "Banrural",
          name: null,
          account_type: "credit_card",
          institution: null,
          last4: null,
          currency: "GTQ",
          current_balance: 4703.38,
          credit_limit: null,
          available_credit: null,
          statement_balance: 4703.38,
          minimum_payment: null,
          secondary_currency: null,
          secondary_balance: null,
          secondary_available_credit: null,
          secondary_statement_balance: null,
          secondary_minimum_payment: null,
          cut_off_day: null,
          payment_due_day: null,
          reminder_days_before: null,
          cut_off_reminder_enabled: null,
          payment_tier: "minimum",
          paid_amount: null,
          secondary_paid_amount: null,
          from_account_ref: "Ahorros Banrural",
          notes: null,
        },
        finance_recurring_data: null,
        finance_investment_data: null,
        finance_debt_data: null,
        finance_receivable_data: null,
      responsibility_data: null,
      },
      "2026-12-29",
      {
        rawMessage:
          "hice el pago mínimo en dólares y en quetzales de la tarjeta de crédito Banrural y el dinero lo tomé de la cuenta ahorro Banrural hace este balance",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );

    expect(rawDictationOp.confidence).toBe("HIGH");
    expect(rawDictationOp.finance_account_data?.current_balance).toBeNull();
    expect(rawDictationOp.finance_account_data?.statement_balance).toBeNull();
    expect(rawDictationOp.finance_account_data?.paid_amount).toBe(645);
    expect(rawDictationOp.finance_account_data?.secondary_paid_amount).toBe(25);

    const draftNoFx = buildBosqueActionDraft(rawDictationOp, banruralCatalogs, "2026-12-29");
    expect(draftNoFx.isReadyToConfirm).toBe(true);
    expect(draftNoFx.detailRows.some((r) => r.label === "Nuevo saldo/deuda")).toBe(false);
    expect(draftNoFx.detailRows.some((r) => r.label === "Mínimo registrado" && r.value.includes("Q645.00 + $25.00"))).toBe(true);
    expect(draftNoFx.detailRows.some((r) => r.label === "Descontar de" && r.value.includes("Ahorros Banrural"))).toBe(true);
    // Requires 1-click confirmation so user can verify/edit bank FX (7.75 vs 7.80)
    expect(isAutoExecutableOperation(rawDictationOp, draftNoFx)).toBe(false);

    // 2) Dictation WITH explicit bank conversion rate 7.8 -> derives Q195 + total Q840 and allows auto-execution
    const explicitFxOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: null,
          secondary_paid_amount: null,
          fx_rate: null,
          secondary_source_amount: null,
        },
      },
      "2026-12-29",
      {
        rawMessage:
          "hice el pago mínimo en dólares y en quetzales de la tarjeta Banrural desde ahorros Banrural a conversión actual de 7.8",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );

    expect(explicitFxOp.finance_account_data?.paid_amount).toBe(645);
    expect(explicitFxOp.finance_account_data?.secondary_paid_amount).toBe(25);
    expect(explicitFxOp.finance_account_data?.fx_rate).toBe(7.8);
    expect(explicitFxOp.finance_account_data?.secondary_source_amount).toBe(195);

    const draftWithFx = buildBosqueActionDraft(explicitFxOp, banruralCatalogs, "2026-12-29");
    expect(draftWithFx.cardPaymentBreakdown?.totalDebitInSource).toBe(840);
    expect(draftWithFx.detailRows.some((r) => r.label === "Descontar de" && r.value.includes("Q3,450.65"))).toBe(true);
    expect(isAutoExecutableOperation(explicitFxOp, draftWithFx)).toBe(true);

    // 3) Screenshot 2 safety guard: if GTQ debit 195 was placed in secondary_paid_amount against $25 registered minimum, auto-corrects to $25 + Q195 at 7.80
    const screenshotGuardOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: 645,
          secondary_paid_amount: 195,
          fx_rate: null,
          secondary_source_amount: null,
        },
      },
      "2026-12-29",
      {
        rawMessage: "pago mínimo Banrural desde ahorros Banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(screenshotGuardOp.finance_account_data?.paid_amount).toBe(645);
    expect(screenshotGuardOp.finance_account_data?.secondary_paid_amount).toBe(25);
    expect(screenshotGuardOp.finance_account_data?.secondary_source_amount).toBe(195);
    expect(screenshotGuardOp.finance_account_data?.fx_rate).toBe(7.8);

    // 4) Single-currency minimum ("solo en quetzales") respects currency scope and leaves USD pocket null
    const gtqOnlyOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: null,
          secondary_paid_amount: null,
          fx_rate: null,
          secondary_source_amount: null,
        },
      },
      "2026-12-29",
      {
        rawMessage: "pagué solo el pago mínimo en quetzales de la tarjeta Banrural desde ahorros Banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(gtqOnlyOp.finance_account_data?.paid_amount).toBe(645);
    expect(gtqOnlyOp.finance_account_data?.secondary_paid_amount).toBeNull();

    // 5) Card with NO registered minimum and no spoken amount -> NOT ready to confirm (flags paid_amount missing)
    const noMinCatalogs: AgentContextCatalogs = {
      ...banruralCatalogs,
      finance: {
        ...banruralCatalogs.finance!,
        accounts: [
          {
            ...banruralCatalogs.finance!.accounts[0]!,
            minimumPayment: null,
            secondaryMinimumPayment: null,
          },
          banruralCatalogs.finance!.accounts[1]!,
        ],
      },
    };
    const emptyAmountOp = {
      ...rawDictationOp,
      finance_account_data: {
        ...rawDictationOp.finance_account_data!,
        paid_amount: null,
        secondary_paid_amount: null,
      },
    };
    const emptyDraft = buildBosqueActionDraft(emptyAmountOp, noMinCatalogs, "2026-12-29");
    expect(emptyDraft.isReadyToConfirm).toBe(false);
    expect(emptyDraft.missingFields).toContain("paid_amount");

    // 6) Exact live multimodal fallback regression: model wrote "(debitado Q195.00 en quetzales)" in human_summary
    //    but left fx_rate & secondary_source_amount null and emitted spurious MISSING_DATA + missing_fields: ["from_account_ref"].
    const liveFallbackOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        state: "MISSING_DATA",
        missing_fields: ["from_account_ref"],
        follow_up_question: "¿De qué cuenta salió el pago?",
        human_summary:
          "Pago mínimo de Tarjeta Banrural Sueña Visa por Q645.00 y $25.00 (debitado Q195.00 en quetzales) desde Ahorros Banrural",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: 645,
          secondary_paid_amount: 25,
          fx_rate: null,
          secondary_source_amount: null,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage:
          "hice el pago minimo de la tarjet banrural, el dinero lo saqué de cuenta de ahorros banrural, y en la foto está la captura de ambos pagos en dolares y quetzales, solo que de una vez me convierte los dolares a quetales.",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(liveFallbackOp.state).toBe("READY");
    expect(liveFallbackOp.missing_fields).toEqual([]);
    expect(liveFallbackOp.follow_up_question).toBeNull();
    expect(liveFallbackOp.finance_account_data?.paid_amount).toBe(645);
    expect(liveFallbackOp.finance_account_data?.secondary_paid_amount).toBe(25);
    expect(liveFallbackOp.finance_account_data?.secondary_source_amount).toBe(195);
    expect(liveFallbackOp.finance_account_data?.fx_rate).toBe(7.8);

    const liveFallbackDraft = buildBosqueActionDraft(
      liveFallbackOp,
      banruralCatalogs,
      "2026-12-29"
    );
    expect(liveFallbackDraft.isReadyToConfirm).toBe(true);
    expect(liveFallbackDraft.cardPaymentBreakdown?.effectiveFxRate).toBe(7.8);
    expect(liveFallbackDraft.cardPaymentBreakdown?.hasExplicitFx).toBe(true);
    expect(liveFallbackDraft.cardPaymentBreakdown?.secondaryDebitInSource).toBe(195);
    expect(liveFallbackDraft.cardPaymentBreakdown?.totalDebitInSource).toBe(840);

    // 7) Recovery from assistantReply combined total ("Total debitado Q840.00") when individual Q195 isn't repeated
    const combinedTotalOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        human_summary: "Pago mínimo Banrural Sueña Visa Q645.00 + $25.00",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: 645,
          secondary_paid_amount: 25,
          fx_rate: null,
          secondary_source_amount: null,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage: "pago mínimo Banrural desde ahorros Banrural",
        assistantReply:
          "Detecté en la captura un total debitado de Q840.00 desde Ahorros Banrural.",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(combinedTotalOp.finance_account_data?.secondary_source_amount).toBe(195);
    expect(combinedTotalOp.finance_account_data?.fx_rate).toBe(7.8);

    // 8) Guardrail: plain configured-rate echo ("≈ Q193.75") without debit wording must NOT fabricate bank-confirmed FX
    const plainEstimateOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        human_summary:
          "Pago mínimo Banrural Sueña Visa por Q645.00 y $25.00 (≈ Q193.75) sobre saldo Q4,703.38",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: 645,
          secondary_paid_amount: 25,
          fx_rate: null,
          secondary_source_amount: null,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage: "hice el pago mínimo de Banrural desde ahorros Banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(plainEstimateOp.finance_account_data?.secondary_source_amount).toBeNull();
    expect(plainEstimateOp.finance_account_data?.fx_rate).toBeNull();

    // 9) Exact live 23:46:43Z regression: typo "quetzles" + model dropped paid_amount=null while writing Q645.00 in human_summary
    const liveDroppedGtqOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        human_summary:
          "Registrar pago mínimo de Banrural Sueña Visa: Q645.00 + $25.00 (Q195.00 debitados a TC 7.80), total Q840.00 desde Ahorros Banrural.",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: null,
          secondary_paid_amount: 25,
          fx_rate: 7.8,
          secondary_source_amount: 195,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage:
          "Hice el pago mínimo de la tarjeta de crédito banrural,  adjunta la imagen están tanto el pago en dolares ocmo en quetzles, haz el total, el dinero lo tomé de cuenta de ahorros banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(liveDroppedGtqOp.finance_account_data?.paid_amount).toBe(645);
    expect(liveDroppedGtqOp.finance_account_data?.secondary_paid_amount).toBe(25);
    expect(liveDroppedGtqOp.finance_account_data?.fx_rate).toBe(7.8);
    expect(liveDroppedGtqOp.finance_account_data?.secondary_source_amount).toBe(195);

    const liveDroppedGtqDraft = buildBosqueActionDraft(
      liveDroppedGtqOp,
      banruralCatalogs,
      "2026-12-29"
    );
    expect(liveDroppedGtqDraft.cardPaymentBreakdown?.totalDebitInSource).toBe(840);
    expect(liveDroppedGtqDraft.cardPaymentDiscrepancy?.auditStatus).toBe("matched");
    expect(liveDroppedGtqDraft.cardPaymentDiscrepancy?.auditTitle).toContain(
      "Coincide con tu mínimo registrado"
    );
    expect(liveDroppedGtqDraft.cardPaymentDiscrepancy?.auditDetail).toContain(
      "No requiere arqueo"
    );
    const liveDebtRow = liveDroppedGtqDraft.detailRows.find(
      (r) => r.label === "Deuda tras el pago"
    );
    expect(liveDebtRow?.value).toContain("Mínimo cubierto");

    // 10) Real bank discrepancy recovered from prose (Q700.00 != registered Q645.00) must NOT silently overwrite with 645 and MUST propose Arqueo
    const discrepancyProseOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        human_summary:
          "Registrar pago mínimo de Banrural Sueña Visa: Q700.00 + $25.00 (Q195.00 debitados a TC 7.80), total Q895.00 desde Ahorros Banrural.",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: null,
          secondary_paid_amount: 25,
          fx_rate: 7.8,
          secondary_source_amount: 195,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage:
          "Hice el pago mínimo en dólares y en quetzles de la tarjeta banrural desde ahorros banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(discrepancyProseOp.finance_account_data?.paid_amount).toBe(700);
    expect(discrepancyProseOp.finance_account_data?.secondary_paid_amount).toBe(25);

    const discrepancyDraft = buildBosqueActionDraft(
      discrepancyProseOp,
      banruralCatalogs,
      "2026-12-29"
    );
    expect(discrepancyDraft.cardPaymentBreakdown?.totalDebitInSource).toBe(895);
    expect(discrepancyDraft.cardPaymentDiscrepancy?.auditStatus).toBe(
      "needs_reconciliation"
    );
    expect(discrepancyDraft.cardPaymentDiscrepancy?.primaryMinDelta).toBe(55);
    expect(discrepancyDraft.cardPaymentDiscrepancy?.postExecutionPrompt).toContain(
      "¿Quieres hacer arqueo"
    );
    expect(isAutoExecutableOperation(discrepancyProseOp, discrepancyDraft)).toBe(false);

    // 11) Explicit USD-only minimum keeps paid_amount=null, marks partial_pocket, and NEVER shows "Mínimo cubierto"
    const usdOnlyOp = normalizeBosqueOperation(
      {
        ...rawDictationOp,
        human_summary:
          "Registrar pago mínimo en dólares de Banrural Sueña Visa: $25.00 (Q195.00 a TC 7.80) desde Ahorros Banrural.",
        finance_account_data: {
          ...rawDictationOp.finance_account_data!,
          paid_amount: null,
          secondary_paid_amount: 25,
          fx_rate: 7.8,
          secondary_source_amount: 195,
          from_account_ref: "Ahorros Banrural",
        },
      },
      "2026-12-29",
      {
        rawMessage:
          "pagué solo el pago mínimo en dólares de la tarjeta Banrural desde ahorros Banrural",
        knownFinanceAccounts: banruralCatalogs.finance!.accounts,
        knownFinanceFxRates: banruralCatalogs.finance!.fxRates,
      }
    );
    expect(usdOnlyOp.finance_account_data?.paid_amount).toBeNull();
    expect(usdOnlyOp.finance_account_data?.secondary_paid_amount).toBe(25);

    const usdOnlyDraft = buildBosqueActionDraft(
      usdOnlyOp,
      banruralCatalogs,
      "2026-12-29"
    );
    expect(usdOnlyDraft.cardPaymentDiscrepancy?.hasPartialMinimumPocket).toBe(true);
    expect(usdOnlyDraft.cardPaymentDiscrepancy?.missingPrimaryMinimum).toBe(true);
    expect(usdOnlyDraft.cardPaymentDiscrepancy?.auditStatus).toBe("partial_pocket");
    const usdOnlyDebtRow = usdOnlyDraft.detailRows.find(
      (r) => r.label === "Deuda tras el pago"
    );
    expect(usdOnlyDebtRow?.value).toContain("Mínimo parcial (falta Q645.00)");
    expect(usdOnlyDebtRow?.value).not.toContain("Mínimo cubierto");
    expect(isAutoExecutableOperation(usdOnlyOp, usdOnlyDraft)).toBe(false);
  });

  it("recovers explicit opening balance on FINANCE_ACCOUNT CREATE even when model drops Q210 to null or 0", () => {
    const emptyFinanceCatalogs: AgentContextCatalogs = {
      ...BASE_CATALOGS,
      finance: {
        baseCurrency: "GTQ",
        fxRates: { USD: 7.75 },
        accounts: [],
        investments: [],
        debts: [],
        receivables: [],
        recurring: [],
        recentTransactions: [],
        summaryLines: [],
      },
    };

    const makeCreateOp = (bal: number | null) =>
      bosqueOperationSchema.parse({
        state: "READY",
        operation_type: "FINANCE_ACCOUNT",
        confidence: "HIGH",
        human_summary: "Crear cuenta Ahorros Banrural",
        date: "2026-12-29",
        missing_fields: [],
        follow_up_question: null,
        finance_account_data: {
          sub_action: "CREATE",
          account_ref: null,
          name: "Ahorros Banrural",
          account_type: "savings",
          institution: null,
          last4: null,
          currency: null,
          current_balance: bal,
        },
      });

    // 1) Exact real user phrase when LLM leaves current_balance: null
    const fromNull = normalizeBosqueOperation(makeCreateOp(null), "2026-12-29", {
      rawMessage: "En mi cuenta bancaria de banrural (ahorro) tengo Q210",
    });
    expect(fromNull.finance_account_data?.current_balance).toBe(210);
    expect(fromNull.finance_account_data?.currency).toBe("GTQ");
    expect(fromNull.finance_account_data?.institution).toBe("Banrural");
    expect(fromNull.finance_account_data?.account_type).toBe("savings");
    const draftNull = buildBosqueActionDraft(fromNull, emptyFinanceCatalogs, "2026-12-29");
    expect(draftNull.isReadyToConfirm).toBe(true);
    expect(isAutoExecutableOperation(fromNull, draftNull)).toBe(true);

    // 2) Exact real user phrase when LLM hallucinates current_balance: 0 despite Q210
    const fromZeroBug = normalizeBosqueOperation(makeCreateOp(0), "2026-12-29", {
      rawMessage: "En mi cuenta bancaria de banrural (ahorro) tengo Q210",
    });
    expect(fromZeroBug.finance_account_data?.current_balance).toBe(210);

    // 3) Explicit zero balance IS honored cleanly
    const explicitZero = normalizeBosqueOperation(makeCreateOp(null), "2026-12-29", {
      rawMessage: "Tengo una cuenta de ahorro en Banrural en cero",
    });
    expect(explicitZero.finance_account_data?.current_balance).toBe(0);
    const zeroDraft = buildBosqueActionDraft(explicitZero, emptyFinanceCatalogs, "2026-12-29");
    expect(zeroDraft.isReadyToConfirm).toBe(true);

    // 4) Ambiguous statement with NO balance and NO explicit zero/open-empty phrase asks instead of silently saving Q0.00
    const missingBalOp = normalizeBosqueOperation(makeCreateOp(null), "2026-12-29", {
      rawMessage: "Tengo una cuenta de ahorro en Banrural",
    });
    expect(missingBalOp.finance_account_data?.current_balance).toBeNull();
    const missingBalDraft = buildBosqueActionDraft(
      missingBalOp,
      emptyFinanceCatalogs,
      "2026-12-29"
    );
    expect(missingBalDraft.isReadyToConfirm).toBe(false);
    expect(missingBalDraft.missingFields).toContain("current_balance");
    expect(isAutoExecutableOperation(missingBalOp, missingBalDraft)).toBe(false);
  });
});
