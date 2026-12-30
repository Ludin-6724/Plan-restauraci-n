import { describe, expect, it } from "vitest";
import {
  arrayBuffersEqual,
  detectClientOsFromInput,
  detectPushEnvironmentFromInput,
  formatClientOsTargetEs,
  isPushBannerSnoozed,
  shouldShowPushOnboardingBanner,
  snoozePushBanner,
} from "../push-client";

const IPHONE_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1";
const IPHONE_WHATSAPP_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.18";
const IPADOS_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15";
const ANDROID_CHROME_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

describe("push-client iOS environment detection", () => {
  it("detects iPhone Safari tab as ios_needs_install", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: IPHONE_SAFARI_UA,
        maxTouchPoints: 5,
        isStandalone: false,
        hasServiceWorker: true,
        hasPushManager: false,
        hasNotification: false,
      })
    ).toEqual({
      status: "ios_needs_install",
      isIos: true,
      isStandalone: false,
    });
  });

  it("detects iPhone in-app webview (WhatsApp/Instagram) as ios_in_app_browser", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: IPHONE_WHATSAPP_UA,
        maxTouchPoints: 5,
        isStandalone: false,
        hasServiceWorker: false,
        hasPushManager: false,
        hasNotification: false,
      })
    ).toEqual({
      status: "ios_in_app_browser",
      isIos: true,
      isStandalone: false,
    });
  });

  it("detects iPhone standalone PWA on iOS 16.4+ as supported", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: IPHONE_SAFARI_UA,
        maxTouchPoints: 5,
        isStandalone: true,
        hasServiceWorker: true,
        hasPushManager: true,
        hasNotification: true,
      })
    ).toEqual({
      status: "supported",
      isIos: true,
      isStandalone: true,
    });
  });

  it("detects iPhone standalone PWA on iOS < 16.4 as ios_unsupported_version", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: IPHONE_SAFARI_UA,
        maxTouchPoints: 5,
        isStandalone: true,
        hasServiceWorker: true,
        hasPushManager: false,
        hasNotification: false,
      })
    ).toEqual({
      status: "ios_unsupported_version",
      isIos: true,
      isStandalone: true,
    });
  });

  it("detects iPadOS 13+ reporting Macintosh UA with touch points as ios_needs_install", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: IPADOS_DESKTOP_UA,
        maxTouchPoints: 5,
        isStandalone: false,
        hasServiceWorker: true,
        hasPushManager: false,
        hasNotification: false,
      })
    ).toEqual({
      status: "ios_needs_install",
      isIos: true,
      isStandalone: false,
    });
  });

  it("detects Android Chrome as supported even in a regular browser tab", () => {
    expect(
      detectPushEnvironmentFromInput({
        userAgent: ANDROID_CHROME_UA,
        maxTouchPoints: 5,
        isStandalone: false,
        hasServiceWorker: true,
        hasPushManager: true,
        hasNotification: true,
      })
    ).toEqual({
      status: "supported",
      isIos: false,
      isStandalone: false,
    });
  });

  it("compares VAPID applicationServerKey buffers byte-for-byte", () => {
    const a = new Uint8Array([4, 10, 20, 30]);
    const b = new Uint8Array([4, 10, 20, 30]).buffer;
    const c = new Uint8Array([4, 10, 20, 31]);
    const d = new Uint8Array([4, 10, 20]);

    expect(arrayBuffersEqual(a, b)).toBe(true);
    expect(arrayBuffersEqual(a, c)).toBe(false);
    expect(arrayBuffersEqual(a, d)).toBe(false);
    expect(arrayBuffersEqual(null, a)).toBe(false);
  });

  it("detects client OS accurately across iPhone, iPad, iPadOS 13+, Android, macOS, and Windows", () => {
    expect(detectClientOsFromInput(IPHONE_SAFARI_UA, 5)).toBe("iphone");
    expect(
      detectClientOsFromInput(
        "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
        5
      )
    ).toBe("ipad");
    expect(detectClientOsFromInput(IPADOS_DESKTOP_UA, 5)).toBe("ipad");
    expect(detectClientOsFromInput(IPADOS_DESKTOP_UA, 0)).toBe("macos");
    expect(detectClientOsFromInput(ANDROID_CHROME_UA, 5)).toBe("android");
    expect(
      detectClientOsFromInput(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0",
        0
      )
    ).toBe("windows");
    expect(detectClientOsFromInput("CustomBot/1.0", 0)).toBe("other");

    expect(formatClientOsTargetEs("iphone")).toBe("tu iPhone");
    expect(formatClientOsTargetEs("ipad")).toBe("tu iPad");
    expect(formatClientOsTargetEs("android")).toBe("tu Android");
    expect(formatClientOsTargetEs("macos")).toBe("tu Mac");
    expect(formatClientOsTargetEs("windows")).toBe("tu PC");
    expect(formatClientOsTargetEs("other")).toBe("este dispositivo");
  });

  it("decides PushOnboardingBanner visibility cleanly without colliding with Install banner", () => {
    const iosStandaloneEnv = {
      status: "supported" as const,
      isIos: true,
      isStandalone: true,
    };
    const iosSafariEnv = {
      status: "ios_needs_install" as const,
      isIos: true,
      isStandalone: false,
    };
    const androidEnv = {
      status: "supported" as const,
      isIos: false,
      isStandalone: false,
    };

    // iPhone Home Screen PWA -> 1-tap activate
    expect(
      shouldShowPushOnboardingBanner({
        env: iosStandaloneEnv,
        subscribed: false,
        permission: "default",
        snoozed: false,
      })
    ).toBe("activate");

    // Already subscribed, snoozed, or denied -> hidden
    expect(
      shouldShowPushOnboardingBanner({
        env: iosStandaloneEnv,
        subscribed: true,
        permission: "granted",
        snoozed: false,
      })
    ).toBe("hidden");
    expect(
      shouldShowPushOnboardingBanner({
        env: iosStandaloneEnv,
        subscribed: false,
        permission: "default",
        snoozed: true,
      })
    ).toBe("hidden");
    expect(
      shouldShowPushOnboardingBanner({
        env: iosStandaloneEnv,
        subscribed: false,
        permission: "denied",
        snoozed: false,
      })
    ).toBe("hidden");

    // Finanzas mobile browser while Install banner is active -> hidden (no double banner)
    expect(
      shouldShowPushOnboardingBanner({
        env: androidEnv,
        subscribed: false,
        permission: "default",
        snoozed: false,
        suppressForInstallBanner: true,
      })
    ).toBe("hidden");

    // Bosque on iPhone Safari (allowIosInstallGuide=true) -> ios_install_guide
    expect(
      shouldShowPushOnboardingBanner({
        env: iosSafariEnv,
        subscribed: false,
        permission: "unsupported",
        snoozed: false,
        allowIosInstallGuide: true,
      })
    ).toBe("ios_install_guide");

    // Finanzas on iPhone Safari (allowIosInstallGuide=false) -> hidden (handled by InstallFinanceAppButton)
    expect(
      shouldShowPushOnboardingBanner({
        env: iosSafariEnv,
        subscribed: false,
        permission: "unsupported",
        snoozed: false,
        allowIosInstallGuide: false,
      })
    ).toBe("hidden");
  });

  it("persists and expires 7-day push banner snooze accurately", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    const t0 = 1_700_000_000_000;
    expect(isPushBannerSnoozed(t0, storage)).toBe(false);
    snoozePushBanner(7, t0, storage);
    expect(isPushBannerSnoozed(t0 + 6 * 86_400_000, storage)).toBe(true);
    expect(isPushBannerSnoozed(t0 + 7 * 86_400_000 + 1, storage)).toBe(false);
  });
});
