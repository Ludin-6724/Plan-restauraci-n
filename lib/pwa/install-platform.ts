export type PwaInstallGuidanceMode =
  | "standalone"
  | "native_prompt"
  | "ios_in_app_browser"
  | "ios_safari"
  | "ios_chrome"
  | "android_in_app_browser"
  | "android_manual"
  | "desktop_safari"
  | "desktop_manual";

export interface PwaInstallGuidanceInput {
  userAgent: string;
  maxTouchPoints?: number;
  canPromptNative: boolean;
  isStandalone: boolean;
  isInstalled: boolean;
}

const IN_APP_BROWSER_RE =
  /\b(FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok|BytedanceWebview|LinkedInApp|Snapchat|Twitter|MicroMessenger)\b/i;

export function isIosDevice(userAgent: string, maxTouchPoints = 0): boolean {
  const ua = userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop-class Safari reports Macintosh with touch points > 1
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) return true;
  return false;
}

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP_BROWSER_RE.test(userAgent || "");
}

/**
 * Pure, deterministic detector for the exact PWA install path on any mobile or desktop browser.
 */
export function detectPwaInstallGuidance(
  input: PwaInstallGuidanceInput
): PwaInstallGuidanceMode {
  if (input.isStandalone || input.isInstalled) {
    return "standalone";
  }

  const ua = input.userAgent || "";
  const ios = isIosDevice(ua, input.maxTouchPoints ?? 0);
  const android = /Android/i.test(ua);
  const inApp = isInAppBrowser(ua);

  // If the browser gave us a native beforeinstallprompt event (Android/Desktop Chromium), use 1-tap install
  if (input.canPromptNative && !ios) {
    return "native_prompt";
  }

  if (ios) {
    if (inApp) return "ios_in_app_browser";
    if (/CriOS|EdgiOS|FxiOS|OPiOS/i.test(ua)) return "ios_chrome";
    return "ios_safari";
  }

  if (android) {
    if (inApp) return "android_in_app_browser";
    return "android_manual";
  }

  const isDesktopSafari =
    /Safari/i.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox/i.test(ua);
  if (isDesktopSafari) {
    return "desktop_safari";
  }

  return "desktop_manual";
}

export function isIosGuidanceMode(mode: PwaInstallGuidanceMode): boolean {
  return (
    mode === "ios_safari" ||
    mode === "ios_chrome" ||
    mode === "ios_in_app_browser"
  );
}

export function isMobileBrowserGuidance(mode: PwaInstallGuidanceMode): boolean {
  return (
    mode === "ios_safari" ||
    mode === "ios_chrome" ||
    mode === "ios_in_app_browser" ||
    mode === "android_in_app_browser" ||
    mode === "android_manual" ||
    mode === "native_prompt"
  );
}

const INSTALL_BANNER_SNOOZE_KEY = "colibri-finanzas-install-snooze-until";

export function isInstallBannerSnoozed(nowMs = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(INSTALL_BANNER_SNOOZE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > nowMs;
  } catch {
    return false;
  }
}

export function snoozeInstallBanner(days = 7, nowMs = Date.now()): void {
  if (typeof window === "undefined") return;
  try {
    const until = nowMs + Math.max(1, days) * 86_400_000;
    window.localStorage.setItem(INSTALL_BANNER_SNOOZE_KEY, String(until));
  } catch {
    /* ignore restricted storage */
  }
}
