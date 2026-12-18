"use client";

import { useId } from "react";

export interface HummingbirdMascotProps {
  /** Pixel width/height of the square SVG canvas. */
  size?: number;
  /** Enable lightweight GPU-only hover float and wing flutter. Keep false on historical chat bubbles. */
  animated?: boolean;
  /** Rapid energetic wing beat and slight forward flight pitch (used while dragging or thinking). */
  flying?: boolean;
  /** Horizontal orientation of the hummingbird silhouette. */
  facing?: "left" | "right";
  className?: string;
}

/**
 * Bespoke iridescent forest hummingbird (colibrí) SVG mascot for Bosque de Restauración.
 * - Uses scoped `useId()` gradient IDs so multiple instances never collide.
 * - Animates only GPU-composited `transform` properties (zero layout thrash).
 * - Static mode (`animated={false}`) renders zero animations for 60fps chat lists.
 */
export function HummingbirdMascot({
  size = 44,
  animated = false,
  flying = false,
  facing,
  className = "",
}: HummingbirdMascotProps) {
  const uid = useId().replace(/:/g, "");
  const bodyGradId = `hb-body-${uid}`;
  const throatGradId = `hb-throat-${uid}`;
  const bellyGradId = `hb-belly-${uid}`;
  const wingFrontGradId = `hb-wing-f-${uid}`;
  const wingBackGradId = `hb-wing-b-${uid}`;
  const tailGradId = `hb-tail-${uid}`;
  const beakGradId = `hb-beak-${uid}`;

  const rootClasses = [
    "hummingbird-svg inline-block shrink-0 select-none",
    animated ? "hummingbird-animated" : "",
    flying ? "hummingbird-flying" : "",
    facing === "left" ? "hummingbird-face-left" : "",
    facing === "right" ? "hummingbird-face-right" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={rootClasses}
    >
      <defs>
        {/* Iridescent emerald crown & back */}
        <linearGradient id={bodyGradId} x1="18" y1="16" x2="46" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6ee7b7" />
          <stop offset="42%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#065f46" />
        </linearGradient>

        {/* Jewel ruby-amber gorget (throat shimmer) */}
        <linearGradient id={throatGradId} x1="36" y1="22" x2="47" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#e11d48" />
        </linearGradient>

        {/* Soft luminous sage-cream belly */}
        <linearGradient id={bellyGradId} x1="25" y1="30" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ecfdf5" />
          <stop offset="60%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>

        {/* Front translucent teal-jade wing */}
        <linearGradient id={wingFrontGradId} x1="12" y1="8" x2="36" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.96" />
          <stop offset="48%" stopColor="#14b8a6" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#0f766e" stopOpacity="0.92" />
        </linearGradient>

        {/* Back upper wing for depth */}
        <linearGradient id={wingBackGradId} x1="20" y1="6" x2="39" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5eead4" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#047857" stopOpacity="0.82" />
        </linearGradient>

        {/* Deep forest forked tail */}
        <linearGradient id={tailGradId} x1="8" y1="40" x2="26" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#022c22" />
          <stop offset="65%" stopColor="#065f46" />
          <stop offset="100%" stopColor="#10b981" />
        </linearGradient>

        {/* Slender dark obsidian-bronze needle beak */}
        <linearGradient id={beakGradId} x1="46" y1="21" x2="62" y2="23" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1f2937" />
          <stop offset="60%" stopColor="#374151" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>

      {/* Outer horizontal flip wrapper (driven by prop OR parent [data-facing]) */}
      <g className="hummingbird-flip">
        {/* Vertical hover float & flight pitch group */}
        <g className="hummingbird-body-group">
          {/* Back Wing (pivots at shoulder 32,29) */}
          <g className="hummingbird-wing-back">
            <path
              d="M32 29 C29 18, 25 10, 17 7 C15 6.3, 14 8, 15.5 11 C18 16.5, 22 23, 27 29.5 Z"
              fill={`url(#${wingBackGradId})`}
            />
          </g>

          {/* Forked Tail Feathers */}
          <path
            d="M24 39 C17 44, 10 47, 6 48.5 C9.5 50.5, 14.5 50, 19.5 47.5 C15.5 51.5, 11.5 54, 9 56 C14.5 55.5, 21.5 51, 27.5 43.5 Z"
            fill={`url(#${tailGradId})`}
          />

          {/* Slender Needle Beak */}
          <path
            d="M46.5 21.2 C52.5 21.3, 57.5 21.9, 61.5 23.1 C57.2 23.4, 52 23.4, 46.2 23.8 Z"
            fill={`url(#${beakGradId})`}
          />

          {/* Main Torso & Crown */}
          <path
            d="M22 40.5 C24 34, 29 27.5, 34.5 22.5 C37.5 19.5, 41.5 18.2, 44.8 19.3 C47.2 20.1, 48.2 22.4, 47.2 24.8 C45.8 28, 43 32, 39.5 36.5 C35 42, 28.5 45.2, 23 44.5 C21.6 44.3, 21.2 42.6, 22 40.5 Z"
            fill={`url(#${bodyGradId})`}
          />

          {/* Soft Luminous Belly Highlight */}
          <path
            d="M25.5 41.8 C29.5 42.8, 35.5 39.8, 39.6 34.8 C41.6 32.3, 43 30, 43.6 28.2 C39.5 31.8, 33.5 35.8, 25.5 41.8 Z"
            fill={`url(#${bellyGradId})`}
            opacity="0.92"
          />

          {/* Iridescent Ruby-Gold Gorget (Throat Jewel) */}
          <path
            d="M39.5 25.5 C42 24.6, 44.8 24.5, 46.4 25.4 C45.4 28.2, 43.4 30.8, 40.6 32.6 C39 30.8, 38.6 27.8, 39.5 25.5 Z"
            fill={`url(#${throatGradId})`}
          />

          {/* Crown Specular Sheen */}
          <path
            d="M36.5 21.5 C39 19.8, 42.2 19.4, 44.4 20.2 C42.3 20.8, 39.6 21.5, 37.2 22.8 Z"
            fill="#d1fae5"
            opacity="0.72"
          />

          {/* Expressive Glossy Eye */}
          <circle cx="43.5" cy="22.1" r="1.75" fill="#061410" />
          <circle cx="44.1" cy="21.5" r="0.62" fill="#ffffff" />

          {/* Front Sweeping Wing (pivots at shoulder 30,31) */}
          <g className="hummingbird-wing-front">
            <path
              d="M31.5 31.5 C25 24, 15.5 14.5, 7.5 12 C5.2 11.3, 4.5 13.3, 6.2 15.8 C10.5 22.2, 17 29.8, 25.5 35.2 C28.5 37, 31.8 35.2, 31.5 31.5 Z"
              fill={`url(#${wingFrontGradId})`}
            />
            {/* Delicate Feather Ribbing Accent */}
            <path
              d="M29.2 32.2 C22.5 26.8, 15 20.5, 9.5 15.2"
              stroke="#d1fae5"
              strokeWidth="1.15"
              strokeLinecap="round"
              opacity="0.65"
            />
            <path
              d="M27.6 33.8 C21.8 29.5, 16.2 25.2, 12 20.8"
              stroke="#99f6e4"
              strokeWidth="0.95"
              strokeLinecap="round"
              opacity="0.5"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
