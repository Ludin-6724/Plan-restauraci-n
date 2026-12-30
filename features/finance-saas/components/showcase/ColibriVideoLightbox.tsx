"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import type {
  CaptureMode,
  FeatureVideoAsset,
  FeatureVideoChapter,
} from "../../utils/feature-showcase";
import { ColibriFeatureVideo } from "./ColibriFeatureVideo";

export interface LightboxVideoItem {
  id: string;
  title: string;
  outcome: string;
  mode?: CaptureMode;
  modeLabel?: string;
  examplePhrase?: string;
  previewBadge?: string;
  previewResult?: string;
  video: FeatureVideoAsset;
  chapters?: readonly FeatureVideoChapter[];
}

function formatChapterStamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ColibriVideoLightbox({
  items,
  initialIndex = 0,
  onClose,
  onPrimaryAction,
  primaryActionLabel,
}: {
  items: readonly LightboxVideoItem[];
  initialIndex?: number;
  onClose: () => void;
  onPrimaryAction?: (item: LightboxVideoItem) => void;
  primaryActionLabel?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.max(0, Math.min(items.length - 1, initialIndex))
  );
  const [currentTime, setCurrentTime] = useState(0);
  const [seekRequest, setSeekRequest] = useState<{
    timeSec: number;
    token: number;
  } | null>(null);

  const canNavigate = items.length > 1;
  const activeItem = items[activeIdx] ?? items[0];

  const stepBy = useCallback(
    (delta: -1 | 1) => {
      if (items.length <= 1) return;
      setCurrentTime(0);
      setSeekRequest(null);
      setActiveIdx((prev) => (prev + delta + items.length) % items.length);
    },
    [items.length]
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    const prevFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
      window.requestAnimationFrame(() => {
        closeBtnRef.current?.focus({ preventScroll: true });
      });
    }

    return () => {
      if (dialog?.open) {
        try {
          dialog.close();
        } catch {
          /* ignore */
        }
      }
      if (prevFocused && prevFocused.isConnected) {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!canNavigate) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        stepBy(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepBy(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canNavigate, stepBy]);

  if (!activeItem) return null;

  const chapters = activeItem.chapters ?? [];
  let activeChapterIdx = 0;
  for (let i = 0; i < chapters.length; i += 1) {
    if (currentTime + 0.15 >= chapters[i]!.timeSec) {
      activeChapterIdx = i;
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="colibri-lightbox-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
      className="fixed inset-0 m-0 h-[100dvh] w-[100vw] max-h-none max-w-none bg-transparent p-3 sm:p-6 text-ink backdrop:bg-scrim open:flex items-center justify-center [&:not([open])]:hidden"
    >
      <div className="relative flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface-raised max-h-[94dvh] shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
          <div className="min-w-0 flex items-center gap-2">
            {activeItem.modeLabel && (
              <span className="shrink-0 rounded-full border border-line bg-surface-soft px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                {activeItem.modeLabel}
              </span>
            )}
            <h2
              id="colibri-lightbox-title"
              className="text-sm sm:text-base font-semibold text-ink truncate"
            >
              {activeItem.title}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canNavigate && (
              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() => stepBy(-1)}
                  aria-label="Video anterior"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  <ChevronLeft size={16} aria-hidden="true" />
                </button>
                <span className="font-mono text-xs text-muted tabular-nums px-1">
                  {activeIdx + 1}/{items.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepBy(1)}
                  aria-label="Siguiente video"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor de video"
              className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-line bg-surface-raised text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:items-center">
            <div className="md:col-span-6 flex justify-center">
              <ColibriFeatureVideo
                key={activeItem.id}
                video={activeItem.video}
                title={activeItem.title}
                mode={activeItem.mode}
                chapters={activeItem.chapters}
                fallbackBadge={activeItem.previewBadge}
                fallbackPhrase={activeItem.examplePhrase}
                fallbackResult={activeItem.previewResult}
                seekRequest={seekRequest}
                onProgressChange={({ currentTime: nextTime }) =>
                  setCurrentTime(nextTime)
                }
                className="!max-w-[310px]"
              />
            </div>

            <div className="md:col-span-6 space-y-4">
              <div className="space-y-2">
                <p className="text-sm text-muted leading-relaxed text-pretty">
                  {activeItem.outcome}
                </p>

                {(activeItem.examplePhrase || activeItem.previewResult) && (
                  <div className="rounded-xl border border-line bg-surface p-3 font-mono text-xs tabular-nums space-y-1">
                    {activeItem.examplePhrase && (
                      <p className="text-ink">{activeItem.examplePhrase}</p>
                    )}
                    {activeItem.previewResult && (
                      <p className="font-semibold text-success">
                        {activeItem.previewResult}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {chapters.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink">
                    Saltar a un momento del video
                  </p>
                  <div className="space-y-1.5">
                    {chapters.map((ch, idx) => {
                      const isActive = idx === activeChapterIdx;
                      return (
                        <button
                          key={`${activeItem.id}-lb-ch-${ch.timeSec}`}
                          type="button"
                          onClick={() =>
                            setSeekRequest((prev) => ({
                              timeSec: ch.timeSec,
                              token: (prev?.token ?? 0) + 1,
                            }))
                          }
                          className={`w-full rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                            isActive
                              ? "border-success-line bg-success-soft/65"
                              : "border-line bg-surface hover:border-line-strong hover:bg-hover"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-ink">
                              {ch.label}
                            </span>
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                isActive
                                  ? "font-semibold text-success"
                                  : "text-subtle"
                              }`}
                            >
                              {formatChapterStamp(ch.timeSec)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted leading-snug">
                            {ch.detail}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {onPrimaryAction && primaryActionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPrimaryAction(activeItem);
                  }}
                  className="btn-primary w-full min-h-11 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{primaryActionLabel}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
