"use client";

import { useCallback, useEffect, useState } from "react";
import { Mic } from "lucide-react";
import { useData } from "@/lib/data-context";
import { AgentModalHost } from "./agent-modal-host";
import { BosqueAiAssistant } from "./bosque-ai-assistant";

/**
 * Ergonomic global entry points for the conversational AI assistant:
 * - Desktop header pill (open chat + contiguous 1-tap mic button + Cmd/Ctrl+K shortcut)
 * - Mobile thumb-zone FAB positioned above bottom nav (`bottom-[calc(5.15rem+env(safe-area-inset-bottom))]`)
 * - Lazy-mounted 60fps `<dialog>` modal preserving conversation across minimize/reopen
 */
export function AiAgentShellLauncher() {
  const { refreshFromCloud } = useData();
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [autoListenToken, setAutoListenToken] = useState(0);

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

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setHasOpened(true);
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      {/* Desktop Header Compact Pill (Chat + 1-Tap Voice) */}
      <div className="inline-flex items-center rounded-full border border-line bg-surface-raised/95 p-0.5 shadow-xs">
        <button
          type="button"
          onClick={openChat}
          aria-label="Abrir Asistente IA (Cmd+K)"
          className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold text-ink hover:bg-surface-soft transition"
        >
          <span className="ai-orb h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Asistente</span>
          <kbd className="hidden md:inline-block rounded bg-surface-soft px-1.5 py-0.5 font-mono text-[10px] text-subtle border border-line/70">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          onClick={openWithVoice}
          aria-label="Dictar al Asistente IA por voz"
          title="Hablar ahora"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-primary/15 hover:text-primary-bright transition"
        >
          <Mic size={14} />
        </button>
      </div>

      {/* Mobile Thumb-Zone FAB (1-tap voice dictation above bottom nav bar) */}
      <button
        type="button"
        onClick={openWithVoice}
        aria-label="Hablar con el Asistente IA"
        className="fixed right-4 bottom-[calc(5.15rem+env(safe-area-inset-bottom))] z-40 flex h-13 w-13 items-center justify-center rounded-full border border-primary/50 bg-surface-raised/95 shadow-xl backdrop-blur-md transition active:scale-95 md:hidden"
      >
        <span className="ai-orb h-8 w-8 flex items-center justify-center">
          <Mic size={15} className="text-white drop-shadow" />
        </span>
      </button>

      {/* Lazy-Mounted Native 60fps <dialog> Host */}
      <AgentModalHost
        isOpen={isOpen}
        hasOpened={hasOpened}
        onClose={handleClose}
        title="Asistente Bosque"
        subtitle="Tickets IBKR · Recordatorios · Actividades"
      >
        {({ isOpen: modalOpen }) => (
          <BosqueAiAssistant
            isOpen={modalOpen}
            autoListenToken={autoListenToken}
            onCloseModal={handleClose}
            onActivitiesMutated={refreshFromCloud}
          />
        )}
      </AgentModalHost>
    </>
  );
}
