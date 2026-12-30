import { describe, expect, it } from "vitest";
import { resolvePwaInstallIdentity } from "../host-manifest";
import {
  detectPwaInstallGuidance,
  isInAppBrowser,
  isIosDevice,
  isIosGuidanceMode,
  isMobileBrowserGuidance,
} from "../install-platform";

describe("install-platform", () => {
  it("returns standalone whenever the app is already installed or running in standalone mode", () => {
    expect(
      detectPwaInstallGuidance({
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
        canPromptNative: false,
        isStandalone: true,
        isInstalled: false,
      })
    ).toBe("standalone");

    expect(
      detectPwaInstallGuidance({
        userAgent:
          "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        canPromptNative: true,
        isStandalone: false,
        isInstalled: true,
      })
    ).toBe("standalone");
  });

  it("uses native_prompt on Android and Desktop Chromium when beforeinstallprompt is ready", () => {
    expect(
      detectPwaInstallGuidance({
        userAgent:
          "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
        canPromptNative: true,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("native_prompt");

    expect(
      detectPwaInstallGuidance({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        canPromptNative: true,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("native_prompt");
  });

  it("classifies iPhone Safari, iPadOS desktop-mode Safari, iOS Chrome, and iOS in-app browsers", () => {
    const iphoneSafari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
    expect(
      detectPwaInstallGuidance({
        userAgent: iphoneSafari,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("ios_safari");

    // iPadOS desktop Safari reports Macintosh with maxTouchPoints > 1
    const ipadDesktopUa =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
    expect(isIosDevice(ipadDesktopUa, 5)).toBe(true);
    expect(
      detectPwaInstallGuidance({
        userAgent: ipadDesktopUa,
        maxTouchPoints: 5,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("ios_safari");

    const iphoneChrome =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.103 Mobile/15E148 Safari/604.1";
    expect(
      detectPwaInstallGuidance({
        userAgent: iphoneChrome,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("ios_chrome");

    const iphoneWhatsApp =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/2.24.25";
    expect(isInAppBrowser(iphoneWhatsApp)).toBe(true);
    expect(
      detectPwaInstallGuidance({
        userAgent: iphoneWhatsApp,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("ios_in_app_browser");

    const iphoneInstagram =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 360.0.0";
    expect(
      detectPwaInstallGuidance({
        userAgent: iphoneInstagram,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("ios_in_app_browser");
  });

  it("classifies Android in-app browsers, Android manual fallback, macOS Safari, and Desktop manual", () => {
    const androidFb =
      "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 [FBAN/EMA;FBAV/430.0.0]";
    expect(
      detectPwaInstallGuidance({
        userAgent: androidFb,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("android_in_app_browser");

    const androidFirefox =
      "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0";
    expect(
      detectPwaInstallGuidance({
        userAgent: androidFirefox,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("android_manual");

    const macSafari =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
    expect(
      detectPwaInstallGuidance({
        userAgent: macSafari,
        maxTouchPoints: 0,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("desktop_safari");

    const desktopFirefox =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0";
    expect(
      detectPwaInstallGuidance({
        userAgent: desktopFirefox,
        canPromptNative: false,
        isStandalone: false,
        isInstalled: false,
      })
    ).toBe("desktop_manual");
  });

  it("classifies iOS 26 Safari UA and exposes mobile / iOS guidance helpers", () => {
    const ios26Safari =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
    const mode = detectPwaInstallGuidance({
      userAgent: ios26Safari,
      canPromptNative: false,
      isStandalone: false,
      isInstalled: false,
    });
    expect(mode).toBe("ios_safari");
    expect(isIosGuidanceMode(mode)).toBe(true);
    expect(isMobileBrowserGuidance(mode)).toBe(true);
    expect(isMobileBrowserGuidance("standalone")).toBe(false);
    expect(isMobileBrowserGuidance("desktop_safari")).toBe(false);
  });

  it("resolves host-aware PWA install identity for Bosque, Finanzas, and Colibrí", () => {
    const bosque = resolvePwaInstallIdentity("plan-restauraci-n.vercel.app");
    expect(bosque.surface).toBe("bosque");
    expect(bosque.homeScreenName).toBe("Bosque");
    expect(bosque.startPath).toBe("/");

    const finanzas = resolvePwaInstallIdentity("finanzas-colibri.vercel.app");
    expect(finanzas.surface).toBe("finanzas");
    expect(finanzas.homeScreenName).toBe("Finanzas");
    expect(finanzas.startPath).toBe("/finanzas");

    const colibri = resolvePwaInstallIdentity("colibri-bosque.vercel.app");
    expect(colibri.surface).toBe("colibri");
    expect(colibri.homeScreenName).toBe("Colibrí");
    expect(colibri.startPath).toBe("/");
  });
});
