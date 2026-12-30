/* Dedicated Web Worker for TelegramMessenger/TinyASR (single-threaded WebAssembly SIMD128).
 * Runs model download, Cache API persistence, gzip decompression, Silero VAD,
 * and INT4 Zipformer inference strictly off the UI thread. */

const MODEL_CACHE_NAME = "colibri-tinyasr-models-v1";
const BEAM = 1; // Greedy second pass (~20% faster in WASM, same ~5.7% WER Spanish)
const FILE_CHUNK_SAMPLES = 80000; // 5 s chunks @ 16 kHz

let ex = null;
let vadBytes = null;
let modelPtr = 0;
let loadedModelKey = null;
let sessionPtr = 0;
let committedWords = [];
let openWords = [];
let tailWords = [];

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

function memU8() {
  return new Uint8Array(ex.memory.buffer);
}

function readCStr(ptr) {
  if (!ptr) return null;
  const m = memU8();
  let end = ptr;
  while (m[end] !== 0) end += 1;
  return textDecoder.decode(m.subarray(ptr, end));
}

function allocBytes(bytes) {
  const ptr = ex.tinyasr_alloc(bytes.length);
  if (!ptr) throw new Error("WASM memory allocation failed");
  memU8().set(bytes, ptr);
  return [ptr, bytes.length];
}

function freeBytes(pair) {
  if (pair && pair[0]) {
    ex.tinyasr_dealloc(pair[0], pair[1]);
  }
}

function allocCStr(str) {
  return allocBytes(textEncoder.encode(str + "\0"));
}

function withPcm(float32, fn) {
  const byteLen = float32.length * 4;
  const ptr = ex.tinyasr_alloc(byteLen);
  if (!ptr) throw new Error("WASM PCM allocation failed");
  new Float32Array(ex.memory.buffer, ptr, float32.length).set(float32);
  try {
    return fn(ptr);
  } finally {
    ex.tinyasr_dealloc(ptr, byteLen);
  }
}

async function gunzipIfNeeded(arrayBuffer) {
  const head = new Uint8Array(arrayBuffer, 0, Math.min(2, arrayBuffer.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) {
    return new Uint8Array(arrayBuffer);
  }
  if (typeof DecompressionStream !== "function") {
    throw new Error("DecompressionStream is not supported in this browser");
  }
  const stream = new Blob([arrayBuffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  const unpacked = await new Response(stream).arrayBuffer();
  return new Uint8Array(unpacked);
}

async function fetchBinaryWithCache(url, cacheKey, onProgress) {
  let cache = null;
  if (typeof caches !== "undefined" && cacheKey) {
    try {
      cache = await caches.open(MODEL_CACHE_NAME);
      const hit = await cache.match(cacheKey);
      if (hit && hit.ok) {
        if (onProgress) onProgress(100, 0, 0, true);
        return { buffer: await hit.arrayBuffer(), fromCache: true };
      }
    } catch {
      cache = null;
    }
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} downloading ${url}`);
  }

  const contentLength = Number(response.headers.get("content-length") || 0);
  if (!response.body || !onProgress) {
    const buf = await response.arrayBuffer();
    if (cache && cacheKey) {
      try {
        await cache.put(
          cacheKey,
          new Response(buf.slice(0), {
            headers: { "Content-Type": "application/octet-stream" },
          })
        );
      } catch {
        // Ignore private-browsing / quota cache errors
      }
    }
    return { buffer: buf, fromCache: false };
  }

  const reader = response.body.getReader();
  const chunks = [];
  let loaded = 0;
  let lastEmit = 0;
  const fallbackTotal = contentLength > 0 ? contentLength : 32_201_841;

  onProgress(0, 0, fallbackTotal, false);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const now = performance.now();
    if (now - lastEmit >= 120) {
      lastEmit = now;
      const pct = Math.min(99, Math.round((loaded / Math.max(1, fallbackTotal)) * 100));
      onProgress(pct, loaded, fallbackTotal, false);
    }
  }
  onProgress(99, loaded, Math.max(loaded, fallbackTotal), false);

  const blob = new Blob(chunks, { type: "application/octet-stream" });
  if (cache && cacheKey) {
    try {
      await cache.put(
        cacheKey,
        new Response(blob, {
          headers: { "Content-Type": "application/octet-stream" },
        })
      );
    } catch {
      // Ignore storage quota or private-mode Cache API failures
    }
  }

  return { buffer: await blob.arrayBuffer(), fromCache: false };
}

function joinWords(words) {
  if (!Array.isArray(words) || words.length === 0) return "";
  let out = "";
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (!w || typeof w.text !== "string") continue;
    if (w.text === "\n" || w.text === "\n\n") {
      out += w.text;
      continue;
    }
    const needsSpace =
      out.length > 0 &&
      !out.endsWith("\n") &&
      !out.endsWith(" ") &&
      !w.join;
    out += (needsSpace ? " " : "") + w.text;
  }
  return out.replace(/\s+/g, " ").trim();
}

function applyEvents(events) {
  if (!Array.isArray(events)) return;
  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    if (!ev) continue;
    if (ev.type === "commit" && Array.isArray(ev.words)) {
      committedWords.push(...ev.words);
      openWords = [];
      tailWords = [];
    } else if (ev.type === "replace" && Array.isArray(ev.words)) {
      committedWords = [...ev.words];
      openWords = [];
      tailWords = [];
    } else if (ev.type === "partial") {
      openWords = Array.isArray(ev.open) ? ev.open : [];
      tailWords = Array.isArray(ev.tail) ? ev.tail : [];
    }
  }
}

function freeSession() {
  if (sessionPtr && ex) {
    try {
      ex.tinyasr_session_free(sessionPtr);
    } catch {
      // ignore
    }
    sessionPtr = 0;
  }
  committedWords = [];
  openWords = [];
  tailWords = [];
}

async function pickWasmBuffer(relaxedUrl, baseUrl) {
  if (relaxedUrl) {
    try {
      const res = await fetch(relaxedUrl);
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (WebAssembly.validate(buf)) {
          return { buffer: buf, relaxed: true };
        }
      }
    } catch {
      // Fall through to standard SIMD128 build
    }
  }
  const res = await fetch(baseUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${baseUrl}`);
  const buf = await res.arrayBuffer();
  if (!WebAssembly.validate(buf)) {
    throw new Error("WebAssembly SIMD128 is not supported by this browser");
  }
  return { buffer: buf, relaxed: false };
}

function createWithError(makeFn, lang) {
  const langBuf = allocCStr(lang || "es");
  const errPtr = ex.tinyasr_alloc(512);
  memU8()[errPtr] = 0;
  let handle = 0;
  let errText = null;
  try {
    handle = makeFn(langBuf[0], errPtr, 512);
    errText = readCStr(errPtr);
  } finally {
    freeBytes(langBuf);
    ex.tinyasr_dealloc(errPtr, 512);
  }
  if (!handle) {
    throw new Error(errText || "Could not create TinyASR decoder");
  }
  return handle;
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg.type !== "string") return;
  const reqId = msg.reqId;

  try {
    if (msg.type === "init") {
      if (ex && vadBytes) {
        self.postMessage({ type: "init_ok", reqId, alreadyReady: true });
        return;
      }
      const [wasmPick, vadRes] = await Promise.all([
        pickWasmBuffer(msg.relaxedWasmUrl, msg.wasmUrl),
        fetch(msg.vadUrl).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status} loading Silero VAD`);
          return r.arrayBuffer();
        }),
      ]);
      vadBytes = await gunzipIfNeeded(vadRes);
      const now = () => performance.now() / 1000;
      const mod = new WebAssembly.Module(wasmPick.buffer);
      ex = new WebAssembly.Instance(mod, { env: { now } }).exports;
      self.postMessage({ type: "init_ok", reqId, relaxed: wasmPick.relaxed });
      return;
    }

    if (msg.type === "load_model") {
      if (!ex || !vadBytes) {
        throw new Error("TinyASR worker not initialized");
      }
      if (modelPtr && loadedModelKey === msg.cacheKey) {
        self.postMessage({ type: "model_ok", reqId, fromCache: true, ms: 0 });
        return;
      }

      const startedAt = performance.now();
      const { buffer, fromCache } = await fetchBinaryWithCache(
        msg.modelUrl,
        msg.cacheKey,
        (percent, loadedBytes, totalBytes, cached) => {
          if (!cached) {
            self.postMessage({
              type: "model_progress",
              reqId,
              percent,
              loadedBytes,
              totalBytes,
            });
          }
        }
      );

      self.postMessage({ type: "model_progress", reqId, percent: 100, unpacking: true });
      const modelBytes = await gunzipIfNeeded(buffer);

      const mPair = allocBytes(modelBytes);
      const vPair = allocBytes(vadBytes);
      const errPtr = ex.tinyasr_alloc(256);
      memU8()[errPtr] = 0;
      let loadedPtr = 0;
      let errMsg = null;
      try {
        loadedPtr = ex.tinyasr_load(mPair[0], mPair[1], vPair[0], vPair[1], errPtr, 256);
        errMsg = readCStr(errPtr);
      } finally {
        freeBytes(mPair);
        freeBytes(vPair);
        ex.tinyasr_dealloc(errPtr, 256);
      }

      if (!loadedPtr) {
        throw new Error(errMsg || "Could not load TinyASR Spanish model");
      }

      modelPtr = loadedPtr;
      loadedModelKey = msg.cacheKey;
      self.postMessage({
        type: "model_ok",
        reqId,
        fromCache,
        ms: Math.round(performance.now() - startedAt),
      });
      return;
    }

    if (msg.type === "session_start") {
      if (!modelPtr) throw new Error("Model not loaded");
      freeSession();
      sessionPtr = createWithError(
        (langPtr, errPtr, errCap) =>
          ex.tinyasr_session_new(modelPtr, langPtr, ex.tinyasr_clock(), BEAM, 0, errPtr, errCap),
        msg.lang || "es"
      );
      self.postMessage({ type: "session_started", reqId });
      return;
    }

    if (msg.type === "session_push") {
      if (!sessionPtr || !msg.pcm || msg.pcm.length === 0) return;
      const rawJson = withPcm(msg.pcm, (ptr) =>
        readCStr(ex.tinyasr_session_push(sessionPtr, ptr, msg.pcm.length))
      );
      if (rawJson) {
        applyEvents(JSON.parse(rawJson));
      }
      return;
    }

    if (msg.type === "session_finish") {
      if (!sessionPtr) {
        self.postMessage({ type: "session_result", reqId, text: "" });
        return;
      }
      const rawJson = readCStr(ex.tinyasr_session_finish(sessionPtr));
      if (rawJson) {
        applyEvents(JSON.parse(rawJson));
      }
      const text = joinWords([...committedWords, ...openWords, ...tailWords]);
      freeSession();
      self.postMessage({ type: "session_result", reqId, text });
      return;
    }

    if (msg.type === "session_cancel") {
      freeSession();
      if (reqId) self.postMessage({ type: "session_cancelled", reqId });
      return;
    }

    if (msg.type === "transcribe_file") {
      if (!modelPtr) throw new Error("Model not loaded");
      freeSession();
      const pcm = msg.pcm;
      if (!pcm || pcm.length === 0) {
        self.postMessage({ type: "file_result", reqId, text: "" });
        return;
      }

      const fileHandle = createWithError(
        (langPtr, errPtr, errCap) =>
          ex.tinyasr_file_new(modelPtr, langPtr, BEAM, errPtr, errCap),
        msg.lang || "es"
      );

      const collected = [];
      const drain = () => {
        for (;;) {
          const ptr = ex.tinyasr_file_next(fileHandle);
          if (!ptr) break;
          const json = readCStr(ptr);
          if (json) {
            const words = JSON.parse(json);
            if (Array.isArray(words)) collected.push(...words);
          }
        }
      };

      try {
        for (let off = 0; off < pcm.length; off += FILE_CHUNK_SAMPLES) {
          const slice = pcm.subarray(off, Math.min(off + FILE_CHUNK_SAMPLES, pcm.length));
          withPcm(slice, (ptr) => ex.tinyasr_file_push(fileHandle, ptr, slice.length));
          drain();
        }
        ex.tinyasr_file_finish(fileHandle);
        drain();
      } finally {
        ex.tinyasr_file_free(fileHandle);
      }

      self.postMessage({ type: "file_result", reqId, text: joinWords(collected) });
      return;
    }
  } catch (err) {
    self.postMessage({
      type: "error",
      reqId,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};
