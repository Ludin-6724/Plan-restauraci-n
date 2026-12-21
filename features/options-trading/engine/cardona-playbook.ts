import type {
  CardonaSetupId,
  ChartTimeframe,
  StagedExitPlan,
  TradeDirection,
  TradeHorizon,
} from "../types";

export const CARDONA_PLAYBOOK_VERSION = "cardona-1.0.0";

/**
 * Personal hard rule: no option trade with fewer than 15 calendar days to expiration.
 * Cardona's notes allow 7–15 DTE for short signals; the user's rule overrides that floor.
 */
export const MIN_TRADE_DTE = 15;

/**
 * "Seminario Creando Riqueza" reference table.
 * - premium: cheap OTM premium the seminar looks for. It is calibrated for 0–2 DTE options,
 *   so it is informational only under the 15-DTE rule (a 15+ DTE contract costs more).
 * - minSignalVolume: candle volume the seminar treats as a "volume" candle.
 * - pm40DistanceUsd: dollars between price and the 40-period average the notes use as
 *   "far" (zona cara / zona barata). Regime-dependent: $10 on SPY at 400 is not $10 at 700.
 */
export interface CardonaTickerParams {
  premium: [number, number];
  minSignalVolume: number;
  pm40DistanceUsd: [number, number];
}

export const CARDONA_TICKER_PARAMS: Record<string, CardonaTickerParams> = {
  SPY: { premium: [0.25, 0.3], minSignalVolume: 20_000_000, pm40DistanceUsd: [10, 10] },
  QQQ: { premium: [0.25, 0.3], minSignalVolume: 20_000_000, pm40DistanceUsd: [10, 10] },
  META: { premium: [0.45, 0.8], minSignalVolume: 3_000_000, pm40DistanceUsd: [40, 50] },
  AAPL: { premium: [0.45, 0.8], minSignalVolume: 20_000_000, pm40DistanceUsd: [2, 4] },
  AMZN: { premium: [0.6, 0.8], minSignalVolume: 16_000_000, pm40DistanceUsd: [7, 8] },
  NFLX: { premium: [0.6, 0.8], minSignalVolume: 10_000_000, pm40DistanceUsd: [5, 5] },
  TSLA: { premium: [2.0, 2.5], minSignalVolume: 15_000_000, pm40DistanceUsd: [8, 10] },
  TNA: { premium: [0.6, 0.8], minSignalVolume: 2_000_000, pm40DistanceUsd: [8, 13] },
  GLD: { premium: [0.6, 0.8], minSignalVolume: 2_000_000, pm40DistanceUsd: [2, 4] },
  CVX: { premium: [0.6, 0.8], minSignalVolume: 2_000_000, pm40DistanceUsd: [3, 5] },
  XOM: { premium: [0.6, 0.8], minSignalVolume: 4_000_000, pm40DistanceUsd: [3, 5] },
  NVDA: { premium: [0.6, 0.8], minSignalVolume: 120_000_000, pm40DistanceUsd: [6, 9] },
  PLTR: { premium: [0.6, 0.8], minSignalVolume: 25_000_000, pm40DistanceUsd: [8, 10] },
  MRNA: { premium: [0.6, 0.8], minSignalVolume: 2_000_000, pm40DistanceUsd: [12, 15] },
  SLV: { premium: [0.1, 0.2], minSignalVolume: 10_000_000, pm40DistanceUsd: [1, 2] },
  USO: { premium: [0.1, 0.2], minSignalVolume: 1_000_000, pm40DistanceUsd: [2, 3] },
  BAC: { premium: [0.1, 0.2], minSignalVolume: 10_000_000, pm40DistanceUsd: [1, 2] },
};

/** Percent fallbacks when the ticker is not in the seminar table or prices are missing. */
export const ZONE_FAR_PCT = {
  intraday: 1.5,
  daily: 4.0,
} as const;

export const HANGER_MIN_WICK_TO_BODY = 1.8;
export const HAMMER_MIN_WICK_TO_BODY = 2;
export const VOLUME_SPIKE_RATIO = 1.8;
export const MARKET_FILTER_FAR_PCT = 4.0;

export const SETUP_LABELS: Record<CardonaSetupId, string> = {
  HANGER_PUT: "Hanger en techo (put)",
  FIRST_RED_PUT: "Primera vela roja + ruptura del piso del gap (put)",
  STRONG_CEILING_PUT: "Techo fuerte en el diario (put)",
  PM40_PULLBACK_CALL: "Caída normal al promedio de 40 (call)",
  CEILING_BREAKOUT_CALL: "Ruptura del techo (call)",
  STRONG_FLOOR_CALL: "Piso fuerte en el diario (call)",
};

export const SETUP_DIRECTION: Record<CardonaSetupId, TradeDirection> = {
  HANGER_PUT: "BEARISH",
  FIRST_RED_PUT: "BEARISH",
  STRONG_CEILING_PUT: "BEARISH",
  PM40_PULLBACK_CALL: "BULLISH",
  CEILING_BREAKOUT_CALL: "BULLISH",
  STRONG_FLOOR_CALL: "BULLISH",
};

export interface SetupClock {
  horizon: TradeHorizon;
  dteRange: [number, number];
  expectedMove: string;
}

/** DTE floors respect MIN_TRADE_DTE; ranges follow "el plazo de la señal manda". */
export const CLOCK_SHORT: SetupClock = {
  horizon: "SHORT",
  dteRange: [MIN_TRADE_DTE, 21],
  expectedMove: "2–5 días",
};
export const CLOCK_FAST: SetupClock = {
  horizon: "INTRADAY",
  dteRange: [MIN_TRADE_DTE, 21],
  expectedMove: "1–3 días",
};
export const CLOCK_WEEKLY: SetupClock = {
  horizon: "SWING",
  dteRange: [22, 35],
  expectedMove: "2–4 semanas",
};
export const CLOCK_MONTHS: SetupClock = {
  horizon: "SWING",
  dteRange: [45, 90],
  expectedMove: "2–4 meses (rompió el promedio de 200)",
};

export function isDailyOrHigher(tf: ChartTimeframe): boolean {
  return tf === "D1" || tf === "W1";
}

export function isHourlyLike(tf: ChartTimeframe): boolean {
  return tf === "H1" || tf === "M30" || tf === "H4";
}

/**
 * Seminar staged exits. Bearish 30/60/10 at +30/+60/+100 (weighted 55%),
 * bullish 50/40/10 at +50/+80/+100 (weighted 67%). Only if every tranche hits.
 */
export function buildStagedExitPlan(direction: TradeDirection): StagedExitPlan {
  const tranches =
    direction === "BEARISH"
      ? [
          { sharePct: 30, targetGainPct: 30 },
          { sharePct: 60, targetGainPct: 60 },
          { sharePct: 10, targetGainPct: 100 },
        ]
      : [
          { sharePct: 50, targetGainPct: 50 },
          { sharePct: 40, targetGainPct: 80 },
          { sharePct: 10, targetGainPct: 100 },
        ];
  const weightedReturnPct = Math.round(
    tranches.reduce((acc, t) => acc + (t.sharePct / 100) * t.targetGainPct, 0)
  );
  return {
    tranches,
    weightedReturnPct,
    candleExit:
      direction === "BEARISH"
        ? "Sal del put con un martillo verde o una vela verde de volumen que rompa el techo."
        : "Sal del call con una vela roja que rompa el piso del gap o el piso del canal.",
    timeStop:
      "Si en 5 días hábiles el subyacente no recorrió la mitad del objetivo, cierra. No lo lleves al vencimiento.",
  };
}
