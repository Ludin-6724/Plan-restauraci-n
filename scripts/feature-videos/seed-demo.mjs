import {
  DEMO_DISPLAY_NAME,
  DEMO_EMAIL,
  assertSafeDemoEmail,
  createDemoAdminClient,
} from "./env.mjs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isoDateDaysOffset(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextDueDateForDay(dayOfMonth) {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const candidate = new Date(y, m, Math.min(28, dayOfMonth));
  if (candidate < new Date(y, m, now.getDate())) {
    candidate.setMonth(candidate.getMonth() + 1);
  }
  const cy = candidate.getFullYear();
  const cm = String(candidate.getMonth() + 1).padStart(2, "0");
  const cd = String(candidate.getDate()).padStart(2, "0");
  return `${cy}-${cm}-${cd}`;
}

async function resolveOrCreateDemoUser(admin) {
  assertSafeDemoEmail(DEMO_EMAIL);

  let found = null;
  let page = 1;
  while (!found && page <= 10) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw new Error(`listUsers failed: ${error.message}`);
    const users = data?.users ?? [];
    found =
      users.find(
        (u) => String(u.email ?? "").trim().toLowerCase() === DEMO_EMAIL
      ) ?? null;
    if (users.length < 200) break;
    page += 1;
  }

  if (!found) {
    const { data, error } = await admin.auth.admin.createUser({
      email: DEMO_EMAIL,
      email_confirm: true,
      user_metadata: {
        full_name: DEMO_DISPLAY_NAME,
        name: DEMO_DISPLAY_NAME,
      },
    });
    if (error || !data?.user) {
      throw new Error(`createUser failed: ${error?.message ?? "unknown"}`);
    }
    found = data.user;
  }

  assertSafeDemoEmail(found.email);
  if (!UUID_RE.test(found.id)) {
    throw new Error(`Invalid demo user UUID: ${found.id}`);
  }
  return found;
}

export async function seedDemoAccount() {
  const admin = createDemoAdminClient();
  const demoUser = await resolveOrCreateDemoUser(admin);
  const uid = demoUser.id;
  assertSafeDemoEmail(demoUser.email);

  // Purge ONLY demo user's rows in child -> parent order
  const tablesToPurge = [
    "finance_transactions",
    "finance_recurring_items",
    "finance_debts",
    "finance_receivables",
    "finance_investments",
    "finance_accounts",
  ];

  for (const table of tablesToPurge) {
    const { error } = await admin.from(table).delete().eq("user_id", uid);
    if (error) {
      throw new Error(`Failed clearing ${table} for demo user: ${error.message}`);
    }
  }

  // Optional AI thread reset so Colibrí opens fresh in each recording run
  await admin.from("ai_threads").delete().eq("user_id", uid);

  // 1) Accounts: BI Monetaria + BAC Clásica Bimoneda
  const { data: createdAccounts, error: accErr } = await admin
    .from("finance_accounts")
    .insert([
      {
        user_id: uid,
        name: "BI Monetaria",
        account_type: "checking",
        institution: "Banco Industrial",
        last4: "9042",
        currency: "GTQ",
        current_balance: 8450,
        secondary_balance: 0,
        is_default: true,
        is_active: true,
      },
      {
        user_id: uid,
        name: "BAC Clásica",
        account_type: "credit_card",
        institution: "BAC Credomatic",
        last4: "4512",
        currency: "GTQ",
        current_balance: 2000,
        statement_balance: 2000,
        minimum_payment: 210,
        credit_limit: 12000,
        available_credit: 9380,
        secondary_currency: "USD",
        secondary_balance: 80,
        secondary_statement_balance: 80,
        secondary_minimum_payment: 12,
        monthly_interest_rate_pct: 3.8,
        cut_off_day: 18,
        payment_due_day: 10,
        is_default: false,
        is_active: true,
      },
    ])
    .select("id, name, account_type");

  if (accErr || !createdAccounts) {
    throw new Error(`Failed seeding demo accounts: ${accErr?.message ?? "error"}`);
  }

  const biAccount = createdAccounts.find((a) => a.account_type === "checking");
  const bacCard = createdAccounts.find((a) => a.account_type === "credit_card");

  // 2) Preferences: completed tour so modals do not block feature clip recordings
  const nowIso = new Date().toISOString();
  const { error: prefErr } = await admin.from("finance_preferences").upsert(
    {
      user_id: uid,
      base_currency: "GTQ",
      fx_rates: { USD: 7.75 },
      default_expense_account_id: biAccount?.id ?? null,
      reminder_hour_local: "08:30",
      default_card_reminder_days: [5, 2, 0],
      default_sub_reminder_days: [2, 0],
      sync_due_dates_to_calendar: false,
      weekly_digest_enabled: true,
      weekly_digest_day: 1,
      monthly_essential_expenses: 4200,
      emergency_fund_months: 3,
      giving_pct: 0,
      stewardship_enabled: true,
      onboarding_tour_version: 1,
      onboarding_tour_completed_at: nowIso,
      onboarding_goal: "spending",
      onboarding_free_chat_used_at: null,
      onboarding_free_ocr_used_at: null,
    },
    { onConflict: "user_id" }
  );
  if (prefErr) {
    throw new Error(`Failed seeding demo preferences: ${prefErr.message}`);
  }

  // 3) Active paid founder subscription for recording without quota interruptions
  const nextYearIso = new Date(
    Date.now() + 365 * 24 * 60 * 60 * 1000
  ).toISOString();
  const { error: subErr } = await admin.from("finance_subscriptions").upsert(
    {
      user_id: uid,
      plan_code: "founder",
      status: "active",
      price_gtq: 100,
      trial_ends_at: nextYearIso,
      current_period_end: nextYearIso,
      monthly_chat_limit: 500,
      monthly_ocr_limit: 200,
      monthly_coach_limit: 100,
      customer_email: DEMO_EMAIL,
      customer_name: DEMO_DISPLAY_NAME,
    },
    { onConflict: "user_id" }
  );
  if (subErr) {
    throw new Error(`Failed seeding demo subscription: ${subErr.message}`);
  }

  // 4) Recurring commitments
  const { error: recErr } = await admin.from("finance_recurring_items").insert([
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      name: "Netflix Familiar",
      kind: "subscription",
      amount_mode: "fixed",
      amount: 99,
      currency: "GTQ",
      category_slug: "suscripciones",
      frequency: "monthly",
      billing_day: 5,
      next_due_date: nextDueDateForDay(5),
      status: "active",
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      name: "Alquiler apartamento",
      kind: "bill",
      amount_mode: "fixed",
      amount: 2400,
      currency: "GTQ",
      category_slug: "vivienda",
      frequency: "monthly",
      billing_day: 1,
      next_due_date: nextDueDateForDay(1),
      status: "active",
    },
  ]);
  if (recErr) {
    throw new Error(`Failed seeding recurring items: ${recErr.message}`);
  }

  // 5) Debts: personal debt with Juan + bank loan so Debt Payoff & Plan IA shine
  const { error: debtErr } = await admin.from("finance_debts").insert([
    {
      user_id: uid,
      creditor: "Juan",
      title: "Préstamo personal Juan",
      category: "person",
      currency: "GTQ",
      original_amount: 2500,
      remaining_balance: 1500,
      monthly_payment: 500,
      due_date: nextDueDateForDay(15),
      status: "active",
    },
    {
      user_id: uid,
      creditor: "Banco Industrial",
      title: "Cuota vehículo",
      category: "loan",
      currency: "GTQ",
      original_amount: 28000,
      remaining_balance: 12400,
      monthly_payment: 1150,
      due_date: nextDueDateForDay(20),
      status: "active",
    },
  ]);
  if (debtErr) {
    throw new Error(`Failed seeding debts: ${debtErr.message}`);
  }

  // 6) Investment with monthly cashflow & payback metrics
  const { data: createdInv, error: invErr } = await admin
    .from("finance_investments")
    .insert([
      {
        user_id: uid,
        account_id: biAccount?.id ?? null,
        name: "Plazo Fijo BI 9%",
        ticker: "PF-GTQ",
        asset_type: "fixed_income",
        platform: "Banco Industrial",
        currency: "GTQ",
        quantity: 1,
        avg_cost_unit: 10000,
        invested_capital: 10000,
        current_value: 10225,
        realized_gains: 0,
        dividends_received: 225,
        operating_expenses: 0,
        expected_monthly_yield: 75,
        yield_payout_day: 28,
      },
      {
        user_id: uid,
        account_id: biAccount?.id ?? null,
        name: "Equipo cafetería oficina",
        ticker: "CAFE",
        asset_type: "equipment",
        platform: "Activo propio",
        currency: "GTQ",
        quantity: 1,
        avg_cost_unit: 4800,
        invested_capital: 4800,
        current_value: 4800,
        realized_gains: 1200,
        dividends_received: 0,
        operating_expenses: 0,
        expected_monthly_yield: 420,
        yield_payout_day: 15,
      },
    ])
    .select("id, name");
  if (invErr) {
    throw new Error(`Failed seeding investments: ${invErr.message}`);
  }

  const fixedDeposit = createdInv?.[0];

  // 7) Sample transactions for rich charts & weekly close
  const { error: txErr } = await admin.from("finance_transactions").insert([
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      tx_type: "income",
      amount: 9800,
      currency: "GTQ",
      amount_in_base: 9800,
      category_slug: "salario",
      merchant: "Pago quincena",
      description: "Ingreso principal del mes",
      tx_date: isoDateDaysOffset(-8),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: 340,
      currency: "GTQ",
      amount_in_base: 340,
      category_slug: "supermercado",
      merchant: "Paiz Pradera",
      description: "Compras de la semana",
      tx_date: isoDateDaysOffset(-5),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: 215,
      currency: "GTQ",
      amount_in_base: 215,
      category_slug: "transporte",
      merchant: "Shell Reforma",
      description: "Combustible",
      tx_date: isoDateDaysOffset(-3),
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      tx_type: "expense",
      amount: 78,
      currency: "GTQ",
      amount_in_base: 78,
      category_slug: "alimentacion",
      merchant: "San Martín",
      description: "Desayuno y café",
      tx_date: isoDateDaysOffset(-1),
    },
    ...(fixedDeposit
      ? [
          {
            user_id: uid,
            account_id: biAccount?.id ?? null,
            investment_id: fixedDeposit.id,
            tx_type: "income",
            amount: 75,
            currency: "GTQ",
            amount_in_base: 75,
            category_slug: "rendimientos",
            merchant: "Intereses Plazo Fijo BI",
            description: "Rendimiento mensual",
            tx_date: isoDateDaysOffset(-4),
          },
        ]
      : []),
  ]);
  if (txErr) {
    throw new Error(`Failed seeding transactions: ${txErr.message}`);
  }

  return { userId: uid, email: DEMO_EMAIL };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDemoAccount()
    .then((res) => {
      console.log(`✓ Seeded isolated demo account: ${res.email} (${res.userId})`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
