"use client";

import { useId } from "react";

export interface ColibriFlightBirdProps {
  size?: number;
  className?: string;
}

/**
 * Pure SVG `<g>` hummingbird geometry centered at the chest anchor `(0, 0)`
 * so it can ride directly inside a shared `<svg>` coordinate space alongside
 * an animated flight `<path>` without nested-SVG or HTML-vs-SVG scaling drift.
 */
export function ColibriFlightBirdGroup({ scale = 0.84 }: { scale?: number }) {
  const uid = useId();
  const bodyGradId = `colibri-body-${uid}`;
  const wingFrontGradId = `colibri-wing-f-${uid}`;
  const wingBackGradId = `colibri-wing-b-${uid}`;
  const gorgetGradId = `colibri-gorget-${uid}`;

  // Chest center in 72x72 artboard is (37.5, 30)
  const tx = -(37.5 * scale);
  const ty = -(30 * scale);

  return (
    <g transform={`translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${scale})`}>
      <defs>
        <linearGradient id={bodyGradId} x1="16" y1="54" x2="54" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-iris-teal)" />
          <stop offset="52%" stopColor="var(--color-iris-emerald)" />
          <stop offset="100%" stopColor="var(--color-iris-violet)" />
        </linearGradient>

        <linearGradient id={wingFrontGradId} x1="12" y1="8" x2="40" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-iris-violet)" />
          <stop offset="55%" stopColor="var(--color-iris-teal)" />
          <stop offset="100%" stopColor="var(--color-iris-emerald)" />
        </linearGradient>

        <linearGradient id={wingBackGradId} x1="18" y1="6" x2="42" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-iris-teal)" stopOpacity="0.78" />
          <stop offset="100%" stopColor="var(--color-iris-violet)" stopOpacity="0.62" />
        </linearGradient>

        <linearGradient id={gorgetGradId} x1="42" y1="22" x2="52" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-iris-violet)" />
          <stop offset="100%" stopColor="var(--color-iris-emerald)" />
        </linearGradient>
      </defs>

      {/* Far wing (counter-phase) */}
      <g className="colibri-wing-back">
        <path
          d="M36 29 C30 16, 22 8, 13 6 C16 15, 23 24, 33 31 Z"
          fill={`url(#${wingBackGradId})`}
        />
      </g>

      {/* Tail feathers */}
      <path
        d="M24 44 L9 57 L19 54 L13 62 L27 49 Z"
        fill="var(--color-iris-teal)"
        fillOpacity="0.9"
      />

      {/* Streamlined body & head */}
      <path
        d="M52 24 C52 19.2, 47.5 16.5, 43 18.4 C39.5 19.9, 36.4 23.8, 33 28.5 L22 43.5 C26.8 46.2, 33.4 45.8, 38.6 42 C43.5 38.4, 46.8 33.2, 48.8 28.6 C50.8 27.6, 52 26, 52 24 Z"
        fill={`url(#${bodyGradId})`}
      />

      {/* Iridescent throat gorget */}
      <path
        d="M45.5 23.5 C48.2 23.2, 50.8 24.5, 50.6 26.8 C49.1 29.8, 45.6 32, 42.4 31.6 C42.8 28.2, 43.8 25.2, 45.5 23.5 Z"
        fill={`url(#${gorgetGradId})`}
      />

      {/* Slender precision beak */}
      <path
        d="M51.5 22.8 L66.5 18.6 L51.6 24.8 Z"
        fill="var(--text)"
      />

      {/* Crisp eye highlight */}
      <circle cx="47.4" cy="21.8" r="1.35" fill="var(--forest-deep)" />
      <circle cx="47.8" cy="21.4" r="0.45" fill="var(--text)" />

      {/* Near primary wing (counter-phase) */}
      <g className="colibri-wing-front">
        <path
          d="M35.5 30.5 C26.5 19.5, 16 11.5, 6.5 10.5 C10.5 21, 20.5 30, 32.5 34.5 Z"
          fill={`url(#${wingFrontGradId})`}
        />
        <path
          d="M33 32 C24 23, 15.5 16.5, 9 15"
          stroke="var(--text)"
          strokeOpacity="0.32"
          strokeWidth="0.9"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

/**
 * Geometric iridescent hummingbird SVG designed specifically for the landing page.
 * Features two independent wing groups (`.colibri-wing-back` and `.colibri-wing-front`)
 * for realistic counter-phase wingbeats and uses CSS theme variables exclusively.
 */
export function ColibriFlightBird({
  size = 56,
  className = "",
}: ColibriFlightBirdProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 72 72"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 select-none overflow-visible ${className}`.trim()}
    >
      <g transform="translate(37.5 30)">
        <ColibriFlightBirdGroup scale={1} />
      </g>
    </svg>
  );
}
