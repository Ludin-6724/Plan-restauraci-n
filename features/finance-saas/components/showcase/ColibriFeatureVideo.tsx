"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Mic, Pause, Play, Pointer } from "lucide-react";
import type { CaptureMode, FeatureVideoAsset } from "../../utils/feature-showcase";

interface NetworkInformationLike {
  saveData?: boolean;
}

function shouldSuppressAutoplay(): boolean {
  if (typeof window === "undefined") return true;
  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
  const nav = window.navigator as Navigator & {
    connection?: NetworkInformationLike;
  };
  const saveData = Boolean(nav.connection?.saveData);
  return reducedMotion || saveData;
}

function ModeIcon({ mode }: { mode: CaptureMode }) {
  if (mode === "photo") return <Camera size={14} aria-hidden="true" />;
  if (mode === "voice") return <Mic size={14} aria-hidden="true" />;
  return <Pointer size={14} aria-hidden="true" />;
}

export function ColibriFeatureVideo({
  video,
  title,
  mode = "photo",
  fallbackBadge,
  fallbackPhrase,
  fallbackResult,
  autoPlayWhenVisible = true,
  compact = false,
  className = "",
}: {
  video: FeatureVideoAsset;
  title: string;
  mode?: CaptureMode;
  fallbackBadge?: string;
  fallbackPhrase?: string;
  fallbackResult?: string;
  autoPlayWhenVisible?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    const media = videoRef.current;
    if (!el || !media || hasFailed) return;

    if (!autoPlayWhenVisible || shouldSuppressAutoplay()) {
      media.pause();
      return;
    }

    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
          if (!userPaused && !shouldSuppressAutoplay()) {
            void media.play().catch(() => {
              /* Browser blocked autoplay; user can tap Play */
            });
          }
        } else {
          media.pause();
        }
      },
      { threshold: [0, 0.35, 0.7] }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [autoPlayWhenVisible, hasFailed, userPaused, video.src]);

  const handleTogglePlay = () => {
    const media = videoRef.current;
    if (!media || hasFailed) return;
    if (media.paused) {
      setUserPaused(false);
      void media.play().catch(() => {
        setHasFailed(true);
      });
    } else {
      setUserPaused(true);
      media.pause();
    }
  };

  const isVertical = video.aspect === "9:16";
  const frameWidthClass = isVertical
    ? compact
      ? "mx-auto w-full max-w-[210px] aspect-[9/16]"
      : "mx-auto w-full max-w-[268px] aspect-[9/16]"
    : "w-full aspect-video";

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-2xl border border-line-strong bg-sunken shadow-sm ring-1 ring-line/70 ${frameWidthClass} ${className}`}
    >
      {/* Subtle phone status bar notch indicator for 9:16 real app recordings */}
      {isVertical && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1.5 z-20 flex justify-center"
        >
          <span className="h-1 w-10 rounded-full bg-line-strong/80" />
        </div>
      )}

      {!hasFailed ? (
        <>
          <video
            key={video.src}
            ref={videoRef}
            src={video.src}
            poster={video.poster}
            muted
            loop
            playsInline
            preload="none"
            aria-label={title}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onError={() => setHasFailed(true)}
            className="h-full w-full object-cover"
          >
            <track
              kind="captions"
              srcLang="es"
              label="Español"
              src={video.captions}
            />
          </video>

          <div className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={
                isPlaying ? `Pausar demostración: ${title}` : `Reproducir demostración: ${title}`
              }
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-full border border-line-strong bg-canvas/90 px-2.5 text-[11px] font-semibold text-ink backdrop-blur-sm hover:bg-surface-raised transition cursor-pointer"
            >
              {isPlaying ? (
                <Pause size={13} aria-hidden="true" />
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Play size={13} aria-hidden="true" />
                  <span>{video.durationSec}s</span>
                </span>
              )}
            </button>
          </div>
        </>
      ) : (
        /* Deterministic Papel/Grafito preview fallback if video file is offline or blocked */
        <div
          role="img"
          aria-label={title}
          className="flex h-full w-full flex-col justify-between bg-surface p-4 text-left"
        >
          <div className="flex items-center justify-between gap-2 border-b border-line pb-2.5 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <ModeIcon mode={mode} />
              <span>{fallbackBadge ?? "Colibrí Finanzas"}</span>
            </span>
            <span className="font-mono text-[10px] text-subtle tabular-nums">
              {video.durationSec}s
            </span>
          </div>

          <div className="my-auto space-y-2.5 py-3">
            {fallbackPhrase && (
              <div className="rounded-xl border border-line bg-canvas px-3 py-2.5 text-xs text-ink leading-snug">
                {fallbackPhrase}
              </div>
            )}
            {fallbackResult && (
              <div className="rounded-xl border border-success-line bg-success-soft px-3 py-2.5 font-mono text-xs font-semibold text-success tabular-nums leading-snug">
                {fallbackResult}
              </div>
            )}
          </div>

          <p className="border-t border-line pt-2 text-[11px] text-subtle truncate">
            {title}
          </p>
        </div>
      )}
    </div>
  );
}
