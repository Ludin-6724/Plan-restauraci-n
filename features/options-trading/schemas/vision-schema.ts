import { z } from "zod";
import type { NormalizedOptionsChain, OptionLegRaw, StrikeRowRaw } from "../types";

/**
 * Layer 1: Pure JSON-Schema-safe Zod contract for AI SDK 7 `Output.object()`.
 * STRICT SEPARATION: Zero calculated financial fields (no mid_price, spread_pct,
 * theta_delta_ratio, verdict, or strike recommendations).
 */
export const OptionLegWireSchema = z.object({
  bid: z
    .number()
    .describe("Option Bid price as decimal number using dot. Ignore bid size below it."),
  ask: z
    .number()
    .describe("Option Ask price as decimal number using dot. Ignore ask size below it."),
  last: z
    .number()
    .nullable()
    .describe("Last traded option price. Ignore +/- daily change printed below it."),
  delta: z
    .number()
    .describe("Option Delta. Positive for CALLS (0 to 1), negative for PUTS (-1 to 0)."),
  theta: z
    .number()
    .describe("Option Theta per day (typically negative, e.g. -0.259). Preserve exact visible sign."),
  gamma: z
    .number()
    .nullable()
    .describe("Option Gamma (positive, e.g. 0.013). Null if column not visible."),
  vega: z
    .number()
    .nullable()
    .describe("Option Vega (positive, e.g. 0.806). Null if column not visible."),
});

export const StrikeRowWireSchema = z.object({
  strike: z
    .number()
    .describe("Center column EJERCICIO / STRIKE numeric value (e.g. 730 or 262.5)."),
  call: OptionLegWireSchema.nullable().describe(
    "LEFT side (CALLS) values for this exact strike row."
  ),
  put: OptionLegWireSchema.nullable().describe(
    "RIGHT side (PUTS) values for this exact strike row."
  ),
});

export const OptionsChainWireSchema = z.object({
  broker_layout: z
    .enum(["IBKR_DESKTOP", "IBKR_TWS_CLASSIC", "UNKNOWN"])
    .describe("Detected Interactive Brokers interface layout."),
  symbol: z
    .string()
    .min(1)
    .max(16)
    .describe("Underlying ticker symbol in uppercase (e.g. SPY, AAPL, NVDA)."),
  underlying_price: z
    .number()
    .describe("Current underlying spot price (e.g. 727.44). Convert European comma to dot."),
  vwap: z.number().nullable().describe("Underlying VWAP if visible in header strip, else null."),
  expiration_label: z
    .string()
    .describe("Exact highlighted/selected expiration tab label (e.g. Jan15'27 or DEC 19 '26)."),
  expiration_date: z
    .string()
    .nullable()
    .describe("ISO date YYYY-MM-DD of active expiration if unambiguous, else null."),
  dte_days: z
    .number()
    .int()
    .describe("Days to expiration shown on active expiration tab (e.g. '28 Días' -> 28)."),
  iv_general_pct: z
    .number()
    .nullable()
    .describe("General IV ('Último VI' / 'IV'), numeric without % sign (14,7 % -> 14.7)."),
  iv_series_pct: z
    .number()
    .nullable()
    .describe(
      "Selected expiration series IV shown under EJERCICIO/STRIKE header ('VI: 14,7 %' -> 14.7)."
    ),
  iv_rank_52w: z
    .number()
    .nullable()
    .describe("52-week IV Rank ('Rango IV 52S'), numeric without % sign."),
  iv_percentile_52w: z
    .number()
    .nullable()
    .describe("52-week IV Percentile ('Porc. VI 52S' / 'IV Pctl'), numeric without % sign."),
  is_delayed_data: z
    .boolean()
    .nullable()
    .describe(
      "True if IBKR shows a yellow clock icon, 'Delayed Data', 'Datos retrasados', or delayed quotes badge; false if live real-time badge is clearly shown; null if not visible."
    ),
  extraction_confidence: z
    .enum(["high", "medium", "low"])
    .describe("OCR clarity. Set 'low' if numbers are blurry, cropped, or columns misaligned."),
  ocr_notes: z
    .array(z.string())
    .describe("Factual notes about unreadable cells or missing columns. Never give trading advice."),
  rows: z
    .array(StrikeRowWireSchema)
    .min(1)
    .describe("Every visible strike row preserving exact horizontal alignment."),
});

export type OptionsChainWire = z.infer<typeof OptionsChainWireSchema>;

export interface ChainCoherenceResult {
  ok: boolean;
  shouldFallback: boolean;
  issues: string[];
  chain: NormalizedOptionsChain | null;
}

function sanitizeLeg(
  leg: OptionLegRaw | null,
  side: "CALL" | "PUT",
  warnings: string[],
  strike: number
): OptionLegRaw | null {
  if (!leg) return null;
  if (
    !Number.isFinite(leg.bid) ||
    !Number.isFinite(leg.ask) ||
    !Number.isFinite(leg.delta) ||
    !Number.isFinite(leg.theta)
  ) {
    warnings.push(`${side} ${strike}: contiene valores no finitos.`);
    return null;
  }

  let delta = leg.delta;
  if (Math.abs(delta) > 1.05) {
    warnings.push(`${side} ${strike}: Delta fuera de rango (${delta}).`);
    return null;
  }
  // Clamp tiny rounding overshoot like 1.001 -> 1.0
  delta = Math.max(-1, Math.min(1, delta));

  return {
    bid: Math.max(0, leg.bid),
    ask: Math.max(0, leg.ask),
    last: leg.last !== null && Number.isFinite(leg.last) ? Math.max(0, leg.last) : null,
    delta,
    theta: leg.theta,
    gamma: leg.gamma !== null && Number.isFinite(leg.gamma) ? Math.max(0, leg.gamma) : null,
    vega: leg.vega !== null && Number.isFinite(leg.vega) ? Math.max(0, leg.vega) : null,
  };
}

/**
 * Layer 2: Post-extraction domain sanitizer & deterministic coherence audit.
 * Flags OCR hallucinations (inverted Call/Put sides, decimal shifts, inverted Bid/Ask,
 * low confidence) so the extractor can automatically trigger the fallback model.
 */
export function normalizeAndAuditWireChain(raw: unknown): ChainCoherenceResult {
  const parsed = OptionsChainWireSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      shouldFallback: true,
      issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      chain: null,
    };
  }

  const w = parsed.data;
  const issues: string[] = [];
  const warnings: string[] = [];

  const symbol = w.symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, "");
  if (!symbol) {
    issues.push("Missing valid ticker symbol.");
  }
  if (!Number.isFinite(w.underlying_price) || w.underlying_price <= 0) {
    issues.push("Underlying price must be positive.");
  }
  if (!Number.isInteger(w.dte_days) || w.dte_days < 0 || w.dte_days > 1500) {
    issues.push(`Invalid DTE value: ${w.dte_days}.`);
  }

  // Deduplicate and sort strikes ascending
  const byStrike = new Map<number, StrikeRowRaw>();
  for (const row of w.rows) {
    if (!Number.isFinite(row.strike) || row.strike <= 0) continue;
    const call = sanitizeLeg(row.call, "CALL", warnings, row.strike);
    const put = sanitizeLeg(row.put, "PUT", warnings, row.strike);
    if (!call && !put) continue;
    byStrike.set(row.strike, { strike: row.strike, call, put });
  }

  const rows = [...byStrike.values()].sort((a, b) => a.strike - b.strike);
  if (rows.length === 0) {
    return {
      ok: false,
      shouldFallback: true,
      issues: [...issues, "No valid option strike rows extracted."],
      chain: null,
    };
  }

  // Coherence check 1: Decimal-shift detection (all strikes > 60% away from spot)
  const allStrikesOutOfRange = rows.every(
    (r) => Math.abs(r.strike - w.underlying_price) / w.underlying_price > 0.6
  );
  if (allStrikesOutOfRange) {
    issues.push(
      `Decimal shift suspected: strikes (${rows[0].strike}..${rows[rows.length - 1].strike}) do not bracket underlying price ${w.underlying_price}.`
    );
  }

  // Coherence check 2: Systematic Call/Put inversion (Calls with negative Delta or Puts with positive Delta)
  let callCount = 0;
  let badCallDelta = 0;
  let putCount = 0;
  let badPutDelta = 0;
  let legCount = 0;
  let invertedQuotes = 0;

  for (const row of rows) {
    if (row.call) {
      callCount++;
      legCount++;
      if (row.call.delta < -0.02) badCallDelta++;
      if (row.call.bid > 0 && row.call.ask > 0 && row.call.bid > row.call.ask) invertedQuotes++;
    }
    if (row.put) {
      putCount++;
      legCount++;
      if (row.put.delta > 0.02) badPutDelta++;
      if (row.put.bid > 0 && row.put.ask > 0 && row.put.bid > row.put.ask) invertedQuotes++;
    }
  }

  if (callCount > 0 && badCallDelta / callCount > 0.3) {
    issues.push(
      `Call/Put column misalignment suspected: ${badCallDelta}/${callCount} Calls have negative Delta.`
    );
  }
  if (putCount > 0 && badPutDelta / putCount > 0.3) {
    issues.push(
      `Call/Put column misalignment suspected: ${badPutDelta}/${putCount} Puts have positive Delta.`
    );
  }
  if (legCount > 0 && invertedQuotes / legCount > 0.3) {
    issues.push(
      `Bid/Ask misalignment suspected: ${invertedQuotes}/${legCount} contracts have Bid > Ask.`
    );
  }

  // Normalize valid ISO date if present
  const expirationDate =
    w.expiration_date && /^\d{4}-\d{2}-\d{2}$/.test(w.expiration_date.trim())
      ? w.expiration_date.trim()
      : null;

  const chain: NormalizedOptionsChain = {
    brokerLayout: w.broker_layout,
    symbol,
    underlyingPrice: w.underlying_price,
    vwap: w.vwap !== null && Number.isFinite(w.vwap) && w.vwap > 0 ? w.vwap : null,
    expirationLabel: w.expiration_label.trim(),
    expirationDate,
    dteDays: w.dte_days,
    ivGeneralPct:
      w.iv_general_pct !== null && Number.isFinite(w.iv_general_pct) ? w.iv_general_pct : null,
    ivSeriesPct:
      w.iv_series_pct !== null && Number.isFinite(w.iv_series_pct) ? w.iv_series_pct : null,
    ivRank52w: w.iv_rank_52w !== null && Number.isFinite(w.iv_rank_52w) ? w.iv_rank_52w : null,
    ivPercentile52w:
      w.iv_percentile_52w !== null && Number.isFinite(w.iv_percentile_52w)
        ? w.iv_percentile_52w
        : null,
    isDelayedData: w.is_delayed_data ?? null,
    extractionConfidence: w.extraction_confidence,
    ocrNotes: w.ocr_notes.map((n) => n.trim()).filter(Boolean),
    normalizationWarnings: warnings,
    rows,
  };

  const shouldFallback =
    issues.length > 0 || w.extraction_confidence === "low" || rows.length < 2;

  return {
    ok: issues.length === 0,
    shouldFallback,
    issues,
    chain,
  };
}
