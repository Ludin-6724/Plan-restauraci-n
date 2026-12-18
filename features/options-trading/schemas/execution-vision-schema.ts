import { z } from "zod";
import type { ExtractedExecutionFill } from "../types";

/**
 * Pure JSON-Schema-safe Zod contract for AI SDK 7 `Output.object()`.
 * STRICT OCR BOUNDARY: Transcribes ONLY visible fields from an Interactive Brokers
 * order confirmation, Trade Log row, Portfolio position, or option quote screenshot.
 * Never computes slippage, P&L rules, or trading recommendations.
 */
export const ExecutionFillWireSchema = z.object({
  screenshot_type: z
    .enum(["ORDER_CONFIRMATION", "TRADE_LOG", "PORTFOLIO_POSITION", "OPTION_QUOTE", "UNKNOWN"])
    .describe("Type of Interactive Brokers screen shown in the screenshot."),
  symbol: z
    .string()
    .nullable()
    .describe("Underlying ticker symbol in uppercase (e.g. AAPL, SPY, NVDA). Null if unreadable."),
  option_type: z
    .enum(["CALL", "PUT"])
    .nullable()
    .describe("CALL (C) or PUT (P) for the option contract. Null if not visible."),
  strike: z
    .number()
    .nullable()
    .describe("Primary / long leg strike price (e.g. 260 or 262.5). Convert European comma to dot."),
  short_strike: z
    .number()
    .nullable()
    .describe("Second / short leg strike if this is a vertical spread combo, else null."),
  expiration_label: z
    .string()
    .nullable()
    .describe("Visible expiration label (e.g. JAN15'27, 20Feb26, May 15 2026)."),
  expiration_date: z
    .string()
    .nullable()
    .describe("ISO date YYYY-MM-DD if expiration date is unambiguously readable, else null."),
  action: z
    .enum(["BUY", "SELL"])
    .nullable()
    .describe("Order action BUY (BOT / COMPRA) or SELL (SLD / VENTA). Null if portfolio row."),
  quantity: z
    .number()
    .int()
    .nullable()
    .describe("Positive integer number of option contracts filled or held (e.g. 2)."),
  avg_fill_price: z
    .number()
    .nullable()
    .describe(
      "Actual average execution/fill price per share (e.g. Avg Price, Precio prom., Bot @ 4.25). Convert comma to dot."
    ),
  current_mark_price: z
    .number()
    .nullable()
    .describe(
      "Current option market/last/mark price per share if shown in portfolio or quote view (e.g. Last, Último, Mark)."
    ),
  bid: z.number().nullable().describe("Current option Bid price if visible, else null."),
  ask: z.number().nullable().describe("Current option Ask price if visible, else null."),
  underlying_price: z
    .number()
    .nullable()
    .describe("Current underlying stock/ETF price if visible anywhere in header, else null."),
  commission_usd: z
    .number()
    .nullable()
    .describe("Total commission / fee in USD if visible (positive number, e.g. 1.32), else null."),
  order_type: z
    .enum(["LMT", "MKT", "STP", "UNKNOWN"])
    .describe("Order type used (LMT/Limit, MKT/Market, STP/Stop, or UNKNOWN if not shown)."),
  delta: z.number().nullable().describe("Visible option Delta (-1 to 1), else null."),
  theta: z.number().nullable().describe("Visible option Theta (usually negative), else null."),
  iv_pct: z
    .number()
    .nullable()
    .describe("Visible Implied Volatility percentage without % sign (e.g. 24.5), else null."),
  unrealized_pnl_usd: z
    .number()
    .nullable()
    .describe("Visible unrealized P&L in USD if shown in Portfolio row, else null."),
  fill_timestamp_label: z
    .string()
    .nullable()
    .describe("Visible execution timestamp string (e.g. '2026-12-18 10:14:22'), else null."),
  extraction_confidence: z
    .enum(["high", "medium", "low"])
    .describe("OCR clarity. Set 'low' if price or quantity is blurry or uncertain."),
  ocr_notes: z
    .array(z.string())
    .describe("Factual notes about ambiguous cells or multiple visible rows."),
});

export type ExecutionFillWire = z.infer<typeof ExecutionFillWireSchema>;

export interface ExecutionAuditResult {
  ok: boolean;
  shouldFallback: boolean;
  issues: string[];
  extracted: ExtractedExecutionFill | null;
}

export function normalizeAndAuditExecutionFill(
  raw: unknown,
  mode: "FILL" | "QUOTE" = "FILL"
): ExecutionAuditResult {
  const parsed = ExecutionFillWireSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      shouldFallback: true,
      issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      extracted: null,
    };
  }

  const w = parsed.data;
  const issues: string[] = [];
  const warnings: string[] = [];

  const symbol = w.symbol
    ? w.symbol.trim().toUpperCase().replace(/[^A-Z0-9.\-^]/g, "") || null
    : null;

  const avgFillPrice =
    w.avg_fill_price !== null && Number.isFinite(w.avg_fill_price) && w.avg_fill_price >= 0
      ? w.avg_fill_price
      : null;

  const bid = w.bid !== null && Number.isFinite(w.bid) && w.bid >= 0 ? w.bid : null;
  const ask = w.ask !== null && Number.isFinite(w.ask) && w.ask >= 0 ? w.ask : null;
  let currentMarkPrice =
    w.current_mark_price !== null &&
    Number.isFinite(w.current_mark_price) &&
    w.current_mark_price >= 0
      ? w.current_mark_price
      : null;

  if (currentMarkPrice === null && bid !== null && ask !== null && ask >= bid && ask > 0) {
    currentMarkPrice = Math.round(((bid + ask) / 2) * 10000) / 10000;
    warnings.push("Precio actual estimado como punto medio (Mid) entre Bid y Ask visibles.");
  }

  const quantity =
    w.quantity !== null && Number.isFinite(w.quantity) && Math.abs(w.quantity) >= 1
      ? Math.abs(Math.round(w.quantity))
      : null;

  const strike = w.strike !== null && Number.isFinite(w.strike) && w.strike > 0 ? w.strike : null;
  const shortStrike =
    w.short_strike !== null && Number.isFinite(w.short_strike) && w.short_strike > 0
      ? w.short_strike
      : null;

  const expirationDate =
    w.expiration_date && /^\d{4}-\d{2}-\d{2}$/.test(w.expiration_date.trim())
      ? w.expiration_date.trim()
      : null;

  let delta = w.delta !== null && Number.isFinite(w.delta) ? w.delta : null;
  if (delta !== null && Math.abs(delta) > 1.05) {
    warnings.push(`Delta extraído fuera de rango (${delta}), ignorado.`);
    delta = null;
  }

  const theta = w.theta !== null && Number.isFinite(w.theta) ? w.theta : null;
  const ivPct =
    w.iv_pct !== null && Number.isFinite(w.iv_pct) && w.iv_pct > 0 && w.iv_pct < 1000
      ? w.iv_pct
      : null;

  const underlyingPrice =
    w.underlying_price !== null && Number.isFinite(w.underlying_price) && w.underlying_price > 0
      ? w.underlying_price
      : null;

  const commissionUsd =
    w.commission_usd !== null && Number.isFinite(w.commission_usd)
      ? Math.abs(w.commission_usd)
      : null;

  if (mode === "FILL" && avgFillPrice === null && currentMarkPrice === null) {
    issues.push("No execution fill price or mark price was extracted from the screenshot.");
  }
  if (mode === "QUOTE" && currentMarkPrice === null && avgFillPrice === null) {
    issues.push("No current option price (Last/Mark/Bid-Ask) was extracted from the screenshot.");
  }
  if (bid !== null && ask !== null && bid > 0 && ask > 0 && bid > ask) {
    issues.push(`Inverted Bid/Ask extracted (Bid ${bid} > Ask ${ask}).`);
  }

  const extracted: ExtractedExecutionFill = {
    screenshotType: w.screenshot_type,
    symbol,
    optionType: w.option_type,
    strike,
    shortStrike,
    expirationLabel: w.expiration_label?.trim() || null,
    expirationDate,
    action: w.action,
    quantity,
    avgFillPrice,
    currentMarkPrice,
    bid,
    ask,
    underlyingPrice,
    commissionUsd,
    orderType: w.order_type,
    delta,
    theta,
    ivPct,
    unrealizedPnlUsd:
      w.unrealized_pnl_usd !== null && Number.isFinite(w.unrealized_pnl_usd)
        ? w.unrealized_pnl_usd
        : null,
    fillTimestampLabel: w.fill_timestamp_label?.trim() || null,
    extractionConfidence: w.extraction_confidence,
    ocrNotes: w.ocr_notes.map((n) => n.trim()).filter(Boolean),
    normalizationWarnings: warnings,
  };

  const shouldFallback = issues.length > 0 || w.extraction_confidence === "low";

  return {
    ok: issues.length === 0,
    shouldFallback,
    issues,
    extracted,
  };
}
