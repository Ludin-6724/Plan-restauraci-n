"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  getCachedLatestFinanceOverview,
  openColibriForFinance,
  subscribeLatestFinanceOverview,
} from "@/features/finance/hooks/use-finance-overview";
import { formatMoney, type OnboardingGoal } from "@/features/finance/types";
import type { FinanceTabId } from "../../navigation";
import {
  COLIBRI_OPEN_WELCOME_TOUR_EVENT,
  CURRENT_WELCOME_TOUR_VERSION,
  openColibriSetupWizard,
  readLocalTourCompleted,
  readLocalTourGoal,
  subscribeWelcomeTourStorage,
  writeLocalTourCompleted,
  type WelcomeTourPhase,
} from "../../utils/tour-storage";
import {
  buildTourSteps,
  resolveInitialGuidedStepForGoal,
  shouldAutoStartTour,
} from "../../utils/welcome-tour-steps";
import { FirstRealCaptureStep } from "./FirstRealCaptureStep";
import { TourSpotlight } from "./TourSpotlight";
import { WelcomeStoryModal } from "./WelcomeStoryModal";

type ActiveStage =
  | "idle"
  | "story"
  | "spotlight"
  | "capture-prompt"
  | "awaiting-real-capture"
  | "celebration";

export function ColibriWelcomeTour({
  userId,
  userName,
  isOwner,
  activeTab,
  onNavigateTab,
}: {
  userId: string | null | undefined;
  userName?: string;
  isOwner: boolean;
  activeTab: FinanceTabId;
  onNavigateTab: (tab: FinanceTabId) => void;
}) {
  const overview = useSyncExternalStore(
    subscribeLatestFinanceOverview,
    () => getCachedLatestFinanceOverview(userId),
    () => null
  );

  const localCompleted = useSyncExternalStore(
    subscribeWelcomeTourStorage,
    () => readLocalTourCompleted(userId),
    () => false
  );

  const storedLocalGoal = useSyncExternalStore(
    subscribeWelcomeTourStorage,
    () => readLocalTourGoal(userId),
    () => null
  );

  const [manualStage, setManualStage] = useState<ActiveStage | null>(null);
  const [storyMode, setStoryMode] = useState<"quick" | "full">("quick");
  const [goal, setGoal] = useState<OnboardingGoal>("spending");

  const resolvedGoal: OnboardingGoal =
    overview?.preferences?.onboarding_goal ?? storedLocalGoal ?? goal;

  const isEmptyWorkspace = useMemo(() => {
    if (!overview) return false;
    return (
      overview.accounts.length === 0 &&
      (overview.transactions ?? []).length === 0 &&
      overview.debts.length === 0
    );
  }, [overview]);

  const autoEligible =
    !isOwner &&
    Boolean(userId && overview) &&
    shouldAutoStartTour({
      userId,
      serverCompletedVersion: overview?.preferences?.onboarding_tour_version,
      localCompleted,
      isEmptyWorkspace,
    });

  const stage: ActiveStage = manualStage ?? (autoEligible ? "story" : "idle");

  const persistCompletion = useCallback(
    async (chosenGoal: OnboardingGoal) => {
      if (!userId) return;
      writeLocalTourCompleted(userId, chosenGoal, CURRENT_WELCOME_TOUR_VERSION);
      try {
        await fetch("/api/finance/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            onboarding_tour_version: CURRENT_WELCOME_TOUR_VERSION,
            onboarding_tour_completed_at: new Date().toISOString(),
            onboarding_goal: chosenGoal,
          }),
        });
      } catch {
        /* Local storage guarantees non-repetition even offline */
      }
    },
    [userId]
  );

  const persistGoalOnly = useCallback(
    async (chosenGoal: OnboardingGoal) => {
      if (!userId) return;
      try {
        await fetch("/api/finance/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            onboarding_goal: chosenGoal,
          }),
        });
      } catch {
        /* Best-effort */
      }
    },
    [userId]
  );

  // Manual replay listener ("Repetir tour" from Account Sheet or Help Center)
  useEffect(() => {
    const onManualOpen = (evt: Event) => {
      const detail = (
        evt as CustomEvent<{ startPhase?: WelcomeTourPhase }>
      ).detail;
      const phase = detail?.startPhase ?? "story";
      if (phase === "spotlight") {
        setManualStage("spotlight");
      } else if (phase === "capture") {
        setManualStage("capture-prompt");
      } else {
        setStoryMode("full");
        setManualStage("story");
      }
    };
    window.addEventListener(COLIBRI_OPEN_WELCOME_TOUR_EVENT, onManualOpen);
    return () => {
      window.removeEventListener(COLIBRI_OPEN_WELCOME_TOUR_EVENT, onManualOpen);
    };
  }, []);

  // Listen for real first capture completion when user launched camera/voice from FirstRealCaptureStep
  useEffect(() => {
    if (stage !== "awaiting-real-capture") return;
    const onFinanceUpdated = () => {
      void persistCompletion(resolvedGoal);
      setManualStage("celebration");
    };
    window.addEventListener("bosque:finance-updated", onFinanceUpdated);
    return () => {
      window.removeEventListener("bosque:finance-updated", onFinanceUpdated);
    };
  }, [persistCompletion, resolvedGoal, stage]);

  const steps = useMemo(() => buildTourSteps(resolvedGoal), [resolvedGoal]);
  const recommendedGuidedStep = resolveInitialGuidedStepForGoal(resolvedGoal);

  const freeLiquidityFormatted = useMemo(() => {
    if (!overview?.summary) return null;
    const base = overview.preferences?.base_currency ?? "GTQ";
    return formatMoney(overview.summary.projectedFreeLiquidityInBase, base);
  }, [overview]);

  if (stage === "idle" || stage === "awaiting-real-capture") {
    return null;
  }

  if (stage === "story") {
    return (
      <WelcomeStoryModal
        mode={manualStage === "story" ? storyMode : "quick"}
        userName={userName}
        initialGoal={resolvedGoal}
        onStartSetupWizard={(chosenGoal) => {
          setGoal(chosenGoal);
          void persistCompletion(chosenGoal);
          setManualStage("idle");
          const startStep = resolveInitialGuidedStepForGoal(chosenGoal);
          window.requestAnimationFrame(() =>
            openColibriSetupWizard({ startStep })
          );
        }}
        onStartSpotlight={(chosenGoal) => {
          setGoal(chosenGoal);
          void persistGoalOnly(chosenGoal);
          setManualStage("spotlight");
        }}
        onSkipAll={(chosenGoal) => {
          setGoal(chosenGoal);
          void persistCompletion(chosenGoal);
          setManualStage("idle");
        }}
      />
    );
  }

  if (stage === "spotlight") {
    return (
      <TourSpotlight
        steps={steps}
        activeTab={activeTab}
        onNavigateTab={onNavigateTab}
        onComplete={() => {
          onNavigateTab("resumen");
          setManualStage("capture-prompt");
        }}
        onSkip={() => {
          void persistCompletion(resolvedGoal);
          setManualStage("idle");
        }}
      />
    );
  }

  return (
    <FirstRealCaptureStep
      mode={stage === "celebration" ? "celebration" : "prompt"}
      freeLiquidityFormatted={freeLiquidityFormatted}
      recommendedGuidedStep={recommendedGuidedStep}
      onStartPhotoCapture={() => {
        setManualStage("awaiting-real-capture");
        window.requestAnimationFrame(() =>
          openColibriForFinance({ camera: true, onboardingCapture: true })
        );
      }}
      onStartVoiceCapture={() => {
        setManualStage("awaiting-real-capture");
        window.requestAnimationFrame(() =>
          openColibriForFinance({ voice: true, onboardingCapture: true })
        );
      }}
      onStartGuidedSetup={(startStep) => {
        void persistCompletion(resolvedGoal);
        setManualStage("idle");
        window.requestAnimationFrame(() =>
          openColibriSetupWizard({ startStep })
        );
      }}
      onFinish={() => {
        void persistCompletion(resolvedGoal);
        setManualStage("idle");
      }}
    />
  );
}
