import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./env.mjs";
import { FEATURE_VIDEO_SCENES, HERO_REEL_CAPTIONS } from "./scenes.mjs";

export const OUTPUT_VIDEOS_DIR = join(REPO_ROOT, "public/videos/features");
export const MAX_CLIP_BYTES = 1_258_291; // 1.2 MiB strict budget per clip

const EXPECTED_IDS = [
  "hero-reel",
  ...FEATURE_VIDEO_SCENES.map((s) => s.id),
];

export function writeWebVtt(outputPath, cues) {
  const lines = ["WEBVTT", ""];
  cues.forEach((cue, idx) => {
    lines.push(String(idx + 1));
    lines.push(`${cue.start} --> ${cue.end}`);
    lines.push(cue.text);
    lines.push("");
  });
  writeFileSync(outputPath, lines.join("\n"), "utf8");
}

/**
 * Encodes 2x Retina PNG frames (780x1688) captured with exact wall-clock deltas
 * into a crisp H.264 MP4 and a settled result JPG poster.
 */
export function encodeFramesToMp4AndPoster({
  frames,
  rawDir,
  outputMp4,
  outputPosterJpg,
  speedFactor = 0.85,
  maxDurationSec = 14.5,
  posterAtSec = null,
  posterFromEndSec = 0.4,
}) {
  mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });
  if (!frames || frames.length < 2) {
    throw new Error(`Expected >= 2 captured frames, got ${frames?.length ?? 0}`);
  }

  const concatLines = ["ffconcat version 1.0"];
  for (let i = 0; i < frames.length; i += 1) {
    const curr = frames[i];
    const next = frames[i + 1];
    const deltaSec = next
      ? Math.max(0.025, Math.min(2.0, (next.tMs - curr.tMs) / 1000))
      : 0.08;
    concatLines.push(`file '${curr.filename}'`);
    concatLines.push(`duration ${deltaSec.toFixed(4)}`);
  }
  // Repeat final frame per ffconcat spec so its duration is honored
  concatLines.push(`file '${frames[frames.length - 1].filename}'`);
  const concatPath = join(rawDir, "frames.ffconcat");
  writeFileSync(concatPath, concatLines.join("\n") + "\n", "utf8");

  const crfLadder = [21, 22, 23, 24, 25, 26];
  for (const crf of crfLadder) {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        concatPath,
        "-vf",
        `setpts=${speedFactor}*PTS,fps=24`,
        "-t",
        String(maxDurationSec),
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        String(crf),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-an",
        outputMp4,
      ],
      { stdio: "pipe" }
    );
    if (statSync(outputMp4).size <= MAX_CLIP_BYTES) {
      break;
    }
  }

  // Extract crisp poster frame either at an explicit highlight timestamp or near the settled end
  const posterArgs =
    typeof posterAtSec === "number" && Number.isFinite(posterAtSec) && posterAtSec >= 0
      ? ["-y", "-ss", String(posterAtSec), "-i", outputMp4, "-frames:v", "1", "-q:v", "2", outputPosterJpg]
      : ["-y", "-sseof", String(-Math.abs(posterFromEndSec)), "-i", outputMp4, "-frames:v", "1", "-q:v", "2", outputPosterJpg];

  execFileSync("ffmpeg", posterArgs, { stdio: "pipe" });
}

export function buildHeroReelFromEncodedClips() {
  const receiptMp4 = join(OUTPUT_VIDEOS_DIR, "receipt-photo.mp4");
  const voiceMp4 = join(OUTPUT_VIDEOS_DIR, "voice-recurring.mp4");
  const accountsMp4 = join(OUTPUT_VIDEOS_DIR, "accounts-hub.mp4");
  const reportsMp4 = join(OUTPUT_VIDEOS_DIR, "reports.mp4");
  const heroMp4 = join(OUTPUT_VIDEOS_DIR, "hero-reel.mp4");
  const heroJpg = join(OUTPUT_VIDEOS_DIR, "hero-reel.jpg");
  const heroVtt = join(OUTPUT_VIDEOS_DIR, "hero-reel.vtt");

  const crfLadder = [21, 22, 23, 24, 25, 26];
  for (const crf of crfLadder) {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-ss",
        "1.0",
        "-t",
        "3.75",
        "-i",
        receiptMp4,
        "-ss",
        "1.0",
        "-t",
        "3.75",
        "-i",
        voiceMp4,
        "-ss",
        "1.2",
        "-t",
        "3.75",
        "-i",
        accountsMp4,
        "-ss",
        "4.5",
        "-t",
        "3.75",
        "-i",
        reportsMp4,
        "-filter_complex",
        "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,fps=24[v]",
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        String(crf),
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-an",
        heroMp4,
      ],
      { stdio: "pipe" }
    );
    if (statSync(heroMp4).size <= MAX_CLIP_BYTES) {
      break;
    }
  }

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      "8.5",
      "-i",
      heroMp4,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      heroJpg,
    ],
    { stdio: "pipe" }
  );

  writeWebVtt(heroVtt, HERO_REEL_CAPTIONS);
}

export function checkEncodedVideoBudgets() {
  const failures = [];
  const report = [];

  for (const id of EXPECTED_IDS) {
    const mp4 = join(OUTPUT_VIDEOS_DIR, `${id}.mp4`);
    const jpg = join(OUTPUT_VIDEOS_DIR, `${id}.jpg`);
    const vtt = join(OUTPUT_VIDEOS_DIR, `${id}.vtt`);

    if (!existsSync(mp4)) {
      failures.push(`Missing MP4: ${mp4}`);
      continue;
    }
    if (!existsSync(jpg)) failures.push(`Missing Poster JPG: ${jpg}`);
    if (!existsSync(vtt)) failures.push(`Missing Captions VTT: ${vtt}`);

    const sizeBytes = statSync(mp4).size;
    const sizeKb = Math.round(sizeBytes / 1024);
    let metaSummary = "";

    try {
      const probeOut = execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=width,height,duration",
          "-of",
          "csv=p=0",
          mp4,
        ],
        { encoding: "utf8" }
      ).trim();
      const [wStr, hStr, durStr] = probeOut.split(",");
      const w = Number(wStr);
      const h = Number(hStr);
      const dur = Number(durStr);
      metaSummary = ` (${w}x${h}, ${dur.toFixed(1)}s)`;
      if (w !== 780 || h !== 1688) {
        failures.push(
          `Unexpected resolution for ${id}.mp4: ${w}x${h} (expected 780x1688)`
        );
      }
      if (!Number.isFinite(dur) || dur < 7.0) {
        failures.push(
          `Clip too short for ${id}.mp4: ${Number.isFinite(dur) ? dur.toFixed(1) : "NaN"}s (minimum 7.0s)`
        );
      }
    } catch (err) {
      failures.push(`ffprobe failed for ${id}.mp4: ${err instanceof Error ? err.message : String(err)}`);
    }

    report.push(`  • ${id}.mp4 — ${sizeKb} KB${metaSummary}`);

    if (sizeBytes === 0 || sizeBytes > MAX_CLIP_BYTES) {
      failures.push(
        `Budget exceeded for ${id}.mp4: ${sizeKb} KB (limit ${Math.round(
          MAX_CLIP_BYTES / 1024
        )} KB)`
      );
    }
  }

  console.log("Colibrí Feature Videos Report:\n" + report.join("\n"));

  if (failures.length > 0) {
    console.error("\n✗ Video verification failed:\n" + failures.join("\n"));
    process.exit(1);
  }

  console.log(
    `✓ All ${EXPECTED_IDS.length} MP4 clips, posters, and Spanish VTT captions are within the 1.2 MB budget.`
  );
}

if (
  import.meta.url === `file://${process.argv[1]}` &&
  process.argv.includes("--check")
) {
  checkEncodedVideoBudgets();
}
