/**
 * Singleton client controller for the dedicated TinyASR Web Worker (`/tinyasr/tinyasr-worker.js`).
 *
 * Guarantees:
 * - Zero main-thread blocking: WASM compilation, gzip decompression, Silero VAD, and decoding run off-thread.
 * - Zero wasted mobile data: never downloads the 30.7 MiB Spanish model until the user taps the mic,
 *   unless already cached locally in Cache API (in which case it warms up silently with 0 network bytes).
 * - Watchdog & auto-recovery: terminates and cleanly respawns the worker on timeout or WASM trap.
 */

import { isTinyAsrRuntimeSupported } from "../utils/voice-audio";

const WORKER_SCRIPT_URL = "/tinyasr/tinyasr-worker.js?v=1";
const WASM_BASE_URL = "/tinyasr/tinyasr.wasm?v=1";
const WASM_RELAXED_URL = "/tinyasr/tinyasr-relaxed.wasm?v=1";
const SILERO_VAD_URL = "/tinyasr/silero_vad.onnx.gz?v=1";

// Pinned immutable Hugging Face commit (Apache 2.0) matching bundled tinyasr.wasm ABI.
const DEFAULT_SPANISH_MODEL_URL =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/en-es-it-pt.tzf.gz";
const MODEL_CACHE_NAME = "colibri-tinyasr-models-v1";
const MODEL_CACHE_KEY = "https://colibri.local/tinyasr/en-es-it-pt.tzf.gz@0b8ad96c";

const INIT_TIMEOUT_MS = 20_000;
const MODEL_DOWNLOAD_TIMEOUT_MS = 90_000;
const TRANSCRIBE_TIMEOUT_MS = 25_000;

export type TinyAsrProgressListener = (progress: {
  percent: number;
  unpacking?: boolean;
}) => void;

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function getSpanishModelUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_TINYASR_MODEL_URL?.trim();
  return envUrl && /^https?:\/\//i.test(envUrl) ? envUrl : DEFAULT_SPANISH_MODEL_URL;
}

class TinyAsrEngine {
  private worker: Worker | null = null;
  private reqSeq = 0;
  private pending = new Map<number, PendingRequest>();
  private initPromise: Promise<void> | null = null;
  private modelPromise: Promise<void> | null = null;
  private modelLoaded = false;
  private progressListeners = new Set<TinyAsrProgressListener>();
  private lastProgress: { percent: number; unpacking?: boolean } | null = null;
  private streamingActive = false;

  public isSupported(): boolean {
    return isTinyAsrRuntimeSupported();
  }

  public isModelReady(): boolean {
    return this.modelLoaded && this.worker !== null;
  }

  public subscribeProgress(listener: TinyAsrProgressListener): () => void {
    this.progressListeners.add(listener);
    if (this.lastProgress && !this.modelLoaded) {
      listener(this.lastProgress);
    }
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  /**
   * Checks Cache API without making any network request.
   */
  public async isModelCachedLocally(): Promise<boolean> {
    if (typeof caches === "undefined") return false;
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const hit = await cache.match(MODEL_CACHE_KEY);
      return Boolean(hit && hit.ok);
    } catch {
      return false;
    }
  }

  /**
   * Silently preloads the Web Worker + Spanish model ONLY when the model is already
   * present in local browser cache (0 network bytes).
   */
  public async warmupIfCached(): Promise<void> {
    if (!this.isSupported() || this.modelLoaded) return;
    const cached = await this.isModelCachedLocally();
    if (!cached) return;
    try {
      await this.ensureModelLoaded();
    } catch {
      // Non-blocking warmup; user interaction will retry cleanly if needed
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (!this.isSupported()) {
      throw new Error("Tu navegador no soporta reconocimiento de voz WebAssembly.");
    }

    const w = new Worker(WORKER_SCRIPT_URL);
    w.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        type?: string;
        reqId?: number;
        percent?: number;
        unpacking?: boolean;
        text?: string;
        message?: string;
      };
      if (!msg || typeof msg.type !== "string") return;

      if (msg.type === "model_progress") {
        const next = {
          percent: typeof msg.percent === "number" ? msg.percent : 0,
          unpacking: Boolean(msg.unpacking),
        };
        this.lastProgress = next;
        this.progressListeners.forEach((cb) => cb(next));
        return;
      }

      if (typeof msg.reqId === "number") {
        const entry = this.pending.get(msg.reqId);
        if (!entry) return;
        this.pending.delete(msg.reqId);
        clearTimeout(entry.timer);
        if (msg.type === "error") {
          entry.reject(new Error(msg.message || "Error interno de TinyASR."));
        } else {
          entry.resolve(msg);
        }
      }
    };

    w.onerror = (event) => {
      const err = new Error(event.message || "El motor de voz se detuvo inesperadamente.");
      this.resetWorker(err);
    };

    this.worker = w;
    return w;
  }

  private resetWorker(reason?: Error) {
    const err = reason ?? new Error("El motor de voz fue reiniciado.");
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.initPromise = null;
    this.modelPromise = null;
    this.modelLoaded = false;
    this.streamingActive = false;
    this.lastProgress = null;
  }

  private request<T>(
    payload: Record<string, unknown>,
    timeoutMs: number,
    transfer?: Transferable[]
  ): Promise<T> {
    const worker = this.ensureWorker();
    const reqId = ++this.reqSeq;

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        const timeoutErr = new Error(
          "El motor de voz tardó demasiado en responder. Se reinició automáticamente."
        );
        this.resetWorker(timeoutErr);
        reject(timeoutErr);
      }, timeoutMs);

      this.pending.set(reqId, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer,
      });

      try {
        if (transfer && transfer.length > 0) {
          worker.postMessage({ ...payload, reqId }, transfer);
        } else {
          worker.postMessage({ ...payload, reqId });
        }
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(reqId);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      await this.request(
        {
          type: "init",
          wasmUrl: WASM_BASE_URL,
          relaxedWasmUrl: WASM_RELAXED_URL,
          vadUrl: SILERO_VAD_URL,
        },
        INIT_TIMEOUT_MS
      );
    })().catch((err) => {
      this.initPromise = null;
      throw err;
    });
    return this.initPromise;
  }

  /**
   * Ensures the Spanish TinyASR model is downloaded, cached in Cache API, and loaded in WASM RAM.
   * Deduplicates concurrent callers so the 30.7 MiB download never runs twice.
   */
  public async ensureModelLoaded(onProgress?: TinyAsrProgressListener): Promise<void> {
    const unsub = onProgress ? this.subscribeProgress(onProgress) : null;
    try {
      if (this.modelLoaded && this.worker) {
        onProgress?.({ percent: 100 });
        return;
      }
      if (!this.modelPromise) {
        this.modelPromise = (async () => {
          await this.ensureInitialized();
          await this.request(
            {
              type: "load_model",
              modelUrl: getSpanishModelUrl(),
              cacheKey: MODEL_CACHE_KEY,
            },
            MODEL_DOWNLOAD_TIMEOUT_MS
          );
          this.modelLoaded = true;
          this.lastProgress = null;
        })().catch((err) => {
          this.modelPromise = null;
          this.modelLoaded = false;
          this.lastProgress = null;
          throw err;
        });
      }
      await this.modelPromise;
    } finally {
      unsub?.();
    }
  }

  /**
   * Starts a live streaming session ONLY if the model is already warm in memory.
   * Returns true if streaming started, false if the caller should transcribe the buffered PCM on stop.
   */
  public async tryStartStreamingSession(lang = "es"): Promise<boolean> {
    if (!this.modelLoaded || !this.worker) return false;
    try {
      await this.request({ type: "session_start", lang }, 5_000);
      this.streamingActive = true;
      return true;
    } catch {
      this.streamingActive = false;
      return false;
    }
  }

  /**
   * Sends a 40ms 16 kHz PCM chunk to the active streaming session (zero-copy transfer of clone).
   */
  public pushStreamingChunk(chunk: Float32Array): void {
    if (!this.streamingActive || !this.worker) return;
    const copy = chunk.slice();
    try {
      this.worker.postMessage({ type: "session_push", pcm: copy }, [copy.buffer]);
    } catch {
      // Ignore if worker terminated mid-session; fallback full-buffer pass will handle it
      this.streamingActive = false;
    }
  }

  public cancelStreamingSession(): void {
    if (!this.streamingActive || !this.worker) return;
    this.streamingActive = false;
    try {
      this.worker.postMessage({ type: "session_cancel" });
    } catch {
      // ignore
    }
  }

  public async finishStreamingSession(): Promise<string> {
    if (!this.streamingActive || !this.worker) return "";
    this.streamingActive = false;
    const res = await this.request<{ text?: string }>(
      { type: "session_finish" },
      TRANSCRIBE_TIMEOUT_MS
    );
    return (res.text ?? "").trim();
  }

  /**
   * Full-context pass over a complete 16 kHz Float32 PCM recording.
   * Automatically downloads/loads the model first if not warm yet.
   */
  public async transcribePcmBuffer(
    pcm: Float32Array,
    options?: { lang?: string; onProgress?: TinyAsrProgressListener }
  ): Promise<string> {
    if (pcm.length === 0) return "";
    await this.ensureModelLoaded(options?.onProgress);
    const transferableCopy = pcm.slice();
    const res = await this.request<{ text?: string }>(
      {
        type: "transcribe_file",
        pcm: transferableCopy,
        lang: options?.lang ?? "es",
      },
      TRANSCRIBE_TIMEOUT_MS,
      [transferableCopy.buffer]
    );
    return (res.text ?? "").trim();
  }
}

let singleton: TinyAsrEngine | null = null;

export function getTinyAsrEngine(): TinyAsrEngine {
  if (!singleton) {
    singleton = new TinyAsrEngine();
  }
  return singleton;
}
