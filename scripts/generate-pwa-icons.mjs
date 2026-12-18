#!/usr/bin/env node
/**
 * Generates crisp raster PNG icons (any + maskable + Android shortcut icons)
 * for Bosque de Restauración and the standalone Colibrí PWA.
 *
 * Uses macOS QuickLook (`qlmanage`) + `sips` (with fallback verification)
 * to rasterize high-DPI SVG artwork into `public/icons/*.png`.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const OUT_DIR = path.resolve(process.cwd(), "public/icons");
fs.mkdirSync(OUT_DIR, { recursive: true });

function bosqueSvg({ maskable = false } = {}) {
  const scale = maskable ? 0.68 : 0.88;
  const offset = (512 * (1 - scale)) / 2;
  const rx = maskable ? 0 : 112;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="65%">
      <stop offset="0%" stop-color="#0f3a27"/>
      <stop offset="62%" stop-color="#082418"/>
      <stop offset="100%" stop-color="#05140d"/>
    </radialGradient>
    <linearGradient id="tree" x1="256" y1="90" x2="256" y2="395" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#a7f3d0"/>
      <stop offset="45%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
    <linearGradient id="ring" x1="100" y1="80" x2="412" y2="432" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6ee7b7" stop-opacity="0.7"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0.22"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <g transform="translate(${offset} ${offset}) scale(${scale})">
    <circle cx="256" cy="256" r="196" fill="#0b2f1f" stroke="url(#ring)" stroke-width="10"/>
    <circle cx="256" cy="256" r="146" fill="#10b981" fill-opacity="0.16"/>
    <polygon points="256,104 152,324 360,324" fill="url(#tree)"/>
    <polygon points="256,174 186,324 326,324" fill="#d1fae5" fill-opacity="0.32"/>
    <rect x="242" y="324" width="28" height="54" rx="10" fill="#6ee7b7" fill-opacity="0.9"/>
  </g>
</svg>`;
}

function hummingbirdPathGroup() {
  return `
    <g>
      <!-- Back wing -->
      <path d="M32 29 C29 18, 25 10, 17 7 C15 6.3, 14 8, 15.5 11 C18 16.5, 22 23, 27 29.5 Z" fill="url(#hb-wing-b)"/>
      <!-- Forked tail -->
      <path d="M24 39 C17 44, 10 47, 6 48.5 C9.5 50.5, 14.5 50, 19.5 47.5 C15.5 51.5, 11.5 54, 9 56 C14.5 55.5, 21.5 51, 27.5 43.5 Z" fill="url(#hb-tail)"/>
      <!-- Needle beak -->
      <path d="M46.5 21.2 C52.5 21.3, 57.5 21.9, 61.5 23.1 C57.2 23.4, 52 23.4, 46.2 23.8 Z" fill="url(#hb-beak)"/>
      <!-- Main torso & crown -->
      <path d="M22 40.5 C24 34, 29 27.5, 34.5 22.5 C37.5 19.5, 41.5 18.2, 44.8 19.3 C47.2 20.1, 48.2 22.4, 47.2 24.8 C45.8 28, 43 32, 39.5 36.5 C35 42, 28.5 45.2, 23 44.5 C21.6 44.3, 21.2 42.6, 22 40.5 Z" fill="url(#hb-body)"/>
      <!-- Belly highlight -->
      <path d="M25.5 41.8 C29.5 42.8, 35.5 39.8, 39.6 34.8 C41.6 32.3, 43 30, 43.6 28.2 C39.5 31.8, 33.5 35.8, 25.5 41.8 Z" fill="url(#hb-belly)" opacity="0.92"/>
      <!-- Ruby-amber gorget -->
      <path d="M39.5 25.5 C42 24.6, 44.8 24.5, 46.4 25.4 C45.4 28.2, 43.4 30.8, 40.6 32.6 C39 30.8, 38.6 27.8, 39.5 25.5 Z" fill="url(#hb-throat)"/>
      <!-- Crown sheen -->
      <path d="M36.5 21.5 C39 19.8, 42.2 19.4, 44.4 20.2 C42.3 20.8, 39.6 21.5, 37.2 22.8 Z" fill="#d1fae5" opacity="0.78"/>
      <!-- Eye -->
      <circle cx="43.5" cy="22.1" r="1.75" fill="#061410"/>
      <circle cx="44.1" cy="21.5" r="0.62" fill="#ffffff"/>
      <!-- Front sweeping wing -->
      <path d="M31.5 31.5 C25 24, 15.5 14.5, 7.5 12 C5.2 11.3, 4.5 13.3, 6.2 15.8 C10.5 22.2, 17 29.8, 25.5 35.2 C28.5 37, 31.8 35.2, 31.5 31.5 Z" fill="url(#hb-wing-f)"/>
      <path d="M29.2 32.2 C22.5 26.8, 15 20.5, 9.5 15.2" stroke="#d1fae5" stroke-width="1.15" stroke-linecap="round" opacity="0.7"/>
      <path d="M27.6 33.8 C21.8 29.5, 16.2 25.2, 12 20.8" stroke="#99f6e4" stroke-width="0.95" stroke-linecap="round" opacity="0.55"/>
    </g>
  `;
}

function colibriSvg({ maskable = false, withVoiceBadge = false } = {}) {
  const rx = maskable ? 0 : 116;
  const birdScale = maskable ? 4.85 : 6.15;
  const birdOffsetX = (512 - 64 * birdScale) / 2 - (withVoiceBadge ? 14 : 4);
  const birdOffsetY = (512 - 64 * birdScale) / 2 - (withVoiceBadge ? 12 : 0);

  const voiceBadge = withVoiceBadge
    ? `
    <g transform="translate(332 330)">
      <circle cx="62" cy="62" r="62" fill="#05140d"/>
      <circle cx="62" cy="62" r="54" fill="url(#voice-bg)" stroke="#a7f3d0" stroke-width="5"/>
      <rect x="49" y="29" width="26" height="40" rx="13" fill="#ffffff"/>
      <path d="M37 59 C37 73, 48 84, 62 84 C76 84, 87 73, 87 59" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
      <line x1="62" y1="84" x2="62" y2="96" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
      <line x1="49" y1="96" x2="75" y2="96" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>
    </g>`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="48%" cy="40%" r="68%">
      <stop offset="0%" stop-color="#114631"/>
      <stop offset="56%" stop-color="#082419"/>
      <stop offset="100%" stop-color="#04130d"/>
    </radialGradient>
    <radialGradient id="aura" cx="50%" cy="48%" r="44%">
      <stop offset="0%" stop-color="#34d399" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="#fbbf24" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#04130d" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="hb-body" x1="18" y1="16" x2="46" y2="42" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#6ee7b7"/>
      <stop offset="42%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#065f46"/>
    </linearGradient>
    <linearGradient id="hb-throat" x1="36" y1="22" x2="47" y2="33" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#fde68a"/>
      <stop offset="45%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#e11d48"/>
    </linearGradient>
    <linearGradient id="hb-belly" x1="25" y1="30" x2="42" y2="46" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#ecfdf5"/>
      <stop offset="60%" stop-color="#a7f3d0"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
    <linearGradient id="hb-wing-f" x1="12" y1="8" x2="36" y2="34" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#a7f3d0" stop-opacity="0.98"/>
      <stop offset="48%" stop-color="#14b8a6" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#0f766e" stop-opacity="0.94"/>
    </linearGradient>
    <linearGradient id="hb-wing-b" x1="20" y1="6" x2="39" y2="30" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#5eead4" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#047857" stop-opacity="0.86"/>
    </linearGradient>
    <linearGradient id="hb-tail" x1="8" y1="40" x2="26" y2="54" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#042f2e"/>
      <stop offset="65%" stop-color="#065f46"/>
      <stop offset="100%" stop-color="#10b981"/>
    </linearGradient>
    <linearGradient id="hb-beak" x1="46" y1="21" x2="62" y2="23" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#d1d5db"/>
      <stop offset="55%" stop-color="#f59e0b"/>
      <stop offset="100%" stop-color="#fde68a"/>
    </linearGradient>
    <linearGradient id="voice-bg" x1="0" y1="0" x2="124" y2="124" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#047857"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
  <circle cx="256" cy="256" r="228" fill="url(#aura)"/>
  ${maskable ? "" : '<circle cx="256" cy="256" r="218" fill="none" stroke="#34d399" stroke-opacity="0.32" stroke-width="6"/>'}
  <g transform="translate(${birdOffsetX.toFixed(1)} ${birdOffsetY.toFixed(1)}) scale(${birdScale})">
    ${hummingbirdPathGroup()}
  </g>
  ${voiceBadge}
</svg>`;
}

function tradingShortcutSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="68%">
      <stop offset="0%" stop-color="#123d2d"/>
      <stop offset="100%" stop-color="#05140d"/>
    </radialGradient>
    <linearGradient id="line" x1="100" y1="350" x2="412" y2="140" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#fde68a"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <circle cx="256" cy="256" r="214" fill="none" stroke="#34d399" stroke-opacity="0.28" stroke-width="6"/>
  <rect x="132" y="254" width="38" height="106" rx="12" fill="#10b981" fill-opacity="0.5"/>
  <rect x="206" y="206" width="38" height="154" rx="12" fill="#10b981" fill-opacity="0.72"/>
  <rect x="280" y="232" width="38" height="128" rx="12" fill="#34d399" fill-opacity="0.78"/>
  <rect x="354" y="150" width="38" height="210" rx="12" fill="#6ee7b7"/>
  <path d="M118 308 L210 218 L286 244 L394 134" fill="none" stroke="url(#line)" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="394" cy="134" r="16" fill="#fde68a"/>
</svg>`;
}

function renderSvgToPng(svgContent, outputPath, size) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bosque-icons-"));
  try {
    const svgPath = path.join(tmpDir, "icon.svg");
    fs.writeFileSync(svgPath, svgContent, "utf8");

    // Render at 512px via macOS QuickLook (WebKit SVG renderer)
    execFileSync("qlmanage", ["-t", "-s", "512", "-o", tmpDir, svgPath], {
      stdio: "ignore",
    });

    const renderedPath = path.join(tmpDir, "icon.svg.png");
    if (!fs.existsSync(renderedPath)) {
      throw new Error(`QuickLook did not produce PNG for ${outputPath}`);
    }

    if (size === 512) {
      fs.copyFileSync(renderedPath, outputPath);
    } else {
      execFileSync("sips", ["-z", String(size), String(size), renderedPath, "--out", outputPath], {
        stdio: "ignore",
      });
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const targets = [
  { file: "bosque-192.png", size: 192, svg: bosqueSvg({ maskable: false }) },
  { file: "bosque-512.png", size: 512, svg: bosqueSvg({ maskable: false }) },
  { file: "bosque-maskable-512.png", size: 512, svg: bosqueSvg({ maskable: true }) },
  { file: "colibri-192.png", size: 192, svg: colibriSvg({ maskable: false }) },
  { file: "colibri-512.png", size: 512, svg: colibriSvg({ maskable: false }) },
  { file: "colibri-maskable-512.png", size: 512, svg: colibriSvg({ maskable: true }) },
  { file: "colibri-voice-192.png", size: 192, svg: colibriSvg({ maskable: false, withVoiceBadge: true }) },
  { file: "trading-shortcut-192.png", size: 192, svg: tradingShortcutSvg() },
];

for (const t of targets) {
  const out = path.join(OUT_DIR, t.file);
  renderSvgToPng(t.svg, out, t.size);
  const stat = fs.statSync(out);
  console.log(`Generated ${t.file} (${t.size}x${t.size}, ${stat.size} bytes)`);
}
