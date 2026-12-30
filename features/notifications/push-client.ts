"use client";

import { isInAppBrowser, isIosDevice } from "@/lib/pwa/install-platform";
import { withTimeout } from "@/lib/boot-resilience";

export type PushEnvironmentStatus =
  | "supported"
  | "ios_in_app_browser"
  | "ios_needs_install"
  | "ios_unsupported_version"
  | "unsupported";

export type ClientOsKind =
  | "iphone"
  | "ipad"
  | "android"
  | "macos"
  | "windows"
  | "other";

export type PushOnboardingBannerMode =
  | "activate"
  | "ios_install_guide"
  | "hidden";

export interface PushEnvironmentInfo {
  status: PushEnvironmentStatus;
  isIos: boolean;
  isStandalone: boolean;
}

export function detectClientOsFromInput(
  userAgent: string,
  maxTouchPoints = 0
): ClientOsKind {
  const ua = userAgent || "";
  if (/iPhone|iPod/i.test(ua)) return "iphone";
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) {
    return "ipad";
  }
  if (/Android/i.test(ua)) return "android";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
  if (/Windows/i.test(ua)) return "windows";
  return "other";
}

export function detectClientOs(): ClientOsKind {
  if (typeof window === "undefined") return "other";
  return detectClientOsFromInput(
    window.navigator.userAgent || "",
    window.navigator.maxTouchPoints ?? 0
  );
}

export function formatClientOsTargetEs(os: ClientOsKind): string {
  switch (os) {
    case "iphone":
      return "tu iPhone";
    case "ipad":
      return "tu iPad";
    case "android":
      return "tu Android";
    case "macos":
      return "tu Mac";
    case "windows":
      return "tu PC";
    default:
      return "este dispositivo";
  }
}

export function shouldShowPushOnboardingBanner(input: {
  env: PushEnvironmentInfo;
  subscribed: boolean;
  permission: NotificationPermission | "unsupported";
  snoozed: boolean;
  suppressForInstallBanner?: boolean;
  allowIosInstallGuide?: boolean;
}): PushOnboardingBannerMode {
  if (input.subscribed || input.snoozed || input.suppressForInstallBanner) {
    return "hidden";
  }
  if (input.env.status === "supported") {
    return input.permission === "denied" ? "hidden" : "activate";
  }
  if (
    input.allowIosInstallGuide &&
    (input.env.status === "ios_needs_install" ||
      input.env.status === "ios_in_app_browser")
  ) {
    return "ios_install_guide";
  }
  return "hidden";
}

export const PUSH_BANNER_SNOOZE_KEY = "bosque-push-banner-snooze-until";
export const PUSH_STATUS_CHANGED_EVENT = "bosque:push-status-changed";

export function isPushBannerSnoozed(
  nowMs = Date.now(),
  storage?: Pick<Storage, "getItem"> | null
): boolean {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return false;
  try {
    const raw = store.getItem(PUSH_BANNER_SNOOZE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > nowMs;
  } catch {
    return false;
  }
}

export function snoozePushBanner(
  days = 7,
  nowMs = Date.now(),
  storage?: Pick<Storage, "setItem"> | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    const until = nowMs + Math.max(1, days) * 86_400_000;
    store.setItem(PUSH_BANNER_SNOOZE_KEY, String(until));
  } catch {
    /* ignore restricted storage */
  }
}

export function notifyPushSubscriptionChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PUSH_STATUS_CHANGED_EVENT));
}

export function subscribePushStatusChanged(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(PUSH_STATUS_CHANGED_EVENT, cb);
  return () => window.removeEventListener(PUSH_STATUS_CHANGED_EVENT, cb);
}

export interface PushEnvironmentInput {
  userAgent: string;
  maxTouchPoints?: number;
  isStandalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
}

/**
 * Pure, deterministic detector for Web Push capability across iOS (Safari, in-app
 * webviews, Home Screen standalone PWA, iOS < 16.4, iPadOS 13+), Android, and Desktop.
 */
export function detectPushEnvironmentFromInput(
  input: PushEnvironmentInput
): PushEnvironmentInfo {
  const isIos = isIosDevice(input.userAgent, input.maxTouchPoints ?? 0);
  const hasPushApis =
    input.hasServiceWorker && input.hasPushManager && input.hasNotification;

  if (isIos) {
    if (input.isStandalone) {
      return {
        status: hasPushApis ? "supported" : "ios_unsupported_version",
        isIos: true,
        isStandalone: true,
      };
    }
    if (isInAppBrowser(input.userAgent)) {
      return {
        status: "ios_in_app_browser",
        isIos: true,
        isStandalone: false,
      };
    }
    return {
      status: "ios_needs_install",
      isIos: true,
      isStandalone: false,
    };
  }

  return {
    status: hasPushApis ? "supported" : "unsupported",
    isIos: false,
    isStandalone: input.isStandalone,
  };
}

export function detectPushEnvironment(): PushEnvironmentInfo {
  if (typeof window === "undefined") {
    return { status: "unsupported", isIos: false, isStandalone: false };
  }
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone = Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone
  );
  return detectPushEnvironmentFromInput({
    userAgent: nav.userAgent || "",
    maxTouchPoints: nav.maxTouchPoints ?? 0,
    isStandalone,
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    hasNotification: "Notification" in window,
  });
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll("-", "+").replaceAll("_", "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function arrayBuffersEqual(
  a: ArrayBuffer | ArrayBufferView | null | undefined,
  b: ArrayBuffer | ArrayBufferView | null | undefined
): boolean {
  if (!a || !b) return false;
  const viewA = ArrayBuffer.isView(a)
    ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
    : new Uint8Array(a);
  const viewB = ArrayBuffer.isView(b)
    ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
    : new Uint8Array(b);
  if (viewA.byteLength !== viewB.byteLength) return false;
  for (let i = 0; i < viewA.byteLength; i++) {
    if (viewA[i] !== viewB[i]) return false;
  }
  return true;
}

export function isPushSupportedInBrowser(): boolean {
  return detectPushEnvironment().status === "supported";
}

export function isIosBrowserNotStandalone(): boolean {
  const env = detectPushEnvironment();
  return env.status === "ios_needs_install" || env.status === "ios_in_app_browser";
}

export async function getExistingPushRegistration(): Promise<
  ServiceWorkerRegistration | undefined
> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return undefined;
  }
  const byRootScope = await navigator.serviceWorker.getRegistration("/");
  if (byRootScope) return byRootScope;
  return navigator.serviceWorker.getRegistration();
}

export async function ensurePushSwRegistration(): Promise<ServiceWorkerRegistration> {
  let reg = await getExistingPushRegistration();
  if (!reg) {
    reg = await navigator.serviceWorker.register("/sw.js", {
      scope: "/",
      updateViaCache: "none",
    });
  }
  const readyRace = await withTimeout(
    navigator.serviceWorker.ready,
    8000,
    reg
  );
  return readyRace.value ?? reg;
}

export function clearAppBadgeBestEffort(): void {
  if (typeof navigator === "undefined") return;
  try {
    const nav = navigator as Navigator & {
      clearAppBadge?: () => Promise<void>;
    };
    void nav.clearAppBadge?.().catch(() => {});
  } catch {
    /* ignore unsupported environments */
  }
}

export type SubscribeDeviceResult =
  | { ok: true; endpoint: string }
  | { ok: false; error: string };

/**
 * Subscribes the current browser/PWA to Web Push and persists the endpoint on the server.
 *
 * IMPORTANT for iOS WebKit: callers MUST invoke `Notification.requestPermission()`
 * synchronously inside the user click gesture BEFORE calling this async helper.
 */
export async function subscribeDeviceToPush(
  vapidKey: string
): Promise<SubscribeDeviceResult> {
  const trimmedKey = vapidKey.trim();
  if (!trimmedKey) {
    return {
      ok: false,
      error: "Falta configurar las llaves VAPID en el servidor (Vercel).",
    };
  }

  const appServerKey = urlBase64ToUint8Array(trimmedKey);
  const reg = await ensurePushSwRegistration();

  let sub = await reg.pushManager.getSubscription();
  if (
    sub &&
    sub.options?.applicationServerKey &&
    !arrayBuffersEqual(sub.options.applicationServerKey, appServerKey)
  ) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }

  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

  const postSubscription = async (target: PushSubscription) => {
    const subJson = target.toJSON();
    return fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint: target.endpoint,
        keys: subJson.keys,
      }),
    });
  };

  let saveRes = await postSubscription(sub);

  // If this iPhone/browser endpoint was previously bound to another account (HTTP 409),
  // rotate the browser subscription once so the newly signed-in account gets a fresh endpoint.
  if (saveRes.status === 409) {
    await sub.unsubscribe().catch(() => {});
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
    saveRes = await postSubscription(sub);
  }

  if (!saveRes.ok) {
    const err = (await saveRes.json().catch(() => ({}))) as { error?: string };
    return {
      ok: false,
      error: err.error || "No se pudo guardar la suscripción push.",
    };
  }

  return { ok: true, endpoint: sub.endpoint };
}

export async function notifyPartnerPush(params: {
  kind: "verify" | "nudge" | "cheer" | "comment";
  partnershipId: string;
  targetUserId: string;
  itemLabel?: string;
  body?: string;
}): Promise<void> {
  try {
    await fetch("/api/push/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
  } catch {
    // Non-blocking best-effort push notification
  }
}

export async function notifyPartnersPillarsCompleted(): Promise<void> {
  try {
    await fetch("/api/push/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "pillars_completed" }),
    });
  } catch {
    // Non-blocking best-effort push notification
  }
}
