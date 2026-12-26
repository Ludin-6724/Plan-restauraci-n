import { createHash } from "node:crypto";

const BANK_ALIAS_PATTERNS: Array<{ alias: string; re: RegExp }> = [
  { alias: "bi", re: /\b(banco\s*industrial|bi\s*en\s*linea|bi\s*movil|bi)\b/ },
  { alias: "banrural", re: /\b(banrural|banco\s*de\s*desarrollo\s*rural)\b/ },
  { alias: "bac", re: /\b(bac|bac\s*credomatic|credomatic)\b/ },
  { alias: "gyt", re: /\b(g\s*&?\s*t|gyt|continental)\b/ },
  { alias: "promerica", re: /\b(promerica)\b/ },
  { alias: "bam", re: /\b(bam|agromercantil)\b/ },
  { alias: "bantrab", re: /\b(bantrab)\b/ },
  { alias: "ficohsa", re: /\b(ficohsa)\b/ },
  { alias: "interbanco", re: /\b(interbanco)\b/ },
  { alias: "nexa", re: /\b(nexa)\b/ },
];

export function normalizeBankAlias(rawBank: string | null | undefined): string {
  const cleaned = (rawBank ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "bank";
  for (const entry of BANK_ALIAS_PATTERNS) {
    if (entry.re.test(cleaned)) return entry.alias;
  }
  return cleaned.replace(/[^a-z0-9]/g, "").slice(0, 24) || "bank";
}

/**
 * Strips punctuation, whitespace, common prefixes ("No.", "Ref", "Boleta", "Aut"),
 * and leading zeros so variants like "BI-0012345", "Ref. 12345" and "00012345"
 * map to the exact same canonical token.
 */
export function normalizeReceiptReference(rawRef: string): string {
  const ascii = rawRef
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(boleta|referencia|ref|autorizacion|aut|operacion|comprobante|no|num|numero)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");

  if (!ascii) return "";
  const strippedLeadingZeros = ascii.replace(/^0+(?=[a-z0-9])/, "");
  return strippedLeadingZeros || "0";
}

export function buildNormalizedTransferReferenceKey(params: {
  bankName?: string | null;
  referenceNumber: string;
  amountGtq: number;
}): string {
  const bank = normalizeBankAlias(params.bankName);
  const ref = normalizeReceiptReference(params.referenceNumber);
  const amount = Math.max(0, Math.round(params.amountGtq * 100));
  return `${bank}|${ref}|${amount}`;
}

/**
 * Computes a deterministic SHA-256 hash stored under a UNIQUE index in
 * `public.finance_payment_proofs.normalized_reference_hash` to block replay attacks.
 */
export function computeTransferReferenceHash(params: {
  bankName?: string | null;
  referenceNumber: string;
  amountGtq: number;
}): string {
  const canonical = buildNormalizedTransferReferenceKey(params);
  return createHash("sha256").update(canonical).digest("hex");
}
