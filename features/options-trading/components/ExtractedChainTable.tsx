"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { ComputedContractMetrics, VerticalSpreadSuggestion } from "../types";

interface ExtractedChainTableProps {
  calls: ComputedContractMetrics[];
  puts: ComputedContractMetrics[];
  optimal: ComputedContractMetrics | null;
  spread: VerticalSpreadSuggestion | null;
}

export function ExtractedChainTable({
  calls,
  puts,
  optimal,
  spread,
}: ExtractedChainTableProps) {
  const [open, setOpen] = useState(false);

  const callByStrike = new Map(calls.map((c) => [c.strike, c]));
  const putByStrike = new Map(puts.map((p) => [p.strike, p]));
  const strikes = [...new Set([...calls.map((c) => c.strike), ...puts.map((p) => p.strike)])].sort(
    (a, b) => b - a
  );

  const badgeFor = (side: "CALL" | "PUT", strike: number) => {
    if (optimal && optimal.optionType === side && optimal.strike === strike) {
      return "ÓPTIMO";
    }
    if (spread && spread.shortLeg.optionType === side && spread.shortLeg.strike === strike) {
      return "SHORT";
    }
    return null;
  };

  return (
    <div className="rounded-2xl border border-line bg-surface-raised/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-ink hover:bg-surface-soft/50 transition"
      >
        <span>Tabla espejo extraída ({strikes.length} strikes · auditoría OCR)</span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      {open && (
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full text-[11px] font-mono tabular-nums">
            <thead className="bg-surface-soft/60 text-subtle">
              <tr>
                <th className="px-2 py-2 text-right">Bid</th>
                <th className="px-2 py-2 text-right">Ask</th>
                <th className="px-2 py-2 text-right">Mid</th>
                <th className="px-2 py-2 text-right">Δ</th>
                <th className="px-2 py-2 text-right">Θ</th>
                <th className="px-3 py-2 text-center bg-surface-soft text-ink font-semibold">
                  STRIKE
                </th>
                <th className="px-2 py-2 text-right">Bid</th>
                <th className="px-2 py-2 text-right">Ask</th>
                <th className="px-2 py-2 text-right">Mid</th>
                <th className="px-2 py-2 text-right">Δ</th>
                <th className="px-2 py-2 text-right">Θ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {strikes.map((k) => {
                const c = callByStrike.get(k);
                const p = putByStrike.get(k);
                const cBadge = badgeFor("CALL", k);
                const pBadge = badgeFor("PUT", k);
                return (
                  <tr key={k} className="hover:bg-surface-soft/30">
                    <td
                      className={`px-2 py-1.5 text-right ${
                        cBadge ? "bg-success-soft font-semibold text-ink" : "text-muted"
                      }`}
                    >
                      {c ? c.bid.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        cBadge ? "bg-success-soft font-semibold text-ink" : "text-muted"
                      }`}
                    >
                      {c ? c.ask.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        cBadge ? "bg-success-soft font-bold text-ink" : "text-ink"
                      }`}
                    >
                      {c ? c.midPrice.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        cBadge ? "bg-success-soft text-ink" : "text-muted"
                      }`}
                    >
                      {c ? c.delta.toFixed(3) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        cBadge ? "bg-success-soft text-ink" : "text-muted"
                      }`}
                    >
                      {c ? c.theta.toFixed(3) : "—"}
                    </td>
                    <td className="px-3 py-1.5 text-center font-bold bg-surface-soft/50 text-ink">
                      {k}
                      {cBadge && (
                        <span className="ml-1 rounded bg-success-solid px-1 py-0.2 text-[9px] text-on-solid">
                          C·{cBadge}
                        </span>
                      )}
                      {pBadge && (
                        <span className="ml-1 rounded bg-danger-solid px-1 py-0.2 text-[9px] text-on-solid">
                          P·{pBadge}
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        pBadge ? "bg-danger-soft font-semibold text-ink" : "text-muted"
                      }`}
                    >
                      {p ? p.bid.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        pBadge ? "bg-danger-soft font-semibold text-ink" : "text-muted"
                      }`}
                    >
                      {p ? p.ask.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        pBadge ? "bg-danger-soft font-bold text-ink" : "text-ink"
                      }`}
                    >
                      {p ? p.midPrice.toFixed(2) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        pBadge ? "bg-danger-soft text-ink" : "text-muted"
                      }`}
                    >
                      {p ? p.delta.toFixed(3) : "—"}
                    </td>
                    <td
                      className={`px-2 py-1.5 text-right ${
                        pBadge ? "bg-danger-soft text-ink" : "text-muted"
                      }`}
                    >
                      {p ? p.theta.toFixed(3) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
