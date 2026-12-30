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

function isoDateMonthsAgo(monthsAgo, dayOfMonth) {
  const now = new Date();
  const d = new Date(
    now.getFullYear(),
    now.getMonth() - monthsAgo,
    Math.min(28, Math.max(1, dayOfMonth))
  );
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function currentMonthSafeDay(preferredDay) {
  const now = new Date();
  const maxDay = Math.max(1, now.getDate());
  const day = Math.min(maxDay, Math.max(1, preferredDay));
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-${String(day).padStart(2, "0")}`;
}

function nextMonthDay(dayOfMonth) {
  const now = new Date();
  const d = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    Math.min(28, Math.max(1, dayOfMonth))
  );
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
    "finance_savings_goals",
    "finance_categories",
    "finance_accounts",
  ];

  for (const table of tablesToPurge) {
    const { error } = await admin.from(table).delete().eq("user_id", uid);
    if (error) {
      throw new Error(`Failed clearing ${table} for demo user: ${error.message}`);
    }
  }

  // Reset optional tables cleanly so recordings start fresh
  await admin.from("agent_threads").delete().eq("user_id", uid);
  await admin.from("agent_memory_facts").delete().eq("user_id", uid);
  await admin.from("finance_reminder_log").delete().eq("user_id", uid);
  await admin.from("calendar_events").delete().eq("user_id", uid);

  // 1) Accounts: 3 liquid accounts + 2 credit cards with favorites, ordering, and curated color palettes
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
        is_favorite: true,
        sort_order: 0,
        color_key: "ocean",
        is_active: true,
      },
      {
        user_id: uid,
        name: "Ahorro Banrural",
        account_type: "savings",
        institution: "Banrural",
        last4: "3108",
        currency: "GTQ",
        current_balance: 4200,
        secondary_balance: 0,
        is_default: false,
        is_favorite: true,
        sort_order: 1,
        color_key: "emerald",
        is_active: true,
      },
      {
        user_id: uid,
        name: "Efectivo diario",
        account_type: "cash",
        institution: "Billetera",
        last4: "",
        currency: "GTQ",
        current_balance: 620,
        secondary_balance: 0,
        is_default: false,
        is_favorite: false,
        sort_order: 2,
        color_key: "amber",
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
        is_favorite: true,
        sort_order: 0,
        color_key: "crimson",
        is_active: true,
      },
      {
        user_id: uid,
        name: "BI Visa Oro",
        account_type: "credit_card",
        institution: "Banco Industrial",
        last4: "8831",
        currency: "GTQ",
        current_balance: 850,
        secondary_balance: 0,
        statement_balance: 850,
        minimum_payment: 110,
        credit_limit: 15000,
        available_credit: 14150,
        monthly_interest_rate_pct: 3.2,
        cut_off_day: 25,
        payment_due_day: 17,
        is_default: false,
        is_favorite: false,
        sort_order: 1,
        color_key: "slate",
        is_active: true,
      },
    ])
    .select("id, name, account_type");

  if (accErr || !createdAccounts) {
    throw new Error(`Failed seeding demo accounts: ${accErr?.message ?? "error"}`);
  }

  const biAccount = createdAccounts.find((a) => a.name === "BI Monetaria");
  const cashAccount = createdAccounts.find((a) => a.account_type === "cash");
  const bacCard = createdAccounts.find((a) => a.name === "BAC Clásica");

  // 2) Preferences: completed tour v2 so welcome modals never block feature clip recordings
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
      onboarding_tour_version: 2,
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

  // 2b) Monthly category budget caps so DailyPulseAndBudgetsCard shows real budget bars on Inicio
  const { error: catErr } = await admin.from("finance_categories").insert([
    {
      user_id: uid,
      slug: "supermercado",
      name: "Supermercado",
      kind: "expense",
      monthly_budget: 1600,
    },
    {
      user_id: uid,
      slug: "alimentacion",
      name: "Alimentación",
      kind: "expense",
      monthly_budget: 700,
    },
    {
      user_id: uid,
      slug: "transporte",
      name: "Transporte",
      kind: "expense",
      monthly_budget: 650,
    },
  ]);
  if (catErr) {
    throw new Error(`Failed seeding category budgets: ${catErr.message}`);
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

  // 4) Recurring commitments: due today, variable due in 2d, Agua potable due in 3d (unlinked tx match),
  //    and Alquiler apartamento already paid this month with 3-month linked payment history
  const todayDay = Math.min(28, new Date().getDate());
  const in2DaysDate = isoDateDaysOffset(2);
  const in3DaysDate = isoDateDaysOffset(3);
  const todayDate = isoDateDaysOffset(0);
  const currentRentDate = currentMonthSafeDay(2);
  const nextRentDueDate = nextMonthDay(1);

  const { data: createdRecurring, error: recErr } = await admin
    .from("finance_recurring_items")
    .insert([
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
        billing_day: todayDay,
        next_due_date: todayDate,
        status: "active",
      },
      {
        user_id: uid,
        account_id: biAccount?.id ?? null,
        name: "Energía eléctrica",
        kind: "bill",
        amount_mode: "variable",
        amount: 320,
        currency: "GTQ",
        category_slug: "servicios",
        frequency: "monthly",
        billing_day: Math.min(28, Number(in2DaysDate.slice(8, 10))),
        next_due_date: in2DaysDate,
        status: "active",
      },
      {
        user_id: uid,
        account_id: biAccount?.id ?? null,
        name: "Agua potable",
        kind: "bill",
        amount_mode: "fixed",
        amount: 115,
        currency: "GTQ",
        category_slug: "servicios",
        frequency: "monthly",
        billing_day: Math.min(28, Number(in3DaysDate.slice(8, 10))),
        next_due_date: in3DaysDate,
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
        next_due_date: nextRentDueDate,
        last_paid_date: currentRentDate,
        last_paid_amount: 2400,
        status: "active",
      },
    ])
    .select("id, name");
  if (recErr) {
    throw new Error(`Failed seeding recurring items: ${recErr.message}`);
  }

  const rentRecurring = createdRecurring?.find((r) =>
    r.name.includes("Alquiler")
  );

  // 5) Debts: personal debt with Juan + bank loan so DebtsOverviewHub & Plan IA shine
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

  // 6) Accounts receivable (Por cobrar) — separate from debts, surfaced in HomeReceivablesCard & Cobros tab
  const { error: rcvErr } = await admin.from("finance_receivables").insert([
    {
      user_id: uid,
      client_name: "Estudio Norte",
      project_title: "Diseño web corporativo",
      category: "project",
      currency: "GTQ",
      original_amount: 2400,
      received_amount: 0,
      remaining_amount: 2400,
      expected_date: isoDateDaysOffset(2),
      status: "pending",
      notes: "Entrega fase final acordada por transferencia BI.",
    },
    {
      user_id: uid,
      client_name: "Sofía Méndez",
      project_title: "Préstamo personal",
      category: "personal_loan",
      currency: "GTQ",
      original_amount: 800,
      received_amount: 200,
      remaining_amount: 600,
      expected_date: isoDateDaysOffset(6),
      status: "partial",
      notes: "Abono restante a fin de quincena.",
    },
  ]);
  if (rcvErr) {
    throw new Error(`Failed seeding receivables: ${rcvErr.message}`);
  }

  // 7) Investments with real monthly cashflow & payback metrics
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
        current_value: 10000,
        realized_gains: 0,
        dividends_received: 300,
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
        realized_gains: 1680,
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

  const fixedDeposit = createdInv?.find((i) => i.name.includes("Plazo Fijo"));
  const coffeeEquipment = createdInv?.find((i) => i.name.includes("cafetería"));

  // 8) Rich 6-month history + 6 diverse current-month categories + linked rent history + unlinked Agua potable tx
  const historicalMonths = [
    { m: 5, inc: 8900, rent: 2400, market: 1350, food: 680, fuel: 540, subs: 295, health: 320 },
    { m: 4, inc: 9400, rent: 2400, market: 1480, food: 720, fuel: 610, subs: 295, health: 180 },
    { m: 3, inc: 8800, rent: 2400, market: 1620, food: 840, fuel: 690, subs: 394, health: 510 },
    { m: 2, inc: 10200, rent: 2400, market: 1410, food: 640, fuel: 520, subs: 295, health: 240 },
    { m: 1, inc: 9600, rent: 2400, market: 1510, food: 790, fuel: 580, subs: 394, health: 290 },
  ];

  const historicalRows = historicalMonths.flatMap((row) => [
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      tx_type: "income",
      amount: row.inc,
      currency: "GTQ",
      amount_in_base: row.inc,
      category_slug: "salario",
      merchant: "Pago mensual",
      description: "Ingreso mensual principal",
      tx_date: isoDateMonthsAgo(row.m, 5),
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      recurring_item_id: row.m <= 2 && rentRecurring ? rentRecurring.id : null,
      tx_type: "expense",
      amount: row.rent,
      currency: "GTQ",
      amount_in_base: row.rent,
      category_slug: "vivienda",
      merchant: "Alquiler apartamento",
      description: "Renta mensual",
      tx_date: isoDateMonthsAgo(row.m, 2),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: row.market,
      currency: "GTQ",
      amount_in_base: row.market,
      category_slug: "supermercado",
      merchant: "Supermercado Paiz",
      description: "Despensa del mes",
      tx_date: isoDateMonthsAgo(row.m, 11),
    },
    {
      user_id: uid,
      account_id: cashAccount?.id ?? biAccount?.id ?? null,
      tx_type: "expense",
      amount: row.food,
      currency: "GTQ",
      amount_in_base: row.food,
      category_slug: "alimentacion",
      merchant: "Restaurantes y café",
      description: "Comidas fuera",
      tx_date: isoDateMonthsAgo(row.m, 16),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: row.fuel,
      currency: "GTQ",
      amount_in_base: row.fuel,
      category_slug: "transporte",
      merchant: "Shell Reforma",
      description: "Combustible",
      tx_date: isoDateMonthsAgo(row.m, 19),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: row.subs,
      currency: "GTQ",
      amount_in_base: row.subs,
      category_slug: "suscripciones",
      merchant: "Servicios digitales",
      description: "Suscripciones del mes",
      tx_date: isoDateMonthsAgo(row.m, 22),
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      tx_type: "expense",
      amount: row.health,
      currency: "GTQ",
      amount_in_base: row.health,
      category_slug: "salud",
      merchant: "Farmacia Galeno",
      description: "Bienestar y farmacia",
      tx_date: isoDateMonthsAgo(row.m, 25),
    },
  ]);

  const currentMonthRows = [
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
      tx_date: currentMonthSafeDay(1),
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      recurring_item_id: rentRecurring?.id ?? null,
      tx_type: "expense",
      amount: 2400,
      currency: "GTQ",
      amount_in_base: 2400,
      category_slug: "vivienda",
      merchant: "Alquiler apartamento",
      description: "Renta del mes",
      tx_date: currentRentDate,
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: 1180,
      currency: "GTQ",
      amount_in_base: 1180,
      category_slug: "supermercado",
      merchant: "Paiz Pradera",
      description: "Compras del mes",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 5)),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: 540,
      currency: "GTQ",
      amount_in_base: 540,
      category_slug: "transporte",
      merchant: "Shell Reforma",
      description: "Combustible",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 4)),
    },
    {
      user_id: uid,
      account_id: cashAccount?.id ?? biAccount?.id ?? null,
      tx_type: "expense",
      amount: 465,
      currency: "GTQ",
      amount_in_base: 465,
      category_slug: "alimentacion",
      merchant: "San Martín",
      description: "Desayuno y café",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 2)),
    },
    {
      user_id: uid,
      account_id: bacCard?.id ?? null,
      tx_type: "expense",
      amount: 295,
      currency: "GTQ",
      amount_in_base: 295,
      category_slug: "suscripciones",
      merchant: "Internet y streaming",
      description: "Servicios mensuales",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 3)),
    },
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      tx_type: "expense",
      amount: 260,
      currency: "GTQ",
      amount_in_base: 260,
      category_slug: "salud",
      merchant: "Farmacia Galeno",
      description: "Vitaminas y consulta",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 1)),
    },
    // Unlinked matching transaction for "Agua potable" so RecurringPayablesHub shows "Vincular sin duplicar"
    {
      user_id: uid,
      account_id: biAccount?.id ?? null,
      recurring_item_id: null,
      tx_type: "expense",
      amount: 115,
      currency: "GTQ",
      amount_in_base: 115,
      category_slug: "servicios",
      merchant: "Agua potable",
      description: "Recibo mensual de agua",
      tx_date: currentMonthSafeDay(Math.max(1, new Date().getDate() - 1)),
    },
    ...(fixedDeposit
      ? [3, 2, 1, 0].map((monthsAgo) => ({
          user_id: uid,
          account_id: biAccount?.id ?? null,
          investment_id: fixedDeposit.id,
          tx_type: "investment_yield",
          amount: 75,
          currency: "GTQ",
          amount_in_base: 75,
          category_slug: "rendimientos",
          merchant: "Intereses Plazo Fijo BI",
          description: "Rendimiento mensual 9% anual",
          tx_date:
            monthsAgo === 0
              ? currentMonthSafeDay(Math.max(1, new Date().getDate() - 2))
              : isoDateMonthsAgo(monthsAgo, 26),
        }))
      : []),
    ...(coffeeEquipment
      ? [3, 2, 1, 0].map((monthsAgo) => ({
          user_id: uid,
          account_id: biAccount?.id ?? null,
          investment_id: coffeeEquipment.id,
          tx_type: "investment_yield",
          amount: 420,
          currency: "GTQ",
          amount_in_base: 420,
          category_slug: "rendimientos",
          merchant: "Renta equipo cafetería",
          description: "Flujo mensual del equipo",
          tx_date:
            monthsAgo === 0
              ? currentMonthSafeDay(Math.max(1, new Date().getDate() - 3))
              : isoDateMonthsAgo(monthsAgo, 15),
        }))
      : []),
  ];

  const { error: txErr } = await admin
    .from("finance_transactions")
    .insert([...historicalRows, ...currentMonthRows]);
  if (txErr) {
    throw new Error(`Failed seeding transactions: ${txErr.message}`);
  }

  // 9) Seed durable personal facts in Colibrí Memory for the colibri-smart-chat clip
  const { error: memErr } = await admin.from("agent_memory_facts").insert([
    {
      user_id: uid,
      category: "preference",
      fact_key: "tarjeta_principal",
      content: "Mi tarjeta principal para compras diarias es BAC Clásica ••••4512.",
    },
    {
      user_id: uid,
      category: "routine",
      fact_key: "fechas_ingreso",
      content: "Recibo mi ingreso quincenal los días 1 y 15 en BI Monetaria.",
    },
  ]);
  if (memErr) {
    console.warn(`Warning seeding agent_memory_facts: ${memErr.message}`);
  }

  // 10) Seed realistic personal calendar events alongside projected finance dates
  const gtIso = (daysOffset, hhmm) =>
    new Date(`${isoDateDaysOffset(daysOffset)}T${hhmm}:00-06:00`).toISOString();
  const gtRemindIso = (daysOffset, hhmm, minutesBefore) =>
    new Date(
      Date.parse(`${isoDateDaysOffset(daysOffset)}T${hhmm}:00-06:00`) -
        minutesBefore * 60_000
    ).toISOString();

  const { error: calErr } = await admin.from("calendar_events").insert([
    {
      user_id: uid,
      title: "Reunión mensual con cliente",
      starts_at: gtIso(0, "10:00"),
      ends_at: gtIso(0, "11:00"),
      all_day: false,
      category: "empresa",
      location: "Google Meet",
      notes: "Revisar avances del mes y facturación",
      status: "CONFIRMED",
      reminder_minutes_before: 60,
      remind_at: gtRemindIso(0, "10:00", 60),
      reminder_status: "PENDING",
      source: "MANUAL",
    },
    {
      user_id: uid,
      title: "Cita dental · Revisión",
      starts_at: gtIso(2, "15:00"),
      ends_at: gtIso(2, "16:00"),
      all_day: false,
      category: "salud",
      location: "Zona 10",
      notes: "Limpieza semestral",
      status: "CONFIRMED",
      reminder_minutes_before: 30,
      remind_at: gtRemindIso(2, "15:00", 30),
      reminder_status: "PENDING",
      source: "MANUAL",
    },
    {
      user_id: uid,
      title: "Renovar seguro del carro",
      starts_at: gtIso(4, "09:00"),
      ends_at: gtIso(4, "09:45"),
      all_day: false,
      category: "finanzas",
      location: "",
      notes: "Confirmar póliza anual antes del vencimiento",
      status: "CONFIRMED",
      reminder_minutes_before: 60,
      remind_at: gtRemindIso(4, "09:00", 60),
      reminder_status: "PENDING",
      source: "MANUAL",
    },
  ]);
  if (calErr) {
    console.warn(`Warning seeding calendar_events: ${calErr.message}`);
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
