"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { RotateCcw, X } from "lucide-react";

export interface UndoToastOptions {
  /** Short human message describing what was removed or changed. */
  message: string;
  /** Optional callback to restore the previous state. When omitted, renders an info toast. */
  onUndo?: () => void;
  /** Undo button label (defaults to "Deshacer"). */
  undoLabel?: string;
  /** Auto-dismiss delay in milliseconds (defaults to 6000). */
  durationMs?: number;
}

interface ActiveToast extends UndoToastOptions {
  id: number;
}

interface UndoToastContextValue {
  showToast: (options: UndoToastOptions) => void;
  dismissToast: () => void;
}

const UndoToastContext = createContext<UndoToastContextValue>({
  showToast: () => {},
  dismissToast: () => {},
});

export function useUndoToast(): UndoToastContextValue {
  return useContext(UndoToastContext);
}

export function UndoToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<number | null>(null);
  const idRef = useRef(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (options: UndoToastOptions) => {
      clearTimer();
      idRef.current += 1;
      const id = idRef.current;
      const duration = options.durationMs ?? 6000;
      setToast({ ...options, id });
      timerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
        timerRef.current = null;
      }, duration);
    },
    [clearTimer]
  );

  useEffect(() => () => clearTimer(), [clearTimer]);

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  const handleUndo = () => {
    if (!toast?.onUndo) return;
    const undoFn = toast.onUndo;
    dismissToast();
    undoFn();
  };

  return (
    <UndoToastContext.Provider value={value}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 z-[85] w-[min(calc(100vw-2rem),26rem)] pointer-events-auto"
          style={{ bottom: "calc(var(--mobile-nav-height, 4.5rem) + 0.75rem)" }}
        >
          <div className="flex items-center justify-between gap-2 rounded-xl border border-line-strong bg-surface-raised px-3.5 py-2.5 text-sm text-ink shadow-lg">
            <span className="min-w-0 flex-1 truncate">{toast.message}</span>
            {toast.onUndo && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition hover:brightness-105"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {toast.undoLabel ?? "Deshacer"}
              </button>
            )}
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Cerrar aviso"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-subtle hover:bg-hover hover:text-ink transition"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </UndoToastContext.Provider>
  );
}
