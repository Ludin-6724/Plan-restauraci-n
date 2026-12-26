"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Pause, Play } from "lucide-react";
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

interface FigureAnimationDef {
  apparatus: ApparatusKind;
  phases: [SkeletonPose, SkeletonPose, SkeletonPose];
  /** Duration of a full 0 -> 1 -> 2 -> 0 cycle in ms */
  cycleMs: number;
  /** Direction arrow shown on phase 1 (effort phase) */
  arrow?: [number, number, number, number];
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

// Smooth ease in-out cosine
function smoothstep(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

const FIGURE_DEFS: Record<ExerciseFigureKey, FigureAnimationDef> = {
  incline_pushup: {
    apparatus: "incline_box",
    cycleMs: 3800,
    arrow: [152, 46, 152, 68],
    phases: [
      { head: [152, 48], shoulder: [140, 58], elbow: [145, 74], hand: [150, 88], hip: [96, 86], knee: [66, 104], foot: [42, 120] },
      { head: [164, 62], shoulder: [150, 74], elbow: [130, 82], hand: [150, 88], hip: [104, 96], knee: [70, 110], foot: [42, 120] },
      { head: [152, 46], shoulder: [140, 56], elbow: [145, 73], hand: [150, 88], hip: [96, 84], knee: [66, 103], foot: [42, 120] },
    ],
  },
  pushup: {
    apparatus: "ground",
    cycleMs: 3800,
    arrow: [148, 66, 148, 96],
    phases: [
      { head: [164, 72], shoulder: [148, 78], elbow: [148, 98], hand: [148, 120], hip: [98, 94], knee: [66, 106], foot: [36, 120] },
      { head: [170, 96], shoulder: [152, 104], elbow: [132, 102], hand: [148, 120], hip: [100, 108], knee: [68, 114], foot: [36, 120] },
      { head: [164, 70], shoulder: [148, 76], elbow: [148, 97], hand: [148, 120], hip: [98, 92], knee: [66, 105], foot: [36, 120] },
    ],
  },
  diamond_pushup: {
    apparatus: "ground",
    cycleMs: 3800,
    arrow: [144, 66, 144, 96],
    phases: [
      { head: [166, 72], shoulder: [150, 78], elbow: [144, 99], hand: [142, 120], hip: [100, 94], knee: [68, 106], foot: [38, 120] },
      { head: [170, 96], shoulder: [152, 104], elbow: [126, 98], hand: [142, 120], hip: [100, 108], knee: [68, 114], foot: [38, 120] },
      { head: [166, 70], shoulder: [150, 76], elbow: [144, 98], hand: [142, 120], hip: [100, 92], knee: [68, 105], foot: [38, 120] },
    ],
  },
  archer_pushup: {
    apparatus: "ground",
    cycleMs: 4200,
    arrow: [156, 74, 134, 96],
    phases: [
      {
        head: [156, 72], shoulder: [142, 78], elbow: [146, 98], hand: [154, 120],
        elbow2: [124, 98], hand2: [110, 120],
        hip: [94, 94], knee: [64, 107], foot: [36, 120],
      },
      {
        head: [164, 96], shoulder: [150, 102], elbow: [164, 100], hand: [154, 120],
        elbow2: [126, 110], hand2: [102, 120],
        hip: [98, 106], knee: [66, 113], foot: [36, 120],
      },
      {
        head: [156, 72], shoulder: [142, 78], elbow: [146, 98], hand: [154, 120],
        elbow2: [124, 98], hand2: [110, 120],
        hip: [94, 94], knee: [64, 107], foot: [36, 120],
      },
    ],
  },
  pseudo_planche: {
    apparatus: "ground",
    cycleMs: 4000,
    arrow: [154, 68, 170, 94],
    phases: [
      { head: [176, 72], shoulder: [162, 78], elbow: [146, 98], hand: [134, 120], hip: [108, 92], knee: [74, 105], foot: [42, 120] },
      { head: [184, 96], shoulder: [168, 102], elbow: [134, 104], hand: [134, 120], hip: [110, 108], knee: [76, 114], foot: [42, 120] },
      { head: [176, 70], shoulder: [162, 76], elbow: [146, 98], hand: [134, 120], hip: [108, 90], knee: [74, 104], foot: [42, 120] },
    ],
  },
  bench_dip: {
    apparatus: "bench",
    cycleMs: 3600,
    arrow: [108, 60, 108, 86],
    phases: [
      { head: [100, 46], shoulder: [94, 60], elbow: [84, 74], hand: [74, 88], hip: [104, 92], knee: [140, 104], foot: [174, 120] },
      { head: [100, 68], shoulder: [96, 82], elbow: [72, 78], hand: [74, 88], hip: [104, 110], knee: [140, 112], foot: [174, 120] },
      { head: [100, 44], shoulder: [94, 58], elbow: [84, 73], hand: [74, 88], hip: [104, 90], knee: [140, 104], foot: [174, 120] },
    ],
  },
  pike_pushup: {
    apparatus: "ground",
    cycleMs: 3800,
    arrow: [144, 62, 162, 92],
    phases: [
      { head: [140, 74], shoulder: [132, 64], elbow: [140, 90], hand: [146, 120], hip: [102, 42], knee: [76, 82], foot: [54, 120] },
      { head: [162, 106], shoulder: [142, 92], elbow: [128, 104], hand: [146, 120], hip: [106, 56], knee: [80, 88], foot: [54, 120] },
      { head: [140, 72], shoulder: [132, 62], elbow: [140, 90], hand: [146, 120], hip: [102, 40], knee: [76, 82], foot: [54, 120] },
    ],
  },
  parallel_dip: {
    apparatus: "parallel_bars",
    cycleMs: 3800,
    arrow: [110, 42, 110, 68],
    phases: [
      { head: [116, 26], shoulder: [112, 40], elbow: [110, 58], hand: [110, 76], hip: [108, 76], knee: [106, 102], foot: [98, 122] },
      { head: [126, 48], shoulder: [120, 62], elbow: [94, 60], hand: [110, 76], hip: [108, 94], knee: [106, 114], foot: [96, 126] },
      { head: [116, 24], shoulder: [112, 38], elbow: [110, 57], hand: [110, 76], hip: [108, 74], knee: [106, 100], foot: [98, 122] },
    ],
  },
  elevated_pike: {
    apparatus: "elevated_box",
    cycleMs: 4000,
    arrow: [142, 60, 152, 92],
    phases: [
      { head: [144, 72], shoulder: [138, 60], elbow: [142, 88], hand: [146, 120], hip: [122, 30], knee: [84, 56], foot: [58, 86] },
      { head: [154, 108], shoulder: [142, 92], elbow: [124, 102], hand: [146, 120], hip: [124, 48], knee: [86, 66], foot: [58, 86] },
      { head: [144, 70], shoulder: [138, 58], elbow: [142, 88], hand: [146, 120], hip: [122, 28], knee: [84, 55], foot: [58, 86] },
    ],
  },
  wall_hspu: {
    apparatus: "wall",
    cycleMs: 4200,
    arrow: [136, 70, 136, 98],
    phases: [
      { head: [146, 82], shoulder: [150, 76], elbow: [148, 98], hand: [146, 120], hip: [156, 48], knee: [164, 28], foot: [170, 14] },
      { head: [148, 108], shoulder: [152, 98], elbow: [130, 104], hand: [146, 120], hip: [158, 68], knee: [164, 46], foot: [170, 26] },
      { head: [146, 80], shoulder: [150, 74], elbow: [148, 97], hand: [146, 120], hip: [156, 46], knee: [164, 26], foot: [170, 12] },
    ],
  },
  dead_hang: {
    apparatus: "pullup_bar",
    cycleMs: 4200,
    arrow: [110, 56, 110, 42],
    phases: [
      { head: [110, 54], shoulder: [110, 62], elbow: [110, 40], hand: [110, 18], hip: [110, 92], knee: [110, 112], foot: [110, 130] },
      { head: [110, 46], shoulder: [110, 56], elbow: [110, 38], hand: [110, 18], hip: [110, 86], knee: [110, 108], foot: [110, 126] },
      { head: [110, 46], shoulder: [110, 56], elbow: [110, 38], hand: [110, 18], hip: [110, 86], knee: [110, 108], foot: [110, 126] },
    ],
  },
  floor_pull: {
    apparatus: "ground",
    cycleMs: 3800,
    arrow: [150, 108, 126, 98],
    phases: [
      { head: [158, 112], shoulder: [144, 116], elbow: [168, 116], hand: [188, 116], hip: [96, 116], knee: [66, 116], foot: [36, 118] },
      { head: [156, 96], shoulder: [142, 102], elbow: [120, 100], hand: [130, 110], hip: [96, 115], knee: [66, 114], foot: [36, 112] },
      { head: [158, 110], shoulder: [144, 114], elbow: [166, 115], hand: [186, 116], hip: [96, 116], knee: [66, 116], foot: [36, 118] },
    ],
  },
  inverted_row: {
    apparatus: "low_bar",
    cycleMs: 3800,
    arrow: [92, 92, 92, 66],
    phases: [
      { head: [70, 96], shoulder: [84, 98], elbow: [86, 78], hand: [88, 56], hip: [126, 108], knee: [154, 114], foot: [182, 120] },
      { head: [72, 66], shoulder: [86, 68], elbow: [74, 82], hand: [88, 56], hip: [128, 92], knee: [156, 106], foot: [182, 120] },
      { head: [70, 96], shoulder: [84, 98], elbow: [86, 78], hand: [88, 56], hip: [126, 108], knee: [154, 114], foot: [182, 120] },
    ],
  },
  pullup: {
    apparatus: "pullup_bar",
    cycleMs: 4000,
    arrow: [132, 68, 132, 34],
    phases: [
      { head: [110, 50], shoulder: [110, 60], elbow: [110, 40], hand: [110, 18], hip: [110, 92], knee: [110, 112], foot: [110, 130] },
      { head: [110, 14], shoulder: [110, 28], elbow: [92, 44], hand: [110, 18], hip: [110, 64], knee: [110, 88], foot: [110, 110] },
      { head: [110, 48], shoulder: [110, 58], elbow: [110, 38], hand: [110, 18], hip: [110, 90], knee: [110, 112], foot: [110, 130] },
    ],
  },
  archer_pullup: {
    apparatus: "pullup_bar",
    cycleMs: 4200,
    arrow: [114, 52, 138, 28],
    phases: [
      {
        head: [110, 50], shoulder: [110, 60], elbow: [132, 40], hand: [146, 18],
        elbow2: [88, 40], hand2: [74, 18],
        hip: [110, 92], knee: [110, 112], foot: [110, 130],
      },
      {
        head: [136, 16], shoulder: [132, 30], elbow: [148, 42], hand: [146, 18],
        elbow2: [104, 24], hand2: [74, 18],
        hip: [128, 64], knee: [126, 88], foot: [122, 110],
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
    cycleMs: 3800,
    arrow: [88, 52, 88, 86],
    phases: [
      { head: [110, 26], shoulder: [108, 40], elbow: [118, 56], hand: [128, 66], hip: [106, 72], knee: [108, 96], foot: [108, 120] },
      { head: [118, 56], shoulder: [112, 68], elbow: [136, 70], hand: [158, 68], hip: [86, 98], knee: [124, 94], foot: [108, 120] },
      { head: [110, 24], shoulder: [108, 38], elbow: [118, 54], hand: [128, 64], hip: [106, 70], knee: [108, 96], foot: [108, 120] },
    ],
  },
  split_squat: {
    apparatus: "bench",
    cycleMs: 3800,
    arrow: [126, 46, 126, 80],
    phases: [
      {
        head: [122, 26], shoulder: [120, 40], elbow: [126, 56], hand: [122, 70],
        hip: [114, 72], knee: [132, 96], foot: [134, 120],
        knee2: [94, 92], foot2: [72, 88],
      },
      {
        head: [126, 48], shoulder: [122, 62], elbow: [132, 74], hand: [126, 86],
        hip: [112, 94], knee: [142, 96], foot: [134, 120],
        knee2: [96, 116], foot2: [72, 88],
      },
      {
        head: [122, 26], shoulder: [120, 40], elbow: [126, 56], hand: [122, 70],
        hip: [114, 72], knee: [132, 96], foot: [134, 120],
        knee2: [94, 92], foot2: [72, 88],
      },
    ],
  },
  cossack_squat: {
    apparatus: "ground",
    cycleMs: 4200,
    arrow: [110, 62, 146, 88],
    phases: [
      {
        head: [110, 28], shoulder: [110, 42], elbow: [116, 56], hand: [126, 62],
        hip: [110, 74], knee: [134, 96], foot: [152, 120],
        knee2: [86, 96], foot2: [68, 120],
      },
      {
        head: [144, 58], shoulder: [140, 72], elbow: [154, 78], hand: [166, 76],
        hip: [136, 102], knee: [162, 98], foot: [152, 120],
        knee2: [102, 110], foot2: [68, 118],
      },
      {
        head: [110, 28], shoulder: [110, 42], elbow: [116, 56], hand: [126, 62],
        hip: [110, 74], knee: [134, 96], foot: [152, 120],
        knee2: [86, 96], foot2: [68, 120],
      },
    ],
  },
  pistol_assisted: {
    apparatus: "ground",
    cycleMs: 4000,
    arrow: [94, 48, 94, 84],
    phases: [
      {
        head: [106, 26], shoulder: [106, 40], elbow: [128, 46], hand: [150, 46],
        hip: [104, 72], knee: [106, 96], foot: [106, 120],
        knee2: [124, 88], foot2: [144, 100],
      },
      {
        head: [112, 58], shoulder: [108, 70], elbow: [132, 68], hand: [156, 68],
        hip: [88, 104], knee: [120, 96], foot: [106, 120],
        knee2: [126, 104], foot2: [156, 104],
      },
      {
        head: [106, 26], shoulder: [106, 40], elbow: [128, 46], hand: [150, 46],
        hip: [104, 72], knee: [106, 96], foot: [106, 120],
        knee2: [124, 88], foot2: [144, 100],
      },
    ],
  },
  pistol_squat: {
    apparatus: "ground",
    cycleMs: 4200,
    arrow: [92, 48, 92, 86],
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
    cycleMs: 4000,
    arrow: [102, 80, 102, 92],
    phases: [
      { head: [166, 92], shoulder: [150, 96], elbow: [150, 118], hand: [168, 118], hip: [104, 96], knee: [68, 106], foot: [36, 118] },
      { head: [166, 90], shoulder: [150, 92], elbow: [150, 118], hand: [168, 118], hip: [104, 90], knee: [68, 104], foot: [36, 118] },
      { head: [166, 90], shoulder: [150, 92], elbow: [150, 118], hand: [168, 118], hip: [104, 90], knee: [68, 104], foot: [36, 118] },
    ],
  },
  dead_bug: {
    apparatus: "ground",
    cycleMs: 4000,
    arrow: [148, 86, 174, 102],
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
    cycleMs: 4200,
    arrow: [110, 96, 110, 112],
    phases: [
      { head: [76, 102], shoulder: [88, 110], elbow: [66, 102], hand: [44, 94], hip: [124, 116], knee: [152, 106], foot: [182, 94] },
      { head: [74, 98], shoulder: [88, 108], elbow: [64, 96], hand: [42, 86], hip: [124, 116], knee: [154, 102], foot: [184, 88] },
      { head: [74, 98], shoulder: [88, 108], elbow: [64, 96], hand: [42, 86], hip: [124, 116], knee: [154, 102], foot: [184, 88] },
    ],
  },
  knee_raise: {
    apparatus: "pullup_bar",
    cycleMs: 3800,
    arrow: [130, 108, 136, 74],
    phases: [
      { head: [104, 48], shoulder: [104, 58], elbow: [104, 38], hand: [104, 18], hip: [104, 90], knee: [106, 112], foot: [106, 130] },
      { head: [102, 48], shoulder: [102, 58], elbow: [104, 38], hand: [104, 18], hip: [110, 86], knee: [136, 74], foot: [132, 98] },
      { head: [104, 48], shoulder: [104, 58], elbow: [104, 38], hand: [104, 18], hip: [104, 90], knee: [106, 112], foot: [106, 130] },
    ],
  },
  l_sit: {
    apparatus: "ground",
    cycleMs: 4200,
    arrow: [102, 82, 102, 98],
    phases: [
      { head: [98, 54], shoulder: [98, 68], elbow: [102, 94], hand: [104, 120], hip: [102, 102], knee: [136, 102], foot: [168, 102] },
      { head: [98, 50], shoulder: [98, 64], elbow: [102, 92], hand: [104, 120], hip: [102, 96], knee: [136, 96], foot: [168, 94] },
      { head: [98, 50], shoulder: [98, 64], elbow: [102, 92], hand: [104, 120], hip: [102, 96], knee: [136, 96], foot: [168, 94] },
    ],
  },
  cat_cow: {
    apparatus: "ground",
    cycleMs: 4400,
    arrow: [110, 62, 110, 84],
    phases: [
      { head: [152, 84], shoulder: [136, 70], elbow: [138, 96], hand: [140, 120], hip: [86, 72], knee: [84, 118], foot: [54, 120] },
      { head: [158, 72], shoulder: [138, 82], elbow: [139, 100], hand: [140, 120], hip: [86, 82], knee: [84, 118], foot: [54, 120] },
      { head: [162, 62], shoulder: [138, 86], elbow: [139, 102], hand: [140, 120], hip: [84, 78], knee: [84, 118], foot: [54, 120] },
    ],
  },
  cobra: {
    apparatus: "ground",
    cycleMs: 4400,
    arrow: [150, 82, 150, 58],
    phases: [
      { head: [162, 102], shoulder: [148, 108], elbow: [148, 118], hand: [164, 118], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
      { head: [156, 62], shoulder: [144, 76], elbow: [144, 98], hand: [146, 120], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
      { head: [156, 62], shoulder: [144, 76], elbow: [144, 98], hand: [146, 120], hip: [102, 116], knee: [70, 118], foot: [38, 120] },
    ],
  },
  hip_flexor: {
    apparatus: "ground",
    cycleMs: 4400,
    arrow: [112, 74, 134, 74],
    phases: [
      {
        head: [106, 36], shoulder: [106, 50], elbow: [108, 66], hand: [112, 78],
        hip: [104, 82], knee: [136, 86], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
      {
        head: [120, 36], shoulder: [118, 50], elbow: [118, 30], hand: [120, 12],
        hip: [118, 86], knee: [148, 88], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
      {
        head: [120, 36], shoulder: [118, 50], elbow: [118, 30], hand: [120, 12],
        hip: [118, 86], knee: [148, 88], foot: [138, 120],
        knee2: [94, 118], foot2: [64, 120],
      },
    ],
  },
  wrist_mobility: {
    apparatus: "ground",
    cycleMs: 4000,
    arrow: [130, 76, 154, 76],
    phases: [
      { head: [144, 68], shoulder: [132, 78], elbow: [134, 98], hand: [136, 120], hip: [84, 80], knee: [84, 118], foot: [54, 120] },
      { head: [164, 68], shoulder: [152, 78], elbow: [144, 98], hand: [136, 120], hip: [102, 82], knee: [84, 118], foot: [54, 120] },
      { head: [134, 70], shoulder: [122, 80], elbow: [128, 98], hand: [136, 120], hip: [76, 82], knee: [84, 118], foot: [54, 120] },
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
          <line x1="48" y1="16" x2="172" y2="16" stroke="var(--line-strong)" strokeWidth="4" strokeLinecap="round" />
          <line x1="56" y1="16" x2="56" y2="132" stroke="var(--line)" strokeWidth="1.5" strokeDasharray="3 4" />
          <line x1="164" y1="16" x2="164" y2="132" stroke="var(--line)" strokeWidth="1.5" strokeDasharray="3 4" />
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
  const [manualPhase, setManualPhase] = useState<0 | 1 | 2 | null>(null);
  const [progress, setProgress] = useState(0); // 0..1 across 3 phases

  const playing = userPlaying ?? (autoPlay && !prefersReducedMotion);
  const effectiveManualPhase =
    manualPhase !== null ? manualPhase : !playing && prefersReducedMotion ? 1 : null;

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
    // Map 0..1 -> 0->1 (0..0.42), pause at 1 (0.42..0.58), 1->2 (0.58..0.85), 2->0 (0.85..1)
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
        <svg
          viewBox="0 0 220 138"
          role="img"
          aria-label={`Demostración visual de ${title}: ${phaseLabels[activePhaseIdx]}`}
          className={`w-full select-none ${compact ? "h-32" : "h-40 sm:h-44"}`}
        >
          {/* Subtle technical alignment grid */}
          <line x1="16" y1="40" x2="204" y2="40" stroke="var(--chart-grid)" strokeWidth="0.7" strokeDasharray="2 5" />
          <line x1="16" y1="80" x2="204" y2="80" stroke="var(--chart-grid)" strokeWidth="0.7" strokeDasharray="2 5" />

          {renderApparatus(def.apparatus)}

          {/* Subtle force/direction arrow */}
          {def.arrow && (
            <g opacity={activePhaseIdx === 1 ? 0.9 : 0.35}>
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

          {/* Secondary / far limbs (slightly softer opacity for depth) */}
          {pose.elbow2 && pose.hand2 && (
            <g opacity="0.55" strokeLinecap="round" strokeLinejoin="round">
              <line
                x1={pose.shoulder[0]}
                y1={pose.shoulder[1]}
                x2={pose.elbow2[0]}
                y2={pose.elbow2[1]}
                stroke="var(--text-muted)"
                strokeWidth="4.5"
              />
              <line
                x1={pose.elbow2[0]}
                y1={pose.elbow2[1]}
                x2={pose.hand2[0]}
                y2={pose.hand2[1]}
                stroke="var(--text-muted)"
                strokeWidth="4"
              />
            </g>
          )}
          {pose.knee2 && pose.foot2 && (
            <g opacity="0.55" strokeLinecap="round" strokeLinejoin="round">
              <line
                x1={pose.hip[0]}
                y1={pose.hip[1]}
                x2={pose.knee2[0]}
                y2={pose.knee2[1]}
                stroke="var(--text-muted)"
                strokeWidth="5"
              />
              <line
                x1={pose.knee2[0]}
                y1={pose.knee2[1]}
                x2={pose.foot2[0]}
                y2={pose.foot2[1]}
                stroke="var(--text-muted)"
                strokeWidth="4.5"
              />
            </g>
          )}

          {/* Primary legs */}
          <g strokeLinecap="round" strokeLinejoin="round">
            <line
              x1={pose.hip[0]}
              y1={pose.hip[1]}
              x2={pose.knee[0]}
              y2={pose.knee[1]}
              stroke="var(--text)"
              strokeWidth="6"
            />
            <line
              x1={pose.knee[0]}
              y1={pose.knee[1]}
              x2={pose.foot[0]}
              y2={pose.foot[1]}
              stroke="var(--text)"
              strokeWidth="5.2"
            />
          </g>

          {/* Torso / spine highlighted in primary accent */}
          <line
            x1={pose.shoulder[0]}
            y1={pose.shoulder[1]}
            x2={pose.hip[0]}
            y2={pose.hip[1]}
            stroke="var(--primary-bright)"
            strokeWidth="7.5"
            strokeLinecap="round"
          />

          {/* Primary arm */}
          <g strokeLinecap="round" strokeLinejoin="round">
            <line
              x1={pose.shoulder[0]}
              y1={pose.shoulder[1]}
              x2={pose.elbow[0]}
              y2={pose.elbow[1]}
              stroke="var(--text)"
              strokeWidth="5.2"
            />
            <line
              x1={pose.elbow[0]}
              y1={pose.elbow[1]}
              x2={pose.hand[0]}
              y2={pose.hand[1]}
              stroke="var(--text)"
              strokeWidth="4.6"
            />
          </g>

          {/* Key biomechanical joints */}
          <circle cx={pose.shoulder[0]} cy={pose.shoulder[1]} r="4" fill="var(--primary)" stroke="var(--text)" strokeWidth="1.2" />
          <circle cx={pose.elbow[0]} cy={pose.elbow[1]} r="3" fill="var(--surface-raised-solid)" stroke="var(--primary-bright)" strokeWidth="1.4" />
          <circle cx={pose.hip[0]} cy={pose.hip[1]} r="4" fill="var(--primary)" stroke="var(--text)" strokeWidth="1.2" />
          <circle cx={pose.knee[0]} cy={pose.knee[1]} r="3" fill="var(--surface-raised-solid)" stroke="var(--primary-bright)" strokeWidth="1.4" />

          {/* Head */}
          <circle
            cx={pose.head[0]}
            cy={pose.head[1]}
            r="8.5"
            fill="var(--surface-soft-solid)"
            stroke="var(--primary-bright)"
            strokeWidth="2.2"
          />
        </svg>

        {/* Top-left Tempo badge */}
        <span className="absolute top-2 left-2 rounded-full border border-line bg-surface-raised/90 px-2 py-0.5 text-[10px] font-mono font-semibold text-muted">
          Tempo {tempo}
        </span>

        {/* Top-right Play/Pause control */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing && effectiveManualPhase === null ? "Pausar demostración" : "Reproducir demostración"}
          className="absolute top-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface-raised/90 text-ink hover:border-primary-bright transition"
        >
          {playing && effectiveManualPhase === null ? <Pause size={13} /> : <Play size={13} />}
        </button>
      </div>

      {/* Interactive 3-phase biomechanical scrubber */}
      <div className="border-t border-line bg-surface-soft/35 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-ink truncate">
            Fase {activePhaseIdx + 1}: {phaseLabels[activePhaseIdx]}
          </p>
          <div className="flex items-center gap-1 shrink-0" role="group" aria-label="Fases del movimiento">
            {([0, 1, 2] as const).map((idx) => {
              const active = activePhaseIdx === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setUserPlaying(false);
                    setManualPhase(idx);
                  }}
                  aria-label={`Ver fase ${idx + 1}: ${phaseLabels[idx]}`}
                  aria-pressed={manualPhase === idx}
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
