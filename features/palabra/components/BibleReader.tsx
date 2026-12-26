"use client";

import { useRef, type KeyboardEvent, type MouseEvent } from "react";
import { Lightbulb, MessageSquare } from "lucide-react";
import { BIBLE_VERSION_LABELS, type BibleVerse, type BibleVersion } from "@/lib/seeds/bible-chapters";
import type { VerseMark } from "@/lib/types";
import { SecondaryButton } from "@/components/ui/Glass";
import { FONT_SIZE_OPTIONS, TYPEFACE_OPTIONS, highlightClass } from "../constants";
import type { ReaderPrefs, ReaderView } from "../hooks/use-reader-storage";
import { inRange } from "../utils/passage-ref";

type Props = {
  bookName: string;
  chapter: number;
  view: ReaderView;
  prefs: ReaderPrefs;
  verses: Record<BibleVersion, BibleVerse[]> | null;
  loadError: boolean;
  onRetry: () => void;
  marks: VerseMark[];
  ideaVerses: Set<number>;
  selection: { start: number; end: number } | null;
  /** `extend` is true for shift-click or when multi-select mode is on. */
  onVerseTap: (verse: number, extend: boolean) => void;
  onSwipePrev?: () => void;
  onSwipeNext?: () => void;
  /** Render directly inside an outer reader card without nested borders or redundant eyebrow. */
  frameless?: boolean;
};

const SWIPE_MIN_X = 70;
const SWIPE_MAX_Y = 45;

export function readerTextClass(prefs: ReaderPrefs): string {
  const size = FONT_SIZE_OPTIONS.find((o) => o.key === prefs.fontSize)?.className ?? FONT_SIZE_OPTIONS[1].className;
  const face = TYPEFACE_OPTIONS.find((o) => o.key === prefs.typeface)?.className ?? TYPEFACE_OPTIONS[0].className;
  const leading = prefs.spacing === "wide" ? "leading-[2.1]" : "leading-[1.82]";
  return `${size} ${face} ${leading}`;
}

export function BibleReader({
  bookName,
  chapter,
  view,
  prefs,
  verses,
  loadError,
  onRetry,
  marks,
  ideaVerses,
  selection,
  onVerseTap,
  onSwipePrev,
  onSwipeNext,
  frameless = false,
}: Props) {
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const textClass = readerTextClass(prefs);
  const markByVerse = new Map(marks.map((m) => [m.verse, m]));

  const handleTap = (n: number) => (e: MouseEvent) => onVerseTap(n, e.shiftKey);
  const handleKey = (n: number) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onVerseTap(n, e.shiftKey);
    }
  };

  const verseMarkers = (n: number) => {
    const mark = markByVerse.get(n);
    return (
      <>
        {mark?.comment ? (
          <MessageSquare size={13} aria-label="Tiene comentario" className="inline-block ml-1.5 -mt-0.5 opacity-70" />
        ) : null}
        {ideaVerses.has(n) ? (
          <Lightbulb size={13} aria-label="Tiene idea de prédica" className="inline-block ml-1 -mt-0.5 text-warning" />
        ) : null}
      </>
    );
  };

  const verseClasses = (n: number, inline: boolean) => {
    const mark = markByVerse.get(n);
    const selected = inRange(n, selection);
    return `${inline ? "" : "block"} rounded-md cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
      mark?.color ? highlightClass(mark.color) : ""
    } ${selected ? "ring-2 ring-primary/60" : "hover:bg-reader-ink/5"} ${inline ? "px-0.5" : "px-1.5 py-0.5 -mx-1.5"}`;
  };

  const verseNumber = (n: number) => (
    <sup className="mr-1 text-[11px] font-semibold font-sans text-reader-muted select-none">{n}</sup>
  );

  const verseBlock = (n: number, text: string, tag = "v") => (
    <p
      key={`${tag}-${n}`}
      role="button"
      tabIndex={0}
      aria-pressed={inRange(n, selection)}
      onClick={handleTap(n)}
      onKeyDown={handleKey(n)}
      className={`${textClass} text-reader-ink ${verseClasses(n, false)}`}
    >
      {verseNumber(n)}
      {text}
      {verseMarkers(n)}
    </p>
  );

  let body;
  if (loadError) {
    body = (
      <div className="space-y-3 max-w-[65ch] mx-auto">
        <p className="text-sm text-reader-muted">No se pudo cargar el texto de {bookName}. Revisa tu conexión.</p>
        <SecondaryButton onClick={onRetry} className="min-h-11">
          Reintentar
        </SecondaryButton>
      </div>
    );
  } else if (!verses) {
    body = <p className="text-sm text-reader-muted max-w-[65ch] mx-auto">Cargando {bookName}…</p>;
  } else if (view === "paralela") {
    const ntvByNum = new Map(verses.ntv.map((v) => [v.n, v.t]));
    body = (
      <div className="space-y-4">
        {verses.rvr1960.map((rv) => (
          <div
            key={rv.n}
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-5 border-b border-reader-line/60 pb-3.5 last:border-b-0 last:pb-0"
          >
            <div>
              <p className="text-[10px] font-sans uppercase tracking-wide text-reader-muted mb-0.5">RVR 1960</p>
              {verseBlock(rv.n, rv.t, "rvr")}
            </div>
            <div>
              <p className="text-[10px] font-sans uppercase tracking-wide text-reader-muted mb-0.5">NTV</p>
              {ntvByNum.has(rv.n) ? (
                verseBlock(rv.n, ntvByNum.get(rv.n) ?? "", "ntv")
              ) : (
                <p className="leading-[1.75] text-[13px] text-reader-muted/80 italic px-1 -mx-1">
                  (versículo no presente en NTV)
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  } else {
    const list = verses[view];
    body = (
      <div className="max-w-[65ch] mx-auto">
        {!frameless && (
          <p className="text-[11px] font-sans uppercase tracking-wider font-medium mb-4 text-reader-muted">
            {bookName} {chapter} · {BIBLE_VERSION_LABELS[view]}
          </p>
        )}
        {prefs.layout === "paragraph" ? (
          <p className={`${textClass} text-reader-ink`}>
            {list.map((v) => (
              <span
                key={v.n}
                role="button"
                tabIndex={0}
                aria-pressed={inRange(v.n, selection)}
                onClick={handleTap(v.n)}
                onKeyDown={handleKey(v.n)}
                className={verseClasses(v.n, true)}
              >
                {verseNumber(v.n)}
                {v.t}
                {verseMarkers(v.n)}{" "}
              </span>
            ))}
          </p>
        ) : (
          <div className="space-y-3">{list.map((v) => verseBlock(v.n, v.t))}</div>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        frameless
          ? "bible-reader text-reader-ink py-2 sm:px-2 sm:py-3"
          : "bible-reader rounded-xl border border-reader-line bg-reader text-reader-ink px-4 py-5 sm:px-6 sm:py-6"
      }
      onTouchStart={(e) => {
        const t = e.touches[0];
        touchRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = touchRef.current;
        touchRef.current = null;
        if (!start) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) < SWIPE_MIN_X || Math.abs(dy) > SWIPE_MAX_Y) return;
        if (window.getSelection()?.toString()) return;
        if (dx > 0) onSwipePrev?.();
        else onSwipeNext?.();
      }}
    >
      {body}
      <p className="mt-6 pt-3 border-t border-reader-line text-[11px] font-sans text-reader-muted leading-snug max-w-[65ch] mx-auto">
        Reina-Valera 1960 © Sociedades Bíblicas Unidas. Nueva Traducción Viviente (NTV) © Tyndale House
        Foundation. Uso personal de meditación.
      </p>
    </div>
  );
}
