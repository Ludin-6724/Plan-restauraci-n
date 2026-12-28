import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { createAuthenticatedStorageState } from "./auth.mjs";
import {
  OUTPUT_VIDEOS_DIR,
  buildHeroReelFromEncodedClips,
  checkEncodedVideoBudgets,
  encodeSceneWebmToMp4AndPoster,
  writeWebVtt,
} from "./encode.mjs";
import { REPO_ROOT, loadLocalEnv } from "./env.mjs";
import { OVERLAY_INIT_SCRIPT, generateFictionalReceiptPng } from "./overlays.mjs";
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
  const child = spawn("npx", ["next", "dev", "-p", String(PORT)], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      NEXT_PUBLIC_FINANCE_HOSTS: `localhost:${PORT}`,
      NEXT_PUBLIC_FINANCE_URL: BASE_URL,
      NEXT_PUBLIC_APP_URL: BASE_URL,
    },
    stdio: "ignore",
  });

  await waitForServerReady(BASE_URL);
  return child;
}

async function main() {
  loadLocalEnv();
  rmSync(TMP_DIR, { recursive: true, force: true });
  mkdirSync(TMP_DIR, { recursive: true });
  mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

  const serverProcess = await startDedicatedDevServer();
  let browser = null;

  try {
    console.log("• Seeding isolated demo account…");
    const demo = await seedDemoAccount();
    console.log(`  ✓ Demo user ready (${demo.email})`);

    browser = await chromium
      .launch({ channel: "chrome", headless: true })
      .catch(() => chromium.launch({ headless: true }));

    const receiptPngPath = join(TMP_DIR, "demo-receipt.png");
    await generateFictionalReceiptPng(browser, receiptPngPath);
    console.log("  ✓ Generated fictional supermarket receipt PNG");

    const storageState = await createAuthenticatedStorageState(browser, BASE_URL);
    console.log("  ✓ Authenticated demo session via magic link");

    for (const scene of FEATURE_VIDEO_SCENES) {
      console.log(`• Recording scene: ${scene.id}…`);
      const sceneRawDir = join(TMP_DIR, scene.id);
      mkdirSync(sceneRawDir, { recursive: true });

      const context = await browser.newContext({
        storageState,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        locale: "es-GT",
        colorScheme: "dark",
        recordVideo: {
          dir: sceneRawDir,
          size: { width: 390, height: 844 },
        },
      });

      await context.addInitScript(OVERLAY_INIT_SCRIPT);
      const page = await context.newPage();

      await scene.run({
        page,
        baseUrl: BASE_URL,
        receiptPngPath,
      });

      await context.close();

      const recordedFile = readdirSync(sceneRawDir).find((f) =>
        f.endsWith(".webm")
      );
      if (!recordedFile) {
        throw new Error(`No recorded WebM found for scene ${scene.id}`);
      }

      const outputMp4 = join(OUTPUT_VIDEOS_DIR, `${scene.id}.mp4`);
      const outputPosterJpg = join(OUTPUT_VIDEOS_DIR, `${scene.id}.jpg`);
      const outputVtt = join(OUTPUT_VIDEOS_DIR, `${scene.id}.vtt`);

      encodeSceneWebmToMp4AndPoster({
        inputWebm: join(sceneRawDir, recordedFile),
        outputMp4,
        outputPosterJpg,
      });
      writeWebVtt(outputVtt, scene.captions);
      console.log(`  ✓ Encoded ${scene.id}.{mp4,jpg,vtt}`);
    }

    console.log("• Building 15s hero-reel highlight video…");
    buildHeroReelFromEncodedClips();

    checkEncodedVideoBudgets();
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
