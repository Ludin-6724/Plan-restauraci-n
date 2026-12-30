"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getTinyAsrEngine } from "../services/tinyasr-engine";
import {
  VOICE_MAX_DURATION_SEC,
  VOICE_SAMPLE_RATE,
  VOICE_WAVEFORM_BARS,
  concatPcmChunks,
  downsampleWaveformPeaks,
  encodePcm16kToWav,
  isVoiceCaptureSupported,
} from "../utils/voice-audio";

export type VoiceRecorderStatus =
  | "idle"
  | "recording_hold"
  | "recording_locked"
  | "paused";

export interface RecordedVoiceNote {
  audioId: string;
  wavBlob: Blob;
  pcm: Float32Array;
  durationSec: number;
  waveform: number[];
  /** True when PCM frames were already streamed live to TinyASR while recording. */
  usedStreaming: boolean;
}

export interface UseVoiceNoteRecorderOptions {
  /** Immediately stops and releases the microphone when the host modal closes. */
  isOpen?: boolean;
  /** Increment to launch locked hands-free recording from 1-tap triggers (?voice=1, satellite mic). */
  autoListenToken?: number;
  /** Called with the finalized voice note WAV + 16 kHz PCM + waveform peaks. */
  onRecordingComplete: (note: RecordedVoiceNote) => void;
  /** Called on microphone permission, hardware, or browser errors. */
  onError?: (code: string, message: string) => void;
}

interface ActiveCaptureSession {
  token: number;
  stream: MediaStream;
  ctx: AudioContext;
  sourceNode: MediaStreamAudioSourceNode;
  workletNode: AudioWorkletNode | null;
  silentGain: GainNode | null;
  mediaRecorder: MediaRecorder | null;
  mediaChunks: Blob[];
  analyser: AnalyserNode | null;
  analyserRafId: number | null;
  rawMode: boolean;
  heardSamples: number;
  maxPeak: number;
  usedStreaming: boolean;
  silentFallbackTried: boolean;
}

const WORKLET_URL = "/tinyasr/pcm-capture-worklet.js?v=1";
const WORKLET_NAME = "colibri-pcm-capture";
const SILENCE_PROBE_SAMPLES = Math.round(1.6 * VOICE_SAMPLE_RATE);

const emptySubscribe = () => () => {};
const getCaptureSupportedClient = () => isVoiceCaptureSupported();
const getCaptureSupportedServer = () => false;

function makeVoiceAudioId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `vn-${crypto.randomUUID()}`;
  }
  return `vn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function triggerHaptic(pattern: number | number[]) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore unsupported haptic environments
  }
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function classifyMicError(err: unknown): { code: string; message: string } {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return {
      code: "not-allowed",
      message:
        "Permiso de micrófono denegado. Habilítalo en los ajustes del navegador para enviar notas de voz.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      code: "audio-capture",
      message:
        "No se detectó ningún micrófono disponible. Conecta uno o escribe tu mensaje.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      code: "audio-capture",
      message:
        "Otra aplicación está usando el micrófono. Ciérrala e intenta de nuevo.",
    };
  }
  return {
    code: "start-failed",
    message: "No se pudo iniciar el micrófono. Toca de nuevo o escribe tu mensaje.",
  };
}

function stopCaptureHandles(session: ActiveCaptureSession | null) {
  if (!session) return;
  if (session.analyserRafId !== null) {
    cancelAnimationFrame(session.analyserRafId);
    session.analyserRafId = null;
  }
  if (session.workletNode) {
    try {
      session.workletNode.port.onmessage = null;
      session.workletNode.disconnect();
    } catch {
      // ignore
    }
    session.workletNode = null;
  }
  if (session.silentGain) {
    try {
      session.silentGain.disconnect();
    } catch {
      // ignore
    }
    session.silentGain = null;
  }
  try {
    session.sourceNode.disconnect();
  } catch {
    // ignore
  }
  if (session.mediaRecorder && session.mediaRecorder.state !== "inactive") {
    try {
      session.mediaRecorder.stop();
    } catch {
      // ignore
    }
  }
  session.stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      // ignore
    }
  });
  if (session.ctx.state !== "closed") {
    void session.ctx.close().catch(() => {});
  }
}

async function decodeMediaBlobTo16kPcm(blob: Blob): Promise<Float32Array> {
  const Ctor = getAudioContextCtor();
  if (!Ctor || blob.size === 0) return new Float32Array(0);
  const tmpCtx = new Ctor();
  try {
    const decoded = await tmpCtx.decodeAudioData(await blob.arrayBuffer());
    const length16k = Math.max(1, Math.ceil(decoded.duration * VOICE_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, length16k, VOICE_SAMPLE_RATE);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    void tmpCtx.close().catch(() => {});
  }
}

/**
 * WhatsApp-style voice note recorder hook:
 * - Instant, non-blocking capture via AudioWorklet (16 kHz mono PCM) with MediaRecorder fallback.
 * - Automatic raw->processed mic recovery if a device outputs silence in raw mode.
 * - Zero 60Hz React re-renders: live RMS amplitude flows through a ref + listener set.
 * - Supports Hold-to-record, Slide-up Lock, Pause + Preview playback, Resume, Cancel, and Send.
 */
export function useVoiceNoteRecorder({
  isOpen = true,
  autoListenToken = 0,
  onRecordingComplete,
  onError,
}: UseVoiceNoteRecorderOptions) {
  const [status, setStatus] = useState<VoiceRecorderStatus>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewWaveform, setPreviewWaveform] = useState<number[]>([]);
  const [previewDurationSec, setPreviewDurationSec] = useState(0);

  const statusRef = useRef<VoiceRecorderStatus>("idle");
  const sessionTokenRef = useRef(0);
  const captureRef = useRef<ActiveCaptureSession | null>(null);
  const pcmChunksRef = useRef<Float32Array[]>([]);
  const rmsSamplesRef = useRef<number[]>([]);
  const liveLevelRef = useRef<number>(0);
  const liveLevelListenersRef = useRef<Set<(rms: number) => void>>(new Set());
  const accumulatedMsRef = useRef(0);
  const segmentStartMsRef = useRef(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const finishingRef = useRef(false);

  const onCompleteRef = useRef(onRecordingComplete);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onCompleteRef.current = onRecordingComplete;
    onErrorRef.current = onError;
  }, [onError, onRecordingComplete]);

  const voiceSupported = useSyncExternalStore(
    emptySubscribe,
    getCaptureSupportedClient,
    getCaptureSupportedServer
  );

  const setRecorderStatus = useCallback((next: VoiceRecorderStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewAudioUrl(null);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const pushLiveRms = useCallback((rms: number) => {
    liveLevelRef.current = rms;
    rmsSamplesRef.current.push(rms);
    liveLevelListenersRef.current.forEach((cb) => cb(rms));
  }, []);

  const subscribeLiveLevel = useCallback((listener: (rms: number) => void) => {
    liveLevelListenersRef.current.add(listener);
    return () => {
      liveLevelListenersRef.current.delete(listener);
    };
  }, []);

  const getCurrentElapsedMs = useCallback(() => {
    if (statusRef.current === "recording_hold" || statusRef.current === "recording_locked") {
      return accumulatedMsRef.current + Math.max(0, performance.now() - segmentStartMsRef.current);
    }
    return accumulatedMsRef.current;
  }, []);

  const resetAll = useCallback(
    (cancelStreaming = true) => {
      sessionTokenRef.current += 1;
      stopTimer();
      stopCaptureHandles(captureRef.current);
      captureRef.current = null;
      if (cancelStreaming) {
        getTinyAsrEngine().cancelStreamingSession();
      }
      pcmChunksRef.current = [];
      rmsSamplesRef.current = [];
      liveLevelRef.current = 0;
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = 0;
      finishingRef.current = false;
      revokePreviewUrl();
      setPreviewWaveform([]);
      setPreviewDurationSec(0);
      setElapsedSec(0);
      setRecorderStatus("idle");
    },
    [revokePreviewUrl, setRecorderStatus, stopTimer]
  );

  const finishRecordingRef = useRef<() => Promise<void>>(async () => {});

  const startTimerLoop = useCallback(() => {
    stopTimer();
    timerIntervalRef.current = setInterval(() => {
      const ms = getCurrentElapsedMs();
      const sec = Math.floor(ms / 1000);
      setElapsedSec((prev) => (prev === sec ? prev : sec));
      if (sec >= VOICE_MAX_DURATION_SEC && !finishingRef.current) {
        void finishRecordingRef.current();
      }
    }, 200);
  }, [getCurrentElapsedMs, stopTimer]);

  const attachAudioWorklet = useCallback(
    async (
      session: ActiveCaptureSession,
      onPcmChunk: (pcm: Float32Array, rms: number, peak: number) => void
    ): Promise<boolean> => {
      if (!session.ctx.audioWorklet) return false;
      try {
        await session.ctx.audioWorklet.addModule(WORKLET_URL);
        if (sessionTokenRef.current !== session.token) return false;
        const workletNode = new AudioWorkletNode(session.ctx, WORKLET_NAME);
        const silentGain = session.ctx.createGain();
        silentGain.gain.value = 0;
        workletNode.port.onmessage = (event: MessageEvent) => {
          if (sessionTokenRef.current !== session.token) return;
          const data = event.data as { pcm?: Float32Array; rms?: number; peak?: number };
          if (!data?.pcm) return;
          onPcmChunk(data.pcm, data.rms ?? 0, data.peak ?? 0);
        };
        session.sourceNode.connect(workletNode);
        workletNode.connect(silentGain);
        silentGain.connect(session.ctx.destination);
        session.workletNode = workletNode;
        session.silentGain = silentGain;
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const attachMediaRecorderFallback = useCallback(
    (session: ActiveCaptureSession) => {
      const analyser = session.ctx.createAnalyser();
      analyser.fftSize = 256;
      session.sourceNode.connect(analyser);
      session.analyser = analyser;

      const timeDomain = new Float32Array(analyser.fftSize);
      const sampleMeter = () => {
        if (sessionTokenRef.current !== session.token) return;
        if (
          statusRef.current === "recording_hold" ||
          statusRef.current === "recording_locked"
        ) {
          analyser.getFloatTimeDomainData(timeDomain);
          let sumSq = 0;
          for (let i = 0; i < timeDomain.length; i += 1) {
            sumSq += timeDomain[i]! * timeDomain[i]!;
          }
          pushLiveRms(Math.sqrt(sumSq / timeDomain.length));
        }
        session.analyserRafId = requestAnimationFrame(sampleMeter);
      };
      session.analyserRafId = requestAnimationFrame(sampleMeter);

      if (typeof MediaRecorder !== "undefined") {
        const mimeCandidates = [
          "audio/webm;codecs=opus",
          "audio/mp4",
          "audio/webm",
          "",
        ];
        const mimeType =
          mimeCandidates.find((m) => !m || MediaRecorder.isTypeSupported(m)) ?? "";
        const rec = mimeType
          ? new MediaRecorder(session.stream, { mimeType })
          : new MediaRecorder(session.stream);
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            session.mediaChunks.push(ev.data);
          }
        };
        rec.start(250);
        session.mediaRecorder = rec;
      }
    },
    [pushLiveRms]
  );

  const reopenProcessedMic = useCallback(
    async (
      oldSession: ActiveCaptureSession,
      onPcmChunk: (pcm: Float32Array, rms: number, peak: number) => void
    ) => {
      if (sessionTokenRef.current !== oldSession.token) return;
      oldSession.silentFallbackTried = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (sessionTokenRef.current !== oldSession.token) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const Ctor = getAudioContextCtor();
        if (!Ctor) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const ctx = new Ctor();
        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }
        const sourceNode = ctx.createMediaStreamSource(stream);
        const nextSession: ActiveCaptureSession = {
          token: oldSession.token,
          stream,
          ctx,
          sourceNode,
          workletNode: null,
          silentGain: null,
          mediaRecorder: null,
          mediaChunks: [],
          analyser: null,
          analyserRafId: null,
          rawMode: false,
          heardSamples: 0,
          maxPeak: 0,
          usedStreaming: oldSession.usedStreaming,
          silentFallbackTried: true,
        };
        const attached = await attachAudioWorklet(nextSession, onPcmChunk);
        if (!attached) {
          attachMediaRecorderFallback(nextSession);
        }
        if (sessionTokenRef.current !== oldSession.token) {
          stopCaptureHandles(nextSession);
          return;
        }
        stopCaptureHandles(oldSession);
        captureRef.current = nextSession;
      } catch {
        // Keep existing session alive if fallback reopen fails
      }
    },
    [attachAudioWorklet, attachMediaRecorderFallback]
  );

  const startRecording = useCallback(
    async (initialMode: "hold" | "locked" = "hold") => {
      if (statusRef.current !== "idle") return;
      if (!isVoiceCaptureSupported()) {
        onErrorRef.current?.(
          "unsupported",
          "Tu navegador no soporta grabación de notas de voz. Usa el teclado o escribe tu mensaje."
        );
        return;
      }

      const token = ++sessionTokenRef.current;
      pcmChunksRef.current = [];
      rmsSamplesRef.current = [];
      liveLevelRef.current = 0;
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = performance.now();
      finishingRef.current = false;
      revokePreviewUrl();
      setElapsedSec(0);
      setRecorderStatus(initialMode === "locked" ? "recording_locked" : "recording_hold");
      triggerHaptic(14);

      const engine = getTinyAsrEngine();
      // Non-blocking background model preparation while user speaks
      if (engine.isSupported() && !engine.isModelReady()) {
        void engine.ensureModelLoaded().catch(() => {});
      }

      const AudioCtxCtor = getAudioContextCtor();
      if (!AudioCtxCtor) {
        resetAll(true);
        onErrorRef.current?.("unsupported", "AudioContext no disponible en este navegador.");
        return;
      }

      // Create AudioContext synchronously inside user gesture for iOS Safari compatibility
      let ctx: AudioContext | null = null;
      try {
        ctx = new AudioCtxCtor();
      } catch {
        ctx = null;
      }

      let stream: MediaStream;
      let rawMode = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch (rawErr) {
        // Some mobile/Bluetooth mics reject raw constraints; retry with standard audio:true
        const domName = rawErr instanceof DOMException ? rawErr.name : "";
        if (domName === "NotAllowedError" || domName === "PermissionDeniedError") {
          if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
          resetAll(true);
          const classified = classifyMicError(rawErr);
          onErrorRef.current?.(classified.code, classified.message);
          return;
        }
        try {
          rawMode = false;
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (fallbackErr) {
          if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
          resetAll(true);
          const classified = classifyMicError(fallbackErr);
          onErrorRef.current?.(classified.code, classified.message);
          return;
        }
      }

      // User already cancelled or released before getUserMedia resolved
      if (sessionTokenRef.current !== token) {
        stream.getTracks().forEach((t) => t.stop());
        if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
        return;
      }

      if (!ctx || ctx.state === "closed") {
        ctx = new AudioCtxCtor();
      }
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      const sourceNode = ctx.createMediaStreamSource(stream);
      const session: ActiveCaptureSession = {
        token,
        stream,
        ctx,
        sourceNode,
        workletNode: null,
        silentGain: null,
        mediaRecorder: null,
        mediaChunks: [],
        analyser: null,
        analyserRafId: null,
        rawMode,
        heardSamples: 0,
        maxPeak: 0,
        usedStreaming: false,
        silentFallbackTried: !rawMode,
      };

      const onPcmChunk = (pcm: Float32Array, rms: number, peak: number) => {
        if (sessionTokenRef.current !== token) return;
        if (
          statusRef.current !== "recording_hold" &&
          statusRef.current !== "recording_locked"
        ) {
          return;
        }
        pcmChunksRef.current.push(pcm);
        pushLiveRms(rms);

        const active = captureRef.current;
        if (active) {
          active.heardSamples += pcm.length;
          if (peak > active.maxPeak) active.maxPeak = peak;
          if (
            active.rawMode &&
            !active.silentFallbackTried &&
            active.heardSamples >= SILENCE_PROBE_SAMPLES &&
            active.maxPeak < 0.001
          ) {
            void reopenProcessedMic(active, onPcmChunk);
          }
          if (active.usedStreaming) {
            engine.pushStreamingChunk(pcm);
          }
        }
      };

      const workletOk = await attachAudioWorklet(session, onPcmChunk);
      if (sessionTokenRef.current !== token) {
        stopCaptureHandles(session);
        return;
      }

      if (workletOk) {
        if (engine.isModelReady()) {
          const started = await engine.tryStartStreamingSession("es");
          if (sessionTokenRef.current !== token) {
            if (started) engine.cancelStreamingSession();
            stopCaptureHandles(session);
            return;
          }
          session.usedStreaming = started;
          // Catch up any chunks captured during the ~10ms session_start round-trip
          if (started && pcmChunksRef.current.length > 0) {
            for (const c of pcmChunksRef.current) {
              engine.pushStreamingChunk(c);
            }
          }
        }
      } else {
        attachMediaRecorderFallback(session);
      }

      captureRef.current = session;
      segmentStartMsRef.current = performance.now();
      startTimerLoop();
    },
    [
      attachAudioWorklet,
      attachMediaRecorderFallback,
      pushLiveRms,
      reopenProcessedMic,
      resetAll,
      revokePreviewUrl,
      setRecorderStatus,
      startTimerLoop,
    ]
  );

  const lockRecording = useCallback(() => {
    if (statusRef.current !== "recording_hold") return;
    triggerHaptic([12, 30, 18]);
    setRecorderStatus("recording_locked");
  }, [setRecorderStatus]);

  const pauseRecording = useCallback(() => {
    if (statusRef.current !== "recording_locked") return;
    accumulatedMsRef.current = getCurrentElapsedMs();
    stopTimer();
    const session = captureRef.current;
    if (session?.workletNode) {
      session.workletNode.port.postMessage({ type: "paused", value: true });
    }
    if (session?.mediaRecorder && session.mediaRecorder.state === "recording") {
      try {
        session.mediaRecorder.pause();
      } catch {
        // ignore
      }
    }
    setRecorderStatus("paused");
    triggerHaptic(10);

    // Build instant local preview WAV so user can listen before sending or resuming
    if (pcmChunksRef.current.length > 0) {
      const wavBuf = encodePcm16kToWav(pcmChunksRef.current);
      const blob = new Blob([wavBuf], { type: "audio/wav" });
      revokePreviewUrl();
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      setPreviewAudioUrl(url);
      setPreviewWaveform(downsampleWaveformPeaks(rmsSamplesRef.current, VOICE_WAVEFORM_BARS));
      setPreviewDurationSec(Math.max(0.5, accumulatedMsRef.current / 1000));
    }
  }, [getCurrentElapsedMs, revokePreviewUrl, setRecorderStatus, stopTimer]);

  const resumeRecording = useCallback(() => {
    if (statusRef.current !== "paused") return;
    revokePreviewUrl();
    const session = captureRef.current;
    if (session?.ctx.state === "suspended") {
      void session.ctx.resume().catch(() => {});
    }
    if (session?.workletNode) {
      session.workletNode.port.postMessage({ type: "paused", value: false });
    }
    if (session?.mediaRecorder && session.mediaRecorder.state === "paused") {
      try {
        session.mediaRecorder.resume();
      } catch {
        // ignore
      }
    }
    segmentStartMsRef.current = performance.now();
    setRecorderStatus("recording_locked");
    startTimerLoop();
    triggerHaptic(10);
  }, [revokePreviewUrl, setRecorderStatus, startTimerLoop]);

  const cancelRecording = useCallback(() => {
    if (statusRef.current === "idle") return;
    triggerHaptic([10, 25, 10]);
    resetAll(true);
  }, [resetAll]);

  const finishRecording = useCallback(async () => {
    if (statusRef.current === "idle" || finishingRef.current) return;
    finishingRef.current = true;

    const totalMs = getCurrentElapsedMs();
    const session = captureRef.current;
    const usedStreaming = Boolean(session?.usedStreaming);
    const chunksSnapshot = pcmChunksRef.current.slice();
    const rmsSnapshot = rmsSamplesRef.current.slice();

    // If MediaRecorder fallback was active, wait briefly for final ondataavailable flush
    let mediaBlob: Blob | null = null;
    if (session?.mediaRecorder && chunksSnapshot.length === 0) {
      const rec = session.mediaRecorder;
      mediaBlob = await new Promise<Blob | null>((resolve) => {
        if (rec.state === "inactive") {
          resolve(
            session.mediaChunks.length > 0
              ? new Blob(session.mediaChunks, { type: rec.mimeType || "audio/webm" })
              : null
          );
          return;
        }
        const fallbackTimer = setTimeout(() => {
          resolve(
            session.mediaChunks.length > 0
              ? new Blob(session.mediaChunks, { type: rec.mimeType || "audio/webm" })
              : null
          );
        }, 1200);
        rec.onstop = () => {
          clearTimeout(fallbackTimer);
          resolve(
            session.mediaChunks.length > 0
              ? new Blob(session.mediaChunks, { type: rec.mimeType || "audio/webm" })
              : null
          );
        };
        try {
          rec.stop();
        } catch {
          clearTimeout(fallbackTimer);
          resolve(null);
        }
      });
    }

    // Tear down microphone immediately so the OS recording badge turns off right away
    resetAll(false);

    let pcm = concatPcmChunks(chunksSnapshot);
    if (pcm.length === 0 && mediaBlob) {
      try {
        pcm = await decodeMediaBlobTo16kPcm(mediaBlob);
      } catch {
        pcm = new Float32Array(0);
      }
    }

    const durationFromPcm = pcm.length / VOICE_SAMPLE_RATE;
    const durationSec = Math.max(durationFromPcm, totalMs / 1000);

    if (pcm.length < Math.round(0.25 * VOICE_SAMPLE_RATE) || durationSec < 0.35) {
      if (usedStreaming) {
        getTinyAsrEngine().cancelStreamingSession();
      }
      onErrorRef.current?.(
        "too-short",
        "Nota de voz muy corta. Mantén presionado el micrófono mientras hablas o toca una vez para modo manos libres."
      );
      return;
    }

    const wavBuffer = encodePcm16kToWav([pcm]);
    const wavBlob = new Blob([wavBuffer], { type: "audio/wav" });
    const waveform = downsampleWaveformPeaks(rmsSnapshot, VOICE_WAVEFORM_BARS);

    triggerHaptic(18);
    onCompleteRef.current({
      audioId: makeVoiceAudioId(),
      wavBlob,
      pcm,
      durationSec,
      waveform,
      usedStreaming,
    });
  }, [getCurrentElapsedMs, resetAll]);

  useEffect(() => {
    finishRecordingRef.current = finishRecording;
  }, [finishRecording]);

  // Stop microphone immediately when modal closes
  useEffect(() => {
    if (!isOpen && statusRef.current !== "idle") {
      resetAll(true);
    }
  }, [isOpen, resetAll]);

  // Protect against stuck mic if user backgrounds the PWA / switches tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "hidden") return;
      if (statusRef.current === "recording_hold") {
        resetAll(true);
      } else if (statusRef.current === "recording_locked") {
        pauseRecording();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [pauseRecording, resetAll]);

  // Support 1-tap auto-listen launch (?voice=1 or satellite mic button) -> enters locked hands-free mode
  useEffect(() => {
    if (autoListenToken <= 0 || !isOpen) return;
    const frameId = requestAnimationFrame(() => {
      if (statusRef.current === "idle") {
        void startRecording("locked");
      }
    });
    return () => cancelAnimationFrame(frameId);
  }, [autoListenToken, isOpen, startRecording]);

  // Guaranteed cleanup on unmount
  useEffect(() => {
    return () => {
      resetAll(true);
    };
  }, [resetAll]);

  return {
    voiceSupported,
    status,
    isActive: status !== "idle",
    elapsedSec,
    isNearLimit: elapsedSec >= VOICE_MAX_DURATION_SEC - 15,
    previewAudioUrl,
    previewWaveform,
    previewDurationSec,
    liveLevelRef,
    subscribeLiveLevel,
    startRecording,
    lockRecording,
    pauseRecording,
    resumeRecording,
    cancelRecording,
    finishRecording,
  };
}
