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

export function encodeSceneWebmToMp4AndPoster({
  inputWebm,
  outputMp4,
  outputPosterJpg,
  trimStartSec = 1.6,
  maxDurationSec = 14.5,
}) {
  mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

  // H.264 540px crisp 9:16 mobile frame, slight 1.2x pace-up so Gemini latency feels snappy, <= 1.2 MB
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      String(trimStartSec),
      "-i",
      inputWebm,
      "-vf",
      "setpts=0.82*PTS,scale=540:-2:flags=lanczos,fps=24",
      "-t",
      String(maxDurationSec),
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "28",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      outputMp4,
    ],
    { stdio: "pipe" }
  );

  // Extract settled result poster frame near the end of the clip
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-sseof",
      "-0.8",
      "-i",
      outputMp4,
      "-frames:v",
      "1",
      "-q:v",
      "4",
      outputPosterJpg,
    ],
    { stdio: "pipe" }
  );
}

export function buildHeroReelFromEncodedClips() {
  const receiptMp4 = join(OUTPUT_VIDEOS_DIR, "receipt-photo.mp4");
  const voiceMp4 = join(OUTPUT_VIDEOS_DIR, "voice-recurring.mp4");
  const debtMp4 = join(OUTPUT_VIDEOS_DIR, "debt-payment.mp4");
  const reportsMp4 = join(OUTPUT_VIDEOS_DIR, "reports.mp4");
  const heroMp4 = join(OUTPUT_VIDEOS_DIR, "hero-reel.mp4");
  const heroJpg = join(OUTPUT_VIDEOS_DIR, "hero-reel.jpg");
  const heroVtt = join(OUTPUT_VIDEOS_DIR, "hero-reel.vtt");

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      "0.8",
      "-t",
      "3.75",
      "-i",
      receiptMp4,
      "-ss",
      "0.8",
      "-t",
      "3.75",
      "-i",
      voiceMp4,
      "-ss",
      "0.8",
      "-t",
      "3.75",
      "-i",
      debtMp4,
      "-ss",
      "1.2",
      "-t",
      "3.75",
      "-i",
      reportsMp4,
      "-filter_complex",
      "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,scale=540:-2:flags=lanczos,fps=24[v]",
      "-map",
      "[v]",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "28",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "-an",
      heroMp4,
    ],
    { stdio: "pipe" }
  );

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-sseof",
      "-0.8",
      "-i",
      heroMp4,
      "-frames:v",
      "1",
      "-q:v",
      "4",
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
    report.push(`  • ${id}.mp4 — ${sizeKb} KB`);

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
