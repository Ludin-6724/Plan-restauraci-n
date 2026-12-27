"use client";

import { useRef, useState } from "react";
import { Camera, Mic, Play, Wallet } from "lucide-react";
import { ColibriLiveSimulator } from "./ColibriLiveSimulator";

export interface DemoVideoConfig {
  /** Local file in `public/videos/` (e.g. "/videos/colibri-demo.mp4") or external MP4/WebM URL. */
  src: string | null;
  /** Optional poster image in `public/videos/` (e.g. "/videos/colibri-demo-poster.jpg"). */
  poster: string | null;
  /** Optional embed URL (YouTube/Vimeo) if hosting externally instead of a direct video file. */
  embedUrl: string | null;
  /** Frame proportion: "16:9" for horizontal demos, "9:16" for vertical mobile recordings. */
  aspect: "16:9" | "9:16";
  /** Displayed video duration once ready. */
  durationLabel: string;
  /** Accessible title for the video player. */
  title: string;
}

/**
 * Drop-in video configuration for the Colibri Finanzas enrollment landing page.
 * To publish your edited demo video:
 * 1. Place the file at `public/videos/colibri-demo.mp4`
 * 2. Set `src: "/videos/colibri-demo.mp4"` (and `aspect: "9:16"` if recorded vertically)
 */
export const COLIBRI_DEMO_VIDEO: DemoVideoConfig = {
  src: null,
  poster: null,
  embedUrl: null,
  aspect: "16:9",
  durationLabel: "1:30",
  title: "Cómo funciona Colibrí Finanzas en la vida real",
};

interface DemoChapter {
  id: string;
  label: string;
  caption: string;
  example: string;
  icon: typeof Mic;
}

const DEMO_CHAPTERS: readonly DemoChapter[] = [
  {
    id: "voice",
    label: "Voz en 5s",
    caption: "Dicta cualquier gasto o ingreso en quetzales o dólares sin abrir formularios.",
    example: "«Gasté Q85 en almuerzo con tarjeta BAC» → registrado al instante.",
    icon: Mic,
  },
  {
    id: "ocr",
    label: "OCR bancario",
    caption: "Sube una captura de BI, BAC o Banrural y actualiza corte, pago contado y saldo.",
    example: "Cero contraseñas bancarias · Detecta montos en Q y US$ automáticamente.",
    icon: Camera,
  },
  {
    id: "liquidity",
    label: "Liquidez 30d",
    caption: "Cruza tu efectivo, cuentas por cobrar, tarjetas y fijos en un solo número real.",
    example: "Ves exactamente cuánto dinero tienes libre este mes sin engañarte.",
    icon: Wallet,
  },
] as const;

export function ColibriDemoVideoStage({
  config = COLIBRI_DEMO_VIDEO,
  onStartTrial,
}: {
  config?: DemoVideoConfig;
  onStartTrial?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [hasStarted, setHasStarted] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string>(DEMO_CHAPTERS[0].id);

  const activeChapter =
    DEMO_CHAPTERS.find((c) => c.id === activeChapterId) ?? DEMO_CHAPTERS[0];
  const isVertical = config.aspect === "9:16";
  const hasDirectVideo = Boolean(config.src);
  const hasEmbedVideo = !hasDirectVideo && Boolean(config.embedUrl);

  // When no edited demo video is configured yet, render the live interactive simulator
  // so prospective customers can test voice entry, OCR, and 30d liquidity immediately.
  if (!hasDirectVideo && !hasEmbedVideo) {
    return (
      <ColibriLiveSimulator
        onStartTrial={() => {
          onStartTrial?.();
        }}
      />
    );
  }

  const handleStartVideo = () => {
    setHasStarted(true);
    const el = videoRef.current;
    if (el) {
      void el.play().catch(() => {
        /* Browser autoplay policy fallback: native controls remain accessible. */
      });
    }
  };

  return (
    <figure className="rounded-2xl border border-line-strong bg-surface-raised overflow-hidden">
      {/* Media Viewport */}
      <div
        className={`relative w-full bg-sunken ${
          isVertical
            ? "mx-auto max-w-[340px] aspect-[9/16]"
            : "aspect-video"
        }`}
      >
        {hasDirectVideo && config.src ? (
          <>
            <video
              ref={videoRef}
              src={config.src}
              poster={config.poster ?? undefined}
              controls={hasStarted}
              playsInline
              preload="metadata"
              aria-label={config.title}
              onPlay={() => setHasStarted(true)}
              className="h-full w-full object-cover"
            />
            {!hasStarted && (
              <button
                type="button"
                onClick={handleStartVideo}
                aria-label={`Reproducir video: ${config.title}`}
                className="group absolute inset-0 flex flex-col items-center justify-center gap-3 bg-scrim/60 transition hover:bg-scrim/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              >
                <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-primary text-on-primary transition-transform duration-200 group-hover:scale-105">
                  <Play size={24} className="translate-x-0.5 fill-current" aria-hidden="true" />
                </span>
                <span className="rounded-full border border-line-strong bg-canvas/90 px-3.5 py-1 text-xs font-medium text-ink">
                  Ver cómo funciona ({config.durationLabel})
                </span>
              </button>
            )}
          </>
        ) : (
          <iframe
            src={config.embedUrl!}
            title={config.title}
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        )}
      </div>

      {/* Chapter Strip: concise preview of what the video demonstrates */}
      <figcaption className="border-t border-line bg-surface-soft px-3.5 py-3 sm:px-4 space-y-2">
        <div
          role="tablist"
          aria-label="Qué muestra Colibrí Finanzas"
          className="grid grid-cols-3 gap-1.5"
        >
          {DEMO_CHAPTERS.map((chapter, idx) => {
            const Icon = chapter.icon;
            const isSelected = chapter.id === activeChapter.id;
            return (
              <button
                key={chapter.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`demo-chapter-tab-${chapter.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls="demo-chapter-panel"
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveChapterId(chapter.id)}
                onKeyDown={(e) => {
                  let nextIdx: number | null = null;
                  if (e.key === "ArrowRight") nextIdx = (idx + 1) % DEMO_CHAPTERS.length;
                  else if (e.key === "ArrowLeft")
                    nextIdx = (idx - 1 + DEMO_CHAPTERS.length) % DEMO_CHAPTERS.length;
                  else if (e.key === "Home") nextIdx = 0;
                  else if (e.key === "End") nextIdx = DEMO_CHAPTERS.length - 1;
                  if (nextIdx !== null) {
                    e.preventDefault();
                    setActiveChapterId(DEMO_CHAPTERS[nextIdx]!.id);
                    tabRefs.current[nextIdx]?.focus();
                  }
                }}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isSelected
                    ? "border-line-strong bg-canvas text-ink"
                    : "border-transparent text-muted hover:text-ink hover:bg-hover"
                }`}
              >
                <Icon
                  size={13}
                  aria-hidden="true"
                  className={isSelected ? "text-primary-bright shrink-0" : "shrink-0"}
                />
                <span className="truncate">{chapter.label}</span>
              </button>
            );
          })}
        </div>
        <p
          id="demo-chapter-panel"
          role="tabpanel"
          aria-labelledby={`demo-chapter-tab-${activeChapter.id}`}
          className="text-xs text-muted text-center"
        >
          {activeChapter.caption}
        </p>
      </figcaption>
    </figure>
  );
}
