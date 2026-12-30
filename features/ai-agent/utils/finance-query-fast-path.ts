import {
  formatAccountDisplayName,
  formatMoney,
  getFinanceCategoryLabel,
  type FinanceOverviewPayload,
} from "@/features/finance/types";
import { normalizeVoiceText } from "./local-fast-path";

export type DeterministicFinanceIntent =
  | "UPCOMING_PAYMENTS"
  | "MONTH_SPENDING"
  | "BEST_CARD_TODAY"
  | "LIQUID_BALANCES";

/**
 * Strict safety barrier: any write/mutation verb, non-current time window,
 * multi-domain request, or conditional request MUST defer to the Gemini router.
 */
const WRITE_OR_MUTATION_RE =
  /\b(gaste|pague|compre|agrega|agregar|anota|anotar|registra|registrar|crea|crear|actualiza|actualizar|cambia|cambiar|edita|editar|borra|borrar|elimina|eliminar|transfiere|transferir|cobre|cobrar|me entraron|recibi|ingrese|puse|abone|abonar|abono|recuerda|recuerdame|agendame|agendar|programa|programar)\b/;

const NON_CURRENT_PERIOD_RE =
  /\b(ayer|antier|anteayer|pasado|pasada|anterior|anteriores|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|202\d|ano|anual|trimestre|semana|semanal|ultimos?\s+\d+)\b/;

const NON_FINANCE_DOMAIN_RE =
  /\b(agenda|calendario|reunion|reuniones|cita|citas|rutina|pilares|diario|trading|ibkr|ticket|tickets|libro|biblia|ejercicio|panico|inversion|inversiones|deuda\s+de\s+|cobro|cobros|recuerd\w+)\b/;

const SPECIFIC_MERCHANT_OR_CATEGORY_FILTER_RE =
  /\b(en\s+(?:cafe|comida|super|uber|gasolina|restaurante|farmacia|ropa|amazon|netflix|spotify|luz|agua|internet|alquiler|renta|gimnasio|transporte|salud|viaje|colegio|escuela|mercado|tienda))\b/;

const UPCOMING_PAYMENTS_RE =
  /^(?:que|cual|cuales)\s+(?:tarjeta|tarjetas|pago|pagos|cuenta|cuentas|tarjeta\s+o\s+pago|pagos?\s+o\s+tarjetas?)\s+(?:vence|vencen|toca|tocan|hay\s+que\s+pagar)\s*(?:pronto|proximo|proximos|esta\s+semana|ya)?(?:\s+y\s+cuanto\s+debo)?$|^(?:proximos?\s+(?:pagos?|vencimientos?)|que\s+vence\s+pronto|vencimientos?\s+prontos?|que\s+pagos?\s+tengo\s+pronto)$/;

const MONTH_SPENDING_RE =
  /^(?:cuanto\s+(?:llevo|he)\s+gastado|cuanto\s+gaste|cuales?\s+son\s+mis\s+gastos|resumen\s+de\s+gastos|gastos)\s+(?:este\s+mes|del\s+mes|en\s+el\s+mes|hasta\s+hoy)(?:\s+por\s+categoria)?$|^cuanto\s+llevo\s+(?:este\s+mes|en\s+gastos)(?:\s+por\s+categoria)?$/;

const BEST_CARD_TODAY_RE =
  /^(?:con\s+)?(?:que|cual)\s+tarjeta\s+(?:me\s+conviene|conviene|debo|deberia|es\s+mejor)\s+(?:comprar|usar|pagar)(?:\s+hoy)?$|^mejor\s+tarjeta\s+(?:para\s+comprar\s+)?hoy$/;

const LIQUID_BALANCES_RE =
  /^(?:cuanto\s+(?:dinero\s+)?(?:tengo|hay)\s+(?:en\s+mis\s+cuentas|disponible|en\s+efectivo\s+y\s+bancos|liquido)|cual\s+es\s+mi\s+(?:saldo|liquidez|balance|efectivo)(?:\s+disponible|\s+actual|\s+total)?|mis\s+saldos(?:\s+actuales)?|ver\s+mis\s+saldos)$/;

/**
 * Matches 4 high-frequency, unambiguous read-only financial queries so they resolve
 * in <180ms with 0 Gemini tokens and 0 monthly SaaS quota consumed.
 */
export function matchDeterministicFinanceQuery(
  rawMessage: string
): DeterministicFinanceIntent | null {
  const norm = normalizeVoiceText(rawMessage);
  if (!norm) return null;

  const words = norm.split(" ").filter(Boolean);
  if (words.length < 2 || words.length > 12) return null;

  // Safety barriers: never intercept writes, historical windows, or mixed-domain prompts
  if (WRITE_OR_MUTATION_RE.test(norm)) return null;
  if (NON_CURRENT_PERIOD_RE.test(norm)) return null;
  if (NON_FINANCE_DOMAIN_RE.test(norm)) return null;
  if (SPECIFIC_MERCHANT_OR_CATEGORY_FILTER_RE.test(norm)) return null;

  if (UPCOMING_PAYMENTS_RE.test(norm)) return "UPCOMING_PAYMENTS";
  if (MONTH_SPENDING_RE.test(norm)) return "MONTH_SPENDING";
  if (BEST_CARD_TODAY_RE.test(norm)) return "BEST_CARD_TODAY";
  if (LIQUID_BALANCES_RE.test(norm)) return "LIQUID_BALANCES";

  return null;
}

function formatDueDaysLabel(daysUntil: number): string {
  if (daysUntil <= 0) return "vence **hoy**";
  if (daysUntil === 1) return "vence **mañana**";
  return `vence en **${daysUntil} días**`;
}

/**
 * Formats an exact, ledger-consistent Markdown reply directly from `FinanceOverviewPayload`
 * without spending LLM tokens.
 */
export function formatDeterministicFinanceReply(
  intent: DeterministicFinanceIntent,
  overview: FinanceOverviewPayload
): string {
  const baseCur = overview.preferences.base_currency || "GTQ";

  if (intent === "UPCOMING_PAYMENTS") {
    const pending = overview.upcomingObligations
      .filter((o) => !o.isPaid && o.kind !== "card_cutoff")
      .sort((a, b) => a.daysUntil - b.daysUntil);

    if (pending.length === 0) {
      if (overview.summary.totalCardDebtInBase > 0.01) {
        return `No tienes tarjetas ni pagos fijos venciendo en los próximos días.\n\n- Deuda actual en tarjetas: **${formatMoney(overview.summary.totalCardDebtInBase, baseCur)}**`;
      }
      return "Estás al día: no tienes tarjetas ni pagos próximos por vencer en este ciclo.";
    }

    const lines = pending.slice(0, 6).map((item) => {
      const amountText =
        item.amount > 0.01
          ? ` — **${formatMoney(item.amount, item.currency)}**`
          : item.isVariable
            ? " — *monto variable*"
            : "";
      const secondaryText =
        item.secondaryAmount && item.secondaryAmount > 0.01 && item.secondaryCurrency
          ? ` + **${formatMoney(item.secondaryAmount, item.secondaryCurrency)}**`
          : "";
      const minText =
        item.kind === "card_payment" && item.minimumAmount && item.minimumAmount > 0.01
          ? ` (mín. ${formatMoney(item.minimumAmount, item.currency)})`
          : "";
      return `- **${item.title}**: ${formatDueDaysLabel(item.daysUntil)} (${item.dueDate})${amountText}${secondaryText}${minText}`;
    });

    const footerParts: string[] = [];
    if (overview.summary.totalCardContadoInBase > 0.01) {
      footerParts.push(
        `Total contado tarjetas: **${formatMoney(overview.summary.totalCardContadoInBase, baseCur)}**`
      );
    } else if (overview.summary.totalCardDebtInBase > 0.01) {
      footerParts.push(
        `Saldo total en tarjetas: **${formatMoney(overview.summary.totalCardDebtInBase, baseCur)}**`
      );
    }
    if (overview.summary.liquidAssetsInBase > 0.01) {
      footerParts.push(
        `Liquidez disponible: **${formatMoney(overview.summary.liquidAssetsInBase, baseCur)}**`
      );
    }

    return [
      "**Próximos vencimientos:**",
      ...lines,
      ...(footerParts.length > 0 ? ["", footerParts.join(" · ")] : []),
    ].join("\n");
  }

  if (intent === "MONTH_SPENDING") {
    const totalExpense = overview.summary.monthExpenseInBase;
    const totalIncome = overview.summary.monthIncomeInBase;
    const categoryNameMap = new Map(
      overview.categories.map((c) => [c.slug, c.name])
    );
    const byCategory = new Map<string, number>();

    for (const tx of overview.transactions) {
      if (tx.tx_type !== "expense") continue;
      const slug = tx.category_slug || "otros";
      byCategory.set(slug, (byCategory.get(slug) ?? 0) + tx.amount_in_base);
    }

    if (totalExpense <= 0.01 && byCategory.size === 0) {
      return `En **${overview.month}** todavía no tienes gastos registrados.${
        totalIncome > 0.01
          ? `\n\n- Ingresos del mes: **${formatMoney(totalIncome, baseCur)}**`
          : ""
      }`;
    }

    const sortedCats = [...byCategory.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const catLines = sortedCats.map(([slug, amount]) => {
      const label = categoryNameMap.get(slug) ?? getFinanceCategoryLabel(slug);
      const pct = totalExpense > 0 ? Math.round((amount / totalExpense) * 100) : 0;
      return `- **${label}**: ${formatMoney(amount, baseCur)} (${pct}%)`;
    });

    const netLine =
      totalIncome > 0.01
        ? `Ingresos del mes: **${formatMoney(totalIncome, baseCur)}** · Flujo neto: **${formatMoney(overview.summary.monthNetCashflowInBase, baseCur)}**`
        : "";

    return [
      `Llevas **${formatMoney(totalExpense, baseCur)}** gastados en **${overview.month}**:`,
      ...catLines,
      ...(netLine ? ["", netLine] : []),
    ].join("\n");
  }

  if (intent === "BEST_CARD_TODAY") {
    const best = overview.bestCardToday;
    if (!best) {
      return "Todavía no tienes tarjetas de crédito activas con día de corte configurado. Puedes registrar una tarjeta diciéndome su nombre, últimos 4 dígitos y día de corte.";
    }
    const cardLabel = best.last4 ? `${best.name} ••${best.last4}` : best.name;
    return [
      `Hoy te conviene comprar con **${cardLabel}**:`,
      `- Te da **${best.daysOfFinancing} días** de financiamiento sin intereses.`,
      `- Próximo corte: **${best.nextCutOffDate}**.`,
    ].join("\n");
  }

  // LIQUID_BALANCES
  const liquidAccounts = overview.accounts.filter(
    (a) =>
      a.is_active &&
      (a.account_type === "cash" ||
        a.account_type === "checking" ||
        a.account_type === "savings")
  );

  if (liquidAccounts.length === 0) {
    return "Aún no tienes cuentas bancarias o efectivo registrados. Puedes decirme por ejemplo: *«Tengo Q5,000 en mi cuenta BI»*.";
  }

  const accountLines = liquidAccounts
    .slice()
    .sort((a, b) => b.balanceInBase - a.balanceInBase)
    .map((acc) => {
      const label = formatAccountDisplayName({
        name: acc.name,
        last4: acc.last4,
      });
      return `- **${label}**: ${formatMoney(acc.current_balance, acc.currency)}`;
    });

  return [
    `Tu liquidez disponible suma **${formatMoney(overview.summary.liquidAssetsInBase, baseCur)}**:`,
    ...accountLines,
  ].join("\n");
}
