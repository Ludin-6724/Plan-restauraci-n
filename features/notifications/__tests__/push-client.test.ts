import { describe, expect, it } from "vitest";
import {
  arrayBuffersEqual,
  detectPushEnvironmentFromInput,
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
});
