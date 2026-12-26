"use client";

import type { MuscleGroup } from "../types";

export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: "Pecho",
  shoulders: "Hombros",
  triceps: "Tríceps",
  lats: "Dorsales",
  upper_back: "Espalda alta",
  biceps: "Bíceps",
  forearms: "Antebrazos",
  core: "Core",
  quads: "Cuádriceps",
  hamstrings: "Isquios",
  glutes: "Glúteos",
  calves: "Gemelos",
  lower_back: "Lumbar",
  hip_flexors: "Cadera / Psoas",
};

function regionStyle(
  muscle: MuscleGroup,
  primary: Set<MuscleGroup>,
  secondary: Set<MuscleGroup>,
  fatigued: Set<MuscleGroup>
): { fill: string; opacity: number } {
  if (fatigued.has(muscle)) return { fill: "var(--warning)", opacity: 0.9 };
  if (primary.has(muscle)) return { fill: "var(--primary-bright)", opacity: 0.92 };
  if (secondary.has(muscle)) return { fill: "var(--info)", opacity: 0.72 };
  return { fill: "var(--surface-soft-solid)", opacity: 0.65 };
}

/**
 * Anterior + Posterior stylized anatomical muscle map using semantic theme tokens only.
 */
export function MuscleMapSvg({
  primary = [],
  secondary = [],
  fatigued = [],
  compact = false,
  showLegend = false,
}: {
  primary?: MuscleGroup[];
  secondary?: MuscleGroup[];
  fatigued?: MuscleGroup[];
  compact?: boolean;
  showLegend?: boolean;
}) {
  const pSet = new Set(primary);
  const sSet = new Set(secondary);
  const fSet = new Set(fatigued);
  const r = (m: MuscleGroup) => regionStyle(m, pSet, sSet, fSet);

  const labelSummary = [
    primary.length ? `Primarios: ${primary.map((m) => MUSCLE_LABELS[m]).join(", ")}` : null,
    secondary.length ? `Secundarios: ${secondary.map((m) => MUSCLE_LABELS[m]).join(", ")}` : null,
    fatigued.length ? `En recuperación: ${fatigued.map((m) => MUSCLE_LABELS[m]).join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(". ");

  return (
    <div className="space-y-2">
      <svg
        viewBox="0 0 210 156"
        role="img"
        aria-label={labelSummary || "Mapa anatómico muscular"}
        className={`w-full select-none ${compact ? "h-28" : "h-44 sm:h-48"}`}
      >
        {/* ─── ANTERIOR (left: cx=52) ─── */}
        <g>
          <text x="52" y="12" textAnchor="middle" fontSize="8" fill="var(--text-subtle)" fontWeight="600">
            FRENTE
          </text>
          {/* Head */}
          <circle cx="52" cy="25" r="8" fill="var(--surface-soft-solid)" stroke="var(--line-strong)" strokeWidth="1.1" />
          {/* Shoulders */}
          <ellipse cx="34" cy="40" rx="6" ry="5" {...r("shoulders")} stroke="var(--line)" strokeWidth="0.8" />
          <ellipse cx="70" cy="40" rx="6" ry="5" {...r("shoulders")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Chest */}
          <rect x="40" y="36" width="11" height="12" rx="3" {...r("chest")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="53" y="36" width="11" height="12" rx="3" {...r("chest")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Biceps */}
          <rect x="27" y="45" width="7" height="16" rx="3" {...r("biceps")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="70" y="45" width="7" height="16" rx="3" {...r("biceps")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Forearms */}
          <rect x="25" y="62" width="6.5" height="18" rx="3" {...r("forearms")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="72.5" y="62" width="6.5" height="18" rx="3" {...r("forearms")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Core */}
          <rect x="42" y="50" width="20" height="24" rx="4" {...r("core")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Hip Flexors */}
          <rect x="39" y="75" width="26" height="9" rx="3" {...r("hip_flexors")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Quads */}
          <rect x="38" y="85" width="12" height="30" rx="4.5" {...r("quads")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="54" y="85" width="12" height="30" rx="4.5" {...r("quads")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Lower legs / calves front silhouette */}
          <rect x="40" y="117" width="9" height="28" rx="4" {...r("calves")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="55" y="117" width="9" height="28" rx="4" {...r("calves")} stroke="var(--line)" strokeWidth="0.8" />
        </g>

        {/* Center divider */}
        <line x1="105" y1="20" x2="105" y2="146" stroke="var(--line)" strokeWidth="0.8" strokeDasharray="2 3" />

        {/* ─── POSTERIOR (right: cx=158) ─── */}
        <g>
          <text x="158" y="12" textAnchor="middle" fontSize="8" fill="var(--text-subtle)" fontWeight="600">
            ESPALDA
          </text>
          {/* Head */}
          <circle cx="158" cy="25" r="8" fill="var(--surface-soft-solid)" stroke="var(--line-strong)" strokeWidth="1.1" />
          {/* Upper back / traps */}
          <path
            d="M144 35 L172 35 L168 48 L148 48 Z"
            {...r("upper_back")}
            stroke="var(--line)"
            strokeWidth="0.8"
          />
          {/* Rear delts / shoulders */}
          <ellipse cx="140" cy="40" rx="5.5" ry="5" {...r("shoulders")} stroke="var(--line)" strokeWidth="0.8" />
          <ellipse cx="176" cy="40" rx="5.5" ry="5" {...r("shoulders")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Lats */}
          <path
            d="M145 48 L156 48 L154 66 L146 62 Z"
            {...r("lats")}
            stroke="var(--line)"
            strokeWidth="0.8"
          />
          <path
            d="M160 48 L171 48 L170 62 L162 66 Z"
            {...r("lats")}
            stroke="var(--line)"
            strokeWidth="0.8"
          />
          {/* Triceps */}
          <rect x="133" y="45" width="7" height="16" rx="3" {...r("triceps")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="176" y="45" width="7" height="16" rx="3" {...r("triceps")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Forearms */}
          <rect x="131" y="62" width="6.5" height="18" rx="3" {...r("forearms")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="178.5" y="62" width="6.5" height="18" rx="3" {...r("forearms")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Lower back */}
          <rect x="149" y="63" width="18" height="12" rx="3" {...r("lower_back")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Glutes */}
          <rect x="144" y="76" width="13" height="14" rx="5" {...r("glutes")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="159" y="76" width="13" height="14" rx="5" {...r("glutes")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Hamstrings */}
          <rect x="145" y="91" width="11.5" height="25" rx="4.5" {...r("hamstrings")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="159.5" y="91" width="11.5" height="25" rx="4.5" {...r("hamstrings")} stroke="var(--line)" strokeWidth="0.8" />
          {/* Calves */}
          <rect x="146" y="118" width="9" height="27" rx="4" {...r("calves")} stroke="var(--line)" strokeWidth="0.8" />
          <rect x="161" y="118" width="9" height="27" rx="4" {...r("calves")} stroke="var(--line)" strokeWidth="0.8" />
        </g>
      </svg>

      {showLegend && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-primary-bright" aria-hidden="true" />
            Primario
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-info" aria-hidden="true" />
            Secundario
          </span>
          {fatigued.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-warning" aria-hidden="true" />
              Fatiga MTB
            </span>
          )}
        </div>
      )}
    </div>
  );
}
