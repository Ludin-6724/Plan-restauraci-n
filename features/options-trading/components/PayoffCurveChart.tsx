"use client";

import { useMemo, useRef, useState } from "react";
import { buildPayoffChartData, PAYOFF_Y_MAX, PAYOFF_Y_MIN } from "../engine/payoff-curve";
import type {
  ComputedContractMetrics,
  TradeDirection,
  VerticalSpreadSuggestion,
} from "../types";

interface PayoffCurveChartProps {
  symbol: string;
  direction: TradeDirection;
  underlyingPrice: number;
  single: ComputedContractMetrics;
  spread: VerticalSpreadSuggestion | null;
  invalidationPrice?: number | null;
  selectedMode: "SINGLE" | "SPREAD";
}

const SVG_W = 680;
const SVG_H = 280;
const PAD = { top: 28, right: 28, bottom: 40, left: 60 };
const PLOT_W = SVG_W - PAD.left - PAD.right;
const PLOT_H = SVG_H - PAD.top - PAD.bottom;

const Y_TICKS = [-100, -50, 0, 50, 100, 150];

export function PayoffCurveChart({
  symbol,
  direction,
  underlyingPrice,
  single,
  spread,
  invalidationPrice,
  selectedMode,
}: PayoffCurveChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const isPointerScrubbingRef = useRef(false);

  const chart = useMemo(
    () =>
      buildPayoffChartData({
        direction,
        underlyingPrice,
        single,
        spread,
        invalidationPrice,
      }),
    [direction, underlyingPrice, single, spread, invalidationPrice]
  );

  const xSpan = Math.max(0.01, chart.xMax - chart.xMin);
  const ySpan = PAYOFF_Y_MAX - PAYOFF_Y_MIN;

  const toX = (price: number) => PAD.left + ((price - chart.xMin) / xSpan) * PLOT_W;
  const toY = (pct: number) => PAD.top + ((PAYOFF_Y_MAX - pct) / ySpan) * PLOT_H;

  const zeroY = toY(0);
  const spotX = toX(chart.underlyingPrice);
  const singleBeX = toX(chart.singleBreakEven);
  const spreadBeX = chart.spreadBreakEven !== null ? toX(chart.spreadBreakEven) : null;
  const invX = chart.invalidationPrice !== null ? toX(chart.invalidationPrice) : null;

  const singlePath = chart.points
    .map((pt, i) => `${i === 0 ? "M" : "L"}${toX(pt.price).toFixed(1)},${toY(pt.singleClampedPct).toFixed(1)}`)
    .join(" ");

  const spreadPath =
    spread !== null
      ? chart.points
          .map(
            (pt, i) =>
              `${i === 0 ? "M" : "L"}${toX(pt.price).toFixed(1)},${toY(pt.spreadClampedPct ?? -100).toFixed(1)}`
          )
          .join(" ")
      : null;

  // X-axis reference ticks (5 clean evenly spaced prices)
  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => chart.xMin + xSpan * t);

  const hovered = hoverIdx !== null ? chart.points[hoverIdx] ?? null : null;

  const spotPointIdx = useMemo(() => {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chart.points.length; i++) {
      const dist = Math.abs(chart.points[i].price - chart.underlyingPrice);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  }, [chart.points, chart.underlyingPrice]);

  const updateIndexFromClientX = (svgEl: SVGSVGElement, clientX: number) => {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * SVG_W;
    const clampedX = Math.max(PAD.left, Math.min(PAD.left + PLOT_W, relX));
    const targetPrice = chart.xMin + ((clampedX - PAD.left) / PLOT_W) * xSpan;

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < chart.points.length; i++) {
      const dist = Math.abs(chart.points[i].price - targetPrice);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setHoverIdx(bestIdx);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    isPointerScrubbingRef.current = true;
    updateIndexFromClientX(e.currentTarget, e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" || isPointerScrubbingRef.current) {
      updateIndexFromClientX(e.currentTarget, e.clientX);
    }
  };

  const handlePointerUp = () => {
    isPointerScrubbingRef.current = false;
  };

  const handlePointerLeave = (e: React.PointerEvent<SVGSVGElement>) => {
    isPointerScrubbingRef.current = false;
    if (e.pointerType === "mouse") {
      setHoverIdx(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const total = chart.points.length;
    if (total === 0) return;
    const step = e.shiftKey ? 5 : 1;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setHoverIdx((prev) => Math.max(0, (prev ?? spotPointIdx) - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setHoverIdx((prev) => Math.min(total - 1, (prev ?? spotPointIdx) + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setHoverIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHoverIdx(total - 1);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setHoverIdx(null);
    }
  };

  const chartAriaLabel = hovered
    ? `Curva de retorno para ${symbol}. Precio $${hovered.price.toFixed(2)}: Compra simple ${hovered.singleReturnPct >= 0 ? "+" : ""}${hovered.singleReturnPct.toFixed(0)}%${
        hovered.spreadReturnPct !== null
          ? `, Vertical spread ${hovered.spreadReturnPct >= 0 ? "+" : ""}${hovered.spreadReturnPct.toFixed(0)}%`
          : ""
      }. Usa flechas izquierda y derecha para recorrer precios.`
    : `Curvas de retorno porcentual para ${symbol}. Break-even simple $${chart.singleBreakEven.toFixed(2)}${
        chart.spreadBreakEven !== null ? `, Break-even spread $${chart.spreadBreakEven.toFixed(2)}` : ""
      }. Usa flechas izquierda y derecha para explorar precios.`;

  const clampLabelX = (x: number, halfWidth: number) =>
    Math.max(PAD.left + halfWidth, Math.min(PAD.left + PLOT_W - halfWidth, x));

  return (
    <div className="rounded-2xl border border-line bg-surface-raised/90 p-4 space-y-3">
      {/* Header & Interactive Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-subtle">
            Curva de retorno al vencimiento (%) · {symbol}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-ink font-medium">
              <span className="h-2 w-4 rounded-full bg-chart-gain" />
              Compra Simple ({single.strike} {single.optionType})
            </span>
            {spread && (
              <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                <span className="h-2 w-4 rounded-full bg-warning" />
                Vertical Spread ({spread.longLeg.strike}/{spread.shortLeg.strike})
                {chart.spreadMaxReturnPct !== null && (
                  <strong className="font-mono text-warning">
                    · Máx +{chart.spreadMaxReturnPct.toFixed(0)}%
                  </strong>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Live Hover or Summary Pill */}
        <div
          aria-live="polite"
          className="rounded-xl border border-line bg-surface-soft/55 px-3 py-1.5 font-mono text-[11px] tabular-nums text-ink"
        >
          {hovered ? (
            <span>
              Si {symbol} = <strong>${hovered.price.toFixed(2)}</strong> → Simple:{" "}
              <strong
                className={
                  hovered.singleReturnPct >= 0
                    ? "text-success"
                    : "text-danger-text"
                }
              >
                {hovered.singleReturnPct >= 0 ? "+" : ""}
                {hovered.singleReturnPct.toFixed(0)}%
              </strong>
              {hovered.spreadReturnPct !== null && (
                <>
                  {" "}
                  · Spread:{" "}
                  <strong
                    className={
                      hovered.spreadReturnPct >= 0
                        ? "text-warning"
                        : "text-danger-text"
                    }
                  >
                    {hovered.spreadReturnPct >= 0 ? "+" : ""}
                    {hovered.spreadReturnPct.toFixed(0)}%
                  </strong>
                </>
              )}
            </span>
          ) : (
            <span>
              BE Simple: <strong>${chart.singleBreakEven.toFixed(2)}</strong>
              {chart.spreadBreakEven !== null && (
                <>
                  {" "}
                  · BE Spread: <strong>${chart.spreadBreakEven.toFixed(2)}</strong>
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Responsive SVG Plot */}
      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          role="img"
          tabIndex={0}
          aria-label={chartAriaLabel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (hoverIdx === null && chart.points.length > 0) {
              setHoverIdx(spotPointIdx);
            }
          }}
          className="h-auto w-full select-none cursor-crosshair touch-pan-y rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {/* Profit & Loss subtle background zones */}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={PLOT_W}
            height={Math.max(0, zeroY - PAD.top)}
            className="fill-chart-gain-zone"
          />
          <rect
            x={PAD.left}
            y={zeroY}
            width={PLOT_W}
            height={Math.max(0, PAD.top + PLOT_H - zeroY)}
            className="fill-chart-loss-zone"
          />

          {/* Horizontal Grid + Y-axis labels */}
          {Y_TICKS.map((tick) => {
            const y = toY(tick);
            const isZero = tick === 0;
            return (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  y1={y}
                  x2={PAD.left + PLOT_W}
                  y2={y}
                  className={isZero ? "stroke-chart-crosshair" : "stroke-chart-grid"}
                  strokeOpacity={isZero ? 0.65 : undefined}
                  strokeWidth={isZero ? 1.4 : 1}
                  strokeDasharray={isZero ? "5 4" : undefined}
                />
                <text
                  x={PAD.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-chart-axis font-mono text-[12px]"
                >
                  {tick > 0 ? `+${tick}%` : `${tick}%`}
                </text>
              </g>
            );
          })}

          {/* X-axis price ticks */}
          {xTicks.map((price, idx) => {
            const x = toX(price);
            return (
              <g key={idx}>
                <line
                  x1={x}
                  y1={PAD.top + PLOT_H}
                  x2={x}
                  y2={PAD.top + PLOT_H + 5}
                  className="stroke-chart-grid"
                />
                <text
                  x={x}
                  y={SVG_H - 11}
                  textAnchor="middle"
                  className="fill-chart-axis font-mono text-[12px]"
                >
                  ${price.toFixed(price >= 100 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {/* Vertical line: Precio Hoy (Spot) */}
          <line
            x1={spotX}
            y1={PAD.top}
            x2={spotX}
            y2={PAD.top + PLOT_H}
            className="stroke-chart-crosshair"
            strokeOpacity={0.65}
            strokeWidth={1.25}
            strokeDasharray="3 3"
          />
          <text
            x={clampLabelX(spotX, 46)}
            y={PAD.top - 9}
            textAnchor="middle"
            className="fill-ink font-mono text-[12px] font-bold"
          >
            Hoy ${chart.underlyingPrice.toFixed(2)}
          </text>

          {/* Vertical line: Live Stop de Invalidación */}
          {invX !== null && chart.invalidationPrice !== null && (
            <g>
              <line
                x1={invX}
                y1={PAD.top}
                x2={invX}
                y2={PAD.top + PLOT_H}
                className="stroke-chart-loss"
                strokeWidth={1.8}
                strokeDasharray="4 3"
              />
              <rect
                x={Math.max(PAD.left, Math.min(PAD.left + PLOT_W - 106, invX - 53))}
                y={PAD.top + 4}
                width={106}
                height={22}
                rx={5}
                className="fill-danger-solid"
              />
              <text
                x={Math.max(PAD.left + 53, Math.min(PAD.left + PLOT_W - 53, invX))}
                y={PAD.top + 19}
                textAnchor="middle"
                className="fill-on-solid font-mono text-[12px] font-bold"
              >
                Stop ${chart.invalidationPrice.toFixed(2)}
              </text>
            </g>
          )}

          {/* Curve 1: Simple Long Option */}
          <path
            d={singlePath}
            fill="none"
            className="stroke-chart-gain"
            strokeWidth={selectedMode === "SINGLE" ? 2.75 : 2}
            strokeOpacity={selectedMode === "SINGLE" ? 1 : 0.72}
            strokeLinejoin="round"
          />

          {/* Curve 2: Vertical Spread (when available) */}
          {spreadPath && (
            <path
              d={spreadPath}
              fill="none"
              className="stroke-warning"
              strokeWidth={selectedMode === "SPREAD" ? 2.75 : 2}
              strokeDasharray={selectedMode === "SPREAD" ? undefined : "6 3"}
              strokeLinejoin="round"
            />
          )}

          {/* Spread Max Return Cap Marker */}
          {spread &&
            chart.spreadMaxReturnPct !== null &&
            chart.spreadCapStartPrice !== null && (
              <g>
                <circle
                  cx={toX(chart.spreadCapStartPrice)}
                  cy={toY(Math.min(PAYOFF_Y_MAX, chart.spreadMaxReturnPct))}
                  r={4}
                  className="fill-warning stroke-surface-raised"
                  strokeWidth={1.5}
                />
                <text
                  x={Math.min(PAD.left + PLOT_W - 4, Math.max(PAD.left + 4, toX(chart.spreadCapStartPrice) + (direction === "BULLISH" ? 6 : -6)))}
                  y={Math.max(PAD.top + 16, toY(Math.min(PAYOFF_Y_MAX, chart.spreadMaxReturnPct)) - 8)}
                  textAnchor={direction === "BULLISH" ? "start" : "end"}
                  className="fill-warning font-mono text-[12px] font-bold"
                >
                  Máx +{chart.spreadMaxReturnPct.toFixed(0)}%
                </text>
              </g>
            )}

          {/* Break-even Marker: Simple */}
          <g>
            <circle
              cx={singleBeX}
              cy={zeroY}
              r={4.5}
              className="fill-chart-gain stroke-surface-raised"
              strokeWidth={1.5}
            />
            <text
              x={clampLabelX(singleBeX, 46)}
              y={zeroY + 18}
              textAnchor="middle"
              className="fill-chart-gain font-mono text-[12px] font-semibold"
            >
              BE ${chart.singleBreakEven.toFixed(2)}
            </text>
          </g>

          {/* Break-even Marker: Spread */}
          {spreadBeX !== null && chart.spreadBreakEven !== null && (
            <g>
              <circle
                cx={spreadBeX}
                cy={zeroY}
                r={4.5}
                className="fill-warning stroke-surface-raised"
                strokeWidth={1.5}
              />
              <text
                x={clampLabelX(spreadBeX, 52)}
                y={zeroY - 10}
                textAnchor="middle"
                className="fill-warning font-mono text-[12px] font-semibold"
              >
                Spd ${chart.spreadBreakEven.toFixed(2)}
              </text>
            </g>
          )}

          {/* Hover Crosshair */}
          {hovered && (
            <g>
              <line
                x1={toX(hovered.price)}
                y1={PAD.top}
                x2={toX(hovered.price)}
                y2={PAD.top + PLOT_H}
                className="stroke-chart-crosshair"
                strokeOpacity={0.55}
                strokeWidth={1}
              />
              <circle
                cx={toX(hovered.price)}
                cy={toY(hovered.singleClampedPct)}
                r={4}
                className="fill-chart-gain"
              />
              {hovered.spreadClampedPct !== null && (
                <circle
                  cx={toX(hovered.price)}
                  cy={toY(hovered.spreadClampedPct)}
                  r={4}
                  className="fill-warning"
                />
              )}
            </g>
          )}
        </svg>
      </div>

      <p className="text-[11px] text-subtle">
        Retorno proyectado al vencimiento sobre el débito pagado (eje Y acotado de -100% a +150%).
        Antes del vencimiento la opción conserva valor tiempo; arrastra, pasa el cursor o usa las
        flechas para explorar precios.
      </p>
    </div>
  );
}
