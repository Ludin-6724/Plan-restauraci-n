"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { loadVoiceNoteAudio } from "../services/voice-note-store";
import type { VoiceNoteMessageMeta } from "../utils/thread-storage";
import { formatVoiceDuration } from "../utils/voice-audio";

const PLAYBACK_RATES = [1, 1.5, 2] as const;

// Global coordinator: ensures at most one voice note plays at a time across the chat thread
const activeStopCallbacks = new Set<() => void>();
function pauseAllOtherVoiceNotes(except?: () => void) {
  activeStopCallbacks.forEach((stop) => {
    if (stop !== except) stop();
  });
}

export interface VoiceNoteBubbleProps {
  messageId: string;
  voiceNote: VoiceNoteMessageMeta;
  transcript: string;
  onRetryTranscribe?: (messageId: string, audioId: string) => void;
}

/**
 * WhatsApp-style playable voice note bubble:
 * - Play/Pause button + 36-bar interactive scrubbable waveform + tabular timer + 1x/1.5x/2x speed pill.
 * - Audio plays directly from local IndexedDB (16 kHz WAV), even while TinyASR finishes transcribing.
 * - Transcript stays collapsed behind "Ver transcripción" by default so the UX feels natively like sending audio,
 *   and auto-expands when opened on another device where the local audio blob isn't present.
 */
export const VoiceNoteBubble = memo(function VoiceNoteBubble({
  messageId,
  voiceNote,
  transcript,
  onRetryTranscribe,
}: VoiceNoteBubbleProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioLookupDone, setAudioLookupDone] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(voiceNote.durationSec);
  const [rateIndex, setRateIndex] = useState(0);
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef(false);

  // Hydrate local audio blob from IndexedDB on mount and revoke object URL cleanly on unmount
  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    void loadVoiceNoteAudio(voiceNote.audioId).then((blob) => {
      if (cancelled) return;
      if (blob) {
        createdUrl = URL.createObjectURL(blob);
        setAudioUrl(createdUrl);
      } else {
        setAudioUrl(null);
      }
      setAudioLookupDone(true);
    });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [voiceNote.audioId]);

  const pauseSelf = useCallback(() => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    activeStopCallbacks.add(pauseSelf);
    return () => {
      activeStopCallbacks.delete(pauseSelf);
    };
  }, [pauseSelf]);

  const playbackRate = PLAYBACK_RATES[rateIndex]!;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = playbackRate;
    }
  }, [playbackRate, audioUrl]);

  const togglePlay = useCallback(async () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    if (!el.paused) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    pauseAllOtherVoiceNotes(pauseSelf);
    el.playbackRate = playbackRate;
    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
    }
  }, [audioUrl, pauseSelf, playbackRate]);

  const seekToRatio = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const targetDuration =
        audioRef.current && Number.isFinite(audioRef.current.duration) && audioRef.current.duration > 0
          ? audioRef.current.duration
          : duration;
      const nextTime = clamped * targetDuration;
      setCurrentTime(nextTime);
      if (audioRef.current && Number.isFinite(nextTime)) {
        audioRef.current.currentTime = nextTime;
      }
    },
    [duration]
  );

  const ratioFromClientX = useCallback((clientX: number) => {
    const el = waveformRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  }, []);

  const handleWaveformPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!audioUrl) return;
    e.preventDefault();
    isScrubbingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    seekToRatio(ratioFromClientX(e.clientX));
  };

  const handleWaveformPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    seekToRatio(ratioFromClientX(e.clientX));
  };

  const handleWaveformPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    isScrubbingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWaveformKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!audioUrl || duration <= 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      seekToRatio((currentTime + 2) / duration);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekToRatio((currentTime - 2) / duration);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      void togglePlay();
    }
  };

  const cyclePlaybackRate = () => {
    setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length);
  };

  const effectiveDuration = duration > 0 ? duration : Math.max(0.5, voiceNote.durationSec);
  const progressRatio =
    effectiveDuration > 0 ? Math.max(0, Math.min(1, currentTime / effectiveDuration)) : 0;
  const bars = voiceNote.waveform.length > 0 ? voiceNote.waveform : [20, 45, 70, 55, 35, 65, 40, 25];
  const hasTranscript = transcript.trim().length > 0;
  const audioMissingOnDevice = audioLookupDone && !audioUrl;
  const showTranscriptBody = hasTranscript && (transcriptOpen || audioMissingOnDevice);

  return (
    <div className="min-w-[232px] sm:min-w-[264px] max-w-full space-y-2">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            if (!isScrubbingRef.current) {
              setCurrentTime(e.currentTarget.currentTime);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onPause={() => setIsPlaying(false)}
          className="hidden"
        />
      )}

      {/* WhatsApp-style Audio Player Row */}
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void togglePlay()}
          disabled={!audioUrl}
          aria-label={
            !audioUrl
              ? "Audio guardado en otro dispositivo"
              : isPlaying
                ? "Pausar nota de voz"
                : "Reproducir nota de voz"
          }
          className={`inline-flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full transition ${
            audioUrl
              ? "bg-primary text-on-primary shadow-xs hover:opacity-95 active:scale-95 cursor-pointer"
              : "border border-line bg-surface-raised text-subtle cursor-default"
          }`}
        >
          {!audioUrl ? (
            <Mic size={16} aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={16} fill="currentColor" aria-hidden="true" />
          ) : (
            <Play size={16} fill="currentColor" className="translate-x-[1px]" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1">
          {/* Interactive Scrubbable Waveform */}
          <div
            ref={waveformRef}
            role="slider"
            tabIndex={audioUrl ? 0 : -1}
            aria-label="Progreso de la nota de voz"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={`${formatVoiceDuration(currentTime)} de ${formatVoiceDuration(effectiveDuration)}`}
            onPointerDown={handleWaveformPointerDown}
            onPointerMove={handleWaveformPointerMove}
            onPointerUp={handleWaveformPointerEnd}
            onPointerCancel={handleWaveformPointerEnd}
            onKeyDown={handleWaveformKeyDown}
            className={`flex h-8 w-full items-center gap-[2px] select-none touch-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              audioUrl ? "cursor-pointer" : "opacity-65"
            }`}
          >
            {bars.map((peak, idx) => {
              const barProgress = (idx + 0.5) / bars.length;
              const isPlayed = barProgress <= progressRatio && (isPlaying || currentTime > 0);
              const clampedHeight = Math.max(14, Math.min(100, peak));
              return (
                <span
                  key={idx}
                  aria-hidden="true"
                  style={{ height: `${clampedHeight}%` }}
                  className={`flex-1 rounded-full transition-colors duration-75 ${
                    isPlayed ? "bg-primary" : "bg-subtle/40"
                  }`}
                />
              );
            })}
          </div>

          {/* Duration & Playback Speed Row */}
          <div className="flex items-center justify-between gap-2 text-[11px] leading-none text-muted tabular-nums">
            <span>
              {isPlaying || currentTime > 0.05
                ? formatVoiceDuration(currentTime)
                : formatVoiceDuration(effectiveDuration)}
            </span>

            {isPlaying ? (
              <button
                type="button"
                onClick={cyclePlaybackRate}
                aria-label={`Velocidad de reproducción ${playbackRate}x`}
                className="inline-flex min-h-6 items-center rounded-full border border-line bg-surface-raised px-2 text-[10px] font-semibold text-ink hover:border-primary cursor-pointer"
              >
                {playbackRate}×
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] text-subtle">
                <Mic size={10} aria-hidden="true" />
                <span>{audioMissingOnDevice ? "Otro dispositivo" : "Nota de voz"}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Transcription Lifecycle / Collapsible Transcript */}
      {voiceNote.status === "downloading" && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-1.5 border-t border-line/60 pt-1.5"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted tabular-nums">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Loader2 size={12} className="animate-spin shrink-0 text-primary-bright" aria-hidden="true" />
              <span className="truncate">
                {typeof voiceNote.downloadProgress === "number" && voiceNote.downloadProgress >= 100
                  ? "Activando motor de voz…"
                  : "Preparando motor de voz (1ª vez)…"}
              </span>
            </span>
            {typeof voiceNote.downloadProgress === "number" && voiceNote.downloadProgress < 100 && (
              <span className="shrink-0 font-mono text-[10px] font-semibold text-ink">
                {voiceNote.downloadProgress}%
              </span>
            )}
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-surface-raised">
            <div
              style={{
                width: `${Math.max(6, Math.min(100, voiceNote.downloadProgress ?? 12))}%`,
              }}
              className="h-full rounded-full bg-primary transition-[width] duration-150"
            />
          </div>
        </div>
      )}

      {voiceNote.status === "transcribing" && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 border-t border-line/60 pt-1.5 text-[11px] text-muted"
        >
          <Loader2 size={12} className="animate-spin shrink-0 text-primary-bright" aria-hidden="true" />
          <span>Transcribiendo nota de voz…</span>
        </div>
      )}

      {voiceNote.status === "error" && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-1.5">
          <span className="text-[11px] text-danger-text">
            {voiceNote.errorMessage || "No se pudo transcribir el audio."}
          </span>
          {audioUrl && onRetryTranscribe && (
            <button
              type="button"
              onClick={() => onRetryTranscribe(messageId, voiceNote.audioId)}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 text-[11px] font-semibold text-ink hover:border-primary cursor-pointer"
            >
              <RotateCcw size={11} aria-hidden="true" />
              <span>Reintentar</span>
            </button>
          )}
        </div>
      )}

      {voiceNote.status === "ready" && hasTranscript && (
        <div className="border-t border-line/60 pt-1.5 space-y-1">
          {!audioMissingOnDevice && (
            <button
              type="button"
              onClick={() => setTranscriptOpen((prev) => !prev)}
              aria-expanded={transcriptOpen}
              className="inline-flex min-h-7 items-center gap-1 text-[11px] font-medium text-muted hover:text-ink transition cursor-pointer"
            >
              <FileText size={11} aria-hidden="true" />
              <span>{transcriptOpen ? "Ocultar transcripción" : "Ver transcripción"}</span>
              {transcriptOpen ? (
                <ChevronUp size={12} aria-hidden="true" />
              ) : (
                <ChevronDown size={12} aria-hidden="true" />
              )}
            </button>
          )}
          {showTranscriptBody && (
            <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink/90">
              {transcript}
            </p>
          )}
        </div>
      )}
    </div>
  );
});
