"use client";

/**
 * Monochrome Editorial Background Paths — Pure CSS GPU/SVG Architecture.
 *
 * Replaces 72 JS-driven Framer Motion SVG loops (which thrashed CPU & flickered
 * on hydration) with:
 * - Static symmetrical architectural contour ribbons (zero per-frame JS work)
 * - 10 smooth unidirectional CSS-animated green highlights (negative delays so
 *   frame 0 is already balanced; zero ping-pong snap or burst)
 * - CSS `mask-image` radial feathering behind center copy (zero scrim banding)
 * - Offscreen pause via `data-in-view` (`animation-play-state: paused`, never resets)
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const RIBBON_COUNT = 18;
const FLOW_INDICES = new Set([2, 5, 8, 11, 14]);

interface RibbonPath {
  id: number;
  d: string;
  baseWidth: number;
  baseOpacity: number;
  animated: boolean;
  durationSec: number;
  delaySec: number;
}

function buildRibbons(): RibbonPath[] {
  return Array.from({ length: RIBBON_COUNT }, (_, i) => {
    // Every path starts strictly off the left edge (x = -120) and exits off the
    // right edge (x = 1560), sweeping in a harmonic S-curve across 1440x820.
    const yStart = -120 + i * 38;
    const c1x = 340 + i * 16;
    const c1y = 56 + i * 32;
    const c2x = 960 - i * 12;
    const c2y = 540 + i * 24;
    const yEnd = 240 + i * 36;

    const d = `M -120 ${yStart} C ${c1x} ${c1y}, ${c2x} ${c2y}, 1560 ${yEnd}`;
    const animated = FLOW_INDICES.has(i);
    const flowSlot = animated ? Math.floor(i / 3) : 0;
    const durationSec = 15 + flowSlot * 2.4;
    // Negative delay pre-distributes highlights across the screen on first paint.
    const delaySec = -(flowSlot * 3.1 + 1.2);

    return {
      id: i,
      d,
      baseWidth: 0.8 + (i % 5) * 0.14,
      baseOpacity: 0.08 + (i % 6) * 0.015,
      animated,
      durationSec,
      delaySec,
    };
  });
}

const RIBBONS = buildRibbons();

function ContourLayer({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1440 820"
      fill="none"
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none absolute inset-0 h-full w-full text-ink ${
        mirrored ? "-scale-x-100" : ""
      }`}
    >
      {/* Pass 1: Static architectural contour hairlines (zero per-frame cost) */}
      {RIBBONS.map((p) => (
        <path
          key={`base-${p.id}`}
          d={p.d}
          stroke="currentColor"
          strokeWidth={p.baseWidth}
          strokeOpacity={p.baseOpacity}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {/* Pass 2: 5 smooth unidirectional CSS-gliding emerald strokes per side */}
      {RIBBONS.filter((p) => p.animated).map((p) => (
        <path
          key={`flow-${p.id}`}
          d={p.d}
          pathLength={1000}
          stroke="var(--bg-path-flow-stroke, var(--success))"
          strokeWidth={1.35}
          strokeOpacity={mirrored ? 0.42 : 0.52}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={
            {
              "--path-duration": `${p.durationSec}s`,
              "--path-delay": `${mirrored ? p.delaySec - 4.5 : p.delaySec}s`,
            } as CSSProperties
          }
          className="bg-path-flow"
        />
      ))}
    </svg>
  );
}

export function AnimatedTitle({
  title,
  className = "",
}: {
  title: string;
  className?: string;
}) {
  const words = title.split(" ");

  return (
    <h1 aria-label={title} className={`text-ink ${className}`.trim()}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          aria-hidden="true"
          style={{ "--word-delay": `${idx * 55}ms` } as CSSProperties}
          className="bg-title-word inline-block whitespace-nowrap mx-[0.12em]"
        >
          {word}
        </span>
      ))}
    </h1>
  );
}

export function BackgroundPaths({
  title,
  header,
  children,
  className = "",
  titleClassName = "text-5xl sm:text-7xl md:text-8xl font-bold tracking-tighter",
}: {
  title: string;
  header?: ReactNode;
  children?: ReactNode;
  className?: string;
  titleClassName?: string;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  // Defaults to true so SSR and frame 0 render smoothly with zero mount flicker.
  const [inView, setInView] = useState(true);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { rootMargin: "120px 0px", threshold: 0 }
    );
    observer.observe(el);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") setInView(false);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      data-in-view={inView ? "true" : "false"}
      className={`relative flex w-full items-center justify-center overflow-hidden bg-canvas ${className}`}
    >
      {/* Isolated paint layer with smooth radial feathering behind center copy */}
      <div aria-hidden="true" className="bg-paths-stage pointer-events-none absolute inset-0">
        <ContourLayer />
        <ContourLayer mirrored />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 text-center">
        <div className="mx-auto max-w-5xl">
          {header}
          <AnimatedTitle title={title} className={titleClassName} />
          {children}
        </div>
      </div>
    </section>
  );
}
