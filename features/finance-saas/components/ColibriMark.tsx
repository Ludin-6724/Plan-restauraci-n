"use client";

export interface ColibriMarkProps {
  size?: number;
  className?: string;
}

/**
 * Monochrome geometric hummingbird brand mark designed to match Lucide's
 * 24x24 optical grid and 1.8px stroke weight cleanly at 12px-20px.
 */
export function ColibriMark({ size = 14, className = "" }: ColibriMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      {/* Slender hummingbird beak */}
      <path d="M18.5 7.5 22 6.2" />
      {/* Head, chest curve, and tail */}
      <path d="M18.5 7.5a3 3 0 0 0-5.2-1.4L9.2 11.4 3 19l6.8-2.2a7.5 7.5 0 0 0 4.6-4.1l1.1-2.4a3 3 0 0 0 3-2.8Z" />
      {/* Raised aerodynamic wing */}
      <path d="M12.2 8.2 5.5 4.2 8.4 11.4" />
    </svg>
  );
}
