"use client";

import { ColibriLiveSimulator } from "./ColibriLiveSimulator";

export interface DemoVideoConfig {
  /** Local file in `public/videos/` (e.g. "/videos/colibri-demo.mp4") or external MP4/WebM URL. */
  src: string | null;
  /** Optional poster image in `public/videos/` (e.g. "/videos/colibri-demo-poster.jpg"). */
  poster: string | null;
  /** Frame proportion: "16:9" for horizontal demos, "9:16" for vertical mobile recordings. */
  aspect: "16:9" | "9:16";
  /** Accessible title for the video player. */
  title: string;
}

/**
 * Drop-in video configuration for the Colibri Finanzas enrollment landing page.
 * To publish an edited MP4 demo video, place it at `public/videos/colibri-demo.mp4`
 * and set `src: "/videos/colibri-demo.mp4"`.
 */
export const COLIBRI_DEMO_VIDEO: DemoVideoConfig = {
  src: null,
  poster: null,
  aspect: "16:9",
  title: "Cómo funciona Colibrí Finanzas en la vida real",
};

export function ColibriDemoVideoStage({
  config = COLIBRI_DEMO_VIDEO,
  onStartTrial,
}: {
  config?: DemoVideoConfig;
  onStartTrial?: () => void;
}) {
  if (!config.src) {
    return (
      <ColibriLiveSimulator
        onStartTrial={() => {
          onStartTrial?.();
        }}
      />
    );
  }

  const isVertical = config.aspect === "9:16";

  return (
    <figure className="rounded-2xl border border-line-strong bg-surface-raised overflow-hidden">
      <div
        className={`relative w-full bg-sunken ${
          isVertical ? "mx-auto max-w-[340px] aspect-[9/16]" : "aspect-video"
        }`}
      >
        <video
          src={config.src}
          poster={config.poster ?? undefined}
          controls
          playsInline
          preload="metadata"
          aria-label={config.title}
          className="h-full w-full object-cover"
        />
      </div>
    </figure>
  );
}
