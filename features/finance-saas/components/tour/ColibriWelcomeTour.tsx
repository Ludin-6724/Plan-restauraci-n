"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  getCachedLatestFinanceOverview,
  openColibriForFinance,
  subscribeLatestFinanceOverview,
} from "@/features/finance/hooks/use-finance-overview";
import { formatMoney, type OnboardingGoal } from "@/features/finance/types";
import { dispatchFinanceShellAction, type FinanceTabId } from "../../navigation";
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
  resolveInitialGuidedStepForGoal,
  shouldAutoStartTour,
  type WelcomeTourStep,
} from "../../utils/welcome-tour-steps";
import {
  disableSamplePreview,
  enableSamplePreview,
} from "../../utils/sample-workspace";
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

function mapPhaseToStage(phase: WelcomeTourPhase | null | undefined): ActiveStage | null {
  if (!phase) return null;
  if (phase === "spotlight") return "spotlight";
  if (phase === "capture") return "capture-prompt";
  return "story";
}

export function ColibriWelcomeTour({
  userId,
  userName,
  isOwner,
  activeTab,
  initialManualPhase = null,
  onNavigateTab,
}: {
  userId: string | null | undefined;
  userName?: string;
  isOwner: boolean;
  activeTab: FinanceTabId;
  initialManualPhase?: WelcomeTourPhase | null;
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

  const [manualStage, setManualStage] = useState<ActiveStage | null>(() =>
    mapPhaseToStage(initialManualPhase)
  );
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

  // Manual replay listener ("Guía y Tour", Help Center, Account Sheet, Setup Wizard)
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

  const recommendedGuidedStep = resolveInitialGuidedStepForGoal(resolvedGoal);

  const freeLiquidityFormatted = useMemo(() => {
    if (!overview?.summary) return null;
    const base = overview.preferences?.base_currency ?? "GTQ";
    return formatMoney(overview.summary.projectedFreeLiquidityInBase, base);
  }, [overview]);

  // Keep in-memory sample workspace active ONLY while spotlighting an empty workspace
  useEffect(() => {
    if (stage === "spotlight" && isEmptyWorkspace) {
      enableSamplePreview();
      return () => {
        disableSamplePreview();
      };
    }
    disableSamplePreview();
  }, [isEmptyWorkspace, stage]);

  const handleTrySpotlightAction = useCallback(
    (step: WelcomeTourStep) => {
      const tryIt = step.tryIt;
      if (!tryIt) return;
      disableSamplePreview();
      void persistCompletion(resolvedGoal);

      if (tryIt.action === "camera") {
        setManualStage("awaiting-real-capture");
        window.requestAnimationFrame(() =>
          openColibriForFinance({ camera: true, onboardingCapture: true })
        );
        return;
      }

      if (tryIt.action === "voice") {
        setManualStage("awaiting-real-capture");
        window.requestAnimationFrame(() =>
          openColibriForFinance({ voice: true, onboardingCapture: true })
        );
        return;
      }

      if (tryIt.action === "instant-query") {
        setManualStage("idle");
        window.requestAnimationFrame(() =>
          openColibriForFinance({
            autoSendPrompt:
              tryIt.prompt ?? "¿Qué tarjeta o pago vence pronto?",
          })
        );
        return;
      }

      setManualStage("idle");
      if (tryIt.action === "tab" && tryIt.tab) {
        onNavigateTab(tryIt.tab);
      } else if (tryIt.action !== "tab") {
        const shellAction = tryIt.action;
        window.requestAnimationFrame(() =>
          dispatchFinanceShellAction(shellAction)
        );
      }
    },
    [onNavigateTab, persistCompletion, resolvedGoal]
  );

  if (stage === "idle" || stage === "awaiting-real-capture") {
    return null;
  }

  if (stage === "story") {
    return (
      <WelcomeStoryModal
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
        goal={resolvedGoal}
        activeTab={activeTab}
        onNavigateTab={onNavigateTab}
        onTryStepAction={handleTrySpotlightAction}
        onComplete={() => {
          disableSamplePreview();
          onNavigateTab("resumen");
          setManualStage("capture-prompt");
        }}
        onSkip={() => {
          disableSamplePreview();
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
      onStartInstantQuery={() => {
        void persistCompletion(resolvedGoal);
        setManualStage("idle");
        window.requestAnimationFrame(() =>
          openColibriForFinance({
            autoSendPrompt: "¿Qué tarjeta o pago vence pronto?",
          })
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
