"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, RotateCcw } from "lucide-react";
import { useData } from "@/lib/data-context";
import type { AiRequestUsageMeta } from "../types/envelope";
import { AgentModalHost } from "./agent-modal-host";
import {
  BosqueAiAssistant,
  type BosqueAiAssistantHandle,
} from "./bosque-ai-assistant";
import { ColibriSpendPill } from "./colibri-spend-pill";
import { HummingbirdMascot } from "./hummingbird-mascot";

const POSITION_STORAGE_KEY = "bosque:ai-mascot-pos:v1";
const MASCOT_SIZE = 60;
const EDGE_MARGIN = 14;
const DESKTOP_BOTTOM_MARGIN = 22;
const MOBILE_BOTTOM_MARGIN = 92; // Keeps clear of mobile bottom navigation bar
const DRAG_THRESHOLD_PX = 6;

interface NormalizedPos {
  rx: number;
  ry: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getViewportBounds() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bottomMargin = vw < 768 ? MOBILE_BOTTOM_MARGIN : DESKTOP_BOTTOM_MARGIN;
  const minX = EDGE_MARGIN;
  const maxX = Math.max(minX, vw - MASCOT_SIZE - EDGE_MARGIN);
  const minY = EDGE_MARGIN;
  const maxY = Math.max(minY, vh - MASCOT_SIZE - bottomMargin);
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
  const { vw, minX, maxX, minY, maxY } = getViewportBounds();
  const x = Math.round(minX + norm.rx * (maxX - minX));
  const y = Math.round(minY + norm.ry * (maxY - minY));
  const facing = x + MASCOT_SIZE / 2 >= vw / 2 ? "left" : "right";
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
export function AiAgentShellLauncher() {
  const { refreshFromCloud } = useData();
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [autoListenToken, setAutoListenToken] = useState(0);
  const [hasMessages, setHasMessages] = useState(false);
  const [sessionSpend, setSessionSpend] = useState({ usd: 0, reqs: 0, tokens: 0 });
  const [lastUsage, setLastUsage] = useState<AiRequestUsageMeta | null>(null);

  const assistantApiRef = useRef<BosqueAiAssistantHandle | null>(null);
  const mascotRef = useRef<HTMLDivElement>(null);
  const posRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const normPosRef = useRef<NormalizedPos>({ rx: 1, ry: 1 });
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const applyMascotTransform = useCallback((x: number, y: number, facing?: "left" | "right") => {
    const el = mascotRef.current;
    if (!el) return;
    posRef.current = { x, y };
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    if (facing) {
      el.dataset.facing = facing;
    }
  }, []);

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
    setIsOpen(false);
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
      const next = normalizedToPixels(normPosRef.current);
      applyMascotTransform(next.x, next.y, next.facing);
    };

    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, [applyMascotTransform]);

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
      const detail = (evt as CustomEvent<{ voice?: boolean }>).detail;
      setHasOpened(true);
      setIsOpen(true);
      if (detail?.voice) {
        setAutoListenToken((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("bosque:open-colibri", onOpenColibri);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("bosque:open-colibri", onOpenColibri);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    // Allow satellite mic button to trigger immediately without starting a drag
    if (target.closest("[data-mascot-voice]")) return;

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
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.pointerId !== e.pointerId) return;

    const wasMoved = drag.moved;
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

      const { vw } = getViewportBounds();
      const { x, y } = posRef.current;
      const inwardFacing = x + MASCOT_SIZE / 2 >= vw / 2 ? "left" : "right";
      applyMascotTransform(Math.round(x), Math.round(y), inwardFacing);

      const norm = pixelsToNormalized(x, y);
      normPosRef.current = norm;
      saveNormalizedPos(norm);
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
      {/* Draggable Floating Hummingbird Mascot (Desktop + Mobile) */}
      <div
        ref={mascotRef}
        data-facing="left"
        data-hidden={isOpen ? "true" : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="hummingbird-mascot-dock group fixed top-0 left-0 z-40 h-[60px] w-[60px] touch-none select-none will-change-transform"
      >
        {/* Subtle floating label tooltip on desktop hover */}
        <div
          data-mascot-tooltip
          aria-hidden="true"
          className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-surface-raised/95 px-2.5 py-1 text-[10px] font-semibold text-ink shadow-md opacity-0 translate-y-1 transition duration-150 group-hover:opacity-100 group-hover:translate-y-0 hidden md:flex items-center gap-1.5"
        >
          <span>Colibrí</span>
          <span className="text-subtle font-normal">· Arrastra</span>
          <kbd className="rounded bg-surface-soft px-1 py-0.2 font-mono text-[9px] text-subtle border border-line/70">
            ⌘K
          </kbd>
        </div>

        {/* Soft iridescent ambient aura */}
        <span
          aria-hidden="true"
          className="hummingbird-mascot-aura pointer-events-none absolute -inset-2 rounded-full"
        />

        {/* Primary Draggable & Clickable Hummingbird Button */}
        <button
          type="button"
          onClick={handleMascotClick}
          aria-label="Asistente Colibrí: arrastra para moverlo o haz clic para conversar (Cmd+K)"
          title="Asistente Colibrí · Arrastra para mover o clic para abrir (⌘K)"
          className="hummingbird-mascot-shell relative flex h-full w-full cursor-grab active:cursor-grabbing items-center justify-center rounded-full border border-primary/45 bg-surface-raised/85 shadow-xl backdrop-blur-md hover:border-primary-bright/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <HummingbirdMascot
            size={58}
            animated
            className="drop-shadow-[0_6px_12px_rgba(4,28,18,0.45)]"
          />
        </button>

        {/* Satellite 1-Tap Voice Dictation Button */}
        <button
          type="button"
          data-mascot-voice
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            openWithVoice();
          }}
          aria-label="Dictar al Colibrí por voz"
          title="Hablar ahora"
          className="absolute -bottom-1 -right-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-line bg-surface-raised text-muted shadow-md transition hover:scale-105 hover:border-primary hover:bg-primary hover:text-on-primary active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Mic size={13} aria-hidden="true" />
        </button>
      </div>

      {/* Lazy-Mounted Native 60fps <dialog> Host */}
      <AgentModalHost
        isOpen={isOpen}
        hasOpened={hasOpened}
        onClose={handleClose}
        title="Colibrí"
        subtitle="Tickets IBKR · Recordatorios · Actividades"
        headerActions={
          <>
            <ColibriSpendPill
              sessionDeltaUsd={sessionSpend.usd}
              sessionDeltaRequests={sessionSpend.reqs}
              sessionDeltaTokens={sessionSpend.tokens}
              lastUsage={lastUsage}
            />
            {hasMessages && (
              <button
                type="button"
                onClick={() => assistantApiRef.current?.resetThread()}
                aria-label="Nueva conversación"
                title="Nueva charla"
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-line bg-surface-soft text-muted transition hover:border-primary hover:text-ink"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
            )}
          </>
        }
      >
        {({ isOpen: modalOpen }) => (
          <BosqueAiAssistant
            isOpen={modalOpen}
            autoListenToken={autoListenToken}
            onCloseModal={handleClose}
            onActivitiesMutated={refreshFromCloud}
            apiRef={assistantApiRef}
            onUsageReported={handleUsageReported}
            onHasMessagesChange={setHasMessages}
          />
        )}
      </AgentModalHost>
    </>
  );
}
