"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { Brain, Gauge, Mic, Search, SquarePen, X } from "lucide-react";
import { useData } from "@/lib/data-context";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import type {
  GuidedOnboardingLaunch,
  GuidedOnboardingStep,
} from "@/features/finance/hooks/use-finance-overview";
import type { AiRequestUsageMeta } from "../types/envelope";
import type { BosqueAiAssistantHandle } from "./bosque-ai-assistant";
import { HummingbirdMascot } from "./hummingbird-mascot";

const loadAgentModalHost = () =>
  import("./agent-modal-host").then((m) => m.AgentModalHost);
const loadBosqueAiAssistant = () =>
  import("./bosque-ai-assistant").then((m) => m.BosqueAiAssistant);
const loadColibriSpendPill = () =>
  import("./colibri-spend-pill").then((m) => m.ColibriSpendPill);

const AgentModalHost = dynamic(loadAgentModalHost, { ssr: false });
const BosqueAiAssistant = dynamic(loadBosqueAiAssistant, {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-6 text-xs text-subtle">
      Abriendo Colibrí…
    </div>
  ),
});
const ColibriSpendPill = dynamic(loadColibriSpendPill, { ssr: false });

let colibriPreloaded = false;
function preloadColibriModal() {
  if (colibriPreloaded) return;
  colibriPreloaded = true;
  void loadAgentModalHost();
  void loadBosqueAiAssistant();
  void loadColibriSpendPill();
}

const POSITION_STORAGE_KEY = "bosque:ai-mascot-pos:v1";
const DESKTOP_MASCOT_SIZE = 60;
const MOBILE_MASCOT_SIZE = 56;
const EDGE_MARGIN = 14;
const DESKTOP_BREAKPOINT_PX = 1024;
const DESKTOP_SIDEBAR_WIDTH_PX = 224;
const DESKTOP_BOTTOM_MARGIN = 22;
const FALLBACK_MOBILE_BOTTOM_MARGIN = 96; // Keeps clear of mobile bottom navigation bar + safe-area
const DRAG_THRESHOLD_PX = 6;

interface NormalizedPos {
  rx: number;
  ry: number;
}

let cachedMobileBottomClearance: number | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getMobileBottomClearance(): number {
  if (cachedMobileBottomClearance !== null) {
    return cachedMobileBottomClearance;
  }
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;height:calc(var(--mobile-nav-height, 4.5rem) + 18px);";
  document.body.appendChild(probe);
  const measured = Math.ceil(probe.getBoundingClientRect().height);
  probe.remove();
  cachedMobileBottomClearance = Math.max(
    FALLBACK_MOBILE_BOTTOM_MARGIN,
    measured > 0 ? measured : FALLBACK_MOBILE_BOTTOM_MARGIN
  );
  return cachedMobileBottomClearance;
}

function getViewportBounds() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isDesktop = vw >= DESKTOP_BREAKPOINT_PX;
  const mascotSize = isDesktop ? DESKTOP_MASCOT_SIZE : MOBILE_MASCOT_SIZE;
  const sidebarOpen =
    isDesktop &&
    (document.documentElement.classList.contains("sidebar-open") ||
      document.documentElement.dataset.colibriSidebar === "open");
  const bottomMargin = isDesktop
    ? DESKTOP_BOTTOM_MARGIN
    : getMobileBottomClearance();
  const minX = sidebarOpen ? DESKTOP_SIDEBAR_WIDTH_PX + EDGE_MARGIN : EDGE_MARGIN;
  const maxX = Math.max(minX, vw - mascotSize - EDGE_MARGIN);
  const minY = isDesktop ? EDGE_MARGIN : 68; // Keep clear of mobile 52px sticky topbar
  const maxY = Math.max(minY, vh - mascotSize - bottomMargin);
  return { vw, vh, minX, maxX, minY, maxY };
}

function readStoredNormalizedPos(): NormalizedPos {
  try {
    const raw = window.localStorage.getItem(POSITION_STORAGE_KEY);
    if (!raw) return { rx: 1, ry: 1 };
    const parsed = JSON.parse(raw) as Partial<NormalizedPos>;
    if (
      typeof parsed.rx === "number" &&
      Number.isFinite(parsed.rx) &&
      typeof parsed.ry === "number" &&
      Number.isFinite(parsed.ry)
    ) {
      return {
        rx: clamp(parsed.rx, 0, 1),
        ry: clamp(parsed.ry, 0, 1),
      };
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return { rx: 1, ry: 1 };
}

function saveNormalizedPos(pos: NormalizedPos) {
  try {
    window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function normalizedToPixels(norm: NormalizedPos): { x: number; y: number; facing: "left" | "right" } {
  const { minX, maxX, minY, maxY } = getViewportBounds();
  const x = Math.round(minX + norm.rx * (maxX - minX));
  const y = Math.round(minY + norm.ry * (maxY - minY));
  const facing = x >= (minX + maxX) / 2 ? "left" : "right";
  return { x, y, facing };
}

function pixelsToNormalized(x: number, y: number): NormalizedPos {
  const { minX, maxX, minY, maxY } = getViewportBounds();
  const rx = maxX > minX ? clamp((x - minX) / (maxX - minX), 0, 1) : 1;
  const ry = maxY > minY ? clamp((y - minY) / (maxY - minY), 0, 1) : 1;
  return { rx, ry };
}

/**
 * Draggable Hummingbird (Colibrí) floating AI assistant mascot:
 * - Freely repositionable across the entire viewport on desktop & mobile via 60fps direct DOM `translate3d`.
 * - Persists relative perch position across reloads, window resizes, and orientation changes.
 * - Turns toward flight direction while dragged and perches facing inward toward screen content.
 * - Preserves 1-tap voice dictation satellite button + global Cmd/Ctrl+K shortcut.
 */
export function AiAgentShellLauncher({
  hideFloatingDock = false,
  showVoiceSatellite,
}: {
  /** When true, suppresses the floating mascot dock entirely. */
  hideFloatingDock?: boolean;
  /** Whether to show the secondary 1-tap voice satellite next to the orb (defaults to Bosque-only; SaaS uses a clean 1-tap orb directly into multimodal chat). */
  showVoiceSatellite?: boolean;
} = {}) {
  const { refreshFromCloud } = useData();
  const {
    session: saasSession,
    isColibriSaasMode,
    openPlanModal,
  } = useSaasSession();
  const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);
  const renderVoiceSatellite =
    showVoiceSatellite ?? !isColibriSaasMode;
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [autoListenToken, setAutoListenToken] = useState(0);
  const [autoCameraToken, setAutoCameraToken] = useState(0);
  const [onboardingCaptureToken, setOnboardingCaptureToken] = useState(0);
  const [autoPromptRequest, setAutoPromptRequest] = useState<{
    token: number;
    prompt: string;
  } | null>(null);
  const [guidedOnboardingRequest, setGuidedOnboardingRequest] = useState<{
    token: number;
    startStep: GuidedOnboardingStep;
    userName?: string;
  } | null>(null);
  const [hasMessages, setHasMessages] = useState(false);
  const [hasUndoableReceipts, setHasUndoableReceipts] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [sessionSpend, setSessionSpend] = useState({ usd: 0, reqs: 0, tokens: 0 });
  const [lastUsage, setLastUsage] = useState<AiRequestUsageMeta | null>(null);

  const assistantApiRef = useRef<BosqueAiAssistantHandle | null>(null);
  const mascotRef = useRef<HTMLDivElement>(null);
  const posRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const normPosRef = useRef<NormalizedPos>({ rx: 1, ry: 1 });
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapTransitionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dragRef = useRef<{
    pointerId: number | null;
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    originX: number;
    originY: number;
    moved: boolean;
  }>({
    pointerId: null,
    startClientX: 0,
    startClientY: 0,
    lastClientX: 0,
    originX: 0,
    originY: 0,
    moved: false,
  });

  const applyMascotTransform = useCallback(
    (x: number, y: number, facing?: "left" | "right", animate = false) => {
      const el = mascotRef.current;
      if (!el) return;
      if (snapTransitionTimerRef.current) {
        clearTimeout(snapTransitionTimerRef.current);
        snapTransitionTimerRef.current = null;
      }
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (animate && !prefersReducedMotion) {
        el.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
        snapTransitionTimerRef.current = setTimeout(() => {
          if (mascotRef.current) mascotRef.current.style.transition = "";
          snapTransitionTimerRef.current = null;
        }, 240);
      } else {
        el.style.transition = "";
      }
      posRef.current = { x, y };
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (facing) {
        el.dataset.facing = facing;
      }
    },
    []
  );

  const openChat = useCallback(() => {
    setHasOpened(true);
    setIsOpen(true);
  }, []);

  const openWithVoice = useCallback(() => {
    setHasOpened(true);
    setIsOpen(true);
    setAutoListenToken((t) => t + 1);
  }, []);

  const handleClose = useCallback(() => {
    setConfirmReset(false);
    setIsOpen(false);
  }, []);

  const isResetConfirmVisible =
    confirmReset && hasMessages && hasUndoableReceipts && isOpen;

  // Auto-disarm 2-step reset confirmation after timeout
  useEffect(() => {
    if (!isResetConfirmVisible) return;
    const timer = window.setTimeout(() => setConfirmReset(false), 4500);
    return () => window.clearTimeout(timer);
  }, [isResetConfirmVisible]);

  const handleRequestReset = useCallback(() => {
    if (hasUndoableReceipts) {
      setConfirmReset(true);
      return;
    }
    assistantApiRef.current?.resetThread();
  }, [hasUndoableReceipts]);

  const handleConfirmReset = useCallback(() => {
    setConfirmReset(false);
    assistantApiRef.current?.resetThread();
  }, []);

  const handleUsageReported = useCallback((usage: AiRequestUsageMeta) => {
    setLastUsage(usage);
    setSessionSpend((prev) => ({
      usd: prev.usd + usage.estimatedCostUsd,
      reqs: prev.reqs + 1,
      tokens: prev.tokens + usage.totalTokens,
    }));
  }, []);

  // Hydrate initial perch position directly on DOM (zero SSR mismatch, zero setState-in-effect)
  useEffect(() => {
    const el = mascotRef.current;
    if (!el) return;

    const stored = readStoredNormalizedPos();
    normPosRef.current = stored;
    const { x, y, facing } = normalizedToPixels(stored);
    applyMascotTransform(x, y, facing);
    el.dataset.ready = "true";

    const handleResize = () => {
      cachedMobileBottomClearance = null;
      const next = normalizedToPixels(normPosRef.current);
      applyMascotTransform(next.x, next.y, next.facing);
    };

    const readSidebarOpen = () =>
      document.documentElement.classList.contains("sidebar-open") ||
      document.documentElement.dataset.colibriSidebar === "open";
    let lastSidebarOpen = readSidebarOpen();
    const handleSidebarToggle = () => {
      const nextSidebarOpen = readSidebarOpen();
      if (nextSidebarOpen === lastSidebarOpen) return;
      lastSidebarOpen = nextSidebarOpen;
      const next = normalizedToPixels(normPosRef.current);
      applyMascotTransform(next.x, next.y, next.facing, true);
    };

    const observer = new MutationObserver(handleSidebarToggle);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-colibri-sidebar"],
    });

    window.addEventListener("resize", handleResize);
    window.addEventListener("orientationchange", handleResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("orientationchange", handleResize);
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
      }
      if (snapTransitionTimerRef.current) {
        clearTimeout(snapTransitionTimerRef.current);
      }
    };
  }, [applyMascotTransform]);

  // Idle-preload Colibrí chat modal chunks after hydration so the very first tap opens without waterfall lag
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => preloadColibriModal(), {
        timeout: 1500,
      });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => preloadColibriModal(), 900);
    return () => window.clearTimeout(timer);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHasOpened(true);
        setIsOpen((prev) => !prev);
      }
    };
    const onOpenColibri = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{
          voice?: boolean;
          camera?: boolean;
          onboardingCapture?: boolean;
          autoSendPrompt?: string;
          guidedOnboarding?: GuidedOnboardingLaunch;
        }>
      ).detail;
      setHasOpened(true);
      setIsOpen(true);
      if (detail?.voice) {
        setAutoListenToken((n) => n + 1);
      }
      if (detail?.camera) {
        setAutoCameraToken((n) => n + 1);
      }
      if (detail?.onboardingCapture) {
        setOnboardingCaptureToken((n) => n + 1);
      }
      const prompt = detail?.autoSendPrompt?.trim();
      if (prompt) {
        setAutoPromptRequest((prev) => ({
          token: (prev?.token ?? 0) + 1,
          prompt,
        }));
      }
      if (detail?.guidedOnboarding) {
        const launch = detail.guidedOnboarding;
        setGuidedOnboardingRequest((prev) => ({
          token: (prev?.token ?? 0) + 1,
          startStep: launch.startStep,
          userName: launch.userName,
        }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("bosque:open-colibri", onOpenColibri);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("bosque:open-colibri", onOpenColibri);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    preloadColibriModal();

    if (snapTransitionTimerRef.current) {
      clearTimeout(snapTransitionTimerRef.current);
      snapTransitionTimerRef.current = null;
    }
    if (mascotRef.current) {
      mascotRef.current.style.transition = "";
    }

    suppressClickRef.current = false;
    if (suppressClickTimerRef.current) {
      clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      lastClientX: e.clientX,
      originX: posRef.current.x,
      originY: posRef.current.y,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/unsupported pointer capture environments
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      if (mascotRef.current) {
        mascotRef.current.dataset.dragging = "true";
      }
    }

    const { minX, maxX, minY, maxY } = getViewportBounds();
    const nextX = clamp(drag.originX + dx, minX, maxX);
    const nextY = clamp(drag.originY + dy, minY, maxY);

    const deltaMoveX = e.clientX - drag.lastClientX;
    let facing: "left" | "right" | undefined;
    if (deltaMoveX > 1.5) facing = "right";
    else if (deltaMoveX < -1.5) facing = "left";
    drag.lastClientX = e.clientX;

    applyMascotTransform(nextX, nextY, facing);
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const wasMoved = drag.moved;
    const isPointerUp = e.type === "pointerup";
    drag.pointerId = null;
    drag.moved = false;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const el = mascotRef.current;
    if (el) {
      delete el.dataset.dragging;
    }

    if (wasMoved) {
      suppressClickRef.current = true;
      suppressClickTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
        suppressClickTimerRef.current = null;
      }, 140);

      const { minX, maxX, minY, maxY } = getViewportBounds();
      const { x, y } = posRef.current;
      const snapRight = x >= (minX + maxX) / 2;
      const snappedX = snapRight ? maxX : minX;
      const snappedY = clamp(Math.round(y), minY, maxY);
      const inwardFacing = snapRight ? "left" : "right";
      applyMascotTransform(snappedX, snappedY, inwardFacing, true);

      const norm = pixelsToNormalized(snappedX, snappedY);
      normPosRef.current = norm;
      saveNormalizedPos(norm);
    } else if (isPointerUp) {
      // Open deterministically on clean click/tap without relying on browser click synthesis after pointer capture
      suppressClickRef.current = true;
      suppressClickTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
        suppressClickTimerRef.current = null;
      }, 140);
      openChat();
    }
  };

  const handleMascotClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    openChat();
  };

  return (
    <>
      {/* Draggable Floating Hummingbird Mascot (Mobile + Desktop thumb-zone 1-tap AI gateway) */}
      {!hideFloatingDock && (
      <div
        ref={mascotRef}
        data-facing="left"
        data-hidden={isOpen ? "true" : undefined}
        className={`hummingbird-mascot-dock group fixed top-0 left-0 z-40 h-[56px] w-[56px] sm:h-[60px] sm:w-[60px] touch-none select-none ${
          isColibriSaasMode ? "block" : "hidden lg:block"
        }`}
      >
        {/* Subtle floating label tooltip on desktop hover */}
        <div
          data-mascot-tooltip
          aria-hidden="true"
          className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-surface-raised/95 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-md opacity-0 translate-y-1 transition duration-150 group-hover:opacity-100 group-hover:translate-y-0 hidden md:flex items-center gap-1.5"
        >
          <span>Colibrí IA</span>
          <span className="text-subtle font-normal">· Arrastra</span>
          <kbd className="rounded bg-surface-soft px-1 py-0.2 font-mono text-[10px] text-subtle border border-line/70">
            ⌘K
          </kbd>
        </div>

        {/* Soft ambient brand aura */}
        <span
          aria-hidden="true"
          className="hummingbird-mascot-aura pointer-events-none absolute -inset-2 rounded-full"
        />

        {/* Primary Draggable & Clickable Hummingbird Button */}
        <button
          type="button"
          data-tour={isColibriSaasMode ? "colibri-trigger" : undefined}
          onPointerEnter={preloadColibriModal}
          onFocus={preloadColibriModal}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onClick={handleMascotClick}
          aria-label="Abrir asistente Colibrí (arrastra para moverlo o toca para conversar con voz, foto o texto)"
          title="Asistente Colibrí · Toca para abrir chat o arrastra para mover (⌘K)"
          className="hummingbird-mascot-shell relative flex h-full w-full cursor-pointer active:cursor-grabbing items-center justify-center rounded-full border-2 border-brand-accent/60 bg-surface-raised shadow-xl hover:border-brand-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <HummingbirdMascot
            size={52}
            animated
            className="drop-shadow-sm"
          />
        </button>

        {/* Satellite 1-Tap Voice Dictation Button (Bosque non-SaaS mode only; SaaS keeps 1 clean orb straight to chat) */}
        {renderVoiceSatellite && (
        <button
          type="button"
          data-mascot-voice
          onPointerEnter={preloadColibriModal}
          onFocus={preloadColibriModal}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            openWithVoice();
          }}
          aria-label="Dictar al Colibrí por voz"
          title="Hablar ahora"
          className="group/mic absolute -bottom-3 -right-3 flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-raised text-muted shadow-md transition group-hover/mic:scale-105 group-hover/mic:border-primary group-hover/mic:bg-primary group-hover/mic:text-on-primary group-active/mic:scale-95">
            <Mic size={14} aria-hidden="true" />
          </span>
        </button>
        )}
      </div>
      )}

      {/* Lazy-Mounted Native 60fps <dialog> Host (chunks preloaded on idle + pointerdown) */}
      {hasOpened && (
      <AgentModalHost
        isOpen={isOpen}
        hasOpened={hasOpened}
        onClose={handleClose}
        title="Colibrí"
        subtitle={
          isColibriSaasMode
            ? "Voz · Cámara · Foto"
            : "Finanzas · Agenda · Rutinas · Trading"
        }
        headerActions={
          <>
            {isSaasCustomer && saasSession?.quota ? (
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  window.requestAnimationFrame(openPlanModal);
                }}
                aria-label={`Cuota IA: ${saasSession.quota.chatUsed} de ${saasSession.quota.chatLimit} mensajes usados este mes`}
                title="Ver tu plan y cuotas IA"
                className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-xl border border-line bg-surface-soft px-2.5 text-xs font-semibold text-ink hover:border-primary/50 transition tabular-nums cursor-pointer"
              >
                <Gauge size={12} className="text-brand-accent shrink-0" aria-hidden="true" />
                <span>
                  {saasSession.quota.chatUsed}/{saasSession.quota.chatLimit}
                </span>
              </button>
            ) : !isColibriSaasMode ? (
              <ColibriSpendPill
                sessionDeltaUsd={sessionSpend.usd}
                sessionDeltaRequests={sessionSpend.reqs}
                sessionDeltaTokens={sessionSpend.tokens}
                lastUsage={lastUsage}
                onNavigate={handleClose}
              />
            ) : null}
            <button
              type="button"
              onClick={() => assistantApiRef.current?.toggleMemory()}
              aria-label="Memoria de Colibrí"
              title="Memoria de Colibrí"
              className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-soft text-muted transition hover:border-primary hover:text-ink"
            >
              <Brain size={14} aria-hidden="true" />
            </button>
            {hasMessages && (
              <button
                type="button"
                onClick={() => assistantApiRef.current?.toggleSearch()}
                aria-label="Buscar en el chat"
                title="Buscar en el historial (⌘F)"
                className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-soft text-muted transition hover:border-primary hover:text-ink"
              >
                <Search size={14} aria-hidden="true" />
              </button>
            )}
            {hasMessages &&
              (isResetConfirmVisible ? (
                <div className="inline-flex items-center gap-1 rounded-xl border border-warning-line bg-warning-soft px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={handleConfirmReset}
                    aria-label="Confirmar nueva conversación"
                    className="cursor-pointer min-h-11 sm:min-h-8 rounded-lg px-2.5 py-1 text-xs font-semibold text-warning transition hover:bg-surface-raised"
                  >
                    ¿Limpiar?
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    aria-label="Cancelar nueva conversación"
                    className="inline-flex min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 cursor-pointer items-center justify-center rounded-lg text-muted transition hover:text-ink"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleRequestReset}
                  aria-label="Nueva conversación"
                  title="Nueva conversación"
                  className="inline-flex min-h-11 min-w-11 sm:min-h-9 sm:min-w-9 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-soft text-muted transition hover:border-primary hover:text-ink"
                >
                  <SquarePen size={14} aria-hidden="true" />
                </button>
              ))}
          </>
        }
      >
        {({ isOpen: modalOpen }) => (
          <BosqueAiAssistant
            isOpen={modalOpen}
            autoListenToken={autoListenToken}
            autoCameraToken={autoCameraToken}
            onboardingCaptureToken={onboardingCaptureToken}
            autoPromptRequest={autoPromptRequest}
            guidedOnboardingRequest={guidedOnboardingRequest}
            onCloseModal={handleClose}
            onActivitiesMutated={refreshFromCloud}
            apiRef={assistantApiRef}
            onUsageReported={handleUsageReported}
            onHasMessagesChange={setHasMessages}
            onHasUndoableReceiptsChange={setHasUndoableReceipts}
          />
        )}
      </AgentModalHost>
      )}
    </>
  );
}
