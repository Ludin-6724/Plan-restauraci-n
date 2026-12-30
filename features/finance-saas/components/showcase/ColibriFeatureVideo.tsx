"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Captions,
  Maximize2,
  Mic,
  Pause,
  Play,
  Pointer,
  RotateCcw,
} from "lucide-react";
import type {
  CaptureMode,
  FeatureVideoAsset,
  FeatureVideoChapter,
} from "../../utils/feature-showcase";

interface NetworkInformationLike {
  saveData?: boolean;
}

const SPEED_OPTIONS = [1, 1.5, 0.75] as const;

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

function formatSec(sec: number): string {
  const safe = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const mins = Math.floor(safe / 60);
  const rem = Math.floor(safe % 60);
  return `${mins}:${String(rem).padStart(2, "0")}`;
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
  chapters,
  fallbackBadge,
  fallbackPhrase,
  fallbackResult,
  autoPlayWhenVisible = true,
  compact = false,
  interactive = true,
  loop = true,
  seekRequest = null,
  onProgressChange,
  onEnded,
  onExpand,
  className = "",
}: {
  video: FeatureVideoAsset;
  title: string;
  mode?: CaptureMode;
  chapters?: readonly FeatureVideoChapter[];
  fallbackBadge?: string;
  fallbackPhrase?: string;
  fallbackResult?: string;
  autoPlayWhenVisible?: boolean;
  compact?: boolean;
  interactive?: boolean;
  loop?: boolean;
  seekRequest?: { timeSec: number; token: number } | null;
  onProgressChange?: (progress: {
    ratio: number;
    currentTime: number;
    duration: number;
  }) => void;
  onEnded?: () => void;
  onExpand?: () => void;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onProgressRef = useRef(onProgressChange);
  const onEndedRef = useRef(onEnded);
  const userPausedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDuration, setMediaDuration] = useState(video.durationSec);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [captionsOn, setCaptionsOn] = useState(true);

  useEffect(() => {
    onProgressRef.current = onProgressChange;
    onEndedRef.current = onEnded;
  }, [onProgressChange, onEnded]);

  const playbackRate = SPEED_OPTIONS[speedIdx]!;

  useEffect(() => {
    const media = videoRef.current;
    if (media) {
      media.playbackRate = playbackRate;
    }
  }, [playbackRate, video.src]);

  // Honor explicit external seek requests (e.g. clicking a chapter pill in the Showcase)
  useEffect(() => {
    if (!seekRequest) return;
    const media = videoRef.current;
    if (!media || hasFailed) return;
    const dur =
      Number.isFinite(media.duration) && media.duration > 0
        ? media.duration
        : video.durationSec;
    const clamped = Math.max(0, Math.min(dur, seekRequest.timeSec));
    media.currentTime = clamped;
    userPausedRef.current = false;
    void media.play().catch(() => {
      /* Browser may require user gesture if triggered programmatically */
    });
  }, [seekRequest, hasFailed, video.durationSec]);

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
          if (!userPausedRef.current && !shouldSuppressAutoplay()) {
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
  }, [autoPlayWhenVisible, hasFailed, video.src]);

  const effectiveDuration =
    Number.isFinite(mediaDuration) && mediaDuration > 0
      ? mediaDuration
      : Math.max(1, video.durationSec);

  const progressRatio = Math.max(
    0,
    Math.min(1, currentTime / effectiveDuration)
  );

  const activeCaption = useMemo(() => {
    if (!chapters || chapters.length === 0) return null;
    let active = chapters[0]!;
    for (const ch of chapters) {
      if (currentTime + 0.15 >= ch.timeSec) {
        active = ch;
      }
    }
    return active;
  }, [chapters, currentTime]);

  const handleTogglePlay = () => {
    const media = videoRef.current;
    if (!media || hasFailed) return;
    if (media.paused) {
      userPausedRef.current = false;
      media.playbackRate = playbackRate;
      void media.play().catch(() => {
        setHasFailed(true);
      });
    } else {
      userPausedRef.current = true;
      media.pause();
    }
  };

  const handleReplay = () => {
    const media = videoRef.current;
    if (!media || hasFailed) return;
    media.currentTime = 0;
    setCurrentTime(0);
    userPausedRef.current = false;
    media.playbackRate = playbackRate;
    onProgressRef.current?.({ ratio: 0, currentTime: 0, duration: effectiveDuration });
    void media.play().catch(() => {
      /* ignore */
    });
  };

  const handleScrub = (nextSec: number) => {
    const media = videoRef.current;
    const clamped = Math.max(0, Math.min(effectiveDuration, nextSec));
    setCurrentTime(clamped);
    if (media && !hasFailed) {
      media.currentTime = clamped;
    }
    onProgressRef.current?.({
      ratio: clamped / effectiveDuration,
      currentTime: clamped,
      duration: effectiveDuration,
    });
  };

  const cycleSpeed = () => {
    setSpeedIdx((prev) => (prev + 1) % SPEED_OPTIONS.length);
  };

  const isVertical = video.aspect === "9:16";
  const frameWidthClass = isVertical
    ? compact
      ? "mx-auto w-full max-w-[236px]"
      : "mx-auto w-full max-w-[276px]"
    : "w-full";

  const mediaAspectClass = isVertical ? "aspect-[195/422]" : "aspect-video";

  return (
    <div
      ref={containerRef}
      className={`overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-sm ${frameWidthClass} ${className}`}
    >
      {/* Pure, unobstructed app viewport */}
      <div className={`relative w-full bg-surface ${mediaAspectClass}`}>
        {!hasFailed ? (
          <>
            <video
              key={video.src}
              ref={videoRef}
              src={video.src}
              poster={video.poster}
              muted
              loop={loop}
              playsInline
              preload={autoPlayWhenVisible ? "metadata" : "none"}
              aria-label={title}
              onClick={handleTogglePlay}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setMediaDuration(dur);
                }
                e.currentTarget.playbackRate = playbackRate;
              }}
              onTimeUpdate={(e) => {
                const cur = e.currentTarget.currentTime;
                const dur =
                  Number.isFinite(e.currentTarget.duration) &&
                  e.currentTarget.duration > 0
                    ? e.currentTarget.duration
                    : effectiveDuration;
                setCurrentTime(cur);
                onProgressRef.current?.({
                  ratio: Math.max(0, Math.min(1, cur / dur)),
                  currentTime: cur,
                  duration: dur,
                });
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => {
                setIsPlaying(false);
                onEndedRef.current?.();
              }}
              onError={() => setHasFailed(true)}
              className="h-full w-full cursor-pointer object-contain bg-surface"
            >
              <track
                kind="captions"
                srcLang="es"
                label="Español"
                src={video.captions}
              />
            </video>

            {!interactive && (
              <div className="absolute bottom-2.5 right-2.5 z-20">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={
                    isPlaying
                      ? `Pausar demostración: ${title}`
                      : `Reproducir demostración: ${title}`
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
            )}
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

      {/* Docked Interactive Control Bar + Live Caption Strip (zero overlap on app chrome) */}
      {interactive && !hasFailed && (
        <div className="border-t border-line bg-surface-raised px-2.5 py-2 space-y-1.5">
          {captionsOn && activeCaption && (
            <p
              aria-live="off"
              className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] leading-snug text-ink min-h-[2.75rem] flex items-center"
            >
              <span className="line-clamp-2">{activeCaption.detail}</span>
            </p>
          )}

          {/* Scrubbable Timeline with Chapter Tick Markers */}
          <div className="space-y-1">
            <div className="relative flex items-center h-5">
              {/* Background progress track */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 h-1.5 rounded-full bg-surface-soft overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(progressRatio * 100).toFixed(2)}%` }}
                />
              </div>

              {/* Chapter notch markers */}
              {chapters &&
                chapters.slice(1).map((ch) => {
                  const pct = Math.max(
                    4,
                    Math.min(96, (ch.timeSec / effectiveDuration) * 100)
                  );
                  return (
                    <span
                      key={ch.timeSec}
                      aria-hidden="true"
                      style={{ left: `${pct}%` }}
                      className="pointer-events-none absolute h-2 w-[2px] -translate-x-1/2 rounded-full bg-canvas/90"
                    />
                  );
                })}

              <input
                type="range"
                min={0}
                max={Number(effectiveDuration.toFixed(2))}
                step={0.05}
                value={Number(currentTime.toFixed(2))}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label={`Línea de tiempo: ${title}`}
                aria-valuetext={`${formatSec(currentTime)} de ${formatSec(effectiveDuration)}`}
                className="colibri-video-scrubber relative z-10 w-full cursor-pointer"
              />
            </div>

            {/* Compact Accessible Transport Row */}
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={
                    isPlaying ? `Pausar ${title}` : `Reproducir ${title}`
                  }
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {isPlaying ? (
                    <Pause size={13} aria-hidden="true" />
                  ) : (
                    <Play
                      size={13}
                      className="translate-x-[0.5px]"
                      aria-hidden="true"
                    />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleReplay}
                  aria-label={`Reiniciar ${title}`}
                  title="Reiniciar"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                </button>

                <span className="font-mono text-[10px] font-medium text-subtle tabular-nums pl-0.5">
                  {formatSec(currentTime)}/{formatSec(effectiveDuration)}
                </span>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={cycleSpeed}
                  aria-label={`Velocidad de reproducción ${playbackRate}x`}
                  title="Cambiar velocidad"
                  className="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 font-mono text-[10px] font-semibold text-muted hover:bg-hover hover:text-ink transition tabular-nums cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {playbackRate}×
                </button>

                {chapters && chapters.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCaptionsOn((v) => !v)}
                    aria-pressed={captionsOn}
                    aria-label={
                      captionsOn ? "Ocultar subtítulos" : "Mostrar subtítulos"
                    }
                    title={
                      captionsOn ? "Ocultar subtítulos" : "Mostrar subtítulos"
                    }
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      captionsOn
                        ? "bg-success-soft text-success"
                        : "text-muted hover:bg-hover hover:text-ink"
                    }`}
                  >
                    <Captions size={14} aria-hidden="true" />
                  </button>
                )}

                {onExpand && (
                  <button
                    type="button"
                    onClick={onExpand}
                    aria-label={`Ampliar demostración: ${title}`}
                    title="Ampliar video"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-ink transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Maximize2 size={13} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
