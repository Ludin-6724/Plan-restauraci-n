export interface VisualViewportMetrics {
  /** Reference full layout height before keyboard appearance (e.g. max observed innerHeight). */
  baselineHeight: number;
  /** Current `window.innerHeight`. */
  layoutHeight: number;
  /** Current `window.visualViewport.height` (or fallback `window.innerHeight`). */
  viewportHeight: number;
  /** Current `window.visualViewport.offsetTop` (0 when unavailable). */
  viewportOffsetTop: number;
  /** Current `window.visualViewport.width` (or fallback `window.innerWidth`). */
  viewportWidth: number;
  /** Breakpoint matching Tailwind `sm` (640px). */
  mobileMaxWidth?: number;
  /** Minimum height delta (px) to distinguish an on-screen keyboard from browser URL chrome. */
  keyboardThresholdPx?: number;
}

export interface MobileKeyboardViewportState {
  isMobile: boolean;
  keyboardOpen: boolean;
  heightPx: number;
  topPx: number;
}

const DEFAULT_MOBILE_MAX_WIDTH = 640;
const DEFAULT_KEYBOARD_THRESHOLD_PX = 110;
const MIN_SAFE_HEIGHT_PX = 160;

/**
 * Pure geometry solver for mobile virtual keyboards across iOS Safari/PWA
 * (where `interactiveWidget: "resizes-content"` is ignored and `dvh` stays static)
 * and Android Chrome (where `window.innerHeight` shrinks alongside `visualViewport`).
 */
export function computeMobileKeyboardViewport(
  metrics: VisualViewportMetrics
): MobileKeyboardViewportState {
  const mobileMaxWidth = metrics.mobileMaxWidth ?? DEFAULT_MOBILE_MAX_WIDTH;
  const keyboardThresholdPx =
    metrics.keyboardThresholdPx ?? DEFAULT_KEYBOARD_THRESHOLD_PX;

  const safeViewportWidth = Number.isFinite(metrics.viewportWidth)
    ? Math.max(0, metrics.viewportWidth)
    : 0;
  const safeLayoutHeight = Number.isFinite(metrics.layoutHeight)
    ? Math.max(0, metrics.layoutHeight)
    : 0;
  const safeBaselineHeight = Number.isFinite(metrics.baselineHeight)
    ? Math.max(safeLayoutHeight, metrics.baselineHeight)
    : safeLayoutHeight;
  const safeViewportHeight =
    Number.isFinite(metrics.viewportHeight) && metrics.viewportHeight > 0
      ? metrics.viewportHeight
      : safeLayoutHeight;
  const safeOffsetTop = Number.isFinite(metrics.viewportOffsetTop)
    ? Math.max(0, metrics.viewportOffsetTop)
    : 0;

  const isMobile = safeViewportWidth > 0 && safeViewportWidth < mobileMaxWidth;
  const heightDelta = safeBaselineHeight - safeViewportHeight;
  const keyboardOpen = isMobile && heightDelta > keyboardThresholdPx;

  return {
    isMobile,
    keyboardOpen,
    heightPx: Math.max(MIN_SAFE_HEIGHT_PX, Math.round(safeViewportHeight)),
    topPx: Math.round(safeOffsetTop),
  };
}
