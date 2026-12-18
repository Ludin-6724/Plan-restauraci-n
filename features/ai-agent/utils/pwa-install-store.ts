"use client";

import { useSyncExternalStore } from "react";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredPromptEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((cb) => cb());
}

export function setDeferredInstallPrompt(event: BeforeInstallPromptEvent | null) {
  deferredPromptEvent = event;
  notify();
}

export async function triggerNativeInstallPrompt(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const current = deferredPromptEvent;
  if (!current) return "unavailable";
  try {
    await current.prompt();
    const choice = await current.userChoice;
    return choice.outcome;
  } catch {
    return "unavailable";
  } finally {
    setDeferredInstallPrompt(null);
  }
}

function subscribePrompt(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getCanPromptClient(): boolean {
  return deferredPromptEvent !== null;
}

function getCanPromptServer(): boolean {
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

function getStandaloneServer(): boolean {
  return false;
}

export function usePwaInstallState() {
  const canPromptNative = useSyncExternalStore(
    subscribePrompt,
    getCanPromptClient,
    getCanPromptServer
  );
  const isStandalone = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneClient,
    getStandaloneServer
  );

  return {
    canPromptNative,
    isStandalone,
    triggerNativeInstallPrompt,
  };
}
