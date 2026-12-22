import type { BookNoteKind, BookStatus } from "@/lib/types";

export type LecturasTab = "biblioteca" | "notas";

export type BookStatusMeta = {
  key: BookStatus;
  label: string;
  pluralLabel: string;
  spineClass: string;
  badgeClass: string;
  emptyTitle: string;
  emptyHint: string;
};

export const BOOK_STATUS_ORDER: BookStatus[] = ["reading", "finished", "archived"];

export const BOOK_STATUS_META: Record<BookStatus, BookStatusMeta> = {
  reading: {
    key: "reading",
    label: "Leyendo",
    pluralLabel: "Leyendo",
    spineClass: "border-l-primary",
    badgeClass: "border-primary/30 bg-primary/15 text-primary-bright",
    emptyTitle: "No tienes libros activos ahora",
    emptyHint: "Agrega tu próxima lectura o retoma un libro desde Terminados o Archivados.",
  },
  finished: {
    key: "finished",
    label: "Terminado",
    pluralLabel: "Terminados",
    spineClass: "border-l-spiritual",
    badgeClass: "border-spiritual-line bg-spiritual-soft text-spiritual",
    emptyTitle: "Aún no has cerrado ningún libro",
    emptyHint: "Cuando completes una lectura, márcala como terminada para conservar su síntesis y todas sus notas.",
  },
  archived: {
    key: "archived",
    label: "Archivado",
    pluralLabel: "Archivados",
    spineClass: "border-l-line-strong",
    badgeClass: "border-line bg-surface-soft text-subtle",
    emptyTitle: "No hay libros archivados",
    emptyHint: "Archiva libros en pausa o de consulta para mantener limpia tu estantería sin perder sus notas.",
  },
};

export type BookNoteKindMeta = {
  key: BookNoteKind;
  label: string;
  shortLabel: string;
  badgeClass: string;
  cardAccentClass: string;
  placeholder: string;
};

export const BOOK_NOTE_KINDS: BookNoteKindMeta[] = [
  {
    key: "note",
    label: "Nota",
    shortLabel: "Nota",
    badgeClass: "border-line bg-surface-soft text-muted",
    cardAccentClass: "border-l-line-strong",
    placeholder: "Escribe una idea, resumen o apunte de este libro…",
  },
  {
    key: "quote",
    label: "Cita",
    shortLabel: "Cita",
    badgeClass: "border-spiritual-line bg-spiritual-soft text-spiritual",
    cardAccentClass: "border-l-spiritual",
    placeholder: "Transcribe la frase o pasaje del libro y añade tu comentario debajo…",
  },
  {
    key: "insight",
    label: "Idea clave",
    shortLabel: "Idea",
    badgeClass: "border-info-line bg-info-soft text-info",
    cardAccentClass: "border-l-info",
    placeholder: "Destila el principio o enseñanza central que quieres recordar…",
  },
  {
    key: "action",
    label: "Aplicación",
    shortLabel: "Aplicación",
    badgeClass: "border-success-line bg-success-soft text-success",
    cardAccentClass: "border-l-success",
    placeholder: "¿Cómo vas a llevar esto a la práctica hoy o esta semana?…",
  },
  {
    key: "reflection",
    label: "Reflexión",
    shortLabel: "Reflexión",
    badgeClass: "border-warning-line bg-warning-soft text-warning",
    cardAccentClass: "border-l-warning",
    placeholder: "¿Qué resonó contigo, qué te confrontó o qué pregunta te dejó?…",
  },
];

export const BOOK_NOTE_KIND_MAP: Record<BookNoteKind, BookNoteKindMeta> = Object.fromEntries(
  BOOK_NOTE_KINDS.map((k) => [k.key, k])
) as Record<BookNoteKind, BookNoteKindMeta>;

export type ReadingNoteTemplate = {
  id: string;
  label: string;
  kind: BookNoteKind;
  markdown: string;
};

export const READING_NOTE_TEMPLATES: ReadingNoteTemplate[] = [
  {
    id: "chapter-summary",
    label: "Resumen de capítulo",
    kind: "insight",
    markdown: `## Idea principal

## Puntos clave
- 
- 

## Cómo lo aplico
`,
  },
  {
    id: "quote-reflection",
    label: "Cita + reflexión",
    kind: "quote",
    markdown: `> Escribe aquí la cita textual del libro…

## Qué me enseña
`,
  },
  {
    id: "practical-action",
    label: "Acción práctica",
    kind: "action",
    markdown: `## Principio

## Paso concreto esta semana
- 
`,
  },
];

export function parseLecturasTab(value: unknown): LecturasTab {
  return value === "notas" ? "notas" : "biblioteca";
}

export function parseBookStatusFilter(value: unknown): BookStatus {
  if (value === "finished" || value === "archived") return value;
  return "reading";
}
