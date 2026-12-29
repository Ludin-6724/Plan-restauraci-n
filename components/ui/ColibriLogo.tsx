/**
 * Official engraved monochrome Colibrí logo.
 * - `tile`: Crisp framed app tile (white paper tile with black-ink hummingbird) for
 *   navbars, sidebars, and headers at 24px–48px.
 * - `mark`: Frameless editorial engraving that switches automatically between
 *   `colibri-mark-light.png` (black ink) and `colibri-mark-dark.png` (white etching)
 *   via `html[data-theme-mode="dark"]` with zero hydration flash.
 */

export const COLIBRI_ICON_VERSION = "5";

export interface ColibriLogoProps {
  variant?: "tile" | "mark";
  size?: number;
  alt?: string;
  priority?: boolean;
  className?: string;
}

export function ColibriLogo({
  variant = "tile",
  size = 30,
  alt = "",
  priority = false,
  className = "",
}: ColibriLogoProps) {
  if (variant === "mark") {
    return (
      <span
        style={{ width: size, height: size }}
        className={`colibri-logo-mark relative inline-flex shrink-0 items-center justify-center select-none ${className}`.trim()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/icons/colibri-mark-light.png?v=${COLIBRI_ICON_VERSION}`}
          alt={alt}
          width={size}
          height={size}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          draggable={false}
          className="colibri-logo-light h-full w-full object-contain pointer-events-none select-none"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/icons/colibri-mark-dark.png?v=${COLIBRI_ICON_VERSION}`}
          alt=""
          aria-hidden="true"
          width={size}
          height={size}
          loading={priority ? "eager" : "lazy"}
          decoding={priority ? "sync" : "async"}
          draggable={false}
          className="colibri-logo-dark h-full w-full object-contain pointer-events-none select-none"
        />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/icons/colibri-96.png?v=${COLIBRI_ICON_VERSION}`}
      alt={alt}
      width={size}
      height={size}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      draggable={false}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-lg border border-line object-cover select-none ${className}`.trim()}
    />
  );
}
