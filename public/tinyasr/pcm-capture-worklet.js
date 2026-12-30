/* AudioWorkletProcessor: downsamples native mic audio to 16 kHz mono Float32 PCM
 * in 40 ms chunks (640 samples) and computes per-chunk RMS + peak amplitude. */

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SAMPLES = 640; // 40 ms @ 16 kHz

class ColibriPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_SAMPLE_RATE;
    this.phase = 0;
    this.prevRaw = 0;
    this.prevFiltered = 0;
    this.paused = false;
    this.buffer = new Float32Array(CHUNK_SAMPLES);
    this.offset = 0;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data && data.type === "paused") {
        this.paused = Boolean(data.value);
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input && input[0];
    if (!channel || channel.length === 0) return true;
    if (this.paused) return true;

    const r = this.ratio;
    const n = channel.length;
    const filtered = new Float32Array(n);

    // 3-tap box anti-aliasing filter when downsampling >= 2x (48/44.1 kHz -> 16 kHz)
    for (let j = 0; j < n; j += 1) {
      const a = j > 0 ? channel[j - 1] : this.prevRaw;
      const b = channel[j];
      const d = j + 1 < n ? channel[j + 1] : b;
      filtered[j] = r >= 2 ? (a + b + d) / 3 : b;
    }

    let t = this.phase;
    while (t < n - 1) {
      const k = Math.floor(t);
      const frac = t - k;
      const s0 = k < 0 ? this.prevFiltered : filtered[k];
      const s1 = filtered[k + 1];
      this.buffer[this.offset] = s0 + (s1 - s0) * frac;
      this.offset += 1;

      if (this.offset >= CHUNK_SAMPLES) {
        const out = this.buffer;
        let sumSq = 0;
        let peak = 0;
        for (let i = 0; i < CHUNK_SAMPLES; i += 1) {
          const v = out[i];
          sumSq += v * v;
          const av = v < 0 ? -v : v;
          if (av > peak) peak = av;
        }
        const rms = Math.sqrt(sumSq / CHUNK_SAMPLES);
        this.port.postMessage({ pcm: out, rms, peak }, [out.buffer]);
        this.buffer = new Float32Array(CHUNK_SAMPLES);
        this.offset = 0;
      }

      t += r;
    }

    this.phase = t - n;
    this.prevRaw = channel[n - 1];
    this.prevFiltered = filtered[n - 1];
    return true;
  }
}

registerProcessor("colibri-pcm-capture", ColibriPcmCaptureProcessor);
