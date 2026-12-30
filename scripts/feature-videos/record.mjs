import { execFileSync, spawn } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createAuthenticatedStorageState } from "./auth.mjs";
import {
  OUTPUT_VIDEOS_DIR,
  buildHeroReelFromEncodedClips,
  checkEncodedVideoBudgets,
  encodeFramesToMp4AndPoster,
  writeWebVtt,
} from "./encode.mjs";
import { REPO_ROOT, createDemoAdminClient, loadLocalEnv } from "./env.mjs";
import {
  OVERLAY_INIT_SCRIPT,
  generateFictionalReceiptPng,
  generateFictionalStatementPng,
} from "./overlays.mjs";
import { FEATURE_VIDEO_SCENES } from "./scenes.mjs";
import { seedDemoAccount } from "./seed-demo.mjs";

const PORT = Number(process.env.VIDEO_REC_PORT || 3099);
const BASE_URL = `http://localhost:${PORT}`;
const TMP_DIR = join(REPO_ROOT, ".tmp-video-rec");

async function waitForServerReady(url, timeoutMs = 60_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${url}/robots.txt`);
      if (res.ok || res.status === 404) return;
    } catch {
      /* wait */
    }
    await new Promise((r) => setTimeout(r, 600));
  }
  throw new Error(`Timed out waiting for Next.js server at ${url}`);
}

async function startDedicatedDevServer() {
  try {
    const probe = await fetch(`${BASE_URL}/robots.txt`);
    if (probe.ok || probe.status === 404) {
      console.log(`• Reusing active server on ${BASE_URL}`);
      return null;
    }
  } catch {
    /* spawn dedicated server */
  }

  console.log(`• Starting dedicated Next.js server on ${BASE_URL} (finance host mode)…`);
  const logStream = createWriteStream(join(TMP_DIR, "server.log"), { flags: "a" });
  const child = spawn("npx", ["next", "dev", "-p", String(PORT)], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      NEXT_PUBLIC_FINANCE_HOSTS: `localhost:${PORT}`,
      NEXT_PUBLIC_FINANCE_URL: BASE_URL,
      NEXT_PUBLIC_APP_URL: BASE_URL,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.pipe(logStream);
  child.stderr?.pipe(logStream);

  await waitForServerReady(BASE_URL);
  return child;
}

/**
 * Generates a realistic 16 kHz mono PCM WAV spoken in Spanish using macOS `say`
 * + `ffmpeg` (with leading/trailing silence) so Chromium's fake audio capture
 * feeds genuine speech into Colibrí's live WhatsApp VoiceNoteRecorderBar + TinyASR.
 */
function generateSpanishVoiceWav(phrase, outputWavPath) {
  const rawAiff = `${outputWavPath}.aiff`;
  try {
    execFileSync("say", ["-v", "Paulina", "-r", "188", "-o", rawAiff, phrase], {
      stdio: "pipe",
    });
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-i",
        rawAiff,
        "-af",
        "adelay=180|180,apad=pad_dur=0.45",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        outputWavPath,
      ],
      { stdio: "pipe" }
    );
    rmSync(rawAiff, { force: true });
    if (!existsSync(outputWavPath)) return null;
    const durStr = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        outputWavPath,
      ],
      { encoding: "utf8" }
    ).trim();
    const durationMs = Math.round((Number(durStr) || 5.8) * 1000);
    return { path: outputWavPath, durationMs };
  } catch {
    rmSync(rawAiff, { force: true });
    return null;
  }
}

/**
 * Captures crisp 2x Retina (780x1688) PNG frames via Chrome CDP while `scene.run`
 * executes, reading the live visual viewport scroll offset (`pageX`, `pageY`)
 * before each frame so scrolled pages and top-layer `<dialog>` modals never clip
 * to white document space.
 */
function createRetinaFrameRecorder(context, page, rawDir, targetFps = 20) {
  let cdp = null;
  let running = false;
  let loopPromise = null;
  let captureError = null;
  const frames = [];
  const intervalMs = Math.round(1000 / targetFps);
  const EXPECTED_W = 780;
  const EXPECTED_H = 1688;

  const start = async () => {
    if (running) return;
    cdp = await context.newCDPSession(page);
    running = true;
    const t0 = performance.now();
    loopPromise = (async () => {
      let idx = 0;
      while (running) {
        const frameStart = performance.now();
        try {
          const metrics = await cdp.send("Page.getLayoutMetrics");
          const vp = metrics?.cssVisualViewport ?? metrics?.visualViewport ?? {};
          const x = Math.max(0, Math.round(vp.pageX ?? 0));
          const y = Math.max(0, Math.round(vp.pageY ?? 0));

          const { data } = await cdp.send("Page.captureScreenshot", {
            format: "png",
            fromSurface: true,
            clip: { x, y, width: 390, height: 844, scale: 2 },
          });
          if (!running) break;
          const pngBuffer = Buffer.from(data, "base64");
          const width = pngBuffer.readUInt32BE(16);
          const height = pngBuffer.readUInt32BE(20);
          if (width !== EXPECTED_W || height !== EXPECTED_H) {
            captureError = new Error(
              `Unexpected PNG frame size ${width}x${height}; expected ${EXPECTED_W}x${EXPECTED_H}`
            );
            running = false;
            break;
          }
          idx += 1;
          const filename = `frame_${String(idx).padStart(5, "0")}.png`;
          writeFileSync(join(rawDir, filename), pngBuffer);
          frames.push({ filename, tMs: frameStart - t0 });
        } catch {
          if (!running) break;
        }
        const elapsed = performance.now() - frameStart;
        const sleepMs = Math.max(4, intervalMs - elapsed);
        await new Promise((r) => setTimeout(r, sleepMs));
      }
    })();
  };

  const stop = async () => {
    running = false;
    if (loopPromise) await loopPromise.catch(() => {});
    if (cdp) await cdp.detach().catch(() => {});
    if (captureError) throw captureError;
    return frames;
  };

  return { start, stop };
}

async function launchBrowser(extraArgs = []) {
  return chromium
    .launch({ channel: "chrome", headless: true, args: extraArgs })
    .catch(() => chromium.launch({ headless: true, args: extraArgs }));
}

async function main() {
  loadLocalEnv();
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(TMP_DIR, { recursive: true });
  mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

  const onlyFilter = (process.env.VIDEO_ONLY ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const wantsHeroReel =
    onlyFilter.length === 0 || onlyFilter.includes("hero-reel");
  const scenesToRun =
    onlyFilter.length > 0
      ? FEATURE_VIDEO_SCENES.filter((s) => onlyFilter.includes(s.id))
      : FEATURE_VIDEO_SCENES;

  if (scenesToRun.length === 0 && !wantsHeroReel) {
    throw new Error(`VIDEO_ONLY matched no scenes: ${process.env.VIDEO_ONLY}`);
  }

  if (scenesToRun.length === 0 && wantsHeroReel) {
    console.log("• Rebuilding 15s Retina hero-reel highlight video in Papel…");
    buildHeroReelFromEncodedClips();
    rmSync(TMP_DIR, { recursive: true, force: true });
    return;
  }

  const serverProcess = await startDedicatedDevServer();
  let browser = null;

  try {
    console.log("• Seeding isolated demo account (colored accounts, budgets, payables, memory, receivables, radar)…");
    const demo = await seedDemoAccount();
    console.log(`  ✓ Demo user ready (${demo.email})`);

    browser = await launchBrowser();

    const receiptPngPath = join(TMP_DIR, "demo-receipt.png");
    await generateFictionalReceiptPng(browser, receiptPngPath);
    console.log("  ✓ Generated fictional supermarket receipt PNG");

    const statementPngPath = join(TMP_DIR, "demo-statement.png");
    await generateFictionalStatementPng(browser, statementPngPath);
    console.log("  ✓ Generated fictional bank statement PNG (GTQ + USD)");

    const voiceWav = generateSpanishVoiceWav(
      "Pago internet de doscientos noventa y cinco quetzales cada día diez con BI Monetaria.",
      join(TMP_DIR, "voice-recurring.wav")
    );
    const voiceWavPath = voiceWav?.path ?? null;
    const voiceWavDurationMs = voiceWav?.durationMs ?? 5800;
    if (voiceWavPath) {
      console.log(
        `  ✓ Generated Spanish 16kHz voice note WAV (Paulina es-MX, ${(voiceWavDurationMs / 1000).toFixed(1)}s)`
      );
    }

    const storageState = await createAuthenticatedStorageState(
      browser,
      BASE_URL,
      demo.userId
    );
    console.log("  ✓ Authenticated demo session in Papel (blanco) theme");

    const demoAdmin = createDemoAdminClient();

    for (const scene of scenesToRun) {
      if (scene.clearAiThread) {
        await demoAdmin.from("agent_threads").delete().eq("user_id", demo.userId);
      }

      console.log(`• Recording Retina 2x scene: ${scene.id}…`);
      const sceneRawDir = join(TMP_DIR, scene.id);
      mkdirSync(sceneRawDir, { recursive: true });

      const useFakeMic = Boolean(scene.useFakeVoiceCapture && voiceWavPath);
      const sceneBrowser = useFakeMic
        ? await launchBrowser([
            "--use-fake-ui-for-media-stream",
            "--use-fake-device-for-media-stream",
            `--use-file-for-fake-audio-capture=${voiceWavPath}`,
          ])
        : browser;

      try {
        const context = await sceneBrowser.newContext({
          storageState,
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 2,
          isMobile: true,
          hasTouch: true,
          locale: "es-GT",
          colorScheme: "light",
        });

        if (useFakeMic) {
          await context.grantPermissions(["microphone"], { origin: BASE_URL });
        }

        await context.addInitScript(OVERLAY_INIT_SCRIPT);
        if (scene.clearAiThread) {
          await context.addInitScript(() => {
            try {
              for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
                const k = window.localStorage.key(i);
                if (k && k.includes("colibri-thread")) {
                  window.localStorage.removeItem(k);
                }
              }
            } catch {
              /* ignore */
            }
          });
        }

        const page = await context.newPage();
        const recorder = createRetinaFrameRecorder(context, page, sceneRawDir, 20);

        await scene.run({
          page,
          baseUrl: BASE_URL,
          receiptPngPath,
          statementPngPath,
          voiceWavPath,
          voiceWavDurationMs,
          startRecording: recorder.start,
        });

        const frames = await recorder.stop();

        // Strict anti-dark-mode & anti-horizontal-overflow checks before encoding
        const checks = await page.evaluate(() => ({
          theme: document.documentElement.getAttribute("data-theme"),
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          scrollX: window.scrollX,
        }));
        if (checks.theme !== "blanco") {
          throw new Error(
            `Scene "${scene.id}" drifted out of Papel ("blanco") theme: got "${checks.theme ?? "null"}"`
          );
        }
        if (checks.scrollWidth > 390 || checks.innerWidth > 390 || checks.scrollX > 0) {
          throw new Error(
            `Scene "${scene.id}" overflowed 390px horizontally: scrollWidth=${checks.scrollWidth}, innerWidth=${checks.innerWidth}, scrollX=${checks.scrollX}`
          );
        }

        await context.close();

        const outputMp4 = join(OUTPUT_VIDEOS_DIR, `${scene.id}.mp4`);
        const outputPosterJpg = join(OUTPUT_VIDEOS_DIR, `${scene.id}.jpg`);
        const outputVtt = join(OUTPUT_VIDEOS_DIR, `${scene.id}.vtt`);

        encodeFramesToMp4AndPoster({
          frames,
          rawDir: sceneRawDir,
          outputMp4,
          outputPosterJpg,
          speedFactor: scene.speedFactor ?? 0.85,
          maxDurationSec: scene.maxDurationSec ?? 14.5,
          posterAtSec: scene.posterAtSec ?? null,
          posterFromEndSec: scene.posterFromEndSec ?? 0.4,
        });
        writeWebVtt(outputVtt, scene.captions);
        console.log(`  ✓ Encoded 780x1688 ${scene.id}.{mp4,jpg,vtt} (${frames.length} raw frames)`);
      } finally {
        if (useFakeMic && sceneBrowser && sceneBrowser !== browser) {
          await sceneBrowser.close().catch(() => {});
        }
      }
    }

    if (wantsHeroReel) {
      console.log("• Building 15s Retina hero-reel highlight video in Papel…");
      buildHeroReelFromEncodedClips();
    }

    if (onlyFilter.length === 0) {
      checkEncodedVideoBudgets();
    }
  } catch (err) {
    try {
      const logTail = readFileSync(join(TMP_DIR, "server.log"), "utf8").slice(-2500);
      if (logTail.trim()) console.error("── Next.js server.log tail ──\n" + logTail);
    } catch {
      /* ignore */
    }
    throw err;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (serverProcess) {
      serverProcess.kill("SIGTERM");
    }
    rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("✗ Feature video recording failed:", err);
  process.exit(1);
});
