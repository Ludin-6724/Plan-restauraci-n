"use client";

import { COLIBRI_ICON_VERSION } from "@/components/ui/ColibriLogo";

export interface HummingbirdMascotProps {
  /** Pixel width/height of the square mascot container. */
  size?: number;
  /** Enable lightweight GPU-only hover float animation. Keep false on historical chat bubbles. */
  animated?: boolean;
  /** Energetic flight pitch & subtle hover-flutter pulse (used while dragging or thinking). */
  flying?: boolean;
  /** Horizontal orientation of the hummingbird silhouette. When omitted, inherits ancestor [data-facing]. */
  facing?: "left" | "right";
  className?: string;
}

/**
 * Official monochrome engraved hummingbird mascot (theme-aware light & dark etching).
 * - Switches between black ink (light themes) and white etching (dark themes) via CSS.
 * - Animates strictly via GPU-composited `transform` properties (zero layout thrash).
 * - Static mode (`animated={false}`) renders zero animations for 60fps chat lists.
 */
export function HummingbirdMascot({
  size = 48,
  animated = false,
  flying = false,
  facing,
  className = "",
}: HummingbirdMascotProps) {
  const rootClasses = [
    "hummingbird-mascot inline-flex shrink-0 items-center justify-center select-none",
    animated ? "hummingbird-animated" : "",
    flying ? "hummingbird-flying" : "",
    facing === "left" ? "hummingbird-face-left" : "",
    facing === "right" ? "hummingbird-face-right" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={rootClasses}
    >
      <span className="hummingbird-flip flex h-full w-full items-center justify-center">
        <span className="hummingbird-body-group flex h-full w-full items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/icons/colibri-mascot.png?v=${COLIBRI_ICON_VERSION}`}
            alt=""
            width={size}
            height={size}
            draggable={false}
            decoding="async"
            className="colibri-logo-light h-full w-full object-contain pointer-events-none select-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/icons/colibri-mascot-dark.png?v=${COLIBRI_ICON_VERSION}`}
            alt=""
            width={size}
            height={size}
            draggable={false}
            decoding="async"
            className="colibri-logo-dark h-full w-full object-contain pointer-events-none select-none"
          />
        </span>
      </span>
    </span>
  );
}
