/**
 * Deterministic numeric parser supporting both European (Interactive Brokers ES/EU)
 * and US decimal/thousands conventions.
 *
 * Examples:
 * - "-5,544"    -> -5.544
 * - "262,5"     -> 262.5
 * - "1.670,25"  -> 1670.25
 * - "1,670.25"  -> 1670.25
 * - "14,7 %"    -> 14.7
 * - "727.44"    -> 727.44
 * - "1.670"     -> 1670 (when context is integer size) or 1.67 (option decimal)
 */
export function parseLocaleNumber(
  raw: string | number | null | undefined,
  opts?: { treatSingleDotThreeDigitsAsThousands?: boolean }
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;

  const cleaned = raw
    .trim()
    .replace(/\s+/g, "")
    .replace(/[%$€]/g, "")
    .replace(/\u2212/g, "-"); // Unicode minus

  if (!cleaned || cleaned === "-" || cleaned === "—" || cleaned.toUpperCase() === "N/A") {
    return null;
  }

  const hasComma = cleaned.includes(",");
  const hasDot = cleaned.includes(".");

  let normalized = cleaned;
  if (hasComma && hasDot) {
    // Last separator wins as decimal separator
    normalized =
      cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
        ? cleaned.replace(/\./g, "").replace(",", ".")
        : cleaned.replace(/,/g, "");
  } else if (hasComma) {
    // In IBKR EU/ES tables, comma is decimal unless matching strict thousands groups like 1,234,567
    const isStrictMultiGroupThousands = /^-?\d{1,3}(,\d{3}){2,}$/.test(cleaned);
    normalized = isStrictMultiGroupThousands
      ? cleaned.replace(/,/g, "")
      : cleaned.replace(",", ".");
  } else if (hasDot && opts?.treatSingleDotThreeDigitsAsThousands) {
    const isDotThousands = /^-?\d{1,3}(\.\d{3})+$/.test(cleaned);
    if (isDotThousands) {
      normalized = cleaned.replace(/\./g, "");
    }
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function roundTo(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function roundToTick(price: number, tickSize = 0.01): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  return roundTo(Math.round(price / tickSize) * tickSize, 4);
}
