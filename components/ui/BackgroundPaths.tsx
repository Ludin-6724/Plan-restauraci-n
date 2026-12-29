"use client";

/**
 * Background Paths — adapted from @kokonutd on 21st.dev.
 * Ported to the theme-token system: strokes use `currentColor` (set via className),
 * surfaces use `bg-canvas`, and the title gradient uses `ink`. Respects reduced motion
 * and pauses the path animation while offscreen.
 */

import { motion, useInView, useReducedMotion } from "framer-motion";
import { useRef, type ReactNode } from "react";

type PathDirection = 1 | -1;

const PATH_COUNT = 36;

function buildPaths(position: PathDirection) {
  return Array.from({ length: PATH_COUNT }, (_, i) => ({
    id: i,
    d: `M-${380 - i * 5 * position} -${189 + i * 6}C-${380 - i * 5 * position} -${
      189 + i * 6
    } -${312 - i * 5 * position} ${216 - i * 6} ${152 - i * 5 * position} ${
      343 - i * 6
    }C${616 - i * 5 * position} ${470 - i * 6} ${684 - i * 5 * position} ${
      875 - i * 6
    } ${684 - i * 5 * position} ${875 - i * 6}`,
    width: 0.5 + i * 0.03,
    // Deterministic per-path duration (keeps render pure and SSR-stable).
    duration: 20 + ((i * 7) % 10),
  }));
}

const PATHS: Record<PathDirection, ReturnType<typeof buildPaths>> = {
  1: buildPaths(1),
  [-1]: buildPaths(-1),
};

export function FloatingPaths({
  position,
  className = "",
}: {
  position: PathDirection;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "120px" });
  const reduceMotion = useReducedMotion();
  const animate = inView && !reduceMotion;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      <svg
        className="h-full w-full"
        viewBox="0 0 696 316"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        {PATHS[position].map((path) => (
          <motion.path
            key={path.id}
            d={path.d}
            stroke="currentColor"
            strokeWidth={path.width}
            strokeOpacity={0.1 + path.id * 0.03}
            initial={{ pathLength: 0.3, opacity: 0.6 }}
            animate={
              animate
                ? {
                    pathLength: 1,
                    opacity: [0.3, 0.6, 0.3],
                    pathOffset: [0, 1, 0],
                  }
                : { pathLength: 1, opacity: 0.4 }
            }
            transition={
              animate
                ? {
                    duration: path.duration,
                    repeat: Number.POSITIVE_INFINITY,
                    ease: "linear",
                  }
                : { duration: 0 }
            }
          />
        ))}
      </svg>
    </div>
  );
}

export function AnimatedTitle({
  title,
  className = "",
  letterClassName = "text-ink",
}: {
  title: string;
  className?: string;
  letterClassName?: string;
}) {
  const reduceMotion = useReducedMotion();
  const words = title.split(" ");

  return (
    <h1 aria-label={title} className={className}>
      {words.map((word, wordIndex) => (
        <span
          key={`${word}-${wordIndex}`}
          aria-hidden="true"
          className="inline-block whitespace-nowrap mx-[0.12em]"
        >
          {word.split("").map((letter, letterIndex) => (
            <motion.span
              key={`${wordIndex}-${letterIndex}`}
              initial={reduceMotion ? false : { y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{
                delay: wordIndex * 0.1 + letterIndex * 0.03,
                type: "spring",
                stiffness: 150,
                damping: 25,
              }}
              className={`inline-block ${letterClassName}`}
            >
              {letter}
            </motion.span>
          ))}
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
  pathClassNames = ["text-ink/20", "text-ink/12"],
}: {
  title: string;
  header?: ReactNode;
  children?: ReactNode;
  className?: string;
  titleClassName?: string;
  /** Color classes for the two path layers (forward, reverse). */
  pathClassNames?: [string, string];
}) {
  return (
    <section
      className={`relative flex w-full items-center justify-center overflow-hidden bg-canvas ${className}`}
    >
      <div className="absolute inset-0">
        <FloatingPaths position={1} className={pathClassNames[0]} />
        <FloatingPaths position={-1} className={pathClassNames[1]} />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 text-center">
        {/* No wrapper fade: supporting copy and CTAs paint with the server HTML (LCP). */}
        <div className="mx-auto max-w-5xl">
          {header}
          <AnimatedTitle title={title} className={titleClassName} />
          {children}
        </div>
      </div>
    </section>
  );
}
