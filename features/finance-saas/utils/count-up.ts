/**
 * Pure exponential ease-out curve (`cubic-bezier(0.16, 1, 0.3, 1)` equivalent)
 * for confident numerical arrivals without bounce or overshoot.
 */
export function easeOutExpo(progress: number): number {
  if (!Number.isFinite(progress) || progress <= 0) return 0;
  if (progress >= 1) return 1;
  return 1 - Math.pow(2, -10 * progress);
}

/**
 * Interpolates a monetary amount between `from` and `to` at normalized time `t` (0..1),
 * rounded cleanly to 2 decimal places.
 */
export function interpolateAmount(from: number, to: number, t: number): number {
  const eased = easeOutExpo(t);
  const raw = from + (to - from) * eased;
  return Math.round(raw * 100) / 100;
}

export function formatGtqLanding(amount: number): string {
  const formatted = new Intl.NumberFormat("es-GT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return amount < 0 ? `\u2212Q${formatted}` : `Q${formatted}`;
}
