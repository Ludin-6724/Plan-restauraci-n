"use client";

import { useSyncExternalStore } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPromptEvent: BeforeInstallPromptEvent | null = null;
let appInstalledFlag = false;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((cb) => cb());
}

export function setDeferredInstallPrompt(event: BeforeInstallPromptEvent | null) {
  deferredPromptEvent = event;
  notify();
}

export function markAppInstalled() {
  appInstalledFlag = true;
  deferredPromptEvent = null;
  notify();
}

export async function triggerNativeInstallPrompt(): Promise<
  "accepted" | "dismissed" | "unavailable"
> {
  const current = deferredPromptEvent;
  if (!current) return "unavailable";
  try {
    await current.prompt();
    const choice = await current.userChoice;
    if (choice.outcome === "accepted") {
      appInstalledFlag = true;
    }
    return choice.outcome;
  } catch {
    return "unavailable";
  } finally {
    setDeferredInstallPrompt(null);
  }
}

function subscribeStore(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getCanPromptClient(): boolean {
  return deferredPromptEvent !== null;
}

function getAppInstalledClient(): boolean {
  return appInstalledFlag;
}

function getFalseServer(): boolean {
  return false;
}

function subscribeStandalone(cb: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function getStandaloneClient(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    Boolean(window.matchMedia?.("(display-mode: standalone)").matches)
  );
}

export function usePwaInstallState() {
  const canPromptNative = useSyncExternalStore(
    subscribeStore,
    getCanPromptClient,
    getFalseServer
  );
  const isInstalled = useSyncExternalStore(
    subscribeStore,
    getAppInstalledClient,
    getFalseServer
  );
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneClient,
    getFalseServer
  );

  return {
    canPromptNative,
    isInstalled,
    isStandalone,
    triggerNativeInstallPrompt,
  };
}
