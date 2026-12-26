"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Columns2, Pause, Play } from "lucide-react";
import type { ExerciseFigureKey } from "../types";

type Pt = [number, number];

interface SkeletonPose {
  head: Pt;
  shoulder: Pt;
  elbow: Pt;
  hand: Pt;
  hip: Pt;
  knee: Pt;
  foot: Pt;
  /** Optional far/secondary arm or leg for unilateral movements */
  elbow2?: Pt;
  hand2?: Pt;
  knee2?: Pt;
  foot2?: Pt;
}

type ApparatusKind =
  | "ground"
  | "incline_box"
  | "bench"
  | "pullup_bar"
  | "parallel_bars"
  | "wall"
  | "elevated_box"
  | "low_bar";

type FocusZone = "upper_push" | "upper_pull" | "legs" | "core" | "mobility";

type BiomechGuide =
  | {
      kind: "angle";
      joint: "elbow" | "knee" | "hip" | "shoulder";
      label: string;
    }
  | {
      kind: "alignment";
      label: string;
    }
  | {
      kind: "vertical";
      anchor: "shoulder" | "knee" | "hip";
      label: string;
    };

interface FigureAnimationDef {
  apparatus: ApparatusKind;
  focusZone: FocusZone;
  phases: [SkeletonPose, SkeletonPose, SkeletonPose];
  /** Duration of a full 0 -> 1 -> 2 -> 0 cycle in ms */
  cycleMs: number;
  /** Direction vector shown on peak effort phase */
  arrow?: [number, number, number, number];
  guide?: BiomechGuide;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

function lerpPose(a: SkeletonPose, b: SkeletonPose, t: number): SkeletonPose {
  return {
    head: lerpPt(a.head, b.head, t),
    shoulder: lerpPt(a.shoulder, b.shoulder, t),
    elbow: lerpPt(a.elbow, b.elbow, t),
    hand: lerpPt(a.hand, b.hand, t),
    hip: lerpPt(a.hip, b.hip, t),
    knee: lerpPt(a.knee, b.knee, t),
    foot: lerpPt(a.foot, b.foot, t),
    elbow2: a.elbow2 && b.elbow2 ? lerpPt(a.elbow2, b.elbow2, t) : a.elbow2 ?? b.elbow2,
    hand2: a.hand2 && b.hand2 ? lerpPt(a.hand2, b.hand2, t) : a.hand2 ?? b.hand2,
    knee2: a.knee2 && b.knee2 ? lerpPt(a.knee2, b.knee2, t) : a.knee2 ?? b.knee2,
    foot2: a.foot2 && b.foot2 ? lerpPt(a.foot2, b.foot2, t) : a.foot2 ?? b.foot2,
  };
}

function smoothstep(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

/**
 * Generates an organic tapered capsule SVG path connecting point `a` (radius `r1`)
 * to point `b` (radius `r2`) so limbs & torso show anatomical volume instead of flat sticks.
 */
function taperedCapsulePath(a: Pt, b: Pt, r1: number, r2: number): string {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dist = Math.hypot(dx, dy);
  if (dist < 1) {
    const r = Math.max(r1, r2);
    return `M ${(a[0] - r).toFixed(1)} ${a[1].toFixed(1)} A ${r} ${r} 0 1 0 ${(a[0] + r).toFixed(1)} ${a[1].toFixed(1)} A ${r} ${r} 0 1 0 ${(a[0] - r).toFixed(1)} ${a[1].toFixed(1)} Z`;
  }
  const ux = dx / dist;
  const uy = dy / dist;
  // Perpendicular unit vector
  const px = -uy;
  const py = ux;

  const p1x = a[0] + px * r1;
  const p1y = a[1] + py * r1;
  const p2x = b[0] + px * r2;
  const p2y = b[1] + py * r2;
  const p3x = b[0] - px * r2;
  const p3y = b[1] - py * r2;
  const p4x = a[0] - px * r1;
  const p4y = a[1] - py * r1;

  return [
    `M ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
    `L ${p2x.toFixed(1)} ${p2y.toFixed(1)}`,
    `A ${r2.toFixed(1)} ${r2.toFixed(1)} 0 0 1 ${p3x.toFixed(1)} ${p3y.toFixed(1)}`,
    `L ${p4x.toFixed(1)} ${p4y.toFixed(1)}`,
    `A ${r1.toFixed(1)} ${r1.toFixed(1)} 0 0 1 ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
    "Z",
  ].join(" ");
}

/** Computes a subtle foot toe segment oriented slightly forward from the ankle. */
function footTipFor(knee: Pt, foot: Pt, apparatus: ApparatusKind): Pt {
  if (apparatus === "pullup_bar" || apparatus === "parallel_bars") {
    return [foot[0] + 4.5, foot[1] + 2];
  }
  const dir = foot[0] >= knee[0] - 2 ? 1 : -1;
  return [foot[0] + dir * 7.5, Math.min(121, foot[1] + 0.5)];
}

/** Computes a clean SVG arc at `vertex` between rays toward `p1` and `p2`. */
function jointAngleArcPath(vertex: Pt, p1: Pt, p2: Pt, radius = 13): { d: string; labelPt: Pt } | null {
  const a1 = Math.atan2(p1[1] - vertex[1], p1[0] - vertex[0]);
  const a2 = Math.atan2(p2[1] - vertex[1], p2[0] - vertex[0]);
  let diff = a2 - a1;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) < 0.15) return null;

  const sweep = diff > 0 ? 1 : 0;
  const sx = vertex[0] + Math.cos(a1) * radius;
  const sy = vertex[1] + Math.sin(a1) * radius;
  const ex = vertex[0] + Math.cos(a2) * radius;
  const ey = vertex[1] + Math.sin(a2) * radius;
  const mid = a1 + diff / 2;
  const lx = vertex[0] + Math.cos(mid) * (radius + 11);
  const ly = vertex[1] + Math.sin(mid) * (radius + 11);

  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${radius} ${radius} 0 0 ${sweep} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    labelPt: [lx, ly],
  };
}

const FIGURE_DEFS: Record<ExerciseFigureKey, FigureAnimationDef> = {
  incline_pushup: {
    apparatus: "incline_box",
    focusZone: "upper_push",
    cycleMs: 3800,
    arrow: [152, 42, 152, 66],
    guide: { kind: "alignment", label: "Línea recta" },
    phases: [
      { head: [152, 47], shoulder: [139, 57], elbow: [145, 73], hand: [150, 88], hip: [96, 85], knee: [66, 103], foot: [42, 120] },
      { head: [164, 62], shoulder: [150, 74], elbow: [129, 82], hand: [150, 88], hip: [104, 96], knee: [70, 109], foot: [42, 120] },
      { head: [151, 45], shoulder: [138, 55], elbow: [144, 72], hand: [150, 88], hip: [95, 83], knee: [66, 102], foot: [42, 120] },
    ],
  },
  pushup: {
    apparatus: "ground",
    focusZone: "upper_push",
    cycleMs: 3800,
    arrow: [148, 62, 148, 94],
    guide: { kind: "alignment", label: "Columna neutra" },
    phases: [
      { head: [165, 70], shoulder: [148, 77], elbow: [148, 98], hand: [148, 120], hip: [98, 93], knee: [66, 106], foot: [36, 120] },
      { head: [171, 95], shoulder: [152, 104], elbow: [130, 101], hand: [148, 120], hip: [100, 108], knee: [68, 114], foot: [36, 120] },
      { head: [165, 68], shoulder: [148, 75], elbow: [148, 97], hand: [148, 120], hip: [98, 91], knee: [66, 105], foot: [36, 120] },
    ],
  },
  diamond_pushup: {
    apparatus: "ground",
    focusZone: "upper_push",
    cycleMs: 3800,
    arrow: [144, 62, 144, 94],
    guide: { kind: "angle", joint: "elbow", label: "Codos 45°" },
    phases: [
      { head: [166, 70], shoulder: [150, 77], elbow: [144, 99], hand: [142, 120], hip: [100, 93], knee: [68, 106], foot: [38, 120] },
      { head: [171, 95], shoulder: [152, 104], elbow: [125, 97], hand: [142, 120], hip: [100, 108], knee: [68, 114], foot: [38, 120] },
      { head: [166, 68], shoulder: [150, 75], elbow: [144, 98], hand: [142, 120], hip: [100, 91], knee: [68, 105], foot: [38, 120] },
    ],
  },
  archer_pushup: {
    apparatus: "ground",
    focusZone: "upper_push",
    cycleMs: 4200,
    arrow: [156, 70, 134, 94],
    guide: { kind: "angle", joint: "elbow", label: "Carga lateral" },
    phases: [
      {
        head: [156, 70], shoulder: [142, 77], elbow: [147, 98], hand: [156, 120],
        elbow2: [124, 98], hand2: [108, 120],
        hip: [94, 93], knee: [64, 106], foot: [36, 120],
      },
      {
        head: [166, 95], shoulder: [151, 102], elbow: [166, 98], hand: [156, 120],
        elbow2: [124, 111], hand2: [98, 120],
        hip: [98, 106], knee: [66, 113], foot: [36, 120],
      },
      {
        head: [156, 70], shoulder: [142, 77], elbow: [147, 98], hand: [156, 120],
        elbow2: [124, 98], hand2: [108, 120],
        hip: [94, 93], knee: [64, 106], foot: [36, 120],
      },
    ],
  },
  pseudo_planche: {
    apparatus: "ground",
    focusZone: "upper_push",
    cycleMs: 4000,
    arrow: [154, 66, 172, 92],
    guide: { kind: "vertical", anchor: "shoulder", label: "Lean" },
    phases: [
      { head: [177, 70], shoulder: [162, 77], elbow: [146, 98], hand: [134, 120], hip: [108, 91], knee: [74, 104], foot: [42, 120] },
      { head: [186, 95], shoulder: [169, 102], elbow: [134, 104], hand: [134, 120], hip: [110, 108], knee: [76, 114], foot: [42, 120] },
      { head: [177, 68], shoulder: [162, 75], elbow: [146, 97], hand: [134, 120], hip: [108, 89], knee: [74, 103], foot: [42, 120] },
    ],
  },
  bench_dip: {
    apparatus: "bench",
    focusZone: "upper_push",
    cycleMs: 3600,
    arrow: [108, 56, 108, 84],
    guide: { kind: "angle", joint: "elbow", label: "90°" },
    phases: [
      { head: [101, 44], shoulder: [94, 58], elbow: [84, 73], hand: [74, 88], hip: [104, 91], knee: [140, 104], foot: [174, 120] },
      { head: [101, 68], shoulder: [96, 82], elbow: [71, 77], hand: [74, 88], hip: [104, 110], knee: [140, 112], foot: [174, 120] },
      { head: [101, 42], shoulder: [94, 56], elbow: [84, 72], hand: [74, 88], hip: [104, 89], knee: [140, 103], foot: [174, 120] },
    ],
  },
  pike_pushup: {
    apparatus: "ground",
    focusZone: "upper_push",
    cycleMs: 3800,
    arrow: [144, 58, 164, 92],
    guide: { kind: "angle", joint: "hip", label: "V invertida" },
    phases: [
      { head: [140, 74], shoulder: [132, 64], elbow: [140, 90], hand: [146, 120], hip: [102, 40], knee: [76, 80], foot: [54, 120] },
      { head: [164, 106], shoulder: [142, 92], elbow: [128, 104], hand: [146, 120], hip: [106, 56], knee: [80, 88], foot: [54, 120] },
      { head: [140, 72], shoulder: [132, 62], elbow: [140, 90], hand: [146, 120], hip: [102, 38], knee: [76, 80], foot: [54, 120] },
    ],
  },
  parallel_dip: {
    apparatus: "parallel_bars",
    focusZone: "upper_push",
    cycleMs: 3800,
    arrow: [110, 40, 110, 68],
    guide: { kind: "angle", joint: "elbow", label: "90°+" },
    phases: [
      { head: [116, 24], shoulder: [112, 38], elbow: [110, 57], hand: [110, 76], hip: [108, 75], knee: [106, 102], foot: [98, 122] },
      { head: [127, 48], shoulder: [120, 62], elbow: [93, 59], hand: [110, 76], hip: [108, 94], knee: [106, 114], foot: [96, 126] },
      { head: [116, 22], shoulder: [112, 36], elbow: [110, 56], hand: [110, 76], hip: [108, 73], knee: [106, 100], foot: [98, 122] },
    ],
  },
  elevated_pike: {
    apparatus: "elevated_box",
    focusZone: "upper_push",
    cycleMs: 4000,
    arrow: [142, 58, 152, 92],
    guide: { kind: "vertical", anchor: "hip", label: "Cadera alta" },
    phases: [
      { head: [144, 72], shoulder: [138, 60], elbow: [142, 88], hand: [146, 120], hip: [122, 30], knee: [84, 56], foot: [58, 86] },
      { head: [155, 108], shoulder: [142, 92], elbow: [124, 102], hand: [146, 120], hip: [124, 48], knee: [86, 66], foot: [58, 86] },
      { head: [144, 70], shoulder: [138, 58], elbow: [142, 88], hand: [146, 120], hip: [122, 28], knee: [84, 55], foot: [58, 86] },
    ],
  },
  wall_hspu: {
    apparatus: "wall",
    focusZone: "upper_push",
    cycleMs: 4200,
    arrow: [134, 68, 134, 98],
    guide: { kind: "vertical", anchor: "shoulder", label: "Vertical" },
    phases: [
      { head: [146, 82], shoulder: [150, 76], elbow: [148, 98], hand: [146, 120], hip: [156, 48], knee: [164, 28], foot: [170, 14] },
      { head: [148, 108], shoulder: [152, 98], elbow: [129, 104], hand: [146, 120], hip: [158, 68], knee: [164, 46], foot: [170, 26] },
      { head: [146, 80], shoulder: [150, 74], elbow: [148, 97], hand: [146, 120], hip: [156, 46], knee: [164, 26], foot: [170, 12] },
    ],
  },
  dead_hang: {
    apparatus: "pullup_bar",
    focusZone: "upper_pull",
    cycleMs: 4200,
    arrow: [132, 60, 132, 42],
    guide: { kind: "vertical", anchor: "shoulder", label: "Escápulas" },
    phases: [
      { head: [110, 56], shoulder: [110, 64], elbow: [110, 41], hand: [110, 18], hip: [110, 94], knee: [110, 113], foot: [110, 131] },
      { head: [110, 45], shoulder: [110, 55], elbow: [110, 37], hand: [110, 18], hip: [110, 85], knee: [112, 107], foot: [114, 125] },
      { head: [110, 41], shoulder: [110, 52], elbow: [110, 35], hand: [110, 18], hip: [112, 83], knee: [116, 105], foot: [120, 123] },
    ],
  },
  floor_pull: {
    apparatus: "ground",
    focusZone: "upper_pull",
    cycleMs: 3800,
    arrow: [152, 106, 124, 96],
    guide: { kind: "angle", joint: "elbow", label: "Retracción" },
    phases: [
      { head: [158, 112], shoulder: [144, 116], elbow: [168, 116], hand: [188, 116], hip: [96, 116], knee: [66, 116], foot: [36, 118] },
      { head: [157, 94], shoulder: [142, 101], elbow: [119, 98], hand: [128, 109], hip: [96, 115], knee: [66, 114], foot: [36, 112] },
      { head: [158, 104], shoulder: [144, 108], elbow: [126, 104], hand: [138, 112], hip: [96, 116], knee: [66, 116], foot: [36, 117] },
    ],
  },
  inverted_row: {
    apparatus: "low_bar",
    focusZone: "upper_pull",
    cycleMs: 3800,
    arrow: [92, 92, 92, 64],
    guide: { kind: "alignment", label: "Plancha invertida" },
    phases: [
      { head: [70, 96], shoulder: [84, 98], elbow: [86, 78], hand: [88, 56], hip: [126, 108], knee: [154, 114], foot: [182, 120] },
      { head: [72, 64], shoulder: [86, 66], elbow: [72, 82], hand: [88, 56], hip: [128, 91], knee: [156, 106], foot: [182, 120] },
      { head: [70, 94], shoulder: [84, 96], elbow: [86, 77], hand: [88, 56], hip: [126, 107], knee: [154, 114], foot: [182, 120] },
    ],
  },
  pullup: {
    apparatus: "pullup_bar",
    focusZone: "upper_pull",
    cycleMs: 4000,
    arrow: [134, 68, 134, 32],
    guide: { kind: "angle", joint: "elbow", label: "Pecho alto" },
    phases: [
      { head: [110, 50], shoulder: [110, 60], elbow: [110, 40], hand: [110, 18], hip: [110, 92], knee: [110, 112], foot: [110, 130] },
      { head: [110, 13], shoulder: [110, 27], elbow: [90, 44], hand: [110, 18], hip: [110, 62], knee: [110, 86], foot: [110, 108] },
      { head: [110, 48], shoulder: [110, 58], elbow: [110, 38], hand: [110, 18], hip: [110, 90], knee: [110, 112], foot: [110, 130] },
    ],
  },
  archer_pullup: {
    apparatus: "pullup_bar",
    focusZone: "upper_pull",
    cycleMs: 4200,
    arrow: [114, 52, 140, 26],
    guide: { kind: "angle", joint: "elbow", label: "Unilateral" },
    phases: [
      {
        head: [110, 50], shoulder: [110, 60], elbow: [132, 40], hand: [146, 18],
        elbow2: [88, 40], hand2: [74, 18],
        hip: [110, 92], knee: [110, 112], foot: [110, 130],
      },
      {
        head: [138, 15], shoulder: [134, 29], elbow: [150, 42], hand: [146, 18],
        elbow2: [104, 24], hand2: [74, 18],
        hip: [129, 64], knee: [126, 88], foot: [122, 110],
      },
      {
        head: [110, 50], shoulder: [110, 60], elbow: [132, 40], hand: [146, 18],
        elbow2: [88, 40], hand2: [74, 18],
        hip: [110, 92], knee: [110, 112], foot: [110, 130],
      },
    ],
  },
  squat: {
    apparatus: "ground",
    focusZone: "legs",
    cycleMs: 3800,
    arrow: [84, 52, 84, 88],
    guide: { kind: "angle", joint: "knee", label: "Profunda" },
    phases: [
      { head: [110, 25], shoulder: [108, 39], elbow: [118, 55], hand: [128, 65], hip: [106, 71], knee: [108, 96], foot: [108, 120] },
      { head: [119, 56], shoulder: [112, 68], elbow: [136, 70], hand: [158, 68], hip: [85, 99], knee: [125, 94], foot: [108, 120] },
      { head: [110, 24], shoulder: [108, 38], elbow: [118, 54], hand: [128, 64], hip: [106, 70], knee: [108, 96], foot: [108, 120] },
    ],
  },
  split_squat: {
    apparatus: "bench",
    focusZone: "legs",
    cycleMs: 3800,
    arrow: [126, 44, 126, 80],
    guide: { kind: "angle", joint: "knee", label: "90°" },
    phases: [
      {
        head: [122, 25], shoulder: [120, 39], elbow: [126, 55], hand: [122, 69],
        hip: [114, 71], knee: [132, 95], foot: [134, 120],
        knee2: [94, 92], foot2: [72, 88],
      },
      {
        head: [126, 48], shoulder: [122, 62], elbow: [132, 74], hand: [126, 86],
        hip: [112, 94], knee: [142, 96], foot: [134, 120],
        knee2: [96, 116], foot2: [72, 88],
      },
      {
        head: [122, 25], shoulder: [120, 39], elbow: [126, 55], hand: [122, 69],
        hip: [114, 71], knee: [132, 95], foot: [134, 120],
        knee2: [94, 92], foot2: [72, 88],
      },
    ],
  },
  cossack_squat: {
    apparatus: "ground",
    focusZone: "legs",
    cycleMs: 4200,
    arrow: [110, 62, 146, 88],
    guide: { kind: "angle", joint: "knee", label: "Talón fijo" },
    phases: [
      {
        head: [110, 27], shoulder: [110, 41], elbow: [116, 55], hand: [126, 61],
        hip: [110, 73], knee: [134, 96], foot: [152, 120],
        knee2: [86, 96], foot2: [68, 120],
      },
      {
        head: [144, 58], shoulder: [140, 72], elbow: [154, 78], hand: [166, 76],
        hip: [136, 102], knee: [162, 98], foot: [152, 120],
        knee2: [102, 110], foot2: [68, 118],
      },
      {
        head: [110, 27], shoulder: [110, 41], elbow: [116, 55], hand: [126, 61],
        hip: [110, 73], knee: [134, 96], foot: [152, 120],
        knee2: [86, 96], foot2: [68, 120],
      },
    ],
  },
  pistol_assisted: {
    apparatus: "ground",
    focusZone: "legs",
    cycleMs: 4000,
    arrow: [90, 48, 90, 86],
    guide: { kind: "vertical", anchor: "knee", label: "Control 1 pie" },
    phases: [
      {
        head: [106, 25], shoulder: [106, 39], elbow: [128, 45], hand: [150, 45],
        hip: [104, 71], knee: [106, 96], foot: [106, 120],
        knee2: [124, 88], foot2: [144, 100],
      },
      {
        head: [112, 58], shoulder: [108, 70], elbow: [132, 68], hand: [156, 68],
        hip: [88, 104], knee: [120, 96], foot: [106, 120],
        knee2: [126, 104], foot2: [156, 104],
      },
      {
        head: [106, 25], shoulder: [106, 39], elbow: [128, 45], hand: [150, 45],
        hip: [104, 71], knee: [106, 96], foot: [106, 120],
        knee2: [124, 88], foot2: [144, 100],
      },
    ],
  },
  pistol_squat: {
    apparatus: "ground",
    focusZone: "legs",
    cycleMs: 4200,
    arrow: [88, 48, 88, 88],
    guide: { kind: "angle", joint: "knee", label: "Completa" },
    phases: [
      {
        head: [104, 24], shoulder: [104, 38], elbow: [130, 42], hand: [156, 42],
        hip: [102, 70], knee: [104, 95], foot: [104, 120],
        knee2: [130, 74], foot2: [158, 76],
      },
      {
        head: [110, 62], shoulder: [106, 74], elbow: [134, 74], hand: [162, 74],
        hip: [86, 108], knee: [118, 96], foot: [104, 120],
        knee2: [126, 106], foot2: [162, 106],
      },
      {
        head: [104, 24], shoulder: [104, 38], elbow: [130, 42], hand: [156, 42],
        hip: [102, 70], knee: [104, 95], foot: [104, 120],
        knee2: [130, 74], foot2: [158, 76],
      },
    ],
  },
  plank: {
    apparatus: "ground",
    focusZone: "core",
    cycleMs: 4000,
    arrow: [104, 76, 104, 88],
    guide: { kind: "alignment", label: "Retroversión" },
    phases: [
      { head: [166, 94], shoulder: [150, 98], elbow: [150, 118], hand: [168, 118], hip: [104, 100], knee: [68, 108], foot: [36, 118] },
      { head: [166, 89], shoulder: [150, 91], elbow: [150, 118], hand: [168, 118], hip: [104, 89], knee: [68, 103], foot: [36, 118] },
      { head: [166, 91], shoulder: [150, 93], elbow: [150, 118], hand: [168, 118], hip: [104, 92], knee: [68, 105], foot: [36, 118] },
    ],
  },
  dead_bug: {
    apparatus: "ground",
    focusZone: "core",
    cycleMs: 4000,
    arrow: [148, 86, 176, 102],
    guide: { kind: "angle", joint: "hip", label: "Lumbar fija" },
    phases: [
      {
        head: [66, 112], shoulder: [82, 114], elbow: [84, 92], hand: [86, 72],
        hip: [122, 115], knee: [124, 90], foot: [146, 90],
        knee2: [126, 92], foot2: [148, 92],
      },
      {
        head: [66, 112], shoulder: [82, 114], elbow: [58, 106], hand: [38, 104],
        hip: [122, 115], knee: [154, 108], foot: [184, 108],
        knee2: [122, 88], foot2: [144, 88],
      },
      {
        head: [66, 112], shoulder: [82, 114], elbow: [84, 92], hand: [86, 72],
        hip: [122, 115], knee: [124, 90], foot: [146, 90],
        knee2: [126, 92], foot2: [148, 92],
      },
    ],
  },
  hollow_hold: {
    apparatus: "ground",
    focusZone: "core",
    cycleMs: 4200,
    arrow: [110, 94, 110, 112],
    guide: { kind: "angle", joint: "hip", label: "Hollow" },
    phases: [
      { head: [76, 106], shoulder: [88, 113], elbow: [74, 104], hand: [60, 94], hip: [124, 116], knee: [146, 100], foot: [170, 86] },
      { head: [72, 98], shoulder: [88, 108], elbow: [62, 95], hand: [40, 85], hip: [124, 116], knee: [154, 104], foot: [186, 92] },
      { head: [74, 101], shoulder: [88, 109], elbow: [64, 98], hand: [44, 90], hip: [124, 116], knee: [152, 101], foot: [182, 88] },
    ],
  },
  knee_raise: {
    apparatus: "pullup_bar",
    focusZone: "core",
    cycleMs: 3800,
    arrow: [132, 108, 138, 72],
    guide: { kind: "angle", joint: "hip", label: "Pelvis arriba" },
    phases: [
      { head: [104, 48], shoulder: [104, 58], elbow: [104, 38], hand: [104, 18], hip: [104, 90], knee: [106, 112], foot: [106, 130] },
      { head: [102, 48], shoulder: [102, 58], elbow: [104, 38], hand: [104, 18], hip: [110, 86], knee: [137, 72], foot: [132, 98] },
      { head: [104, 48], shoulder: [104, 58], elbow: [104, 38], hand: [104, 18], hip: [104, 90], knee: [106, 112], foot: [106, 130] },
    ],
  },
  l_sit: {
    apparatus: "ground",
    focusZone: "core",
    cycleMs: 4200,
    arrow: [102, 78, 102, 96],
    guide: { kind: "angle", joint: "hip", label: "90°" },
    phases: [
      { head: [98, 56], shoulder: [98, 70], elbow: [102, 95], hand: [104, 120], hip: [102, 114], knee: [136, 115], foot: [168, 116] },
      { head: [98, 49], shoulder: [98, 63], elbow: [102, 91], hand: [104, 120], hip: [102, 96], knee: [136, 96], foot: [170, 94] },
      { head: [98, 51], shoulder: [98, 65], elbow: [102, 92], hand: [104, 120], hip: [102, 99], knee: [136, 98], foot: [169, 96] },
    ],
  },
  cat_cow: {
    apparatus: "ground",
    focusZone: "mobility",
    cycleMs: 4400,
    arrow: [112, 60, 112, 86],
    guide: { kind: "angle", joint: "shoulder", label: "Torácica" },
    phases: [
      { head: [152, 86], shoulder: [136, 68], elbow: [138, 95], hand: [140, 120], hip: [86, 72], knee: [84, 118], foot: [54, 120] },
      { head: [158, 72], shoulder: [138, 82], elbow: [139, 100], hand: [140, 120], hip: [86, 82], knee: [84, 118], foot: [54, 120] },
      { head: [163, 60], shoulder: [138, 86], elbow: [139, 102], hand: [140, 120], hip: [84, 76], knee: [84, 118], foot: [54, 120] },
    ],
  },
  cobra: {
    apparatus: "ground",
    focusZone: "mobility",
    cycleMs: 4400,
    arrow: [154, 84, 154, 54],
    guide: { kind: "angle", joint: "hip", label: "Extensión" },
    phases: [
      { head: [162, 102], shoulder: [148, 108], elbow: [148, 118], hand: [164, 118], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
      { head: [156, 60], shoulder: [144, 74], elbow: [144, 97], hand: [146, 120], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
      { head: [158, 70], shoulder: [145, 82], elbow: [145, 101], hand: [148, 120], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
    ],
  },
  hip_flexor: {
    apparatus: "ground",
    focusZone: "mobility",
    cycleMs: 4400,
    arrow: [110, 74, 134, 74],
    guide: { kind: "angle", joint: "hip", label: "Psoas" },
    phases: [
      {
        head: [104, 36], shoulder: [104, 50], elbow: [108, 66], hand: [112, 78],
        hip: [104, 82], knee: [136, 86], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
      {
        head: [121, 35], shoulder: [119, 49], elbow: [119, 29], hand: [121, 11],
        hip: [119, 86], knee: [148, 88], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
      {
        head: [115, 36], shoulder: [114, 50], elbow: [116, 36], hand: [120, 20],
        hip: [114, 85], knee: [144, 87], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
    ],
  },
  wrist_mobility: {
    apparatus: "ground",
    focusZone: "mobility",
    cycleMs: 4000,
    arrow: [128, 74, 158, 74],
    guide: { kind: "angle", joint: "elbow", label: "Balanceo" },
    phases: [
      { head: [144, 68], shoulder: [132, 78], elbow: [134, 98], hand: [136, 120], hip: [84, 80], knee: [84, 118], foot: [54, 120] },
      { head: [165, 68], shoulder: [153, 78], elbow: [144, 98], hand: [136, 120], hip: [102, 82], knee: [84, 118], foot: [54, 120] },
      { head: [133, 70], shoulder: [121, 80], elbow: [128, 98], hand: [136, 120], hip: [76, 82], knee: [84, 118], foot: [54, 120] },
    ],
  },
};

function renderApparatus(kind: ApparatusKind) {
  switch (kind) {
    case "incline_box":
      return (
        <>
          <line x1="16" y1="122" x2="204" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
          <rect
            x="140"
            y="88"
            width="46"
            height="34"
            rx="4"
            fill="var(--surface-soft)"
            stroke="var(--line-strong)"
            strokeWidth="1.5"
          />
        </>
      );
    case "bench":
      return (
        <>
          <line x1="16" y1="122" x2="204" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
          <rect
            x="38"
            y="88"
            width="46"
            height="8"
            rx="3"
            fill="var(--surface-soft)"
            stroke="var(--line-strong)"
            strokeWidth="1.5"
          />
          <line x1="46" y1="96" x2="46" y2="122" stroke="var(--line-strong)" strokeWidth="2" />
          <line x1="76" y1="96" x2="76" y2="122" stroke="var(--line-strong)" strokeWidth="2" />
        </>
      );
    case "elevated_box":
      return (
        <>
          <line x1="16" y1="122" x2="204" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
          <rect
            x="32"
            y="86"
            width="42"
            height="36"
            rx="4"
            fill="var(--surface-soft)"
            stroke="var(--line-strong)"
            strokeWidth="1.5"
          />
        </>
      );
    case "pullup_bar":
      return (
        <>
          <line x1="48" y1="16" x2="172" y2="16" stroke="var(--line-strong)" strokeWidth="4.2" strokeLinecap="round" />
          <line x1="56" y1="16" x2="56" y2="132" stroke="var(--line)" strokeWidth="1.4" strokeDasharray="3 4" />
          <line x1="164" y1="16" x2="164" y2="132" stroke="var(--line)" strokeWidth="1.4" strokeDasharray="3 4" />
        </>
      );
    case "low_bar":
      return (
        <>
          <line x1="16" y1="122" x2="204" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
          <line x1="68" y1="54" x2="108" y2="54" stroke="var(--line-strong)" strokeWidth="4" strokeLinecap="round" />
          <line x1="74" y1="54" x2="74" y2="122" stroke="var(--line)" strokeWidth="2" />
          <line x1="102" y1="54" x2="102" y2="122" stroke="var(--line)" strokeWidth="2" />
        </>
      );
    case "parallel_bars":
      return (
        <>
          <line x1="68" y1="76" x2="152" y2="76" stroke="var(--line-strong)" strokeWidth="4" strokeLinecap="round" />
          <line x1="78" y1="76" x2="78" y2="130" stroke="var(--line)" strokeWidth="2" />
          <line x1="142" y1="76" x2="142" y2="130" stroke="var(--line)" strokeWidth="2" />
        </>
      );
    case "wall":
      return (
        <>
          <line x1="16" y1="122" x2="196" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
          <line x1="176" y1="8" x2="176" y2="122" stroke="var(--line-strong)" strokeWidth="3" strokeLinecap="round" />
        </>
      );
    case "ground":
    default:
      return (
        <line x1="16" y1="122" x2="204" y2="122" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" />
      );
  }
}

function AnatomicalFigureLayer({
  pose,
  def,
  highlightGuide,
}: {
  pose: SkeletonPose;
  def: FigureAnimationDef;
  highlightGuide: boolean;
}) {
  const focus = def.focusZone;
  const accentColor = focus === "mobility" ? "var(--spiritual)" : "var(--primary-bright)";
  const armFill =
    focus === "upper_push" || focus === "upper_pull" ? accentColor : "var(--text)";
  const legFill = focus === "legs" ? accentColor : "var(--text)";
  const torsoFill =
    focus === "core" || focus === "mobility" || focus === "upper_pull"
      ? accentColor
      : "var(--primary)";

  // Dynamic ground contact shadow scaled by vertical height of hips/torso
  const centerX = (pose.shoulder[0] + pose.hip[0] + pose.foot[0]) / 3;
  const avgHeightAboveFloor = Math.max(4, 122 - Math.min(pose.hip[1], pose.shoulder[1]));
  const shadowRx = Math.max(14, Math.min(46, 52 - avgHeightAboveFloor * 0.35));
  const shadowOpacity = def.apparatus === "pullup_bar" ? 0.14 : Math.max(0.14, 0.38 - avgHeightAboveFloor * 0.0025);

  const footTip = footTipFor(pose.knee, pose.foot, def.apparatus);
  const foot2Tip = pose.knee2 && pose.foot2 ? footTipFor(pose.knee2, pose.foot2, def.apparatus) : null;

  // Head look direction dot (slight forward offset along shoulder -> head vector)
  const hdx = pose.head[0] - pose.shoulder[0];
  const hdy = pose.head[1] - pose.shoulder[1];
  const hLen = Math.max(1, Math.hypot(hdx, hdy));
  const visorX = pose.head[0] + (hdx / hLen) * 3.8;
  const visorY = pose.head[1] + (hdy / hLen) * 3.8;

  // Biomechanical guide geometry
  let guideEl: React.ReactNode = null;
  if (def.guide && highlightGuide) {
    if (def.guide.kind === "alignment") {
      const mx = (pose.shoulder[0] + pose.foot[0]) / 2;
      const my = (pose.shoulder[1] + pose.foot[1]) / 2 - 12;
      guideEl = (
        <g opacity="0.88">
          <line
            x1={pose.shoulder[0]}
            y1={pose.shoulder[1]}
            x2={pose.foot[0]}
            y2={pose.foot[1]}
            stroke="var(--info)"
            strokeWidth="1.4"
            strokeDasharray="3 3"
          />
          <text x={mx} y={Math.max(14, my)} textAnchor="middle" fontSize="7.5" fill="var(--info)" fontWeight="600">
            {def.guide.label}
          </text>
        </g>
      );
    } else if (def.guide.kind === "vertical") {
      const anchor = pose[def.guide.anchor];
      guideEl = (
        <g opacity="0.85">
          <line
            x1={anchor[0]}
            y1={Math.max(10, anchor[1] - 22)}
            x2={anchor[0]}
            y2={Math.min(122, anchor[1] + 28)}
            stroke="var(--info)"
            strokeWidth="1.2"
            strokeDasharray="2 3"
          />
          <text
            x={Math.min(192, anchor[0] + 6)}
            y={Math.max(18, anchor[1] - 12)}
            fontSize="7.5"
            fill="var(--info)"
            fontWeight="600"
          >
            {def.guide.label}
          </text>
        </g>
      );
    } else if (def.guide.kind === "angle") {
      const jointPts: Record<"elbow" | "knee" | "hip" | "shoulder", [Pt, Pt, Pt]> = {
        elbow: [pose.elbow, pose.shoulder, pose.hand],
        knee: [pose.knee, pose.hip, pose.foot],
        hip: [pose.hip, pose.shoulder, pose.knee],
        shoulder: [pose.shoulder, pose.hip, pose.elbow],
      };
      const [v, p1, p2] = jointPts[def.guide.joint];
      const arc = jointAngleArcPath(v, p1, p2, 13);
      if (arc) {
        guideEl = (
          <g opacity="0.9">
            <path d={arc.d} fill="none" stroke="var(--info)" strokeWidth="1.6" strokeLinecap="round" />
            <text
              x={Math.max(20, Math.min(198, arc.labelPt[0]))}
              y={Math.max(14, Math.min(118, arc.labelPt[1]))}
              textAnchor="middle"
              fontSize="7.5"
              fill="var(--info)"
              fontWeight="600"
            >
              {def.guide.label}
            </text>
          </g>
        );
      }
    }
  }

  return (
    <g>
      {/* Dynamic ground shadow */}
      <ellipse
        cx={centerX}
        cy="122"
        rx={shadowRx}
        ry="3.4"
        fill="var(--text)"
        opacity={shadowOpacity}
      />

      {/* Direction arrow */}
      {def.arrow && (
        <g opacity={highlightGuide ? 0.92 : 0.35}>
          <line
            x1={def.arrow[0]}
            y1={def.arrow[1]}
            x2={def.arrow[2]}
            y2={def.arrow[3]}
            stroke="var(--info)"
            strokeWidth="1.6"
            strokeDasharray="3 2"
            strokeLinecap="round"
          />
          <circle cx={def.arrow[2]} cy={def.arrow[3]} r="2.6" fill="var(--info)" />
        </g>
      )}

      {/* ─── FAR / BACKGROUND LIMBS (clear depth separation) ─── */}
      {pose.elbow2 && pose.hand2 && (
        <g opacity="0.72">
          <path
            d={taperedCapsulePath(pose.shoulder, pose.elbow2, 3.6, 2.8)}
            fill="var(--surface-soft-solid)"
            stroke="var(--text-subtle)"
            strokeWidth="1.1"
          />
          <path
            d={taperedCapsulePath(pose.elbow2, pose.hand2, 2.7, 2.0)}
            fill="var(--surface-soft-solid)"
            stroke="var(--text-subtle)"
            strokeWidth="1.1"
          />
          <circle cx={pose.hand2[0]} cy={pose.hand2[1]} r="2.3" fill="var(--text-subtle)" />
        </g>
      )}
      {pose.knee2 && pose.foot2 && (
        <g opacity="0.72">
          <path
            d={taperedCapsulePath(pose.hip, pose.knee2, 4.6, 3.3)}
            fill="var(--surface-soft-solid)"
            stroke="var(--text-subtle)"
            strokeWidth="1.1"
          />
          <path
            d={taperedCapsulePath(pose.knee2, pose.foot2, 3.2, 2.2)}
            fill="var(--surface-soft-solid)"
            stroke="var(--text-subtle)"
            strokeWidth="1.1"
          />
          {foot2Tip && (
            <path
              d={taperedCapsulePath(pose.foot2, foot2Tip, 2.2, 1.5)}
              fill="var(--surface-soft-solid)"
              stroke="var(--text-subtle)"
              strokeWidth="1"
            />
          )}
        </g>
      )}

      {/* ─── PRIMARY LEG (thigh taper + calf taper + foot) ─── */}
      <path
        d={taperedCapsulePath(pose.hip, pose.knee, 5.2, 3.7)}
        fill={legFill}
        stroke="var(--surface-1)"
        strokeWidth="0.9"
      />
      <path
        d={taperedCapsulePath(pose.knee, pose.foot, 3.6, 2.3)}
        fill={legFill}
        stroke="var(--surface-1)"
        strokeWidth="0.9"
      />
      <path
        d={taperedCapsulePath(pose.foot, footTip, 2.4, 1.6)}
        fill={legFill}
      />

      {/* ─── ANATOMICAL TORSO (wider shoulders tapered to hips) ─── */}
      <path
        d={taperedCapsulePath(pose.shoulder, pose.hip, 6.8, 5.2)}
        fill={torsoFill}
        stroke="var(--surface-1)"
        strokeWidth="1.1"
      />

      {/* Neck bridge */}
      <path
        d={taperedCapsulePath(pose.shoulder, pose.head, 2.8, 2.4)}
        fill="var(--text-muted)"
      />

      {/* ─── PRIMARY ARM (upper arm + forearm + grip/hand) ─── */}
      <path
        d={taperedCapsulePath(pose.shoulder, pose.elbow, 4.0, 3.1)}
        fill={armFill}
        stroke="var(--surface-1)"
        strokeWidth="0.9"
      />
      <path
        d={taperedCapsulePath(pose.elbow, pose.hand, 3.0, 2.2)}
        fill={armFill}
        stroke="var(--surface-1)"
        strokeWidth="0.9"
      />
      <circle cx={pose.hand[0]} cy={pose.hand[1]} r="2.7" fill={armFill} />

      {/* ─── ARTICULATION MARKERS (clean subtle biomechanical dots) ─── */}
      <circle cx={pose.shoulder[0]} cy={pose.shoulder[1]} r="3.4" fill="var(--surface-raised-solid)" stroke={accentColor} strokeWidth="1.6" />
      <circle cx={pose.elbow[0]} cy={pose.elbow[1]} r="2.4" fill="var(--surface-raised-solid)" stroke={armFill} strokeWidth="1.3" />
      <circle cx={pose.hip[0]} cy={pose.hip[1]} r="3.4" fill="var(--surface-raised-solid)" stroke={accentColor} strokeWidth="1.6" />
      <circle cx={pose.knee[0]} cy={pose.knee[1]} r="2.5" fill="var(--surface-raised-solid)" stroke={legFill} strokeWidth="1.3" />

      {/* ─── HEAD WITH GAZE INDICATOR ─── */}
      <circle
        cx={pose.head[0]}
        cy={pose.head[1]}
        r="7.8"
        fill="var(--surface-soft-solid)"
        stroke={accentColor}
        strokeWidth="2.1"
      />
      <circle cx={visorX} cy={visorY} r="1.5" fill={accentColor} />

      {/* Biomechanical angle / alignment guide */}
      {guideEl}
    </g>
  );
}

function subscribeReducedMotion(callback: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function KineticExerciseFigure({
  figureKey,
  phaseLabels,
  tempo,
  title,
  compact = false,
  autoPlay = true,
}: {
  figureKey: ExerciseFigureKey;
  phaseLabels: [string, string, string];
  tempo: string;
  title: string;
  compact?: boolean;
  autoPlay?: boolean;
}) {
  const def = FIGURE_DEFS[figureKey] ?? FIGURE_DEFS.pushup;
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
  const [userPlaying, setUserPlaying] = useState<boolean | null>(null);
  const [userCompareMode, setUserCompareMode] = useState<boolean | null>(null);
  const [manualPhase, setManualPhase] = useState<0 | 1 | 2 | null>(null);
  const [progress, setProgress] = useState(0);

  const compareMode = userCompareMode ?? prefersReducedMotion;
  const playing = !compareMode && (userPlaying ?? (autoPlay && !prefersReducedMotion));
  const effectiveManualPhase =
    manualPhase !== null ? manualPhase : !playing ? 1 : null;

  useEffect(() => {
    if (!playing || effectiveManualPhase !== null) return;
    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = (now - start) % def.cycleMs;
      setProgress(elapsed / def.cycleMs);
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, effectiveManualPhase, def.cycleMs]);

  let pose: SkeletonPose;
  let activePhaseIdx: 0 | 1 | 2;

  if (effectiveManualPhase !== null) {
    pose = def.phases[effectiveManualPhase];
    activePhaseIdx = effectiveManualPhase;
  } else {
    if (progress < 0.42) {
      const t = smoothstep(progress / 0.42);
      pose = lerpPose(def.phases[0], def.phases[1], t);
      activePhaseIdx = progress < 0.2 ? 0 : 1;
    } else if (progress < 0.58) {
      pose = def.phases[1];
      activePhaseIdx = 1;
    } else if (progress < 0.86) {
      const t = smoothstep((progress - 0.58) / 0.28);
      pose = lerpPose(def.phases[1], def.phases[2], t);
      activePhaseIdx = 2;
    } else {
      const t = smoothstep((progress - 0.86) / 0.14);
      pose = lerpPose(def.phases[2], def.phases[0], t);
      activePhaseIdx = 0;
    }
  }

  const togglePlay = () => {
    setUserCompareMode(false);
    if (effectiveManualPhase !== null) {
      setManualPhase(null);
      setUserPlaying(true);
    } else {
      setUserPlaying(!playing);
    }
  };

  return (
    <div className="rounded-xl border border-line bg-sunken overflow-hidden">
      <div className="relative">
        {compareMode ? (
          /* Dual Side-by-Side Comparison View (Inicio vs Punto Clave) */
          <div className="grid grid-cols-2 divide-x divide-line pt-7 pb-1">
            {([0, 1] as const).map((idx) => (
              <div key={idx} className="px-1">
                <svg
                  viewBox="0 0 220 138"
                  role="img"
                  aria-label={`${title} — ${idx === 0 ? "Inicio" : "Punto clave"}: ${phaseLabels[idx]}`}
                  className={`w-full select-none ${compact ? "h-24" : "h-32 sm:h-36"}`}
                >
                  {renderApparatus(def.apparatus)}
                  <AnatomicalFigureLayer
                    pose={def.phases[idx]}
                    def={def}
                    highlightGuide={idx === 1}
                  />
                </svg>
                <p className="text-[10px] text-center text-muted truncate px-1 pb-1">
                  {idx === 0 ? "1. Inicio" : "2. Tensión"}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <svg
            viewBox="0 0 220 138"
            role="img"
            aria-label={`Demostración visual de ${title}: ${phaseLabels[activePhaseIdx]}`}
            className={`w-full select-none ${compact ? "h-32" : "h-40 sm:h-44"}`}
          >
            {/* Technical reference grid */}
            <line x1="16" y1="40" x2="204" y2="40" stroke="var(--chart-grid)" strokeWidth="0.7" strokeDasharray="2 5" />
            <line x1="16" y1="80" x2="204" y2="80" stroke="var(--chart-grid)" strokeWidth="0.7" strokeDasharray="2 5" />

            {renderApparatus(def.apparatus)}
            <AnatomicalFigureLayer
              pose={pose}
              def={def}
              highlightGuide={activePhaseIdx === 1}
            />
          </svg>
        )}

        {/* Top-left Tempo badge */}
        <span className="absolute top-2 left-2 rounded-full border border-line bg-surface-raised/90 px-2 py-0.5 text-[10px] font-mono font-semibold text-muted">
          Tempo {tempo}
        </span>

        {/* Top-right Compare + Play/Pause controls */}
        <div className="absolute top-2 right-2 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setUserCompareMode(!compareMode)}
            title={compareMode ? "Volver a animación" : "Comparar Inicio vs Tensión"}
            aria-label={compareMode ? "Volver a vista animada" : "Comparar fases lado a lado"}
            aria-pressed={compareMode}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition ${
              compareMode
                ? "border-primary bg-primary text-on-primary"
                : "border-line bg-surface-raised/90 text-muted hover:text-ink hover:border-primary-bright"
            }`}
          >
            <Columns2 size={13} />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing && effectiveManualPhase === null ? "Pausar demostración" : "Reproducir demostración"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-raised/90 text-ink hover:border-primary-bright transition"
          >
            {playing && effectiveManualPhase === null ? <Pause size={13} /> : <Play size={13} />}
          </button>
        </div>
      </div>

      {/* Interactive 3-phase biomechanical scrubber */}
      <div className="border-t border-line bg-surface-soft/35 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-ink truncate">
            {compareMode
              ? `Comparativa: ${phaseLabels[0]} → ${phaseLabels[1]}`
              : `Fase ${activePhaseIdx + 1}: ${phaseLabels[activePhaseIdx]}`}
          </p>
          <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Fases del movimiento">
            {([0, 1, 2] as const).map((idx) => {
              const active = !compareMode && activePhaseIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setUserCompareMode(false);
                    setUserPlaying(false);
                    setManualPhase(idx);
                  }}
                  aria-label={`Ver fase ${idx + 1}: ${phaseLabels[idx]}`}
                  aria-pressed={!compareMode && manualPhase === idx}
                  className={`h-6 min-w-6 rounded-md px-1.5 text-[10px] font-semibold transition ${
                    active
                      ? "bg-primary text-on-primary"
                      : "bg-surface-raised text-muted hover:text-ink border border-line"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
