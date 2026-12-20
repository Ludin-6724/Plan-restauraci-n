import type { SermonIdeaStatus } from "@/lib/types";
import type { ReaderFontSize, ReaderTypeface } from "./hooks/use-reader-storage";

export const HIGHLIGHTS: { key: string; label: string; className: string }[] = [
  { key: "yellow", label: "Amarillo", className: "verse-hl-yellow" },
  { key: "green", label: "Verde", className: "verse-hl-green" },
  { key: "blue", label: "Azul", className: "verse-hl-blue" },
  { key: "pink", label: "Rosa", className: "verse-hl-pink" },
];

export function highlightClass(color: string): string {
  return HIGHLIGHTS.find((h) => h.key === color)?.className ?? "";
}

export const FONT_SIZE_OPTIONS: {
  key: ReaderFontSize;
  label: string;
  ariaLabel: string;
  className: string;
}[] = [
  { key: "sm", label: "S", ariaLabel: "Texto pequeño", className: "text-[15px]" },
  { key: "md", label: "M", ariaLabel: "Texto mediano", className: "text-[17px]" },
  { key: "lg", label: "L", ariaLabel: "Texto grande", className: "text-[19px] sm:text-[20px]" },
];

export const TYPEFACE_OPTIONS: { key: ReaderTypeface; label: string; className: string }[] = [
  { key: "sans", label: "Sans", className: "font-sans" },
  { key: "serif", label: "Serif", className: "font-serif" },
];

export const SERMON_STATUS: { key: SermonIdeaStatus; label: string }[] = [
  { key: "seed", label: "Semilla" },
  { key: "developing", label: "En desarrollo" },
  { key: "ready", label: "Lista" },
  { key: "preached", label: "Predicada" },
];

export const SERMON_TEMPLATE = `## Idea central

## Puntos
- 

## Ilustración

## Aplicación
`;

export type PalabraTab = "estudiar" | "notas" | "ideas";

export function parsePalabraTab(value: unknown): PalabraTab {
  return value === "notas" || value === "ideas" ? value : "estudiar";
}
