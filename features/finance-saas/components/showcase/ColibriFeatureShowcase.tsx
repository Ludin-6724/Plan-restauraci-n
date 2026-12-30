"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Mic,
  Play,
  Pointer,
  Repeat,
} from "lucide-react";
import {
  COLIBRI_FEATURE_SHOWCASE,
  COLIBRI_HERO_REEL,
  SHOWCASE_GROUP_META,
  type CaptureMode,
  type FeatureShowcaseId,
  type FeatureShowcaseItem,
  type ShowcaseGroupId,
} from "../../utils/feature-showcase";
import { ColibriFeatureVideo } from "./ColibriFeatureVideo";
import {
  ColibriVideoLightbox,
  type LightboxVideoItem,
} from "./ColibriVideoLightbox";

type FilterGroup = "all" | ShowcaseGroupId;

function formatChapterStamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function CaptureModeBadge({
  mode,
  label,
}: {
  mode: CaptureMode;
  label: string;
}) {
  const Icon = mode === "photo" ? Camera : mode === "voice" ? Mic : Pointer;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-semibold text-ink">
      <Icon size={12} className="text-ink shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function ModeMiniIcon({ mode }: { mode: CaptureMode }) {
  if (mode === "photo") return <Camera size={11} aria-hidden="true" />;
  if (mode === "voice") return <Mic size={11} aria-hidden="true" />;
  return <Pointer size={11} aria-hidden="true" />;
}

export function ColibriFeatureShowcase({
  onStartTrial,
}: {
  onStartTrial?: () => void;
}) {
  const filmstripRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(
    null
  );

  const [activeGroup, setActiveGroup] = useState<FilterGroup>("all");
  const [selectedId, setSelectedId] = useState<FeatureShowcaseId>(
    COLIBRI_FEATURE_SHOWCASE[0]!.id
  );
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [playbackState, setPlaybackState] = useState({
    ratio: 0,
    currentTime: 0,
    duration: COLIBRI_FEATURE_SHOWCASE[0]!.video.durationSec,
  });
  const [seekRequest, setSeekRequest] = useState<{
    timeSec: number;
    token: number;
  } | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    open: boolean;
    mode: "reel" | "filtered";
    initialIndex: number;
  }>({ open: false, mode: "filtered", initialIndex: 0 });

  const filteredItems = useMemo<readonly FeatureShowcaseItem[]>(() => {
    if (activeGroup === "all") return COLIBRI_FEATURE_SHOWCASE;
    return COLIBRI_FEATURE_SHOWCASE.filter(
      (item) => item.showcaseGroup === activeGroup
    );
  }, [activeGroup]);

  const groupCounts = useMemo(() => {
    const counts: Record<FilterGroup, number> = {
      all: COLIBRI_FEATURE_SHOWCASE.length,
      capture: 0,
      accounts: 0,
      planning: 0,
    };
    for (const item of COLIBRI_FEATURE_SHOWCASE) {
      counts[item.showcaseGroup] += 1;
    }
    return counts;
  }, []);

  const activeIndex = useMemo(() => {
    const idx = filteredItems.findIndex((item) => item.id === selectedId);
    return idx >= 0 ? idx : 0;
  }, [filteredItems, selectedId]);

  const activeItem =
    filteredItems[activeIndex] ??
    filteredItems[0] ??
    COLIBRI_FEATURE_SHOWCASE[0]!;

  // Smoothly center active poster ONLY along horizontal scrollLeft (never hijacking vertical page scroll)
  const centerThumbInRail = useCallback((id: FeatureShowcaseId) => {
    const rail = filmstripRef.current;
    if (!rail) return;
    const card = rail.querySelector<HTMLElement>(`[data-thumb-id="${id}"]`);
    if (!card) return;
    const targetLeft =
      card.offsetLeft - rail.clientWidth / 2 + card.offsetWidth / 2;
    const maxScroll = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const clamped = Math.max(0, Math.min(maxScroll, targetLeft));
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    rail.scrollTo({
      left: clamped,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  }, []);

  const selectItem = useCallback(
    (item: FeatureShowcaseItem) => {
      setSelectedId(item.id);
      setSeekRequest(null);
      setPlaybackState({
        ratio: 0,
        currentTime: 0,
        duration: item.video.durationSec,
      });
      centerThumbInRail(item.id);
    },
    [centerThumbInRail]
  );

  const stepSlide = useCallback(
    (delta: -1 | 1) => {
      if (filteredItems.length <= 1) return;
      const nextIdx =
        (activeIndex + delta + filteredItems.length) % filteredItems.length;
      const nextItem = filteredItems[nextIdx];
      if (nextItem) selectItem(nextItem);
    },
    [activeIndex, filteredItems, selectItem]
  );

  const handleGroupChange = (group: FilterGroup) => {
    setActiveGroup(group);
    const nextList =
      group === "all"
        ? COLIBRI_FEATURE_SHOWCASE
        : COLIBRI_FEATURE_SHOWCASE.filter((i) => i.showcaseGroup === group);
    const first = nextList[0];
    if (first) {
      setSelectedId(first.id);
      setSeekRequest(null);
      setPlaybackState({
        ratio: 0,
        currentTime: 0,
        duration: first.video.durationSec,
      });
      if (filmstripRef.current) {
        filmstripRef.current.scrollTo({ left: 0, behavior: "smooth" });
      }
    }
  };

  const scrollFilmstrip = (dir: -1 | 1) => {
    const rail = filmstripRef.current;
    if (!rail) return;
    const step = Math.max(240, Math.round(rail.clientWidth * 0.72));
    rail.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  const handleStageKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.tagName === "INPUT") return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepSlide(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepSlide(-1);
    }
  };

  const handleStageTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const ignore = Boolean(target?.closest("input[type='range']"));
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, ignore };
  };

  const handleStageTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.ignore) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      stepSlide(dx < 0 ? 1 : -1);
    }
  };

  const activeChapterIdx = useMemo(() => {
    let idx = 0;
    for (let i = 0; i < activeItem.chapters.length; i += 1) {
      if (playbackState.currentTime + 0.15 >= activeItem.chapters[i]!.timeSec) {
        idx = i;
      }
    }
    return idx;
  }, [activeItem.chapters, playbackState.currentTime]);

  const lightboxItems = useMemo<readonly LightboxVideoItem[]>(() => {
    if (lightboxState.mode === "reel") {
      return [
        {
          id: COLIBRI_HERO_REEL.id,
          title: COLIBRI_HERO_REEL.title,
          outcome: COLIBRI_HERO_REEL.summary,
          mode: "photo",
          modeLabel: "Resumen 15s",
          video: COLIBRI_HERO_REEL.video,
          chapters: COLIBRI_HERO_REEL.chapters,
        },
      ];
    }
    return filteredItems.map((item) => ({
      id: item.id,
      title: item.title,
      outcome: item.outcome,
      mode: item.mode,
      modeLabel: item.modeLabel,
      examplePhrase: item.examplePhrase,
      previewBadge: item.previewBadge,
      previewResult: item.previewResult,
      video: item.video,
      chapters: item.chapters,
    }));
  }, [filteredItems, lightboxState.mode]);

  return (
    <section
      id="que-puedes-hacer"
      className="scroll-mt-20 border-t border-line py-14 sm:py-20 space-y-6 sm:space-y-8"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-semibold leading-[1.12] tracking-[-0.025em] text-ink text-balance">
            Todo lo que haces con una foto, tu voz o un solo toque.
          </h2>
          <p className="text-sm sm:text-base text-muted leading-relaxed text-pretty max-w-[64ch]">
            Recorre las {COLIBRI_FEATURE_SHOWCASE.length} demostraciones reales
            grabadas dentro de la app actual: toca cualquier capítulo para
            saltar al instante, desliza la línea de tiempo o cambia de función
            desde el slider.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() =>
              setLightboxState({ open: true, mode: "reel", initialIndex: 0 })
            }
            className="btn-secondary min-h-11 sm:min-h-10 px-3.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Film size={14} className="text-success shrink-0" aria-hidden="true" />
            <span>Ver reel rápido (15s)</span>
          </button>

          {onStartTrial && (
            <button
              type="button"
              onClick={onStartTrial}
              className="btn-primary min-h-11 sm:min-h-10 px-4 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Probar con mis propios gastos</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div
        role="tablist"
        aria-label="Filtrar demostraciones en video por categoría"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
      >
        {SHOWCASE_GROUP_META.map((group) => {
          const active = activeGroup === group.id;
          return (
            <button
              key={group.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleGroupChange(group.id)}
              className={`min-h-11 sm:min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface-1 text-muted hover:border-line-strong hover:text-ink"
              }`}
            >
              <span>{group.label}</span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  active ? "opacity-85" : "text-subtle"
                }`}
              >
                {groupCounts[group.id]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Interactive Spotlight Stage (ONLY 1 active <video> mounted at a time) */}
      <div
        tabIndex={0}
        onKeyDown={handleStageKeyDown}
        onTouchStart={handleStageTouchStart}
        onTouchEnd={handleStageTouchEnd}
        aria-label={`Visor interactivo de funciones: ${activeItem.title}. Usa las flechas izquierda y derecha para cambiar de video.`}
        className="rounded-2xl border border-line bg-surface-1 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Phone Video Stage (Left 5 cols on desktop, top on mobile) */}
          <div className="lg:col-span-5 bg-surface p-5 sm:p-7 flex flex-col items-center justify-center border-b lg:border-b-0 lg:border-r border-line">
            <ColibriFeatureVideo
              key={activeItem.id}
              video={activeItem.video}
              title={activeItem.title}
              mode={activeItem.mode}
              chapters={activeItem.chapters}
              fallbackBadge={activeItem.previewBadge}
              fallbackPhrase={activeItem.examplePhrase}
              fallbackResult={activeItem.previewResult}
              loop={!autoAdvance}
              seekRequest={seekRequest}
              onProgressChange={setPlaybackState}
              onEnded={() => {
                if (autoAdvance) {
                  stepSlide(1);
                }
              }}
              onExpand={() =>
                setLightboxState({
                  open: true,
                  mode: "filtered",
                  initialIndex: activeIndex,
                })
              }
            />
          </div>

          {/* Interactive Narrative, Controls & Clickable Synced Chapters (Right 7 cols) */}
          <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              {/* Top Utility Row: Badges + Auto-advance + Slide Arrows */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <CaptureModeBadge
                    mode={activeItem.mode}
                    label={activeItem.modeLabel}
                  />
                  {activeItem.isNew && (
                    <span className="inline-flex items-center rounded-full border border-success-line bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success">
                      Nuevo
                    </span>
                  )}
                  <span className="font-mono text-[11px] text-subtle tabular-nums pl-0.5">
                    {activeItem.video.durationSec}s · Real 2×
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={autoAdvance}
                    onClick={() => setAutoAdvance((v) => !v)}
                    title="Avanzar automáticamente al siguiente video al terminar"
                    className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                      autoAdvance
                        ? "border-success-line bg-success-soft text-success"
                        : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    <Repeat size={12} aria-hidden="true" />
                    <span>Auto-avance</span>
                  </button>

                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepSlide(-1)}
                      aria-label="Video anterior"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                    </button>
                    <span className="font-mono text-xs font-medium text-muted tabular-nums min-w-[3rem] text-center">
                      {activeIndex + 1}/{filteredItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => stepSlide(1)}
                      aria-label="Siguiente video"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                    >
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Title + Outcome + Real Input->Output Readout */}
              <div className="space-y-2.5">
                <h3 className="text-xl sm:text-2xl font-semibold leading-tight tracking-[-0.02em] text-ink text-balance">
                  {activeItem.title}
                </h3>
                <p className="text-sm text-muted leading-relaxed text-pretty max-w-[60ch]">
                  {activeItem.outcome}
                </p>

                <div className="rounded-xl border border-line bg-surface px-3.5 py-2.5 font-mono text-xs tabular-nums space-y-1">
                  <p className="text-ink">{activeItem.examplePhrase}</p>
                  <p className="font-semibold text-success">
                    {activeItem.previewResult}
                  </p>
                </div>
              </div>

              {/* Clickable Synced Chapters */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink">
                    Capítulos interactivos
                  </span>
                  <span className="text-[11px] text-subtle">
                    Toca un paso para saltar en el video
                  </span>
                </div>

                <div className="space-y-2">
                  {activeItem.chapters.map((chapter, idx) => {
                    const isActive = idx === activeChapterIdx;
                    const nextStart =
                      activeItem.chapters[idx + 1]?.timeSec ??
                      playbackState.duration;
                    const span = Math.max(0.5, nextStart - chapter.timeSec);
                    const chapterFill = isActive
                      ? Math.max(
                          0,
                          Math.min(
                            1,
                            (playbackState.currentTime - chapter.timeSec) / span
                          )
                        )
                      : idx < activeChapterIdx
                        ? 1
                        : 0;

                    return (
                      <button
                        key={`${activeItem.id}-ch-${chapter.timeSec}`}
                        type="button"
                        aria-current={isActive ? "step" : undefined}
                        onClick={() =>
                          setSeekRequest((prev) => ({
                            timeSec: chapter.timeSec,
                            token: (prev?.token ?? 0) + 1,
                          }))
                        }
                        className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "border-success-line bg-success-soft/55"
                            : "border-line bg-surface hover:border-line-strong hover:bg-hover"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Play
                              size={11}
                              aria-hidden="true"
                              className={
                                isActive
                                  ? "text-success shrink-0"
                                  : "text-subtle shrink-0"
                              }
                            />
                            <span className="text-xs sm:text-sm font-semibold text-ink truncate">
                              {chapter.label}
                            </span>
                          </span>
                          <span
                            className={`font-mono text-[11px] tabular-nums shrink-0 ${
                              isActive
                                ? "font-semibold text-success"
                                : "text-subtle"
                            }`}
                          >
                            {formatChapterStamp(chapter.timeSec)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted leading-snug">
                          {chapter.detail}
                        </p>

                        {/* Subtle live chapter progress strip */}
                        <span
                          aria-hidden="true"
                          className="block mt-2 h-[2px] w-full rounded-full bg-surface-soft overflow-hidden"
                        >
                          <span
                            className="block h-full rounded-full bg-success transition-[width] duration-150 motion-reduce:transition-none"
                            style={{
                              width: `${Math.round(chapterFill * 100)}%`,
                            }}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Bottom Swipe Hint / Quick CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-xs text-subtle">
              <span>
                Desliza el slider abajo o usa <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[10px] text-ink">←</kbd>{" "}
                <kbd className="rounded border border-line bg-surface px-1 py-0.5 font-mono text-[10px] text-ink">→</kbd>{" "}
                para recorrer todas las funciones.
              </span>
              <button
                type="button"
                onClick={() =>
                  setLightboxState({
                    open: true,
                    mode: "filtered",
                    initialIndex: activeIndex,
                  })
                }
                className="font-semibold text-ink hover:text-muted underline underline-offset-4 cursor-pointer"
              >
                Abrir en pantalla grande
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Horizontal Poster Slider (Filmstrip Rail — lightweight JPGs, 0 extra <video> tags) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted">
            Slider de demostraciones ({filteredItems.length})
          </p>
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollFilmstrip(-1)}
              aria-label="Deslizar miniaturas a la izquierda"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-1 text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => scrollFilmstrip(1)}
              aria-label="Deslizar miniaturas a la derecha"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface-1 text-muted hover:border-line-strong hover:text-ink transition cursor-pointer"
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={filmstripRef}
          role="region"
          aria-label="Carrusel de videos explicativos de Colibrí"
          className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory pb-2 no-scrollbar"
        >
          {filteredItems.map((item) => {
            const isActive = item.id === activeItem.id;
            return (
              <button
                key={item.id}
                type="button"
                data-thumb-id={item.id}
                aria-pressed={isActive}
                onClick={() => selectItem(item)}
                className={`group relative w-[134px] sm:w-[152px] shrink-0 snap-center overflow-hidden rounded-xl border text-left transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActive
                    ? "border-primary bg-surface-raised ring-1 ring-primary/30"
                    : "border-line bg-surface-1 hover:border-line-strong"
                }`}
              >
                <div className="relative aspect-[9/12] w-full overflow-hidden bg-surface">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.video.poster}
                    alt={item.shortLabel}
                    loading="lazy"
                    decoding="async"
                    className={`h-full w-full object-cover object-top transition-transform duration-300 motion-reduce:transition-none ${
                      isActive ? "scale-[1.02]" : "group-hover:scale-[1.03]"
                    }`}
                  />

                  <div className="absolute inset-x-1.5 top-1.5 flex items-center justify-between gap-1">
                    {item.isNew ? (
                      <span className="rounded-full border border-success-line bg-success-soft px-1.5 py-0.5 text-[9px] font-bold text-success">
                        Nuevo
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="rounded-full border border-line-strong bg-canvas/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-ink tabular-nums backdrop-blur-xs">
                      {item.video.durationSec}s
                    </span>
                  </div>
                </div>

                <div className="px-2.5 py-2 space-y-0.5">
                  <div className="flex items-center gap-1 text-[10px] text-subtle">
                    <ModeMiniIcon mode={item.mode} />
                    <span className="truncate">{item.modeLabel}</span>
                  </div>
                  <p
                    className={`text-xs font-semibold truncate ${
                      isActive ? "text-ink" : "text-muted group-hover:text-ink"
                    }`}
                  >
                    {item.shortLabel}
                  </p>
                </div>

                {/* Live synced progress bar along the active thumbnail */}
                <span
                  aria-hidden="true"
                  className="block h-[3px] w-full bg-surface-soft"
                >
                  <span
                    className={`block h-full bg-success transition-[width] duration-150 motion-reduce:transition-none ${
                      isActive ? "opacity-100" : "opacity-0"
                    }`}
                    style={{
                      width: isActive
                        ? `${Math.round(playbackState.ratio * 100)}%`
                        : "0%",
                    }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {lightboxState.open && (
        <ColibriVideoLightbox
          items={lightboxItems}
          initialIndex={lightboxState.initialIndex}
          onClose={() =>
            setLightboxState((prev) => ({ ...prev, open: false }))
          }
          onPrimaryAction={onStartTrial ? () => onStartTrial() : undefined}
          primaryActionLabel={
            onStartTrial ? "Probar con mis propios gastos" : undefined
          }
        />
      )}
    </section>
  );
}
