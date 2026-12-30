"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronLeft,
  ChevronUp,
  Lock,
  Mic,
  Pause,
  Play,
  Trash2,
} from "lucide-react";
import type { VoiceRecorderStatus } from "../hooks/use-voice-note-recorder";
import { VOICE_MAX_DURATION_SEC, formatVoiceDuration } from "../utils/voice-audio";

const LIVE_BAR_COUNT = 28;

export interface VoiceNoteRecorderBarProps {
  status: VoiceRecorderStatus;
  elapsedSec: number;
  isNearLimit: boolean;
  /** Subscribes to 40 ms RMS chunks for 60fps direct-DOM waveform animation (zero React re-renders). */
  subscribeLiveLevel: (listener: (rms: number) => void) => () => void;
  /** Preview audio URL generated while paused in locked mode. */
  previewAudioUrl: string | null;
  previewWaveform: number[];
  previewDurationSec: number;
  /** Direct DOM refs for 60fps finger-tracking transforms during Hold mode. */
  slideCancelHintRef?: React.RefObject<HTMLDivElement | null>;
  lockPillRef?: React.RefObject<HTMLDivElement | null>;
  cancelActive?: boolean;
  lockArmed?: boolean;
  onCancel: () => void;
  onPause: () => void;
  onResume: () => void;
  onSend: () => void;
}

/**
 * WhatsApp-style active recording bar:
 * - Hold mode: pulsing red dot + timer + 60fps finger-tracking "Desliza para cancelar" + floating Lock pill.
 * - Locked / Paused mode: 60fps live GPU waveform (or playable audio preview when paused) + Trash / Pause-Resume / Send.
 */
export function VoiceNoteRecorderBar({
  status,
  elapsedSec,
  isNearLimit,
  subscribeLiveLevel,
  previewAudioUrl,
  previewWaveform,
  previewDurationSec,
  slideCancelHintRef,
  lockPillRef,
  cancelActive = false,
  lockArmed = false,
  onCancel,
  onPause,
  onResume,
  onSend,
}: VoiceNoteRecorderBarProps) {
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const levelRingRef = useRef<number[]>(new Array(LIVE_BAR_COUNT).fill(0.14));
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Drive live waveform bar heights via direct DOM scaleY (0 React state churn while recording)
  useEffect(() => {
    if (status !== "recording_hold" && status !== "recording_locked") return;
    levelRingRef.current = new Array(LIVE_BAR_COUNT).fill(0.14);

    let rafId: number | null = null;
    const paint = () => {
      rafId = null;
      const ring = levelRingRef.current;
      for (let i = 0; i < LIVE_BAR_COUNT; i += 1) {
        const el = barRefs.current[i];
        if (!el) continue;
        const scale = Math.max(0.14, Math.min(1, ring[i] ?? 0.14));
        el.style.transform = `scaleY(${scale.toFixed(3)})`;
      }
    };

    const unsub = subscribeLiveLevel((rms) => {
      // Perceptual boost so normal conversational speech fills the waveform cleanly
      const normalized = Math.min(1, Math.pow(Math.min(1, rms * 5.2), 0.72));
      const ring = levelRingRef.current;
      ring.shift();
      ring.push(Math.max(0.14, normalized));
      if (rafId === null) {
        rafId = requestAnimationFrame(paint);
      }
    });

    paint();
    return () => {
      unsub();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [status, subscribeLiveLevel]);

  const togglePreviewPlay = async () => {
    const el = previewAudioRef.current;
    if (!el || !previewAudioUrl) return;
    if (!el.paused) {
      el.pause();
      setPreviewPlaying(false);
      return;
    }
    try {
      await el.play();
      setPreviewPlaying(true);
    } catch {
      setPreviewPlaying(false);
    }
  };

  if (status === "recording_hold") {
    return (
      <div
        data-voice-control="true"
        role="status"
        aria-live="polite"
        className="relative flex min-h-[52px] items-center justify-between gap-2 rounded-2xl border border-danger-line bg-danger-soft px-3 py-2 select-none"
      >
        {/* Floating WhatsApp Lock Pill positioned directly above the hold-mic thumb button */}
        <div
          ref={lockPillRef}
          aria-hidden="true"
          className={`pointer-events-none absolute -top-16 -right-14 sm:-right-12 flex flex-col items-center gap-0.5 rounded-full border px-2.5 py-2 shadow-lg transition-colors ${
            lockArmed
              ? "border-primary bg-primary text-on-primary"
              : "border-line-strong bg-surface-raised text-ink"
          }`}
        >
          <Lock size={14} />
          <ChevronUp size={12} className="colibri-lock-chevron" />
        </div>

        {/* Left: Pulsing dot + Timer */}
        <div className="flex items-center gap-2 shrink-0">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full bg-danger-solid colibri-rec-dot"
          />
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${
              isNearLimit ? "text-warning" : "text-ink"
            }`}
          >
            {formatVoiceDuration(elapsedSec)}
          </span>
        </div>

        {/* Center: Finger-tracking Slide-to-Cancel hint */}
        <div
          ref={slideCancelHintRef}
          className={`flex items-center gap-1 text-xs font-medium transition-colors will-change-transform ${
            cancelActive ? "text-danger-text font-semibold" : "text-muted"
          }`}
        >
          {cancelActive ? (
            <>
              <Trash2 size={14} aria-hidden="true" />
              <span>Suelta para cancelar</span>
            </>
          ) : (
            <>
              <ChevronLeft size={14} className="colibri-slide-chevron" aria-hidden="true" />
              <span>Desliza para cancelar</span>
            </>
          )}
        </div>

        {/* Right spacer aligned with the active hold mic button */}
        <span className="w-12 shrink-0 text-right text-[10px] font-medium text-subtle">
          ↑ Fijar
        </span>
      </div>
    );
  }

  // Locked hands-free or Paused mode (full WhatsApp recording dock)
  const previewProgress =
    previewDurationSec > 0
      ? Math.max(0, Math.min(1, previewTime / previewDurationSec))
      : 0;
  const previewBars =
    previewWaveform.length > 0 ? previewWaveform : new Array(LIVE_BAR_COUNT).fill(24);

  return (
    <div
      data-voice-control="true"
      role="region"
      aria-label="Grabadora de nota de voz"
      className="rounded-2xl border border-line-strong bg-surface-raised px-3 py-2.5 space-y-2.5 select-none"
    >
      {/* Top Row: Live Waveform while recording, OR Playable Preview when paused */}
      {status === "paused" ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-soft px-2.5 py-2">
          {previewAudioUrl && (
            <audio
              key={previewAudioUrl}
              ref={previewAudioRef}
              src={previewAudioUrl}
              preload="metadata"
              onTimeUpdate={(e) => setPreviewTime(e.currentTarget.currentTime)}
              onEnded={() => {
                setPreviewPlaying(false);
                setPreviewTime(0);
              }}
              onPause={() => setPreviewPlaying(false)}
              className="hidden"
            />
          )}
          <button
            type="button"
            onClick={() => void togglePreviewPlay()}
            disabled={!previewAudioUrl}
            aria-label={previewPlaying ? "Pausar vista previa" : "Escuchar vista previa"}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary cursor-pointer disabled:opacity-50"
          >
            {previewPlaying ? (
              <Pause size={14} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={14} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
            )}
          </button>

          <div className="flex h-6 flex-1 items-center gap-[2px] min-w-0">
            {previewBars.map((peak, idx) => {
              const barRatio = (idx + 0.5) / previewBars.length;
              const played = barRatio <= previewProgress && (previewPlaying || previewTime > 0);
              return (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{ height: `${Math.max(16, Math.min(100, peak))}%` }}
                  className={`flex-1 rounded-full ${played ? "bg-primary" : "bg-subtle/40"}`}
                />
              );
            })}
          </div>

          <span className="font-mono text-xs font-semibold tabular-nums text-muted shrink-0">
            {formatVoiceDuration(
              previewPlaying || previewTime > 0.05 ? previewTime : previewDurationSec || elapsedSec
            )}
          </span>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-0.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger-solid colibri-rec-dot"
          />
          <span
            className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
              isNearLimit ? "text-warning" : "text-ink"
            }`}
          >
            {formatVoiceDuration(elapsedSec)}
          </span>

          {/* 60fps Direct-DOM Live Scrolling Waveform */}
          <div
            aria-hidden="true"
            className="flex h-7 flex-1 items-center gap-[3px] min-w-0"
          >
            {Array.from({ length: LIVE_BAR_COUNT }, (_, idx) => (
              <span
                key={idx}
                ref={(el) => {
                  barRefs.current[idx] = el;
                }}
                className="h-full flex-1 origin-center rounded-full bg-primary/85 transition-none"
                style={{ transform: "scaleY(0.14)" }}
              />
            ))}
          </div>

          {isNearLimit && (
            <span className="text-[10px] font-mono text-warning shrink-0 tabular-nums">
              /{formatVoiceDuration(VOICE_MAX_DURATION_SEC)}
            </span>
          )}
        </div>
      )}

      {/* Bottom Row: WhatsApp Locked Control Trio (Trash · Pause/Resume · Send) */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Descartar nota de voz"
          title="Descartar nota de voz"
          className="inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:border-danger-line hover:bg-danger-soft hover:text-danger-text transition cursor-pointer"
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>

        {status === "paused" ? (
          <button
            type="button"
            onClick={onResume}
            aria-label="Reanudar grabación"
            className="inline-flex min-h-11 sm:min-h-10 items-center gap-1.5 rounded-full border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer"
          >
            <Mic size={15} aria-hidden="true" />
            <span>Reanudar</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPause}
            aria-label="Pausar grabación"
            className="inline-flex min-h-11 sm:min-h-10 items-center gap-1.5 rounded-full border border-danger-line bg-danger-soft px-4 text-xs font-semibold text-danger-text hover:opacity-90 transition cursor-pointer"
          >
            <Pause size={14} aria-hidden="true" />
            <span>Pausar</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSend}
          aria-label="Enviar nota de voz"
          title="Enviar nota de voz"
          className="btn-primary !h-11 !w-11 sm:!h-10 sm:!w-10 !p-0 !rounded-full shadow-xs inline-flex items-center justify-center cursor-pointer"
        >
          <ArrowUp size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
