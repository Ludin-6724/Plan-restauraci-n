import type {
  CardonaSetupId,
  ChartCandleFacts,
  ChartFacts,
  ChartSetupAnalysis,
  ChartTrendItem,
  MarketBias,
  MarketFilterResult,
  SetupCondition,
  SetupEvaluation,
  SetupGrade,
  SetupUserInputs,
  TradeDirection,
  TrendDiagnosis,
} from "../types";
import {
  CARDONA_PLAYBOOK_VERSION,
  CARDONA_TICKER_PARAMS,
  CLOCK_FAST,
  CLOCK_MONTHS,
  CLOCK_SHORT,
  CLOCK_WEEKLY,
  HAMMER_MIN_WICK_TO_BODY,
  HANGER_MIN_WICK_TO_BODY,
  MARKET_FILTER_FAR_PCT,
  SETUP_DIRECTION,
  SETUP_LABELS,
  VOLUME_SPIKE_RATIO,
  ZONE_FAR_PCT,
  buildStagedExitPlan,
  isDailyOrHigher,
  isHourlyLike,
  type SetupClock,
} from "./cardona-playbook";
import { roundTo } from "./number-normalizer";

// ---------------------------------------------------------------------------
// Three-valued logic: true / false / null (= not visible, needs confirmation)
// ---------------------------------------------------------------------------
type Tri = boolean | null;

const triAnd = (...v: Tri[]): Tri =>
  v.some((x) => x === false) ? false : v.some((x) => x === null) ? null : true;
const triOr = (...v: Tri[]): Tri =>
  v.some((x) => x === true) ? true : v.some((x) => x === null) ? null : false;
const triNot = (v: Tri): Tri => (v === null ? null : !v);

function relIs(rel: string, ...accepted: string[]): Tri {
  if (rel === "NOT_VISIBLE") return null;
  return accepted.includes(rel);
}

function cond(
  id: string,
  label: string,
  kind: SetupCondition["kind"],
  value: Tri,
  detail?: string
): SetupCondition {
  return {
    id,
    label,
    kind,
    status: value === true ? "MET" : value === false ? "UNMET" : "UNKNOWN",
    ...(detail ? { detail } : {}),
  };
}

// ---------------------------------------------------------------------------
// Fact helpers
// ---------------------------------------------------------------------------
export function distanceToSma40(f: ChartFacts): {
  usd: number | null;
  pct: number | null;
  far: Tri;
} {
  if (f.lastClose !== null && f.sma40 !== null) {
    const usd = roundTo(f.lastClose - f.sma40, 2);
    const pct = roundTo((usd / f.sma40) * 100, 2);
    let far: boolean;
    if (isDailyOrHigher(f.timeframe)) {
      far = Math.abs(pct) >= ZONE_FAR_PCT.daily;
    } else {
      const params = CARDONA_TICKER_PARAMS[f.symbol];
      far = params ? Math.abs(usd) >= params.pm40DistanceUsd[0] : Math.abs(pct) >= ZONE_FAR_PCT.intraday;
    }
    return { usd, pct, far };
  }
  if (f.priceVsSma40 === "TOUCHING") return { usd: null, pct: null, far: false };
  return { usd: null, pct: null, far: f.farFromSma40 };
}

const isHanger = (c: ChartCandleFacts): Tri =>
  c.color === "GREEN"
    ? false
    : c.upperWickToBody === null
      ? null
      : c.upperWickToBody >= HANGER_MIN_WICK_TO_BODY;

const isHammer = (c: ChartCandleFacts): Tri =>
  c.color !== "GREEN"
    ? false
    : c.lowerWickToBody === null
      ? null
      : c.lowerWickToBody >= HAMMER_MIN_WICK_TO_BODY;

const hangerPresent = (f: ChartFacts): Tri =>
  f.candlePattern === "HANGER" || f.recentHangerWithin5Bars === true
    ? true
    : triOr(isHanger(f.lastCandle), isHanger(f.previousCandle));

const hammerPresent = (f: ChartFacts): Tri =>
  f.candlePattern === "HAMMER" ? true : triOr(isHammer(f.lastCandle), isHammer(f.previousCandle));

function volumeSpike(f: ChartFacts): Tri {
  if (f.volumeVsPreviousRatio !== null && f.volumeVsPreviousRatio >= VOLUME_SPIKE_RATIO) return true;
  if (f.volumeVsAverage === "HIGH") return true;
  if (f.volumeVsAverage === "NOT_VISIBLE" && f.volumeVsPreviousRatio === null) return null;
  return false;
}

function seminarVolume(f: ChartFacts): Tri {
  const params = CARDONA_TICKER_PARAMS[f.symbol];
  if (!params || f.lastCandle.volume === null) return null;
  return f.lastCandle.volume >= params.minSignalVolume;
}

function bearishInvalidation(f: ChartFacts): number | null {
  const highs = [f.lastCandle.high, f.previousCandle.high].filter((v): v is number => v !== null);
  if (highs.length === 0 || f.lastClose === null) return null;
  const level = Math.max(...highs);
  return level > f.lastClose ? roundTo(level, 2) : null;
}

function bullishInvalidation(f: ChartFacts): number | null {
  const lows = [f.lastCandle.low, f.previousCandle.low].filter((v): v is number => v !== null);
  if (lows.length === 0 || f.lastClose === null) return null;
  const level = Math.min(...lows);
  return level < f.lastClose ? roundTo(level, 2) : null;
}

function bearishTarget(f: ChartFacts): number | null {
  if (f.lastClose === null) return null;
  if (f.sma40 !== null && f.sma40 < f.lastClose) return roundTo(f.sma40, 2);
  if (f.floorPrice !== null && f.floorPrice < f.lastClose) return roundTo(f.floorPrice, 2);
  return null;
}

function bullishTarget(s: ChartFacts, c: ChartFacts | null): number | null {
  if (s.lastClose === null) return null;
  if (s.ceilingPrice !== null && s.ceilingPrice > s.lastClose) return roundTo(s.ceilingPrice, 2);
  if (c?.ceilingPrice !== null && c?.ceilingPrice !== undefined && c.ceilingPrice > s.lastClose) {
    return roundTo(c.ceilingPrice, 2);
  }
  return null;
}

function optionalOscillators(f: ChartFacts, direction: TradeDirection): SetupCondition[] {
  const out: SetupCondition[] = [];
  out.push(
    cond(
      "seminar_volume",
      "Volumen de la vela ≥ referencia del seminario para este ticker",
      "OPTIONAL",
      seminarVolume(f)
    )
  );
  if (f.mfiValue !== null) {
    out.push(
      cond(
        "mfi_extreme",
        direction === "BEARISH" ? "MFI ≥ 80 (agotamiento comprador)" : "MFI ≤ 20 (agotamiento vendedor)",
        "OPTIONAL",
        direction === "BEARISH" ? f.mfiValue >= 80 : f.mfiValue <= 20,
        `MFI ${f.mfiValue.toFixed(0)}`
      )
    );
  }
  if (f.bollingerPosition !== "NOT_VISIBLE") {
    out.push(
      cond(
        "bollinger_extreme",
        direction === "BEARISH" ? "Vela en o sobre la banda superior" : "Vela en o bajo la banda inferior",
        "OPTIONAL",
        direction === "BEARISH"
          ? ["AT_UPPER", "ABOVE_UPPER"].includes(f.bollingerPosition)
          : ["AT_LOWER", "BELOW_LOWER"].includes(f.bollingerPosition)
      )
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Grading
// ---------------------------------------------------------------------------
const GRADE_ORDER: SetupGrade[] = ["A", "B", "C", "NO_SETUP"];

export function downgrade(grade: SetupGrade, steps = 1): SetupGrade {
  if (grade === "NO_SETUP") return grade;
  const idx = Math.min(GRADE_ORDER.indexOf(grade) + steps, 2);
  return GRADE_ORDER[idx];
}

function capGrade(grade: SetupGrade, cap: SetupGrade): SetupGrade {
  if (grade === "NO_SETUP") return grade;
  return GRADE_ORDER.indexOf(grade) < GRADE_ORDER.indexOf(cap) ? cap : grade;
}

function gradeConditions(conditions: SetupCondition[], blockers: string[]): {
  grade: SetupGrade;
  score: number;
} {
  const confluence = conditions.filter((c) => c.kind === "CONFLUENCE");
  const met = confluence.filter((c) => c.status === "MET").length;
  const score = confluence.length > 0 ? roundTo(met / confluence.length, 2) : 1;
  const requiredOk = conditions
    .filter((c) => c.kind === "REQUIRED")
    .every((c) => c.status === "MET");
  if (blockers.length > 0 || !requiredOk) return { grade: "NO_SETUP", score };
  return { grade: score >= 0.75 ? "A" : score >= 0.5 ? "B" : "C", score };
}

interface RuleOutput {
  conditions: SetupCondition[];
  blockers: string[];
  warnings: string[];
  clock: SetupClock;
  capB?: boolean;
  target: number | null;
  invalidation: number | null;
}

// ---------------------------------------------------------------------------
// The five Cardona signals (+ strong floor/ceiling as the zone locator)
// ---------------------------------------------------------------------------
function ruleHangerPut(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  const hourlyZone = distanceToSma40(s);
  const hourlyZoneOk = triAnd(relIs(s.priceVsSma40, "ABOVE"), hourlyZone.far);
  const hourlyHanger = hangerPresent(s);

  const dailyZone = c ? distanceToSma40(c) : { usd: null, pct: null, far: null };
  const dailyZoneOk: Tri = c
    ? triOr(c.nearCeiling, triAnd(relIs(c.priceVsSma40, "ABOVE"), dailyZone.far))
    : false;
  const useDailyHanger =
    Boolean(c) &&
    !(hourlyHanger === true && hourlyZoneOk === true) &&
    hangerPresent(c!) === true &&
    dailyZoneOk === true;

  const active = useDailyHanger ? c! : s;
  const activeZone = useDailyHanger ? dailyZone : hourlyZone;
  const warnings: string[] = [];
  let clock = active.timeframe === "W1" ? CLOCK_WEEKLY : CLOCK_SHORT;
  if (c?.redCandlesBrokeSma200) {
    clock = CLOCK_MONTHS;
    warnings.push("Las rojas del diario rompieron el promedio de 200: el apunte habla de 2–4 meses de caída.");
  }
  if (c?.trendStructure === "HH_HL") {
    warnings.push("En tendencia alcista la caída no es inmediata: suele llegar 2–3 días después del hanger.");
  }
  if (useDailyHanger) {
    warnings.push("Hanger detectado en el gráfico Diario (contexto): espera confirmación de caída en 1H o apertura roja.");
  }

  const directHanger =
    active.candlePattern === "HANGER" ||
    isHanger(active.lastCandle) === true ||
    isHanger(active.previousCandle) === true;
  const lowVolume = active.volumeVsAverage === "LOW";
  const capB = lowVolume || (!directHanger && active.recentHangerWithin5Bars === true && volumeSpike(active) !== true);
  if (lowVolume) {
    warnings.push(
      "Volumen bajo en la vela actual: sin volumen vendedor confirmando, este Hanger queda limitado a Grado B."
    );
  } else if (!directHanger && active.recentHangerWithin5Bars === true) {
    warnings.push(
      "Hanger formado en las últimas 5 velas (no en la última): confirma que la caída mantiene volumen antes de entrar."
    );
  }

  const contextConfirms: Tri = useDailyHanger
    ? triOr(s.lastCandle.color === "RED", s.nearCeiling, hourlyHanger)
    : c
      ? triOr(
          c.nearCeiling,
          hangerPresent(c),
          relIs(c.priceVsSma200, "BELOW"),
          triAnd(relIs(c.priceVsSma40, "ABOVE"), dailyZone.far)
        )
      : null;

  return {
    conditions: [
      cond(
        "zona_cara",
        useDailyHanger
          ? "Techo / zona cara confirmada en el gráfico Diario"
          : "Zona cara: precio lejos y por encima del promedio de 40",
        "REQUIRED",
        useDailyHanger ? dailyZoneOk : hourlyZoneOk,
        activeZone.usd !== null
          ? `${activeZone.usd >= 0 ? "+" : ""}$${activeZone.usd} (${activeZone.pct}%) vs PM40`
          : undefined
      ),
      cond(
        "hanger",
        "Hanger: mecha superior ≥ 1.8× cuerpo (en últimas 5 velas de 1H o Diario)",
        "REQUIRED",
        hangerPresent(active)
      ),
      cond("near_ceiling", "Cerca del techo del canal / media mayor / máximos", "CONFLUENCE", active.nearCeiling),
      cond(
        "green_streak",
        "Venía de ~3–4 velas verdes que el hanger rechaza",
        "CONFLUENCE",
        active.greenStreakBeforeLast >= 3
      ),
      cond("volume_spike", "Volumen alto (~2× la vela anterior)", "CONFLUENCE", volumeSpike(active)),
      cond("red_close", "La última vela cerró roja", "CONFLUENCE", active.lastCandle.color === "RED"),
      cond(
        "daily_confirms",
        useDailyHanger ? "La hora acompaña la caída" : "El diario confirma el techo o tendencia bajista",
        "CONFLUENCE",
        contextConfirms
      ),
      ...optionalOscillators(active, "BEARISH"),
    ],
    blockers: [],
    warnings,
    clock,
    capB,
    target: bearishTarget(active),
    invalidation: bearishInvalidation(active) ?? (useDailyHanger ? bearishInvalidation(s) : null),
  };
}

function ruleFirstRedPut(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  const uptrend = s.sma20VsSma40 === "ABOVE";
  const warnings: string[] = [];
  if (uptrend) {
    warnings.push(
      "Canal alcista (2A): el put va contra la tendencia corta. Si el precio toca el PM20 o el PM40, el rebote es frecuente."
    );
  }
  return {
    conditions: [
      cond("hourly_chart", "Señal leída en el gráfico de la hora", "REQUIRED", isHourlyLike(s.timeframe)),
      cond(
        "below_gap_floor",
        "Vela roja final cerró con el cuerpo bajo el piso del gap",
        "REQUIRED",
        s.closedBelowGapFloor
      ),
      cond("red_close", "La última vela cerró roja", "REQUIRED", s.lastCandle.color === "RED"),
      cond(
        "gap_present",
        "Apertura con gap (primera vela roja 9:30–10:15)",
        "CONFLUENCE",
        s.gap === "NOT_VISIBLE" ? null : s.gap !== "NONE"
      ),
      cond("volume_spike", "Vela roja de volumen", "CONFLUENCE", volumeSpike(s)),
      cond(
        "below_pm40",
        "Precio bajo el PM40 y PM20 bajo PM40: la entrada más limpia (2B)",
        "CONFLUENCE",
        triAnd(relIs(s.sma20VsSma40, "BELOW"), relIs(s.priceVsSma40, "BELOW"))
      ),
      cond(
        "not_glued",
        "No está pegado al PM20/PM40 en canal alcista",
        "CONFLUENCE",
        uptrend ? triNot(triOr(relIs(s.priceVsSma20, "TOUCHING"), relIs(s.priceVsSma40, "TOUCHING"))) : true
      ),
      cond(
        "daily_bearish",
        "El diario acompaña (techo o máximos decrecientes)",
        "CONFLUENCE",
        c ? triOr(c.trendStructure === "LH_LL", c.nearCeiling, relIs(c.sma100VsSma200, "BELOW")) : null
      ),
      ...optionalOscillators(s, "BEARISH"),
    ],
    blockers: [],
    warnings,
    clock: CLOCK_FAST,
    capB: uptrend,
    target: bearishTarget(s),
    invalidation: bearishInvalidation(s),
  };
}

function ruleStrongCeilingPut(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  if (!c) {
    return {
      conditions: [cond("daily_chart", "Gráfico diario del ticker", "REQUIRED", null)],
      blockers: [],
      warnings: [],
      clock: CLOCK_SHORT,
      target: null,
      invalidation: null,
    };
  }
  const variantA = triAnd(relIs(c.sma100VsSma200, "BELOW"), relIs(c.priceVsSma100, "BELOW", "TOUCHING"));
  const variantB = triAnd(c.nearCeiling, hangerPresent(c));
  // Bear-market pullback under PM200 + PM40 without waiting weeks for lagging PM100 to cross PM200
  const variantC = triAnd(
    relIs(c.priceVsSma200, "BELOW"),
    relIs(c.priceVsSma40, "BELOW"),
    c.trendStructure === "LH_LL",
    triOr(
      c.nearCeiling,
      relIs(c.priceVsSma20, "TOUCHING"),
      s.nearCeiling,
      relIs(s.priceVsSma200, "TOUCHING"),
      triAnd(relIs(s.priceVsSma40, "ABOVE"), distanceToSma40(s).far)
    )
  );
  const warnings: string[] = [
    "Techo fuerte: el método espera 3–5 días de caída y dice que aparece cada 3–4 meses.",
  ];
  let clock: SetupClock = { ...CLOCK_SHORT, expectedMove: "3–5 días" };
  if (c.redCandlesBrokeSma200) {
    clock = CLOCK_MONTHS;
    warnings.push("Las rojas rompieron el PM200: cambia a un horizonte de 2–4 meses.");
  }
  const lowVolumeBoth = c.volumeVsAverage === "LOW" && s.volumeVsAverage === "LOW";
  const capB = lowVolumeBoth;
  if (lowVolumeBoth) {
    warnings.push(
      "Volumen bajo en Diario y 1H: rebote bajista identificado, pero limitado a Grado B hasta que aparezca volumen vendedor."
    );
  }
  return {
    conditions: [
      cond("daily_chart", "Gráfico diario o semanal del ticker", "REQUIRED", isDailyOrHigher(c.timeframe)),
      cond(
        "strong_ceiling",
        "Techo fuerte: PM200 sobre PM100, techo con hanger, o rebote bajista bajo PM200 y PM40",
        "REQUIRED",
        triOr(variantA, variantB, variantC)
      ),
      cond("daily_red", "La vela diaria cerró roja", "CONFLUENCE", c.lastCandle.color === "RED"),
      cond("daily_volume", "Volumen alto en el diario o en 1H", "CONFLUENCE", triOr(volumeSpike(c), volumeSpike(s))),
      cond(
        "hourly_confirms",
        "La hora confirma (roja o hanger)",
        "CONFLUENCE",
        triOr(s.lastCandle.color === "RED", hangerPresent(s))
      ),
      cond(
        "daily_context",
        "Contexto: máximos decrecientes o precio estirado lejos del PM40",
        "CONFLUENCE",
        triOr(c.trendStructure === "LH_LL", triAnd(relIs(c.priceVsSma40, "ABOVE"), distanceToSma40(c).far))
      ),
      ...optionalOscillators(c, "BEARISH"),
    ],
    blockers: [],
    warnings,
    clock,
    capB,
    target: bearishTarget(c) ?? bearishTarget(s),
    invalidation: bearishInvalidation(c) ?? bearishInvalidation(s),
  };
}

function rulePm40PullbackCall(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  const blockers: string[] = [];
  if (c?.redCandlesBrokeSma200) {
    blockers.push("Las rojas del diario rompieron el PM200: ya no es un rebote, es una caída de meses. El call no cabe.");
  }
  return {
    conditions: [
      cond("pm20_over_pm40", "En la hora el PM20 va sobre el PM40 (sesgo alcista)", "REQUIRED", relIs(s.sma20VsSma40, "ABOVE")),
      cond(
        "daily_pm100_over_pm200",
        "En el diario el PM100 va sobre el PM200",
        "REQUIRED",
        c ? relIs(c.sma100VsSma200, "ABOVE") : null
      ),
      cond(
        "held_pm40",
        "La caída no rompió el PM40 (piso)",
        "REQUIRED",
        relIs(s.priceVsSma40, "ABOVE", "TOUCHING")
      ),
      cond(
        "green_breaks_ceiling",
        "Vela verde de volumen cerró sobre el techo del canal corto",
        "REQUIRED",
        triAnd(s.lastCandle.color === "GREEN", s.closedAboveCeiling)
      ),
      cond(
        "red_streak",
        "2–3 velas rojas rompieron el PM20",
        "CONFLUENCE",
        s.redStreakBeforeLast >= 2 && s.redStreakBeforeLast <= 4
      ),
      cond("hammer", "Martillo verde en el piso", "CONFLUENCE", hammerPresent(s)),
      cond("volume_spike", "Volumen alto en la vela verde", "CONFLUENCE", volumeSpike(s)),
      cond(
        "daily_above_pm100",
        "En el diario las velas están sobre el PM100",
        "CONFLUENCE",
        c ? relIs(c.priceVsSma100, "ABOVE") : null
      ),
      ...optionalOscillators(s, "BULLISH"),
    ],
    blockers,
    warnings: [],
    clock: { ...CLOCK_FAST, expectedMove: "1–2 días de rebote" },
    target: bullishTarget(s, c),
    invalidation: bullishInvalidation(s),
  };
}

function ruleCeilingBreakoutCall(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  const blockers: string[] = [];
  if (c?.redCandlesBrokeSma200) {
    blockers.push("Las rojas del diario rompieron el PM200: el call de corto plazo no cabe.");
  }
  return {
    conditions: [
      cond("closed_above_ceiling", "Vela cerrada por encima del techo trazado", "REQUIRED", s.closedAboveCeiling),
      cond("green_close", "La vela de ruptura es verde", "REQUIRED", s.lastCandle.color === "GREEN"),
      cond("volume_spike", "Ruptura con volumen", "REQUIRED", volumeSpike(s)),
      cond("came_from_fall", "Venía de una caída (2+ rojas a los promedios)", "CONFLUENCE", s.redStreakBeforeLast >= 2),
      cond("hammer", "Martillo verde antes de la ruptura", "CONFLUENCE", hammerPresent(s)),
      cond(
        "daily_bullish",
        "En el diario el PM100 va sobre el PM200",
        "CONFLUENCE",
        c ? relIs(c.sma100VsSma200, "ABOVE") : null
      ),
      ...optionalOscillators(s, "BULLISH"),
    ],
    blockers,
    warnings: ["Una ruptura de una hora se deshace con facilidad en la hora siguiente: solo cuenta con la vela cerrada."],
    clock: isDailyOrHigher(s.timeframe) ? { ...CLOCK_SHORT, expectedMove: "2–4 días" } : CLOCK_FAST,
    target: bullishTarget(s, c),
    invalidation: bullishInvalidation(s),
  };
}

function ruleStrongFloorCall(s: ChartFacts, c: ChartFacts | null): RuleOutput {
  if (!c) {
    return {
      conditions: [cond("daily_chart", "Gráfico diario del ticker", "REQUIRED", null)],
      blockers: [],
      warnings: [],
      clock: CLOCK_SHORT,
      target: null,
      invalidation: null,
    };
  }
  const blockers: string[] = [];
  if (c.redCandlesBrokeSma200) {
    blockers.push("Las rojas rompieron el PM200: el piso cedió.");
  }
  return {
    conditions: [
      cond("daily_chart", "Gráfico diario o semanal del ticker", "REQUIRED", isDailyOrHigher(c.timeframe)),
      cond("pm100_over_pm200", "PM100 todavía sobre el PM200", "REQUIRED", relIs(c.sma100VsSma200, "ABOVE")),
      cond(
        "touches_floor",
        "El diario toca el PM100 o el PM200 (piso fuerte)",
        "REQUIRED",
        triOr(relIs(c.priceVsSma100, "TOUCHING"), relIs(c.priceVsSma200, "TOUCHING"), c.nearFloor)
      ),
      cond("daily_hammer", "Martillo en el piso del diario", "REQUIRED", hammerPresent(c)),
      cond("daily_fall", "Venía de una caída (2+ rojas)", "CONFLUENCE", c.redStreakBeforeLast >= 2),
      cond("daily_volume", "Volumen alto en el diario", "CONFLUENCE", volumeSpike(c)),
      cond("hourly_green", "La hora cerró verde", "CONFLUENCE", s.lastCandle.color === "GREEN"),
      cond("hourly_breaks_ceiling", "La hora rompió su techo corto", "CONFLUENCE", s.closedAboveCeiling),
      ...optionalOscillators(c, "BULLISH"),
    ],
    blockers,
    warnings: [],
    clock: { ...CLOCK_SHORT, expectedMove: "2–5 días" },
    target: bullishTarget(s, c),
    invalidation: bullishInvalidation(c),
  };
}

const RULES: Record<CardonaSetupId, (s: ChartFacts, c: ChartFacts | null) => RuleOutput> = {
  HANGER_PUT: ruleHangerPut,
  FIRST_RED_PUT: ruleFirstRedPut,
  STRONG_CEILING_PUT: ruleStrongCeilingPut,
  PM40_PULLBACK_CALL: rulePm40PullbackCall,
  CEILING_BREAKOUT_CALL: ruleCeilingBreakoutCall,
  STRONG_FLOOR_CALL: ruleStrongFloorCall,
};

// ---------------------------------------------------------------------------
// SPY filter
// ---------------------------------------------------------------------------
export function evaluateMarketFilter(signalSymbol: string, market: ChartFacts | null): MarketFilterResult {
  if (signalSymbol === "SPY") {
    return { status: "NEUTRAL", detail: "El ticker es el SPY: el filtro de mercado es el propio gráfico." };
  }
  if (!market) {
    return {
      status: "NOT_PROVIDED",
      detail: "Sin gráfico diario del SPY. Antes de un call de una acción, el método mira el SPY.",
    };
  }
  const dist =
    market.lastClose !== null && market.sma40 !== null
      ? ((market.lastClose - market.sma40) / market.sma40) * 100
      : null;
  const farAbove =
    relIs(market.priceVsSma40, "ABOVE") === true &&
    (dist !== null ? dist >= MARKET_FILTER_FAR_PCT : market.farFromSma40 === true);

  if (farAbove && market.lastCandle.color === "RED") {
    return {
      status: "BLOCKS_CALLS",
      detail: "El SPY está lejos sobre su PM40 y empieza a caer: zona cara, el resto del mercado suele caer con él.",
    };
  }
  const belowBearishMas =
    relIs(market.priceVsSma200, "BELOW") === true ||
    (relIs(market.priceVsSma40, "BELOW") === true &&
      (relIs(market.priceVsSma100, "BELOW") === true ||
        relIs(market.sma20VsSma40, "BELOW") === true ||
        market.trendStructure === "LH_LL"));
  if (belowBearishMas) {
    return {
      status: "SUPPORTS_PUTS",
      detail:
        "El SPY está en tendencia bajista debajo de sus promedios (PM40/PM100/PM200): el mercado favorece PUTS y los CALLS van contra tendencia.",
    };
  }
  if (
    relIs(market.sma100VsSma200, "ABOVE") === true &&
    relIs(market.priceVsSma40, "ABOVE") === true &&
    market.lastCandle.color === "GREEN" &&
    !farAbove
  ) {
    return { status: "SUPPORTS_CALLS", detail: "El SPY sube ordenado sobre sus promedios." };
  }
  if (
    relIs(market.sma20VsSma40, "ABOVE") === true &&
    relIs(market.priceVsSma40, "ABOVE") === true &&
    market.trendStructure === "HH_HL" &&
    !farAbove
  ) {
    return { status: "SUPPORTS_CALLS", detail: "El SPY mantiene tendencia alcista sobre PM20 y PM40." };
  }
  return { status: "NEUTRAL", detail: "El SPY no da una dirección clara de mercado." };
}

// ---------------------------------------------------------------------------
// Deterministic 3-chart trend diagnosis (answers: Calls, Puts, or Wait?)
// ---------------------------------------------------------------------------
function diagnoseSingleChart(f: ChartFacts): ChartTrendItem {
  let bull = 0;
  let bear = 0;
  const notes: string[] = [];

  if (f.sma20VsSma40 === "ABOVE") bull += 1;
  else if (f.sma20VsSma40 === "BELOW") bear += 1;

  if (f.sma100VsSma200 === "ABOVE") bull += 2;
  else if (f.sma100VsSma200 === "BELOW") bear += 2;

  if (f.priceVsSma40 === "ABOVE") {
    bull += 1;
    notes.push(distanceToSma40(f).far === true ? "lejos sobre PM40 (zona cara)" : "sobre PM40");
  } else if (f.priceVsSma40 === "BELOW") {
    bear += 1;
    notes.push("bajo PM40");
  } else if (f.priceVsSma40 === "TOUCHING") {
    notes.push("tocando PM40");
  }

  if (f.priceVsSma100 === "ABOVE") {
    bull += 1;
    notes.push("sobre PM100");
  } else if (f.priceVsSma100 === "BELOW") {
    bear += 1;
    notes.push("bajo PM100");
  }

  if (f.priceVsSma200 === "ABOVE") {
    bull += 2;
    notes.push("sobre PM200");
  } else if (f.priceVsSma200 === "BELOW") {
    bear += 2;
    notes.push("bajo PM200");
  }

  if (f.trendStructure === "HH_HL") {
    bull += 2;
    notes.push("máximos crecientes");
  } else if (f.trendStructure === "LH_LL") {
    bear += 2;
    notes.push("máximos decrecientes");
  } else if (f.trendStructure === "RANGE") {
    notes.push("en rango");
  }

  if (f.nearCeiling) notes.push("cerca de techo");
  if (f.nearFloor) notes.push("cerca de piso");

  const bias: MarketBias = bull > bear ? "BULLISH" : bear > bull ? "BEARISH" : "MIXED";
  return {
    slot: f.slot,
    symbol: f.symbol,
    timeframe: f.timeframe,
    bias,
    summary: notes.length > 0 ? notes.slice(0, 3).join(" · ") : "Sin medias claras visibles",
  };
}

function summarizeSideDecision(side: "PUT" | "CALL", ev: SetupEvaluation | null): string {
  if (!ev) return `No se evaluaron señales de ${side}.`;
  if (ev.grade === "A" || ev.grade === "B") {
    return `${side} válido: ${ev.label} (Grado ${ev.grade}, ${Math.round(ev.score * 100)}% confluencia).`;
  }
  if (ev.blockers.length > 0) {
    return `Bloqueado para ${side}: ${ev.blockers[0]}`;
  }
  const missingReq = ev.conditions
    .filter((c) => c.kind === "REQUIRED" && c.status !== "MET")
    .map((c) => c.label);
  if (missingReq.length > 0) {
    return `Sin entrada en ${side} (${ev.label}): falta ${missingReq.slice(0, 2).join(" y ")}.`;
  }
  return `${ev.label} solo alcanza grado C (${Math.round(ev.score * 100)}%): faltan confirmaciones de confluencia.`;
}

function buildTrendDiagnosis(params: {
  signal: ChartFacts;
  context: ChartFacts | null;
  market: ChartFacts | null;
  marketFilter: MarketFilterResult;
  evaluations: SetupEvaluation[];
}): TrendDiagnosis {
  const perChart: ChartTrendItem[] = [diagnoseSingleChart(params.signal)];
  if (params.context) perChart.push(diagnoseSingleChart(params.context));
  if (params.market) perChart.push(diagnoseSingleChart(params.market));

  // Weighted vote: Daily context (2.0) + SPY market (1.5) + Hourly signal (1.0)
  // Nuance: hourly overextended above PM40 against a bearish daily/SPY is a bounce into a ceiling (favors PUTS).
  let bullScore = 0;
  let bearScore = 0;
  for (const item of perChart) {
    const w = item.slot === "CONTEXT" ? 2 : item.slot === "MARKET" ? 1.5 : 1;
    if (item.bias === "BULLISH") bullScore += w;
    else if (item.bias === "BEARISH") bearScore += w;
  }
  if (params.marketFilter.status === "BLOCKS_CALLS" || params.marketFilter.status === "SUPPORTS_PUTS") {
    bearScore += 1;
  } else if (params.marketFilter.status === "SUPPORTS_CALLS") {
    bullScore += 1;
  }

  const signalFarAbove =
    params.signal.priceVsSma40 === "ABOVE" && distanceToSma40(params.signal).far === true;
  const higherTimeframesBearish = perChart.some(
    (c) => (c.slot === "CONTEXT" || c.slot === "MARKET") && c.bias === "BEARISH"
  );
  if (signalFarAbove && higherTimeframesBearish) {
    bearScore += 1.5;
  }

  const overallBias: MarketBias =
    bearScore - bullScore >= 1
      ? "BEARISH"
      : bullScore - bearScore >= 1
        ? "BULLISH"
        : "MIXED";

  const bestPut = params.evaluations.find((e) => e.direction === "BEARISH") ?? null;
  const bestCall = params.evaluations.find((e) => e.direction === "BULLISH") ?? null;

  const preferredSide: TrendDiagnosis["preferredSide"] =
    overallBias === "BEARISH" ? "PUT" : overallBias === "BULLISH" ? "CALL" : "WAIT";

  const headline =
    overallBias === "BEARISH"
      ? signalFarAbove
        ? "Tendencia de fondo BAJISTA con rebote estirado en 1H: prioriza PUTS en techo, evita perseguir Calls."
        : "Tendencia BAJISTA en tus capturas: prioriza buscar señales de PUT."
      : overallBias === "BULLISH"
        ? "Tendencia ALCISTA en tus capturas: prioriza buscar señales de CALL en piso/pullback."
        : "Temporalidades en conflicto o lateral: no hay sesgo claro todavía; espera definición.";

  let whatToWaitFor: string;
  if (bestPut && (bestPut.grade === "A" || bestPut.grade === "B")) {
    whatToWaitFor = `Señal PUT activa (${bestPut.label}). Pasa al Paso 2 y captura la cadena de ${bestPut.dteRange[0]}–${bestPut.dteRange[1]} DTE.`;
  } else if (bestCall && (bestCall.grade === "A" || bestCall.grade === "B")) {
    whatToWaitFor = `Señal CALL activa (${bestCall.label}). Pasa al Paso 2 y captura la cadena de ${bestCall.dteRange[0]}–${bestCall.dteRange[1]} DTE.`;
  } else if (overallBias === "BEARISH") {
    whatToWaitFor =
      "Sesgo bajista confirmado, pero falta el gatillo de entrada: espera en 1H un Hanger rojo en techo con volumen (cola superior ≥ 2× cuerpo) o una vela roja cerrada que rompa el piso del gap / soporte con volumen.";
  } else if (overallBias === "BULLISH") {
    whatToWaitFor =
      "Sesgo alcista confirmado, pero falta el gatillo: espera caída ordenada al PM40 con martillo verde y vela verde de volumen que cierre sobre el techo corto.";
  } else {
    whatToWaitFor =
      "Espera a que el gráfico de 1H se alinee con el Diario y el SPY antes de buscar entrada.";
  }

  return {
    overallBias,
    preferredSide,
    headline,
    perChart,
    bestPutId: bestPut?.setupId ?? null,
    bestCallId: bestCall?.setupId ?? null,
    whyNotPut: summarizeSideDecision("PUT", bestPut),
    whyNotCall: summarizeSideDecision("CALL", bestCall),
    whatToWaitFor,
  };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------
export function evaluateCardonaSetups(params: {
  facts: ChartFacts[];
  inputs: SetupUserInputs;
}): ChartSetupAnalysis {
  const signal = params.facts.find((f) => f.slot === "SIGNAL") ?? null;
  const context = params.facts.find((f) => f.slot === "CONTEXT") ?? null;
  const market = params.facts.find((f) => f.slot === "MARKET") ?? null;

  if (!signal) {
    return {
      playbookVersion: CARDONA_PLAYBOOK_VERSION,
      symbol: "",
      evaluations: [],
      best: null,
      globalBlockers: ["Falta el gráfico de señal (la hora del ticker)."],
      globalWarnings: [],
      marketFilter: { status: "NOT_PROVIDED", detail: "Sin gráficos." },
    };
  }

  const globalBlockers: string[] = [];
  const globalWarnings: string[] = [];

  if (!params.inputs.signalCandleClosed) {
    globalBlockers.push("La vela todavía no cerró. No se compra una vela que se está formando: espera la vela final.");
  } else if (signal.lastCandleStillForming === true) {
    globalWarnings.push("La lectura del gráfico sugiere que la última vela sigue en formación. Confirma que ya cerró.");
  }
  if (context && context.symbol && context.symbol !== signal.symbol) {
    globalBlockers.push(
      `El gráfico de contexto es de ${context.symbol} y el de señal de ${signal.symbol}. Deben ser del mismo ticker.`
    );
  }
  if (market && market.symbol !== "SPY") {
    globalWarnings.push(`El gráfico de mercado es de ${market.symbol}; el filtro del método usa el SPY.`);
  }
  for (const f of params.facts) {
    if (f.extractionConfidence === "low") {
      globalWarnings.push(`Lectura de baja confianza en el gráfico ${f.slot}: revisa el checklist antes de decidir.`);
    }
  }
  if (params.inputs.eventWithinOptionLife) {
    globalWarnings.push(
      "Hay Fed, IPC, empleo o resultados dentro de la vida de la opción: el evento manda más que la vela. Baja el tamaño o salta."
    );
  }

  const marketFilter = evaluateMarketFilter(signal.symbol, market);

  const evaluations: SetupEvaluation[] = (Object.keys(RULES) as CardonaSetupId[]).map((setupId) => {
    const direction = SETUP_DIRECTION[setupId];
    const rule = RULES[setupId](signal, context);
    const blockers = [...globalBlockers, ...rule.blockers];
    const warnings = [...rule.warnings];

    if (direction === "BULLISH" && marketFilter.status === "BLOCKS_CALLS") {
      blockers.push(marketFilter.detail);
    }

    const graded = gradeConditions(rule.conditions, blockers);
    let grade = graded.grade;
    const { score } = graded;

    if (rule.capB) grade = capGrade(grade, "B");
    if (direction === "BULLISH" && marketFilter.status === "NOT_PROVIDED") {
      grade = capGrade(grade, "B");
      if (grade !== "NO_SETUP") warnings.push("Sube el diario del SPY para poder calificar este call como A.");
    }
    if (direction === "BEARISH" && marketFilter.status === "SUPPORTS_CALLS") {
      grade = downgrade(grade);
      if (grade !== "NO_SETUP") warnings.push("El SPY sube ordenado: este put va contra el mercado.");
    }
    if (direction === "BULLISH" && marketFilter.status === "SUPPORTS_PUTS") {
      grade = downgrade(grade);
      if (grade !== "NO_SETUP") warnings.push("El SPY está en tendencia bajista: este call va contra el mercado.");
    }
    if (params.inputs.eventWithinOptionLife) grade = downgrade(grade);

    return {
      setupId,
      label: SETUP_LABELS[setupId],
      direction,
      grade,
      score,
      conditions: rule.conditions,
      blockers,
      warnings,
      suggestedHorizon: rule.clock.horizon,
      dteRange: rule.clock.dteRange,
      expectedMove: rule.clock.expectedMove,
      targetUnderlyingPrice: rule.target,
      invalidationUnderlyingPrice: rule.invalidation,
      exitPlan: buildStagedExitPlan(direction),
    };
  });

  const rank = (e: SetupEvaluation) => GRADE_ORDER.indexOf(e.grade);
  const requiredMetShare = (e: SetupEvaluation) => {
    const req = e.conditions.filter((c) => c.kind === "REQUIRED");
    return req.length ? req.filter((c) => c.status === "MET").length / req.length : 0;
  };
  evaluations.sort(
    (a, b) => rank(a) - rank(b) || requiredMetShare(b) - requiredMetShare(a) || b.score - a.score
  );

  const best = evaluations.find((e) => e.grade !== "NO_SETUP") ?? null;
  const trendDiagnosis = buildTrendDiagnosis({
    signal,
    context,
    market,
    marketFilter,
    evaluations,
  });

  return {
    playbookVersion: CARDONA_PLAYBOOK_VERSION,
    symbol: signal.symbol,
    evaluations,
    best,
    globalBlockers,
    globalWarnings,
    marketFilter,
    trendDiagnosis,
  };
}
