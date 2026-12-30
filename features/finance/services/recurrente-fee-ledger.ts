import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createFinanceTransaction } from "./finance-repository";
import type { FinanceTxSource } from "../types";

export interface RecordRecurrentePaymentFeesInput {
  ownerUserId: string;
  eventId: string;
  gatewayFee: number | null;
  felFee: number | null;
  currency?: string;
  txDate: string;
  holdingAccountId: string | null;
  clientLabel: string;
  receiptNumber?: string;
  source?: FinanceTxSource;
}

export interface RecordRecurrentePaymentFeesResult {
  alreadyRecorded: boolean;
  totalFees: number;
  gatewayRecorded: boolean;
  felRecorded: boolean;
  currency: string;
  transactionIds: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Returns the set of event IDs that already have at least one recorded
 * `impuestos_comisiones` fee transaction tagged with `fee_event:<id>`.
 */
export async function listRecordedFeeEventIdsForOwner(
  ownerUserId: string
): Promise<Set<string>> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("finance_transactions")
    .select("tags")
    .eq("user_id", ownerUserId)
    .eq("tx_type", "expense")
    .eq("category_slug", "impuestos_comisiones")
    .limit(1000);

  const ids = new Set<string>();
  for (const row of (data ?? []) as Array<{ tags?: unknown }>) {
    if (!Array.isArray(row.tags)) continue;
    for (const tag of row.tags) {
      if (typeof tag === "string" && tag.startsWith("fee_event:")) {
        ids.add(tag.slice("fee_event:".length));
      }
    }
  }
  return ids;
}

/**
 * Idempotently posts Recurrente gateway and INFILE FEL certification fees as two
 * itemized `expense` transactions (`category_slug = 'impuestos_comisiones'`)
 * against `Cuenta Recurrente`, keeping the SAT gross income intact while making
 * the holding balance match the exact net withdrawable cash.
 *
 * Backwards-compatible with legacy single combined `fee_event:<id>` entries:
 * if an untyped legacy fee row already exists for `eventId`, no duplicate is created.
 */
export async function recordRecurrentePaymentFeesForOwner(
  input: RecordRecurrentePaymentFeesInput
): Promise<RecordRecurrentePaymentFeesResult> {
  const gatewayFee =
    typeof input.gatewayFee === "number" &&
    Number.isFinite(input.gatewayFee) &&
    input.gatewayFee > 0
      ? round2(input.gatewayFee)
      : 0;
  const felFee =
    typeof input.felFee === "number" &&
    Number.isFinite(input.felFee) &&
    input.felFee > 0
      ? round2(input.felFee)
      : 0;

  const totalFees = round2(gatewayFee + felFee);
  const currency = (input.currency || "GTQ").trim().toUpperCase() || "GTQ";
  const cleanEventId = input.eventId.trim();

  if (!cleanEventId || totalFees <= 0) {
    return {
      alreadyRecorded: false,
      totalFees: 0,
      gatewayRecorded: false,
      felRecorded: false,
      currency,
      transactionIds: [],
    };
  }

  const feeTag = `fee_event:${cleanEventId}`;
  const admin = createAdminClient();
  const { data: existingRows } = await admin
    .from("finance_transactions")
    .select("id, tags")
    .eq("user_id", input.ownerUserId)
    .contains("tags", [feeTag])
    .limit(10);

  const existing = (existingRows ?? []) as Array<{ id?: unknown; tags?: unknown }>;
  const existingIds = existing
    .map((r) => (typeof r.id === "string" ? r.id : ""))
    .filter(Boolean);

  let hasLegacyCombined = false;
  let hasGateway = false;
  let hasFel = false;

  for (const row of existing) {
    const tags = Array.isArray(row.tags)
      ? row.tags.filter((t): t is string => typeof t === "string")
      : [];
    const kindTag = tags.find((t) => t.startsWith("fee_kind:"));
    if (!kindTag) {
      hasLegacyCombined = true;
    } else if (kindTag === "fee_kind:gateway") {
      hasGateway = true;
    } else if (kindTag === "fee_kind:fel") {
      hasFel = true;
    }
  }

  if (
    hasLegacyCombined ||
    ((gatewayFee <= 0 || hasGateway) && (felFee <= 0 || hasFel))
  ) {
    return {
      alreadyRecorded: true,
      totalFees,
      gatewayRecorded: false,
      felRecorded: false,
      currency,
      transactionIds: existingIds,
    };
  }

  const cleanClient = input.clientLabel.trim().slice(0, 120) || "Cliente Recurrente";
  const cleanReceipt = (input.receiptNumber ?? "").trim();
  const receiptPart = cleanReceipt ? ` · Recibo #${cleanReceipt}` : "";
  const txDate = /^\d{4}-\d{2}-\d{2}$/.test(input.txDate)
    ? input.txDate
    : new Date().toISOString().slice(0, 10);
  const source: FinanceTxSource = input.source ?? "RECURRING";

  const createdIds: string[] = [...existingIds];
  let gatewayRecorded = false;
  let felRecorded = false;

  if (gatewayFee > 0 && !hasGateway) {
    const res = await createFinanceTransaction(input.ownerUserId, {
      tx_type: "expense",
      amount: gatewayFee,
      currency,
      tx_date: txDate,
      account_id: input.holdingAccountId,
      category_slug: "impuestos_comisiones",
      merchant: "Comisión pasarela Recurrente",
      description: `Comisión pasarela tarjeta (Recurrente) · ${cleanClient}${receiptPart}`,
      tags: ["recurrente", "comision", "pasarela", feeTag, "fee_kind:gateway"],
      source,
    });
    createdIds.push(res.transaction.id);
    gatewayRecorded = true;
  }

  if (felFee > 0 && !hasFel) {
    const res = await createFinanceTransaction(input.ownerUserId, {
      tx_type: "expense",
      amount: felFee,
      currency,
      tx_date: txDate,
      account_id: input.holdingAccountId,
      category_slug: "impuestos_comisiones",
      merchant: "Certificación FEL INFILE",
      description: `Certificación factura FEL INFILE · ${cleanClient}${receiptPart}`,
      tags: ["infile", "fel", "comision", "certificador", feeTag, "fee_kind:fel"],
      source,
    });
    createdIds.push(res.transaction.id);
    felRecorded = true;
  }

  return {
    alreadyRecorded: !gatewayRecorded && !felRecorded,
    totalFees,
    gatewayRecorded,
    felRecorded,
    currency,
    transactionIds: createdIds,
  };
}
