import { describe, expect, it } from "vitest";
import { evaluateDailyBreakerMetrics } from "../circuit-breaker";
import { nyWallTimeToUtc } from "../../engine/market-schedule";

describe("circuit-breaker — daily NY loss rules", () => {
  const now = nyWallTimeToUtc(2026, 12, 18, 14, 0); // Fri 14:00 ET

  it("trips COOL_OFF when 2 closed trades end in loss on the same NY trading day", () => {
    const res = evaluateDailyBreakerMetrics({
      now,
      maxLosingTradesPerDay: 2,
      maxDailyLossUsd: 500,
      closedTrades: [
        { closedAt: nyWallTimeToUtc(2026, 12, 18, 10, 15).toISOString(), realizedPnlUsd: -120 },
        { closedAt: nyWallTimeToUtc(2026, 12, 18, 12, 30).toISOString(), realizedPnlUsd: -95 },
      ],
    });

    expect(res.todayLossesCount).toBe(2);
    expect(res.todayConsecutiveLosses).toBe(2);
    expect(res.todayNetPnlUsd).toBe(-215);
    expect(res.shouldTrip).toBe(true);
    expect(res.tripReason).toContain("2 operaciones");
  });

  it("trips COOL_OFF when a single loss reaches the configured daily loss limit", () => {
    const res = evaluateDailyBreakerMetrics({
      now,
      maxLosingTradesPerDay: 2,
      maxDailyLossUsd: 400,
      closedTrades: [
        { closedAt: nyWallTimeToUtc(2026, 12, 18, 11, 0).toISOString(), realizedPnlUsd: -420 },
      ],
    });

    expect(res.todayLossesCount).toBe(1);
    expect(res.shouldTrip).toBe(true);
    expect(res.tripReason).toContain("pérdida diaria alcanzada");
  });

  it("ignores losses from previous NY trading days", () => {
    const res = evaluateDailyBreakerMetrics({
      now,
      maxLosingTradesPerDay: 2,
      maxDailyLossUsd: 400,
      closedTrades: [
        { closedAt: nyWallTimeToUtc(2026, 12, 17, 15, 30).toISOString(), realizedPnlUsd: -250 },
        { closedAt: nyWallTimeToUtc(2026, 12, 17, 14, 0).toISOString(), realizedPnlUsd: -200 },
        { closedAt: nyWallTimeToUtc(2026, 12, 18, 10, 45).toISOString(), realizedPnlUsd: -100 },
      ],
    });

    expect(res.todayLossesCount).toBe(1);
    expect(res.todayNetPnlUsd).toBe(-100);
    expect(res.shouldTrip).toBe(false);
  });
});
