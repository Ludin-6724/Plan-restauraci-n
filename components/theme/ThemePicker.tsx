"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useData } from "@/lib/data-context";
import { AUTO_THEME, getTheme, THEMES, themeMode, themeStyle, type ThemeDef } from "@/lib/themes";
import { saveColibriThemeMetadata } from "@/lib/supabase/auth";
import { writeFinanceLandingTheme } from "@/lib/theme-boot";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import type { ThemeId } from "@/lib/types";
import { useResolvedTheme } from "./use-resolved-theme";

const FOCUS_THEMES = THEMES.filter((t) => themeStyle(t) === "flat");
const MONOCHROME_THEMES = THEMES.filter((t) => Boolean(t.monochrome));
const IMMERSIVE_THEMES = THEMES.filter((t) => themeStyle(t) === "immersive");

/** Miniature of the theme's real UI (canvas, sidebar, card, text, accent). Uses the theme's own palette. */
function ThemePreview({ theme }: { theme: ThemeDef }) {
  const v = theme.vars;
  return (
    <span
      aria-hidden="true"
      className="flex h-14 w-full overflow-hidden rounded-md border"
      style={{ background: v["--forest-deep"], borderColor: v["--line"] }}
    >
      <span className="w-1/4 h-full" style={{ background: v["--forest-mid"] }} />
      <span className="flex-1 p-1.5">
        <span
          className="flex h-full flex-col justify-center gap-1 rounded px-1.5"
          style={{ background: v["--surface-raised"], border: `1px solid ${v["--line"]}` }}
        >
          <span className="block h-1 w-3/4 rounded-full" style={{ background: v["--text"] }} />
          <span className="block h-1 w-1/2 rounded-full" style={{ background: v["--text-subtle"] }} />
          <span className="block h-1.5 w-1/3 rounded-full" style={{ background: v["--primary"] }} />
        </span>
      </span>
    </span>
  );
}

function AutoPreview() {
  return (
    <span aria-hidden="true" className="flex h-14 w-full overflow-hidden rounded-md">
      <span className="w-1/2 h-full">
        <ThemePreview theme={getTheme(AUTO_THEME.light)} />
      </span>
      <span className="w-1/2 h-full">
        <ThemePreview theme={getTheme(AUTO_THEME.dark)} />
      </span>
    </span>
  );
}

function ThemeCard({
  id,
  label,
  description,
  modeTag,
  preview,
  active,
  onPick,
}: {
  id: ThemeId;
  label: string;
  description: string;
  modeTag?: "light" | "dark";
  preview: React.ReactNode;
  active: boolean;
  onPick: (id: ThemeId) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onPick(id)}
      aria-pressed={active}
      className={`choice-card${active ? " choice-card--active" : ""}`}
    >
      {preview}
      <span className="flex w-full items-center justify-between gap-1.5">
        <span className="choice-card__title">{label}</span>
        {modeTag && (
          <span className="inline-flex items-center gap-0.5 text-[10px] text-subtle">
            {modeTag === "light" ? (
              <Sun size={10} aria-hidden="true" />
            ) : (
              <Moon size={10} aria-hidden="true" />
            )}
            <span>{modeTag === "light" ? "Claro" : "Oscuro"}</span>
          </span>
        )}
      </span>
      <span className="choice-card__desc">{description}</span>
    </button>
  );
}

/** Full theme picker (Ajustes → Apariencia): minimalist (flat) vs immersive (forest) groups. */
export function ThemePicker() {
  const { data, updateSettings } = useData();
  const resolvedTheme = useResolvedTheme();
  const saved = data.profile.settings.theme ?? "grafito";
  const active: ThemeId =
    saved === "auto" ? "auto" : saved === "bosque" && resolvedTheme.id !== "bosque" ? resolvedTheme.id : saved;
  const pick = (theme: ThemeId) => updateSettings({ theme });

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div>
          <h3 className="text-xs font-semibold text-ink">Minimalista (Enfocado)</h3>
          <p className="text-xs text-subtle">
            Superficies planas, bordes finos y cero bosque de fondo. Máxima calma y velocidad.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FOCUS_THEMES.map((t) => (
            <ThemeCard
              key={t.id}
              id={t.id}
              label={t.label}
              description={t.description}
              modeTag={themeMode(t)}
              preview={<ThemePreview theme={t} />}
              active={active === t.id}
              onPick={pick}
            />
          ))}
          <ThemeCard
            id="auto"
            label="Automático"
            description="Papel de día y Grafito de noche, según el modo de tu dispositivo."
            preview={<AutoPreview />}
            active={active === "auto"}
            onPick={pick}
          />
        </div>
      </section>

      <section className="space-y-2">
        <div>
          <h3 className="text-xs font-semibold text-ink">Inmersivo</h3>
          <p className="text-xs text-subtle">
            El bosque vivo detrás de la app, con paletas pensadas para la calma.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {IMMERSIVE_THEMES.map((t) => (
            <ThemeCard
              key={t.id}
              id={t.id}
              label={t.label}
              description={t.description}
              preview={<ThemePreview theme={t} />}
              active={active === t.id}
              onPick={pick}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Compact picker (swatches only) for tight spaces such as Pánico, Finanzas, or the menu sheet. */
export function ThemePickerCompact({
  minimalistOnly = false,
  monochromeOnly = false,
  onPicked,
}: {
  minimalistOnly?: boolean;
  monochromeOnly?: boolean;
  onPicked?: () => void;
} = {}) {
  const { data, updateSettings } = useData();
  const { session: saasSession } = useSaasSession();
  const resolvedTheme = useResolvedTheme();
  const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);
  const saved = data.profile.settings.theme ?? "grafito";
  const active: ThemeId =
    saved === "auto" ? "auto" : saved === "bosque" && resolvedTheme.id !== "bosque" ? resolvedTheme.id : saved;

  const pick = (theme: ThemeId) => {
    updateSettings({ theme });
    if (monochromeOnly) {
      writeFinanceLandingTheme(
        theme === "grafito" || theme === "obsidiana" ? "grafito" : "blanco"
      );
    }
    if (isSaasCustomer) {
      void saveColibriThemeMetadata(theme);
    }
    onPicked?.();
  };

  const renderChip = (t: ThemeDef) => {
    const isActive = t.id === active;
    return (
      <button
        key={t.id}
        type="button"
        onClick={() => pick(t.id)}
        aria-pressed={isActive}
        title={t.label}
        className={`choice-chip choice-chip--row${isActive ? " choice-chip--active" : ""}`}
      >
        <span className="flex -space-x-1">
          {t.swatch.map((c, i) => (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full border border-line-strong"
              style={{ backgroundColor: c }}
            />
          ))}
        </span>
        {t.label}
      </button>
    );
  };

  if (monochromeOnly || minimalistOnly) {
    const list = monochromeOnly ? MONOCHROME_THEMES : FOCUS_THEMES;
    return (
      <div className="flex flex-wrap gap-1.5">
        {list.map(renderChip)}
        <button
          type="button"
          onClick={() => pick("auto")}
          aria-pressed={active === "auto"}
          title="Automático (Papel / Grafito)"
          className={`choice-chip choice-chip--row${active === "auto" ? " choice-chip--active" : ""}`}
        >
          <Monitor className="w-3 h-3" aria-hidden="true" />
          Auto
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
          Minimalista
        </p>
        <div className="flex flex-wrap gap-1.5">
          {FOCUS_THEMES.map(renderChip)}
          <button
            type="button"
            onClick={() => pick("auto")}
            aria-pressed={active === "auto"}
            title="Automático"
            className={`choice-chip choice-chip--row${active === "auto" ? " choice-chip--active" : ""}`}
          >
            <Monitor className="w-3 h-3" aria-hidden="true" />
            Automático
          </button>
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">
          Inmersivo
        </p>
        <div className="flex flex-wrap gap-1.5">
          {IMMERSIVE_THEMES.map(renderChip)}
        </div>
      </div>
    </div>
  );
}
