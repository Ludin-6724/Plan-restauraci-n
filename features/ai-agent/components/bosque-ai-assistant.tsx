"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { useData } from "@/lib/data-context";
import { useSaasSession } from "@/features/finance-saas/context/SaasSessionContext";
import {
  buildBosqueCanonicalUrl,
  isColibriHost,
} from "@/lib/pwa/host-manifest";
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lightbulb,
  Mic,
  Pencil,
  PieChart,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Undo2,
  WifiOff,
  X,
} from "lucide-react";
import {
  isLiveCameraSupported,
  shouldPreferNativeCameraInput,
  validateCompressedImageBytes,
  validateRawImageFile,
} from "@/components/media/camera-capture-utils";
import type { GuidedOnboardingStep } from "@/features/finance/hooks/use-finance-overview";
import {
  buildGuidedPostSaveFollowUp,
  buildGuidedStepIntro,
  classifySavedGuidedItem,
  COLIBRI_GUIDE_TOPICS,
  getColibriGuideTopic,
  matchGuidedStepTransitionIntent,
  type ColibriGuideTopicId,
  type GuidedPostSaveContext,
} from "@/features/finance-saas/utils/colibri-guided-tour";
import { openColibriSetupWizard } from "@/features/finance-saas/utils/tour-storage";
import {
  isContextualHintSeen,
  markContextualHintSeen,
  subscribeContextualHints,
} from "@/features/finance-saas/utils/contextual-hints";
import { todayISO } from "@/lib/plan-calendar";
import type {
  AiRequestUsageMeta,
  ChatTurn,
  ReceiptUndoTarget,
} from "../types/envelope";
import {
  BOSQUE_OPERATION_LABELS,
  type AgentContextCatalogs,
  type BosqueAgentEnvelope,
  type BosqueOperation,
  type HydratedFinanceAccountItem,
} from "../types/bosque-operations";
import {
  buildPrefilledMinimumPaymentOperation,
  type CardPaymentFollowUpAction,
} from "../utils/card-payment-reconciliation";
import {
  formatAccountDisplayName,
  formatMoney,
  type FinanceOverviewPayload,
} from "@/features/finance/types";
import {
  interpretLocalFollowUp,
  type BosqueLocalPatch,
} from "../utils/local-fast-path";
import {
  formatDeterministicFinanceReply,
  matchDeterministicFinanceQuery,
} from "../utils/finance-query-fast-path";
import {
  formatDateDividerLabel,
  formatMessageTime,
  getLocalDayKey,
  mergeColibriThreads,
  searchColibriMessages,
} from "../utils/chat-timeline";
import { buildBosqueActionDraft } from "../utils/map-to-domain";
import {
  extractClipboardImagesFromDataTransfer,
  isEditableKeyboardTarget,
  looksLikeSingleImageFilename,
  readClipboardImagesAsync,
} from "../utils/clipboard-image";
import { compressImageForVision } from "../utils/image-compressor";
import {
  clearCloudColibriThread,
  clearPersistedColibriThread,
  computeThreadCloudDigest,
  fetchCloudColibriThread,
  hasTransientColibriMessages,
  loadPersistedColibriThread,
  saveCloudColibriThread,
  savePersistedColibriThread,
  type PersistedChatMessage,
} from "../utils/thread-storage";
import {
  clearLocalChatArchive,
  loadLocalChatArchive,
  saveLocalChatArchive,
} from "../services/chat-history-store";
import { formatUsd } from "../utils/usage-pricing";
import { decodePcm16kWav } from "../utils/voice-audio";
import { getTinyAsrEngine } from "../services/tinyasr-engine";
import {
  clearVoiceNotesForUser,
  loadVoiceNoteAudio,
  saveVoiceNoteAudio,
} from "../services/voice-note-store";
import {
  useVoiceNoteRecorder,
  type RecordedVoiceNote,
} from "../hooks/use-voice-note-recorder";
import {
  ChatComposer,
  type ChatComposerHandle,
  type ComposerPendingImage,
} from "./chat-composer";
import { ColibriChatSearchBar } from "./colibri-chat-search-bar";
import { ColibriMemoryDrawer } from "./colibri-memory-drawer";
import { DraftCard } from "./draft-card";
import { HummingbirdMascot } from "./hummingbird-mascot";
import { MarkdownMessage } from "./markdown-message";
import { VoiceNoteBubble } from "./voice-note-bubble";

const INITIAL_VISIBLE_MESSAGES = 40;
const LOAD_MORE_STEP = 40;

function subscribeOnlineStatus(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", onStoreChange);
  window.addEventListener("offline", onStoreChange);
  return () => {
    window.removeEventListener("online", onStoreChange);
    window.removeEventListener("offline", onStoreChange);
  };
}
const getIsOfflineClient = () =>
  typeof navigator !== "undefined" && navigator.onLine === false;
const getIsOfflineServer = () => false;

function isNetworkOfflineError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (err instanceof TypeError) return true;
  return false;
}

const CLIENT_TIMEOUT_MS = 24_000;

function getTimeAwareStarterPrompts(): string[] {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 11) {
    return [
      "Arranque del día: agenda, pagos y pilares",
      "¿Qué tarjeta o pago vence pronto?",
      "Gasté Q45 en café y desayuno",
      "¿Qué tickets de trading tengo abiertos?",
    ];
  }
  if (hour >= 19 || hour < 5) {
    return [
      "Cierre del día: diario, gastos de hoy y santuario",
      "¿Cuánto llevo gastado este mes por categoría?",
      "¿Con qué tarjeta me conviene comprar hoy?",
      "¿Qué reuniones tengo mañana?",
    ];
  }
  return [
    "Anotar un gasto o ingreso rápido",
    "¿Qué tarjeta vence pronto y cuánto debo?",
    "Resumen de mi agenda y pendientes hoy",
    "¿Cómo van mis inversiones y trading?",
  ];
}

function isColibriDebugEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem("bosque-colibri-debug") === "1";
  } catch {
    return false;
  }
}

interface StarterPromptItem {
  label: string;
  text: string;
  mode: "send" | "prefill";
  icon?: "card" | "chart" | "expense" | "income";
}

const FINANCE_SAAS_STARTER_PROMPTS: StarterPromptItem[] = [
  {
    label: "¿Qué tarjeta o pago vence pronto?",
    text: "¿Qué tarjeta o pago vence pronto?",
    mode: "send",
    icon: "card",
  },
  {
    label: "¿Cuánto llevo gastado este mes?",
    text: "¿Cuánto llevo gastado este mes por categoría?",
    mode: "send",
    icon: "chart",
  },
  {
    label: "Registrar gasto…",
    text: "Gasté Q",
    mode: "prefill",
    icon: "expense",
  },
  {
    label: "Registrar ingreso…",
    text: "Me entraron Q por ",
    mode: "prefill",
    icon: "income",
  },
];

const FINANCE_SAAS_IMAGE_CONTEXT_CHIPS = [
  "Registrar gasto / recibo",
  "Actualizar estado de tarjeta",
  "Actualizar saldo bancario",
] as const;

const IMAGE_CONTEXT_CHIPS = [
  "Registrar gasto / recibo",
  "Registrar trade IBKR",
  "Revisar rentabilidad",
  "Agendar en calendario",
  "Guardar cita de libro",
] as const;

export interface BosqueAiAssistantHandle {
  attachSharedPayload: (payload: { imageDataUrl?: string | null; text?: string | null }) => void;
  startVoice: () => void;
  resetThread: () => void;
  toggleSearch: () => void;
  toggleMemory: () => void;
}

export interface BosqueAiAssistantProps {
  isOpen: boolean;
  autoListenToken: number;
  autoCameraToken?: number;
  onboardingCaptureToken?: number;
  autoPromptRequest?: { token: number; prompt: string } | null;
  guidedOnboardingRequest?: {
    token: number;
    startStep: GuidedOnboardingStep;
    userName?: string;
  } | null;
  onCloseModal: () => void;
  onActivitiesMutated: () => Promise<void>;
  /** Optional imperative handle for header reset, shared media, and voice handoff. */
  apiRef?: RefObject<BosqueAiAssistantHandle | null>;
  /** Optional callback invoked when speech recognition fails; return true to handle UI externally. */
  onVoiceErrorCode?: (code: string) => boolean | void;
  /** Fires on every Gemini usage event so the header Spend Pill increments optimistically. */
  onUsageReported?: (usage: AiRequestUsageMeta) => void;
  /** Notifies host header when thread transitions between empty and populated. */
  onHasMessagesChange?: (hasMessages: boolean) => void;
  /** Notifies host header whether active undoable receipts exist in the thread. */
  onHasUndoableReceiptsChange?: (hasUndoableReceipts: boolean) => void;
  /** Optional card ID from push/NotificationBell deep link (`?confirmMinCard=<id>`) to open a zero-token minimum payment DraftCard. */
  confirmMinCardId?: string | null;
  /** Fires after `confirmMinCardId` has been hydrated into a pre-filled DraftCard. */
  onConfirmMinCardHandled?: () => void;
}

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function applyLocalPatchToOperation(
  op: BosqueOperation,
  patch: BosqueLocalPatch
): BosqueOperation {
  if (
    patch.invalidationUnderlyingPrice !== undefined &&
    op.operation_type === "TRADE_CREATE" &&
    op.trade_create_data
  ) {
    return {
      ...op,
      trade_create_data: {
        ...op.trade_create_data,
        invalidation_underlying_price: patch.invalidationUnderlyingPrice,
      },
    };
  }
  if (
    patch.currentOptionPrice !== undefined &&
    op.operation_type === "TRADE_HEALTH_CHECK" &&
    op.trade_health_data
  ) {
    return {
      ...op,
      trade_health_data: {
        ...op.trade_health_data,
        current_option_price: patch.currentOptionPrice,
      },
    };
  }
  if (patch.minutes !== undefined) {
    if (op.operation_type === "EXERCISE_LOG" && op.exercise_data) {
      return {
        ...op,
        exercise_data: { ...op.exercise_data, minutes: patch.minutes },
      };
    }
    if (op.operation_type === "WORK_SESSION" && op.work_session_data) {
      return {
        ...op,
        work_session_data: { ...op.work_session_data, minutes: patch.minutes },
      };
    }
  }
  if (patch.intensityBefore !== undefined && op.operation_type === "PANIC_LOG" && op.panic_log_data) {
    return {
      ...op,
      panic_log_data: {
        ...op.panic_log_data,
        intensity_before: patch.intensityBefore,
      },
    };
  }
  if (patch.routineStatus && op.operation_type === "ROUTINE_LOG" && op.routine_data) {
    return {
      ...op,
      routine_data: { ...op.routine_data, status: patch.routineStatus },
    };
  }
  if (
    (patch.localTime || patch.allDay) &&
    op.operation_type === "CALENDAR_EVENT" &&
    op.calendar_event_data
  ) {
    const prev = op.calendar_event_data;
    const localDate = prev.local_date || op.date || todayISO();
    const [y, m, d] = localDate.split("-").map(Number);
    const dur = prev.duration_minutes ?? (prev.is_reminder ? 30 : 60);
    let startsAtIso = prev.starts_at_iso;
    let endsAtIso = prev.ends_at_iso;
    if (patch.allDay) {
      startsAtIso = new Date(y!, m! - 1, d!, 0, 0, 0, 0).toISOString();
      endsAtIso = new Date(y!, m! - 1, d!, 23, 59, 0, 0).toISOString();
    } else if (patch.localTime) {
      const [hh, mm] = patch.localTime.split(":").map(Number);
      const startDt = new Date(y!, m! - 1, d!, hh!, mm!, 0, 0);
      startsAtIso = startDt.toISOString();
      endsAtIso = new Date(startDt.getTime() + dur * 60_000).toISOString();
    }
    return {
      ...op,
      date: localDate,
      calendar_event_data: {
        ...prev,
        local_date: localDate,
        local_time: patch.allDay ? null : patch.localTime ?? prev.local_time,
        all_day: Boolean(patch.allDay),
        starts_at_iso: startsAtIso,
        ends_at_iso: endsAtIso,
      },
    };
  }
  if (patch.financeAmount !== undefined) {
    if (op.operation_type === "FINANCE_TX" && op.finance_tx_data) {
      return {
        ...op,
        finance_tx_data: { ...op.finance_tx_data, amount: patch.financeAmount },
      };
    }
    if (op.operation_type === "FINANCE_RECURRING" && op.finance_recurring_data) {
      return {
        ...op,
        finance_recurring_data: {
          ...op.finance_recurring_data,
          amount: patch.financeAmount,
        },
      };
    }
    if (op.operation_type === "FINANCE_INVESTMENT" && op.finance_investment_data) {
      return {
        ...op,
        finance_investment_data: {
          ...op.finance_investment_data,
          amount: patch.financeAmount,
        },
      };
    }
    if (op.operation_type === "FINANCE_DEBT" && op.finance_debt_data) {
      return {
        ...op,
        finance_debt_data: {
          ...op.finance_debt_data,
          amount: patch.financeAmount,
        },
      };
    }
    if (op.operation_type === "FINANCE_RECEIVABLE" && op.finance_receivable_data) {
      return {
        ...op,
        finance_receivable_data: {
          ...op.finance_receivable_data,
          amount: patch.financeAmount,
        },
      };
    }
  }
  return op;
}

const EMPTY_CATALOGS: AgentContextCatalogs = {
  today: "",
  trades: [],
  alerts: [],
  routineItems: [],
  books: [],
  coolOffActive: false,
  coolOffReason: "",
  maxRiskPerTradeUsd: 200,
};

export function BosqueAiAssistant({
  isOpen,
  autoListenToken,
  autoCameraToken = 0,
  onboardingCaptureToken = 0,
  autoPromptRequest,
  guidedOnboardingRequest,
  onCloseModal,
  onActivitiesMutated,
  apiRef,
  onVoiceErrorCode,
  onUsageReported,
  onHasMessagesChange,
  onHasUndoableReceiptsChange,
  confirmMinCardId = null,
  onConfirmMinCardHandled,
}: BosqueAiAssistantProps) {
  const router = useRouter();
  const { user } = useData();
  const {
    session: saasSession,
    isColibriSaasMode,
    refreshSession: refreshSaasSession,
    openPlanModal,
  } = useSaasSession();
  const isSaasCustomer = Boolean(saasSession && !saasSession.isOwner);
  const isSaasSurface = isColibriSaasMode || isSaasCustomer;
  const userId = user?.id ?? null;
  const chatGesturesHintSeen = useSyncExternalStore(
    subscribeContextualHints,
    () => isContextualHintSeen(userId, "chat-whatsapp-gestures"),
    () => true
  );
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const userAbortedRef = useRef(false);
  const lightboxDialogRef = useRef<HTMLDialogElement | null>(null);
  const lightboxPrevFocusRef = useRef<HTMLElement | null>(null);
  const composerActionsRef = useRef<ChatComposerHandle | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const localEditedRef = useRef(false);
  const skipNextCloudSaveRef = useRef(true);
  const cloudSaveTimerRef = useRef<number | null>(null);
  const archiveSaveTimerRef = useRef<number | null>(null);
  const lastCloudDigestRef = useRef<string>("");
  const flushingQueueRef = useRef(false);
  const isOffline = useSyncExternalStore(
    subscribeOnlineStatus,
    getIsOfflineClient,
    getIsOfflineServer
  );

  const [messages, setMessages] = useState<PersistedChatMessage[]>(() =>
    loadPersistedColibriThread(userId).messages
  );
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_MESSAGES);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchIdx, setActiveSearchIdx] = useState(0);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [catalogs, setCatalogs] = useState<AgentContextCatalogs>(() => ({
    ...EMPTY_CATALOGS,
    today: todayISO(),
  }));
  const [activeDraftMsgId, setActiveDraftMsgId] = useState<string | null>(null);
  const [inputText, setInputText] = useState("");
  const [pendingImages, setPendingImages] = useState<ComposerPendingImage[]>([]);
  const [isCompressingImages, setIsCompressingImages] = useState(false);
  const [showCameraQuickCta, setShowCameraQuickCta] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzingHasImage, setAnalyzingHasImage] = useState(false);
  const [analyzingStage, setAnalyzingStage] = useState(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [editingReceiptId, setEditingReceiptId] = useState<string | null>(null);
  const [editingReceiptBalance, setEditingReceiptBalance] = useState<string>("");
  const [savingReceiptId, setSavingReceiptId] = useState<string | null>(null);
  const [batchConfirming, setBatchConfirming] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lastUsage, setLastUsage] = useState<AiRequestUsageMeta | null>(null);
  const [guidedStep, setGuidedStep] = useState<GuidedOnboardingStep | "done" | null>(null);
  const [guidedCardAdded, setGuidedCardAdded] = useState(false);
  const [seenGuideTopics, setSeenGuideTopics] = useState<ColibriGuideTopicId[]>([]);
  const [proactiveDueCards, setProactiveDueCards] = useState<HydratedFinanceAccountItem[]>([]);
  const [proactiveLiquidAccounts, setProactiveLiquidAccounts] = useState<HydratedFinanceAccountItem[]>([]);
  const [proactiveFxRates, setProactiveFxRates] = useState<Record<string, number>>({ USD: 7.75 });
  const [dismissedCardReminderKeys, setDismissedCardReminderKeys] = useState<string[]>([]);
  const handledConfirmMinCardRef = useRef<string | null>(null);

  const loadProactiveCardReminders = useCallback(
    async (explicitCardId?: string | null) => {
      if (!userId) return;
      try {
        const params = new URLSearchParams({
          clientDate: todayISO(),
          clientTimezoneOffsetMin: String(new Date().getTimezoneOffset()),
        });
        if (explicitCardId) params.set("cardId", explicitCardId);
        const res = await fetch(`/api/ai/card-reminders?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          today?: string;
          baseCurrency?: string;
          fxRates?: Record<string, number>;
          dueCards?: HydratedFinanceAccountItem[];
          requestedCard?: HydratedFinanceAccountItem | null;
          liquidAccounts?: HydratedFinanceAccountItem[];
        };
        const dueCards = Array.isArray(json.dueCards) ? json.dueCards : [];
        const liquidAccounts = Array.isArray(json.liquidAccounts) ? json.liquidAccounts : [];
        const fxRates = json.fxRates ?? { USD: 7.75 };
        const baseCurrency = json.baseCurrency ?? "GTQ";
        const reminderToday = json.today ?? todayISO();

        setProactiveDueCards(dueCards);
        setProactiveLiquidAccounts(liquidAccounts);
        setProactiveFxRates(fxRates);

        // Merge hydrated cards & liquid accounts into local catalogs so zero-token drafts render complete details
        const mergedAccountsMap = new Map<string, HydratedFinanceAccountItem>();
        for (const a of liquidAccounts) mergedAccountsMap.set(a.id, a);
        for (const c of dueCards) mergedAccountsMap.set(c.id, c);
        if (json.requestedCard) mergedAccountsMap.set(json.requestedCard.id, json.requestedCard);

        if (mergedAccountsMap.size > 0) {
          setCatalogs((prev) => {
            const existingFinance = prev.finance;
            const combinedMap = new Map<string, HydratedFinanceAccountItem>();
            for (const a of existingFinance?.accounts ?? []) combinedMap.set(a.id, a);
            for (const [id, a] of mergedAccountsMap.entries()) combinedMap.set(id, a);
            return {
              ...prev,
              today: reminderToday,
              finance: {
                baseCurrency,
                fxRates,
                accounts: [...combinedMap.values()],
                recurring: existingFinance?.recurring ?? [],
                investments: existingFinance?.investments ?? [],
                debts: existingFinance?.debts ?? [],
                receivables: existingFinance?.receivables ?? [],
                recentTransactions: existingFinance?.recentTransactions ?? [],
                summaryLines: existingFinance?.summaryLines ?? [],
              },
            };
          });
        }

        // Handle push / NotificationBell deep-link (`?confirmMinCard=<id>`) with ZERO AI tokens
        if (
          explicitCardId &&
          json.requestedCard &&
          handledConfirmMinCardRef.current !== explicitCardId
        ) {
          handledConfirmMinCardRef.current = explicitCardId;
          const op = buildPrefilledMinimumPaymentOperation({
            card: json.requestedCard,
            liquidAccounts,
            today: reminderToday,
            fxRates,
          });
          const draftId = makeId();
          localEditedRef.current = true;
          setMessages((prev) => [
            ...prev,
            {
              id: draftId,
              kind: "draft",
              operation: op,
            },
          ]);
          setActiveDraftMsgId(draftId);
          onConfirmMinCardHandled?.();
        }
      } catch {
        /* non-blocking proactive hydration */
      }
    },
    [onConfirmMinCardHandled, userId]
  );

  // Hydrate proactive card minimum reminders when Colibrí opens
  useEffect(() => {
    if (!isOpen || !userId || guidedStep) return;
    void loadProactiveCardReminders(confirmMinCardId);
  }, [confirmMinCardId, guidedStep, isOpen, loadProactiveCardReminders, userId]);

  const handleOpenProactiveMinimumDraft = useCallback(
    (card: HydratedFinanceAccountItem) => {
      const op = buildPrefilledMinimumPaymentOperation({
        card,
        liquidAccounts: proactiveLiquidAccounts,
        today: catalogs.today || todayISO(),
        fxRates: proactiveFxRates,
      });
      const draftId = makeId();
      localEditedRef.current = true;
      setMessages((prev) => [
        ...prev,
        {
          id: draftId,
          kind: "draft",
          operation: op,
        },
      ]);
      setActiveDraftMsgId(draftId);
    },
    [catalogs.today, proactiveFxRates, proactiveLiquidAccounts]
  );

  const handleDismissCardReminder = useCallback(
    (card: HydratedFinanceAccountItem) => {
      const key = `${card.id}:${card.nextDueDate ?? "nodate"}:${todayISO()}`;
      setDismissedCardReminderKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      try {
        window.localStorage.setItem(`colibri:min-reminder-dismissed:${key}`, "1");
      } catch {
        /* ignore */
      }
    },
    []
  );

  const visibleProactiveDueCards = useMemo(() => {
    if (guidedStep) return [];
    const today = todayISO();
    return proactiveDueCards.filter((card) => {
      const key = `${card.id}:${card.nextDueDate ?? "nodate"}:${today}`;
      if (dismissedCardReminderKeys.includes(key)) return false;
      try {
        if (
          typeof window !== "undefined" &&
          window.localStorage.getItem(`colibri:min-reminder-dismissed:${key}`) === "1"
        ) {
          return false;
        }
      } catch {
        /* ignore */
      }
      return true;
    });
  }, [dismissedCardReminderKeys, guidedStep, proactiveDueCards]);

  // Hydrate local IndexedDB archive (up to 500 msgs) + cloud thread (30 msgs) with non-destructive merge
  useEffect(() => {
    if (!userId || hydratedUserIdRef.current === userId) return;
    hydratedUserIdRef.current = userId;
    let cancelled = false;
    const localQuick = loadPersistedColibriThread(userId);

    void (async () => {
      const [archive, cloud] = await Promise.all([
        loadLocalChatArchive(userId),
        fetchCloudColibriThread(),
      ]);
      if (cancelled) return;

      const localCombined = mergeColibriThreads(
        archive.messages,
        localQuick.messages
      );
      const cloudMessages = cloud?.messages ?? [];
      if (cloudMessages.length > 0) {
        lastCloudDigestRef.current = computeThreadCloudDigest(cloudMessages);
      }

      const merged = mergeColibriThreads(localCombined, cloudMessages);
      if (merged.length === 0) return;

      skipNextCloudSaveRef.current = true;
      setMessages((prev) => {
        const finalMerged = localEditedRef.current
          ? mergeColibriThreads(merged, prev)
          : merged;
        savePersistedColibriThread(finalMerged, userId);
        void saveLocalChatArchive(finalMerged, userId);
        return finalMerged;
      });

      const mergedDigest = computeThreadCloudDigest(merged);
      if (
        !hasTransientColibriMessages(merged) &&
        mergedDigest !== lastCloudDigestRef.current
      ) {
        lastCloudDigestRef.current = mergedDigest;
        void saveCloudColibriThread(merged);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Persist thread cleanly on message mutations:
  // - localStorage: instant 30-msg sync cache
  // - IndexedDB: up to 500-msg local-first archive (debounced 400ms, 0 Postgres cost)
  // - Supabase agent_threads: debounced 800ms, skipped on transient states or identical digest
  useEffect(() => {
    if (userId) {
      savePersistedColibriThread(messages, userId);
      if (archiveSaveTimerRef.current) {
        window.clearTimeout(archiveSaveTimerRef.current);
      }
      archiveSaveTimerRef.current = window.setTimeout(() => {
        archiveSaveTimerRef.current = null;
        void saveLocalChatArchive(messages, userId);
      }, 400);
    }
    onHasMessagesChange?.(messages.length > 0);
    onHasUndoableReceiptsChange?.(
      messages.some((m) => m.kind === "receipt" && !m.undone)
    );

    if (!userId) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }

    if (hasTransientColibriMessages(messages)) {
      return;
    }

    const nextDigest = computeThreadCloudDigest(messages);
    if (nextDigest === lastCloudDigestRef.current) {
      return;
    }

    if (cloudSaveTimerRef.current) {
      window.clearTimeout(cloudSaveTimerRef.current);
    }
    cloudSaveTimerRef.current = window.setTimeout(() => {
      cloudSaveTimerRef.current = null;
      lastCloudDigestRef.current = nextDigest;
      void saveCloudColibriThread(messages);
    }, 800);

    return () => {
      if (cloudSaveTimerRef.current) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }
      if (archiveSaveTimerRef.current) {
        window.clearTimeout(archiveSaveTimerRef.current);
        archiveSaveTimerRef.current = null;
      }
    };
  }, [messages, userId, onHasMessagesChange, onHasUndoableReceiptsChange]);

  // Keep native top-layer lightbox <dialog> synced with lightboxImageUrl and restore focus on close
  useEffect(() => {
    const dialog = lightboxDialogRef.current;
    if (!dialog) return;
    if (lightboxImageUrl) {
      if (!dialog.open) {
        lightboxPrevFocusRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
      const prev = lightboxPrevFocusRef.current;
      lightboxPrevFocusRef.current = null;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus({ preventScroll: true }));
      }
    }
  }, [lightboxImageUrl]);

  // Staged progress label while waiting for Gemini (1.3s stage transition)
  useEffect(() => {
    if (!isAnalyzing) {
      setAnalyzingStage(0);
      return;
    }
    const timer = window.setTimeout(() => setAnalyzingStage(1), 1300);
    return () => window.clearTimeout(timer);
  }, [isAnalyzing]);

  // Derive open draft queue (max 5 active drafts)
  const openDraftMessages = useMemo(
    () =>
      messages
        .filter(
          (m): m is Extract<PersistedChatMessage, { kind: "draft" }> =>
            m.kind === "draft" && !m.dismissed && !m.confirmed
        )
        .slice(-5),
    [messages]
  );

  const resolvedActiveDraftId = useMemo(() => {
    if (openDraftMessages.length === 0) return null;
    if (
      activeDraftMsgId &&
      openDraftMessages.some((m) => m.id === activeDraftMsgId)
    ) {
      return activeDraftMsgId;
    }
    return openDraftMessages[openDraftMessages.length - 1]!.id;
  }, [activeDraftMsgId, openDraftMessages]);

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (!el) return;
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (smooth && !prefersReduced) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      setShowScrollDown(false);
    });
  }, []);

  useEffect(() => {
    scrollToBottom(false);
  }, [messages.length, isAnalyzing, scrollToBottom]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 120);
  }, []);

  const notifyDomainUpdated = useCallback(
    async (
      domain: "trading" | "activities" | "calendar" | "finance" | "responsibilities"
    ) => {
      if (domain === "trading") {
        window.dispatchEvent(new CustomEvent("bosque:trading-updated"));
      } else if (domain === "calendar") {
        window.dispatchEvent(new CustomEvent("bosque:calendar-updated"));
      } else if (domain === "finance") {
        window.dispatchEvent(new CustomEvent("bosque:finance-updated"));
      } else if (domain === "responsibilities") {
        window.dispatchEvent(new CustomEvent("bosque:responsibilities-updated"));
      } else {
        await onActivitiesMutated();
      }
    },
    [onActivitiesMutated]
  );

  const handleConfirmDraft = useCallback(
    async (draftMsgId: string, overrideOp?: BosqueOperation): Promise<boolean> => {
      const targetMsg = messages.find(
        (m): m is Extract<PersistedChatMessage, { kind: "draft" }> =>
          m.id === draftMsgId && m.kind === "draft"
      );
      const op = overrideOp ?? targetMsg?.operation;
      if (!op) return false;

      setExecutingId(draftMsgId);
      try {
        const res = await fetch("/api/ai/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            operation: op,
            clientDate: todayISO(),
            clientTimezoneOffsetMin: new Date().getTimezoneOffset(),
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          receiptTitle?: string;
          receiptDetail?: string;
          detailLines?: string[];
          undoTarget?: ReceiptUndoTarget;
          domainRefresh?: "trading" | "activities" | "calendar" | "finance" | "responsibilities";
          domainHref?: string;
          catalogs?: AgentContextCatalogs;
          advisorUsage?: AiRequestUsageMeta;
          followUpNote?: string | null;
          followUpActions?: CardPaymentFollowUpAction[];
        };

        if (!res.ok || !payload.undoTarget) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              kind: "error",
              text: payload.error || "No se pudo guardar esta operación.",
            },
          ]);
          return false;
        }

        if (payload.catalogs) {
          setCatalogs(payload.catalogs);
        }
        if (payload.advisorUsage) {
          onUsageReported?.(payload.advisorUsage);
        }

        const nextGuidedMessages: PersistedChatMessage[] = [];
        if (guidedStep) {
          const savedItem = classifySavedGuidedItem({
            operationType: op.operation_type,
            accountType:
              op.operation_type === "FINANCE_ACCOUNT"
                ? op.finance_account_data?.account_type ??
                  (op.finance_account_data?.last4 ? "credit_card" : null)
                : null,
            receiptTitle: payload.receiptTitle,
            undoKind: payload.undoTarget?.kind,
          });
          const activeAccounts =
            (payload.catalogs ?? catalogs).finance?.accounts ?? [];
          const hasBank =
            savedItem.kind === "liquid_bank" ||
            activeAccounts.some(
              (a) =>
                a.accountType === "checking" || a.accountType === "savings"
            ) ||
            messages.some(
              (m) =>
                m.kind === "receipt" &&
                !m.undone &&
                classifySavedGuidedItem({
                  receiptTitle: m.title,
                  undoKind: m.undoTarget?.kind,
                }).kind === "liquid_bank"
            );
          const hasCash =
            savedItem.kind === "liquid_cash" ||
            activeAccounts.some((a) => a.accountType === "cash") ||
            messages.some(
              (m) =>
                m.kind === "receipt" &&
                !m.undone &&
                classifySavedGuidedItem({
                  receiptTitle: m.title,
                  undoKind: m.undoTarget?.kind,
                }).kind === "liquid_cash"
            );
          const privacyAlreadyShown = messages.some(
            (m) =>
              m.kind === "assistant" && m.text.includes("100% confidenciales")
          );
          const followUpCtx: GuidedPostSaveContext = {
            hasBank,
            hasCash,
            savedDetail: payload.receiptDetail ?? null,
            privacyAlreadyShown,
          };
          const followUp = buildGuidedPostSaveFollowUp(
            guidedStep,
            savedItem,
            followUpCtx
          );
          if (followUp) {
            if (followUp.markCardAdded) setGuidedCardAdded(true);
            nextGuidedMessages.push({
              id: makeId(),
              kind: "assistant",
              text: followUp.message,
            });
          }
        }

        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === draftMsgId && m.kind === "draft"
              ? { ...m, operation: op, confirmed: true }
              : m
          ),
          {
            id: makeId(),
            kind: "receipt",
            createdAt: Date.now(),
            title: payload.receiptTitle || "Operación guardada",
            detail: payload.receiptDetail || "",
            detailLines: payload.detailLines || [],
            undoTarget: payload.undoTarget!,
            domainHref: payload.domainHref,
            followUpNote: payload.followUpNote ?? null,
            followUpActions: payload.followUpActions,
          },
          ...nextGuidedMessages,
        ]);

        if (payload.domainRefresh) {
          await notifyDomainUpdated(payload.domainRefresh);
          if (payload.domainRefresh === "finance") {
            void loadProactiveCardReminders();
          }
        }
        return true;
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "error",
            text:
              err instanceof Error
                ? err.message
                : "Error de red al confirmar la operación.",
          },
        ]);
        return false;
      } finally {
        setExecutingId(null);
      }
    },
    [catalogs, guidedStep, loadProactiveCardReminders, messages, notifyDomainUpdated, onUsageReported]
  );

  const handleConfirmAllReady = useCallback(async () => {
    const readyDrafts = openDraftMessages.filter((m) =>
      buildBosqueActionDraft(m.operation, catalogs, catalogs.today).isReadyToConfirm
    );
    if (readyDrafts.length === 0) return;

    setBatchConfirming(true);
    try {
      for (const draft of readyDrafts) {
        const ok = await handleConfirmDraft(draft.id, draft.operation);
        if (!ok) break;
      }
    } finally {
      setBatchConfirming(false);
    }
  }, [catalogs, handleConfirmDraft, openDraftMessages]);

  const handleUndoReceipt = useCallback(
    async (receiptMsgId: string, undoTarget: ReceiptUndoTarget) => {
      setUndoingId(receiptMsgId);
      try {
        const res = await fetch("/api/ai/undo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ undoTarget }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          domainRefresh?: "trading" | "activities" | "calendar" | "finance" | "responsibilities";
        };
        if (!res.ok) {
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              kind: "error",
              text: payload.error || "No se pudo deshacer la operación.",
            },
          ]);
          return;
        }
        setMessages((prev) =>
          prev.map((m) =>
            m.id === receiptMsgId && m.kind === "receipt"
              ? { ...m, undone: true }
              : m
          )
        );
        if (payload.domainRefresh) {
          await notifyDomainUpdated(payload.domainRefresh);
          if (payload.domainRefresh === "finance") {
            void loadProactiveCardReminders();
          }
        }
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "error",
            text:
              err instanceof Error
                ? err.message
                : "Error de red al deshacer la operación.",
          },
        ]);
      } finally {
        setUndoingId(null);
      }
    },
    [loadProactiveCardReminders, notifyDomainUpdated]
  );

  const handlePatchDraft = useCallback(
    (draftMsgId: string, nextOp: BosqueOperation) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === draftMsgId && m.kind === "draft"
            ? { ...m, operation: nextOp }
            : m
        )
      );
    },
    []
  );

  const handleDiscardDraft = useCallback((draftMsgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === draftMsgId && m.kind === "draft"
          ? { ...m, dismissed: true }
          : m
      )
    );
  }, []);

  const handleRestoreDraft = useCallback((draftMsgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === draftMsgId && m.kind === "draft"
          ? { ...m, dismissed: false }
          : m
      )
    );
    setActiveDraftMsgId(draftMsgId);
  }, []);

  const handleStopAnalyzing = useCallback(() => {
    userAbortedRef.current = true;
    abortRef.current?.abort();
  }, []);

  const handleOpenManual = useCallback(
    (href: string) => {
      onCloseModal();
      const normalizedHref =
        isSaasCustomer && (href === "/calendario" || href.startsWith("/calendario?"))
          ? href.includes("?")
            ? `/finanzas?tab=calendario&${href.slice(href.indexOf("?") + 1)}`
            : "/finanzas?tab=calendario"
          : href;
      if (
        typeof window !== "undefined" &&
        isColibriHost(window.location.host) &&
        normalizedHref.startsWith("/") &&
        !normalizedHref.startsWith("/colibri")
      ) {
        const canonical = buildBosqueCanonicalUrl(normalizedHref);
        const opened = window.open(canonical, "_blank", "noopener,noreferrer");
        if (!opened) {
          window.location.assign(canonical);
        }
        return;
      }
      router.push(normalizedHref);
    },
    [isSaasCustomer, onCloseModal, router]
  );

  const buildTrimmedHistory = useCallback(
    (excludeMsgId?: string): ChatTurn[] => {
      let startIdx = 0;
      if (openDraftMessages.length === 0) {
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          if (messages[i]?.kind === "receipt") {
            startIdx = i + 1;
            break;
          }
        }
      }

      const turns: ChatTurn[] = [];
      for (let i = startIdx; i < messages.length; i += 1) {
        const m = messages[i]!;
        if (excludeMsgId && m.id === excludeMsgId) continue;
        if (m.kind === "user") {
          const clean = m.text.trim();
          if (clean.length > 0) {
            turns.push({ role: "user", text: clean.slice(0, 580) });
          }
        } else if (m.kind === "assistant") {
          turns.push({ role: "assistant", text: m.text.slice(0, 580) });
        }
      }
      return turns.slice(-6);
    },
    [messages, openDraftMessages.length]
  );

  const sendMessage = useCallback(
    async (
      rawText: string,
      explicitImageDataUrls?: string[] | null,
      options?: { existingUserMsgId?: string }
    ) => {
      const existingUserMsgId = options?.existingUserMsgId;
      const text = rawText.trim();
      const imagesToSend =
        explicitImageDataUrls !== undefined
          ? explicitImageDataUrls ?? []
          : pendingImages.map((img) => img.dataUrl);
      const hasImagesToSend = imagesToSend.length > 0;
      if (!text && !hasImagesToSend) return;
      localEditedRef.current = true;
      const effectiveMessage =
        text ||
        (isSaasCustomer
          ? imagesToSend.length > 1
            ? `Analiza estas ${imagesToSend.length} capturas juntas de estados de cuenta, tarjetas o recibos financieros. Si corresponden a la misma tarjeta o cuenta bancaria, fusiona todos los campos (deuda, disponible, corte, pago contado, pago mínimo y límite) en una sola operación FINANCE_ACCOUNT.`
            : "Analiza este recibo, factura, voucher o captura bancaria y prepárame la operación financiera correspondiente."
          : imagesToSend.length > 1
            ? `Analiza estas ${imagesToSend.length} capturas juntas. Si son partes desplazadas (scroll) de la misma tarjeta o estado de cuenta bancario, fusiona todos los campos (deuda, disponible, corte, pago contado, pago mínimo y límite) en una sola operación FINANCE_ACCOUNT; si son distintas posiciones de IBKR o recibos, clasifica cada una en el módulo correcto.`
            : "Analiza esta imagen y clasifícala en el módulo correcto de Bosque (recibo, factura, voucher o estado de cuenta para finanzas; captura IBKR para trading; invitación/cita/vuelo para calendario; página o cita para libro; o pasaje/bosquejo para idea de prédica).");

      const userMsgId = existingUserMsgId ?? makeId();
      const nowTs = Date.now();

      const appendOrUpdateUserMessage = (
        prev: PersistedChatMessage[],
        extraMessages: PersistedChatMessage[] = [],
        deliveryStatus: "sent" | "queued" = "sent"
      ): PersistedChatMessage[] => {
        if (existingUserMsgId) {
          const updated = prev.map((m) =>
            m.id === existingUserMsgId && m.kind === "user"
              ? {
                  ...m,
                  text: effectiveMessage,
                  createdAt: m.createdAt ?? nowTs,
                  deliveryStatus,
                  queuedImageDataUrls:
                    deliveryStatus === "queued" && imagesToSend.length > 0
                      ? imagesToSend
                      : undefined,
                  ...(m.voiceNote
                    ? {
                        voiceNote: {
                          ...m.voiceNote,
                          status: "ready" as const,
                          downloadProgress: undefined,
                          errorMessage: undefined,
                        },
                      }
                    : {}),
                }
              : m
          );
          return [...updated, ...extraMessages];
        }
        return [
          ...prev,
          {
            id: userMsgId,
            kind: "user" as const,
            text: effectiveMessage,
            createdAt: nowTs,
            hadImage: hasImagesToSend,
            imagePreviewUrl: imagesToSend[0] ?? null,
            imagePreviewUrls: imagesToSend.length > 1 ? imagesToSend : undefined,
            deliveryStatus,
            queuedImageDataUrls:
              deliveryStatus === "queued" && imagesToSend.length > 0
                ? imagesToSend
                : undefined,
          },
          ...extraMessages,
        ];
      };

      setVoiceError(null);
      if (!existingUserMsgId) {
        setInputText("");
        setPendingImages([]);
      }

      // 0) Zero-quota local step transition when user confirms finishing the current guided step
      if (guidedStep && !resolvedActiveDraftId && !hasImagesToSend) {
        const nextStep = matchGuidedStepTransitionIntent(guidedStep, effectiveMessage);
        if (nextStep) {
          localEditedRef.current = true;
          setGuidedStep(nextStep);
          setMessages((prev) =>
            appendOrUpdateUserMessage(prev, [
              {
                id: makeId(),
                kind: "assistant",
                text: buildGuidedStepIntro(nextStep),
                createdAt: Date.now(),
              },
            ])
          );
          return;
        }
      }

      // 1) Local <5ms fast-path ONLY when an active draft exists and NO image is attached
      if (resolvedActiveDraftId && !hasImagesToSend) {
        const activeDraftMsg = openDraftMessages.find(
          (m) => m.id === resolvedActiveDraftId
        );
        if (activeDraftMsg) {
          const fast = interpretLocalFollowUp(effectiveMessage, {
            activeOperationType: activeDraftMsg.operation.operation_type,
          });
          if (fast.action === "cancel") {
            setMessages((prev) =>
              appendOrUpdateUserMessage(prev, [
                {
                  id: makeId(),
                  kind: "assistant",
                  text: fast.summary || "Borrador descartado.",
                  createdAt: Date.now(),
                },
              ])
            );
            handleDiscardDraft(activeDraftMsg.id);
            return;
          }
          if (fast.action === "modify") {
            if (existingUserMsgId) {
              setMessages((prev) => appendOrUpdateUserMessage(prev));
            }
            const mapped = buildBosqueActionDraft(
              activeDraftMsg.operation,
              catalogs,
              catalogs.today
            );
            handleOpenManual(mapped.manualHref);
            return;
          }
          if (fast.action === "patch" && fast.patch) {
            const patched = applyLocalPatchToOperation(
              activeDraftMsg.operation,
              fast.patch
            );
            setMessages((prev) =>
              appendOrUpdateUserMessage(prev, [
                {
                  id: makeId(),
                  kind: "assistant",
                  text: fast.summary || "Borrador actualizado.",
                  createdAt: Date.now(),
                },
              ])
            );
            handlePatchDraft(activeDraftMsg.id, patched);
            return;
          }
          if (fast.action === "confirm") {
            const nextOp = fast.patch
              ? applyLocalPatchToOperation(activeDraftMsg.operation, fast.patch)
              : activeDraftMsg.operation;
            setMessages((prev) => appendOrUpdateUserMessage(prev));
            if (fast.patch) handlePatchDraft(activeDraftMsg.id, nextOp);
            await handleConfirmDraft(activeDraftMsg.id, nextOp);
            return;
          }
        }
      }

      // 1.5) WhatsApp-style Offline Queue: if disconnected, hold the bubble cleanly and auto-send on reconnect
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setMessages((prev) => appendOrUpdateUserMessage(prev, [], "queued"));
        return;
      }

      // 1.75) Deterministic 0-token financial query fast-path (<180ms, zero Gemini quota)
      if (!hasImagesToSend && !resolvedActiveDraftId && !guidedStep) {
        const deterministicIntent = matchDeterministicFinanceQuery(effectiveMessage);
        if (deterministicIntent) {
          setMessages((prev) => appendOrUpdateUserMessage(prev, [], "sent"));
          setAnalyzingHasImage(false);
          setIsAnalyzing(true);
          try {
            const today = todayISO();
            const res = await fetch(
              `/api/finance/overview?today=${encodeURIComponent(today)}&month=${encodeURIComponent(today.slice(0, 7))}`,
              { cache: "no-store" }
            );
            if (res.ok) {
              const overview = (await res.json()) as FinanceOverviewPayload;
              const instantReply = formatDeterministicFinanceReply(
                deterministicIntent,
                overview
              );
              setMessages((prev) => [
                ...prev,
                {
                  id: makeId(),
                  kind: "assistant",
                  text: instantReply,
                  createdAt: Date.now(),
                  instantZeroQuota: true,
                },
              ]);
              setIsAnalyzing(false);
              return;
            }
          } catch (fastErr) {
            if (isNetworkOfflineError(fastErr)) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === userMsgId && m.kind === "user"
                    ? { ...m, deliveryStatus: "queued" as const }
                    : m
                )
              );
              setIsAnalyzing(false);
              return;
            }
            // Fall through cleanly to Gemini router if overview endpoint returned an unexpected error
          } finally {
            setIsAnalyzing(false);
          }
        }
      }

      // 2) Remote Gemini Multi-Intent Router with 24s client AbortController
      setMessages((prev) => {
        const alreadyInserted = prev.some((m) => m.id === userMsgId);
        if (alreadyInserted) {
          return prev.map((m) =>
            m.id === userMsgId && m.kind === "user"
              ? {
                  ...m,
                  text: effectiveMessage,
                  createdAt: m.createdAt ?? nowTs,
                  deliveryStatus: "sent" as const,
                  queuedImageDataUrls: undefined,
                }
              : m
          );
        }
        return appendOrUpdateUserMessage(prev, [], "sent");
      });

      userAbortedRef.current = false;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const clientTimer = window.setTimeout(
        () => controller.abort(),
        CLIENT_TIMEOUT_MS
      );

      setAnalyzingHasImage(hasImagesToSend);
      setIsAnalyzing(true);
      try {
        const draftQueueOps = openDraftMessages.map((m) => m.operation);
        const activeIdx = resolvedActiveDraftId
          ? openDraftMessages.findIndex((m) => m.id === resolvedActiveDraftId)
          : null;

        const useOnboardingSource =
          onboardingCaptureToken > 0 &&
          onboardingCaptureToken !== consumedOnboardingCaptureTokenRef.current;
        if (useOnboardingSource) {
          consumedOnboardingCaptureTokenRef.current = onboardingCaptureToken;
        }

        const res = await fetch("/api/ai/parse-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: effectiveMessage,
            history: buildTrimmedHistory(existingUserMsgId),
            draftQueue: draftQueueOps,
            activeDraftIndex: activeIdx !== null && activeIdx >= 0 ? activeIdx : null,
            clientDate: todayISO(),
            clientTimezoneOffsetMin: new Date().getTimezoneOffset(),
            imageDataUrl: imagesToSend[0] ?? null,
            imageDataUrls: imagesToSend,
            ...(useOnboardingSource ? { source: "onboarding" } : {}),
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          envelope?: BosqueAgentEnvelope;
          autoExecutedReceipts?: Array<{
            receiptTitle: string;
            receiptDetail: string;
            detailLines: string[];
            undoTarget: ReceiptUndoTarget;
            domainRefresh: "trading" | "activities" | "calendar" | "finance" | "responsibilities";
            domainHref: string;
            followUpNote?: string | null;
            followUpActions?: CardPaymentFollowUpAction[];
          }>;
          catalogs?: AgentContextCatalogs;
          usage?: AiRequestUsageMeta;
        };

        if (!res.ok || !payload.envelope) {
          const isQuotaOrPlanError =
            res.status === 402 ||
            res.status === 429 ||
            /cuota|prueba|venci|plan|l[ií]mite/i.test(payload.error || "");
          if (isSaasCustomer && isQuotaOrPlanError) {
            void refreshSaasSession();
          }
          const err = new Error(
            payload.error || `Error del asistente (HTTP ${res.status}).`
          ) as Error & { isQuotaOrPlanError?: boolean };
          err.isQuotaOrPlanError = isQuotaOrPlanError;
          throw err;
        }

        if (payload.catalogs) setCatalogs(payload.catalogs);
        if (payload.usage) {
          setLastUsage(payload.usage);
          onUsageReported?.(payload.usage);
        }
        // Keep SaaS quota badge synchronized after every successful AI interaction
        if (isSaasCustomer) {
          void refreshSaasSession();
        }

        const env = payload.envelope;
        const autoReceipts = payload.autoExecutedReceipts ?? [];

        if (env.conversation_action === "DISCARD_DRAFT") {
          const targetIdx =
            env.target_draft_index !== null &&
            env.target_draft_index >= 0 &&
            env.target_draft_index < openDraftMessages.length
              ? env.target_draft_index
              : openDraftMessages.length - 1;
          const toDiscard = openDraftMessages[targetIdx];
          if (toDiscard) handleDiscardDraft(toDiscard.id);
          setMessages((prev) => [
            ...prev,
            {
              id: makeId(),
              kind: "assistant",
              text: env.assistant_reply || "Borrador descartado.",
            },
          ]);
          return;
        }

        if (
          (env.conversation_action === "UPDATE_DRAFT" ||
            env.conversation_action === "REPLACE_DRAFT") &&
          autoReceipts.length > 0 &&
          openDraftMessages.length > 0
        ) {
          const targetIdx =
            env.target_draft_index !== null &&
            env.target_draft_index >= 0 &&
            env.target_draft_index < openDraftMessages.length
              ? env.target_draft_index
              : openDraftMessages.length - 1;
          const targetDraft = openDraftMessages[targetIdx]!;
          const receiptMsgs: PersistedChatMessage[] = autoReceipts.map((r) => ({
            id: makeId(),
            kind: "receipt",
            createdAt: Date.now(),
            title: r.receiptTitle,
            detail: r.receiptDetail,
            detailLines: r.detailLines,
            undoTarget: r.undoTarget,
            domainHref: r.domainHref,
            followUpNote: r.followUpNote ?? null,
            followUpActions: r.followUpActions,
          }));
          const autoGuidedFollowUps: PersistedChatMessage[] = [];
          if (guidedStep && autoReceipts.length > 0) {
            const lastReceipt = autoReceipts[autoReceipts.length - 1]!;
            const savedItem = classifySavedGuidedItem({
              receiptTitle: lastReceipt.receiptTitle,
              undoKind: lastReceipt.undoTarget?.kind,
            });
            const latestAccounts =
              (payload.catalogs ?? catalogs).finance?.accounts ?? [];
            const priorReceiptKinds = [
              ...messages
                .filter(
                  (
                    m
                  ): m is Extract<PersistedChatMessage, { kind: "receipt" }> =>
                    m.kind === "receipt" && !m.undone
                )
                .map((m) =>
                  classifySavedGuidedItem({
                    receiptTitle: m.title,
                    undoKind: m.undoTarget?.kind,
                  }).kind
                ),
              ...autoReceipts.map(
                (r) =>
                  classifySavedGuidedItem({
                    receiptTitle: r.receiptTitle,
                    undoKind: r.undoTarget?.kind,
                  }).kind
              ),
            ];
            const followUp = buildGuidedPostSaveFollowUp(
              guidedStep,
              savedItem,
              {
                hasBank:
                  latestAccounts.some(
                    (a) =>
                      a.accountType === "checking" ||
                      a.accountType === "savings"
                  ) || priorReceiptKinds.includes("liquid_bank"),
                hasCash:
                  latestAccounts.some((a) => a.accountType === "cash") ||
                  priorReceiptKinds.includes("liquid_cash"),
                savedDetail: lastReceipt.receiptDetail ?? null,
                privacyAlreadyShown: messages.some(
                  (m) =>
                    m.kind === "assistant" &&
                    m.text.includes("100% confidenciales")
                ),
              }
            );
            if (followUp) {
              if (followUp.markCardAdded) setGuidedCardAdded(true);
              autoGuidedFollowUps.push({
                id: makeId(),
                kind: "assistant",
                text: followUp.message,
              });
            }
          }
          setMessages((prev) => [
            ...prev.map((m) =>
              m.id === targetDraft.id && m.kind === "draft"
                ? { ...m, confirmed: true }
                : m
            ),
            ...receiptMsgs,
            ...autoGuidedFollowUps,
          ]);
          const refreshed = new Set(autoReceipts.map((r) => r.domainRefresh));
          for (const d of refreshed) {
            await notifyDomainUpdated(d);
            if (d === "finance") {
              void loadProactiveCardReminders();
            }
          }
          return;
        }

        if (
          (env.conversation_action === "UPDATE_DRAFT" ||
            env.conversation_action === "REPLACE_DRAFT") &&
          env.operations.length > 0 &&
          openDraftMessages.length > 0
        ) {
          const targetIdx =
            env.target_draft_index !== null &&
            env.target_draft_index >= 0 &&
            env.target_draft_index < openDraftMessages.length
              ? env.target_draft_index
              : openDraftMessages.length - 1;
          const targetDraft = openDraftMessages[targetIdx]!;
          const updatedOp = env.operations[0]!;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === targetDraft.id && m.kind === "draft"
                ? { ...m, operation: updatedOp }
                : m
            )
          );
          setActiveDraftMsgId(targetDraft.id);
          return;
        }

        if (
          env.conversation_action === "CREATE_OPERATIONS" &&
          (env.operations.length > 0 || autoReceipts.length > 0)
        ) {
          const receiptMsgs: PersistedChatMessage[] = autoReceipts.map((r) => ({
            id: makeId(),
            kind: "receipt",
            createdAt: Date.now(),
            title: r.receiptTitle,
            detail: r.receiptDetail,
            detailLines: r.detailLines,
            undoTarget: r.undoTarget,
            domainHref: r.domainHref,
            followUpNote: r.followUpNote ?? null,
            followUpActions: r.followUpActions,
          }));
          const createdDraftMsgs: PersistedChatMessage[] = env.operations.map((op) => ({
            id: makeId(),
            kind: "draft",
            createdAt: Date.now(),
            operation: op,
          }));
          const lastCreatedId =
            createdDraftMsgs.length > 0
              ? createdDraftMsgs[createdDraftMsgs.length - 1]!.id
              : null;
          const autoGuidedFollowUps: PersistedChatMessage[] = [];
          if (
            guidedStep &&
            autoReceipts.length > 0 &&
            createdDraftMsgs.length === 0
          ) {
            const lastReceipt = autoReceipts[autoReceipts.length - 1]!;
            const savedItem = classifySavedGuidedItem({
              receiptTitle: lastReceipt.receiptTitle,
              undoKind: lastReceipt.undoTarget?.kind,
            });
            const latestAccounts =
              (payload.catalogs ?? catalogs).finance?.accounts ?? [];
            const priorReceiptKinds = [
              ...messages
                .filter(
                  (
                    m
                  ): m is Extract<PersistedChatMessage, { kind: "receipt" }> =>
                    m.kind === "receipt" && !m.undone
                )
                .map((m) =>
                  classifySavedGuidedItem({
                    receiptTitle: m.title,
                    undoKind: m.undoTarget?.kind,
                  }).kind
                ),
              ...autoReceipts.map(
                (r) =>
                  classifySavedGuidedItem({
                    receiptTitle: r.receiptTitle,
                    undoKind: r.undoTarget?.kind,
                  }).kind
              ),
            ];
            const followUp = buildGuidedPostSaveFollowUp(
              guidedStep,
              savedItem,
              {
                hasBank:
                  latestAccounts.some(
                    (a) =>
                      a.accountType === "checking" ||
                      a.accountType === "savings"
                  ) || priorReceiptKinds.includes("liquid_bank"),
                hasCash:
                  latestAccounts.some((a) => a.accountType === "cash") ||
                  priorReceiptKinds.includes("liquid_cash"),
                savedDetail: lastReceipt.receiptDetail ?? null,
                privacyAlreadyShown: messages.some(
                  (m) =>
                    m.kind === "assistant" &&
                    m.text.includes("100% confidenciales")
                ),
              }
            );
            if (followUp) {
              if (followUp.markCardAdded) setGuidedCardAdded(true);
              autoGuidedFollowUps.push({
                id: makeId(),
                kind: "assistant",
                text: followUp.message,
              });
            }
          }
          setMessages((prev) => [
            ...prev,
            ...(env.assistant_reply &&
            autoReceipts.length === 0 &&
            createdDraftMsgs.length === 0
              ? [
                  {
                    id: makeId(),
                    kind: "assistant" as const,
                    text: env.assistant_reply,
                  },
                ]
              : []),
            ...receiptMsgs,
            ...createdDraftMsgs,
            ...autoGuidedFollowUps,
          ]);
          if (lastCreatedId) {
            setActiveDraftMsgId(lastCreatedId);
          }
          if (autoReceipts.length > 0) {
            const refreshed = new Set(autoReceipts.map((r) => r.domainRefresh));
            for (const d of refreshed) {
              await notifyDomainUpdated(d);
              if (d === "finance") {
                void loadProactiveCardReminders();
              }
            }
          }
          return;
        }

        // CONVERSATION
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "assistant",
            createdAt: Date.now(),
            text:
              env.assistant_reply ||
              (isSaasCustomer
                ? "¿Qué movimiento, tarjeta, deuda o cuenta por cobrar deseas revisar o registrar hoy?"
                : "¿Qué deseas revisar o registrar en tus rutinas, calendario o tickets de trading?"),
          },
        ]);
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        const stoppedByUser = isAbort && userAbortedRef.current;
        userAbortedRef.current = false;

        // Convert sudden connectivity drops into a clean WhatsApp-style queued bubble
        if (!isAbort && isNetworkOfflineError(err)) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userMsgId && m.kind === "user"
                ? {
                    ...m,
                    deliveryStatus: "queued" as const,
                    queuedImageDataUrls:
                      imagesToSend.length > 0 ? imagesToSend : undefined,
                  }
                : m
            )
          );
          return;
        }

        const isQuotaOrPlanError = Boolean(
          err &&
            typeof err === "object" &&
            "isQuotaOrPlanError" in err &&
            (err as { isQuotaOrPlanError?: boolean }).isQuotaOrPlanError
        );
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "error",
            createdAt: Date.now(),
            text: stoppedByUser
              ? "Solicitud detenida. Puedes reintentar cuando quieras."
              : isAbort
                ? "La solicitud tardó demasiado. Puedes reintentar o usar la vista manual."
                : err instanceof Error
                  ? err.message
                  : "No se pudo conectar con el asistente.",
            retryText: effectiveMessage,
            retryImageDataUrl: imagesToSend[0] ?? null,
            retryImageDataUrls: imagesToSend.length > 0 ? imagesToSend : undefined,
            isQuotaOrPlanError,
          },
        ]);
      } finally {
        window.clearTimeout(clientTimer);
        setIsAnalyzing(false);
      }
    },
    [
      buildTrimmedHistory,
      catalogs,
      guidedStep,
      loadProactiveCardReminders,
      messages,
      handleConfirmDraft,
      handleDiscardDraft,
      handleOpenManual,
      handlePatchDraft,
      isSaasCustomer,
      notifyDomainUpdated,
      onUsageReported,
      onboardingCaptureToken,
      openDraftMessages,
      pendingImages,
      refreshSaasSession,
      resolvedActiveDraftId,
    ]
  );

  // Keep latest sendMessage in a ref so async TinyASR transcription never dispatches a stale closure
  const sendMessageRef = useRef(sendMessage);
  const threadGenerationRef = useRef(0);
  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  // Silently warm up TinyASR Worker ONLY if the Spanish model is already cached locally (0 network bytes)
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const engine = getTinyAsrEngine();
    if (!engine.isSupported() || engine.isModelReady()) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => void engine.warmupIfCached(), {
        timeout: 2000,
      });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => void engine.warmupIfCached(), 600);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  const transcribeVoiceBubble = useCallback(
    async (
      voiceMsgId: string,
      pcm: Float32Array,
      usedStreaming: boolean,
      attachedImages: string[]
    ) => {
      const engine = getTinyAsrEngine();
      const generation = threadGenerationRef.current;
      const updateBubble = (
        patch: Partial<NonNullable<Extract<PersistedChatMessage, { kind: "user" }>["voiceNote"]>>
      ) => {
        if (threadGenerationRef.current !== generation) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === voiceMsgId && m.kind === "user" && m.voiceNote
              ? { ...m, voiceNote: { ...m.voiceNote, ...patch } }
              : m
          )
        );
      };

      try {
        if (!engine.isSupported()) {
          throw new Error(
            "Tu navegador no soporta transcripción local WebAssembly. Actualiza Safari/Chrome o escribe tu mensaje."
          );
        }

        let transcript = "";
        if (usedStreaming) {
          transcript = await engine.finishStreamingSession();
          // Safety net: if live streaming yielded empty on a very short clip, run full-context pass
          if (!transcript) {
            transcript = await engine.transcribePcmBuffer(pcm, { lang: "es" });
          }
        } else {
          transcript = await engine.transcribePcmBuffer(pcm, {
            lang: "es",
            onProgress: ({ percent, unpacking }) => {
              updateBubble({
                status: unpacking ? "transcribing" : "downloading",
                downloadProgress: percent,
              });
            },
          });
        }

        if (threadGenerationRef.current !== generation) return;

        const cleaned = transcript.trim();
        if (!cleaned) {
          updateBubble({
            status: "error",
            downloadProgress: undefined,
            errorMessage: "No se detectó voz clara en el audio.",
          });
          return;
        }

        await sendMessageRef.current(cleaned, attachedImages, {
          existingUserMsgId: voiceMsgId,
        });
      } catch (err) {
        updateBubble({
          status: "error",
          downloadProgress: undefined,
          errorMessage:
            err instanceof Error
              ? err.message
              : "No se pudo transcribir la nota de voz.",
        });
      }
    },
    []
  );

  const handleVoiceRecordingComplete = useCallback(
    (note: RecordedVoiceNote) => {
      const attachedImages = pendingImages.map((img) => img.dataUrl);
      const voiceMsgId = makeId();
      const engine = getTinyAsrEngine();
      const initialStatus = engine.isModelReady() ? "transcribing" : "downloading";

      localEditedRef.current = true;
      setVoiceError(null);
      if (attachedImages.length > 0) {
        setPendingImages([]);
      }

      // Persist WAV in local IndexedDB (memory map populates synchronously for instant playback)
      void saveVoiceNoteAudio(note.audioId, note.wavBlob, userId);

      // Optimistic WhatsApp audio bubble appears immediately and is playable right away
      setMessages((prev) => [
        ...prev,
        {
          id: voiceMsgId,
          kind: "user",
          text: "",
          createdAt: Date.now(),
          hadImage: attachedImages.length > 0,
          imagePreviewUrl: attachedImages[0] ?? null,
          imagePreviewUrls: attachedImages.length > 1 ? attachedImages : undefined,
          voiceNote: {
            audioId: note.audioId,
            durationSec: note.durationSec,
            waveform: note.waveform,
            status: initialStatus,
            downloadProgress: initialStatus === "downloading" ? 0 : undefined,
          },
        },
      ]);

      void transcribeVoiceBubble(
        voiceMsgId,
        note.pcm,
        note.usedStreaming,
        attachedImages
      );
    },
    [pendingImages, transcribeVoiceBubble, userId]
  );

  const handleRetryVoiceNote = useCallback(
    async (voiceMsgId: string, audioId: string) => {
      const engine = getTinyAsrEngine();
      setMessages((prev) =>
        prev.map((m) =>
          m.id === voiceMsgId && m.kind === "user" && m.voiceNote
            ? {
                ...m,
                voiceNote: {
                  ...m.voiceNote,
                  status: engine.isModelReady() ? "transcribing" : "downloading",
                  downloadProgress: engine.isModelReady() ? undefined : 0,
                  errorMessage: undefined,
                },
              }
            : m
        )
      );

      const blob = await loadVoiceNoteAudio(audioId);
      if (!blob) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === voiceMsgId && m.kind === "user" && m.voiceNote
              ? {
                  ...m,
                  voiceNote: {
                    ...m.voiceNote,
                    status: "error",
                    errorMessage: "El audio local ya no está disponible en este dispositivo.",
                  },
                }
              : m
          )
        );
        return;
      }

      const pcm = decodePcm16kWav(await blob.arrayBuffer());
      if (!pcm || pcm.length === 0) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === voiceMsgId && m.kind === "user" && m.voiceNote
              ? {
                  ...m,
                  voiceNote: {
                    ...m.voiceNote,
                    status: "error",
                    errorMessage: "No se pudo leer el formato de audio local.",
                  },
                }
              : m
          )
        );
        return;
      }

      await transcribeVoiceBubble(voiceMsgId, pcm, false, []);
    },
    [transcribeVoiceBubble]
  );

  const voiceRecorder = useVoiceNoteRecorder({
    isOpen,
    autoListenToken,
    onRecordingComplete: handleVoiceRecordingComplete,
    onError: (code, message) => {
      const handled = onVoiceErrorCode?.(code);
      if (handled) return;
      setVoiceError(message);
    },
  });

  const lastHandledAutoPromptTokenRef = useRef(0);
  useEffect(() => {
    if (!isOpen || !autoPromptRequest) return;
    if (autoPromptRequest.token === lastHandledAutoPromptTokenRef.current) return;
    const cleanPrompt = autoPromptRequest.prompt.trim();
    if (!cleanPrompt) return;
    lastHandledAutoPromptTokenRef.current = autoPromptRequest.token;
    const timer = window.setTimeout(() => {
      void sendMessage(cleanPrompt, []);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, autoPromptRequest, sendMessage]);

  const lastHandledAutoCameraTokenRef = useRef(0);
  const consumedOnboardingCaptureTokenRef = useRef(0);
  useEffect(() => {
    if (!isOpen || !autoCameraToken) return;
    if (autoCameraToken === lastHandledAutoCameraTokenRef.current) return;
    lastHandledAutoCameraTokenRef.current = autoCameraToken;
    const timer = window.setTimeout(() => {
      if (!shouldPreferNativeCameraInput() && isLiveCameraSupported()) {
        setShowCameraQuickCta(false);
        composerActionsRef.current?.openCamera();
      } else {
        // Mobile Safari / Android Chrome block programmatic file input `.click()` across async transitions.
        setShowCameraQuickCta(true);
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, autoCameraToken]);

  const lastHandledGuidedTokenRef = useRef(0);
  useEffect(() => {
    if (!isOpen || !guidedOnboardingRequest) return;
    if (guidedOnboardingRequest.token === lastHandledGuidedTokenRef.current) return;
    lastHandledGuidedTokenRef.current = guidedOnboardingRequest.token;
    const { startStep, userName } = guidedOnboardingRequest;
    const timer = window.setTimeout(() => {
      localEditedRef.current = true;
      setGuidedStep(startStep);
      setGuidedCardAdded(false);
      setSeenGuideTopics([]);
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          kind: "assistant",
          text: buildGuidedStepIntro(startStep, userName),
        },
      ]);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, guidedOnboardingRequest]);

  const handleAdvanceGuidedStep = useCallback(
    (nextStep: GuidedOnboardingStep | "done") => {
      localEditedRef.current = true;
      setGuidedStep(nextStep);
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          kind: "assistant",
          text: buildGuidedStepIntro(nextStep),
        },
      ]);
    },
    []
  );

  const handleShowGuideTopic = useCallback((topicId: ColibriGuideTopicId) => {
    const topic = getColibriGuideTopic(topicId);
    localEditedRef.current = true;
    setSeenGuideTopics((prev) =>
      prev.includes(topicId) ? prev : [...prev, topicId]
    );
    setMessages((prev) => [
      ...prev,
      {
        id: makeId(),
        kind: "assistant",
        text: topic.body,
      },
    ]);
  }, []);

  const handlePrefillComposer = useCallback(
    (text: string, cursorIndex?: number) => {
      setInputText(text);
      const targetPos =
        typeof cursorIndex === "number"
          ? Math.max(0, Math.min(text.length, cursorIndex))
          : text.length;
      window.requestAnimationFrame(() => {
        const textarea = document.querySelector<HTMLTextAreaElement>(
          "textarea[data-chat-composer]"
        );
        if (textarea) {
          textarea.focus();
          textarea.setSelectionRange(targetPos, targetPos);
        }
      });
    },
    []
  );

  const handleSaveInlineAccountBalance = useCallback(
    async (msgId: string, accountId: string, rawInput: string) => {
      const cleaned = rawInput.replace(/,/g, "").trim();
      const parsed = Number(cleaned);
      if (!Number.isFinite(parsed) || parsed < 0) return;
      setSavingReceiptId(msgId);
      try {
        const res = await fetch(`/api/finance/accounts/${accountId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ current_balance: Math.round(parsed * 100) / 100 }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          account?: {
            current_balance: number;
            currency: string;
            account_type: string;
          };
          error?: string;
        };
        if (!res.ok || !data.account) {
          throw new Error(data.error || "No se pudo actualizar el saldo.");
        }
        const acc = data.account;
        const prefix =
          acc.account_type === "credit_card" || acc.account_type === "loan"
            ? "Deuda"
            : "Saldo";
        const nextDetail = `${prefix} ${formatMoney(acc.current_balance, acc.currency)}`;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId && m.kind === "receipt"
              ? { ...m, detail: nextDetail }
              : m
          )
        );
        setEditingReceiptId(null);
        setEditingReceiptBalance("");
        await notifyDomainUpdated("finance");
      } catch (err) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "error",
            text:
              err instanceof Error
                ? err.message
                : "No se pudo actualizar el saldo.",
          },
        ]);
      } finally {
        setSavingReceiptId(null);
      }
    },
    [notifyDomainUpdated]
  );

  const handleResetThread = useCallback(() => {
    threadGenerationRef.current += 1;
    abortRef.current?.abort();
    voiceRecorder.cancelRecording();
    localEditedRef.current = true;
    skipNextCloudSaveRef.current = true;
    if (cloudSaveTimerRef.current) {
      window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    }
    clearPersistedColibriThread(userId);
    void clearCloudColibriThread();
    void clearLocalChatArchive(userId);
    void clearVoiceNotesForUser(userId);
    lastCloudDigestRef.current = "";
    setMessages([]);
    setVisibleCount(INITIAL_VISIBLE_MESSAGES);
    setSearchOpen(false);
    setSearchQuery("");
    setActiveSearchIdx(0);
    setMemoryOpen(false);
    setActiveDraftMsgId(null);
    setPendingImages([]);
    setShowCameraQuickCta(false);
    setVoiceError(null);
    setLastUsage(null);
    setGuidedStep(null);
    setGuidedCardAdded(false);
    setSeenGuideTopics([]);
  }, [userId, voiceRecorder]);

  useImperativeHandle(
    apiRef,
    () => ({
      attachSharedPayload: ({ imageDataUrl, text }) => {
        if (imageDataUrl) {
          setPendingImages((prev) =>
            [
              ...prev,
              {
                id: makeId(),
                dataUrl: imageDataUrl,
                info: "Compartida desde Android",
              },
            ].slice(0, 4)
          );
          setVoiceError(null);
        }
        if (text) {
          setInputText((prev) => (prev.trim() ? prev : text));
        }
      },
      startVoice: () => {
        setVoiceError(null);
        void voiceRecorder.startRecording("locked");
      },
      resetThread: handleResetThread,
      toggleSearch: () => {
        setMemoryOpen(false);
        setSearchOpen((prev) => {
          if (prev) {
            setSearchQuery("");
            setActiveSearchIdx(0);
          }
          return !prev;
        });
      },
      toggleMemory: () => {
        setSearchOpen(false);
        setMemoryOpen((prev) => !prev);
      },
    }),
    [handleResetThread, voiceRecorder]
  );

  // Flush queued offline messages FIFO automatically when connection returns
  const messagesRef = useRef(messages);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const handleFlushQueuedMessages = useCallback(async () => {
    if (flushingQueueRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const queued = messagesRef.current.filter(
      (m): m is Extract<PersistedChatMessage, { kind: "user" }> =>
        m.kind === "user" && m.deliveryStatus === "queued" && m.text.trim().length > 0
    );
    if (queued.length === 0) return;

    flushingQueueRef.current = true;
    try {
      for (const item of queued) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) break;
        await sendMessageRef.current(
          item.text,
          item.queuedImageDataUrls ?? [],
          { existingUserMsgId: item.id }
        );
      }
    } finally {
      flushingQueueRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const onOnline = () => {
      void handleFlushQueuedMessages();
    };
    window.addEventListener("online", onOnline);
    if (!isOffline) {
      const hasQueued = messagesRef.current.some(
        (m) => m.kind === "user" && m.deliveryStatus === "queued"
      );
      if (hasQueued) {
        void handleFlushQueuedMessages();
      }
    }
    return () => window.removeEventListener("online", onOnline);
  }, [handleFlushQueuedMessages, isOffline, isOpen]);

  // In-chat Cmd/Ctrl+F opens WhatsApp-style search over the full local archive
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        if (lightboxImageUrl !== null) return;
        e.preventDefault();
        setMemoryOpen(false);
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [isOpen, lightboxImageUrl]);

  const searchMatchIds = useMemo(
    () => (searchOpen ? searchColibriMessages(messages, searchQuery) : []),
    [messages, searchOpen, searchQuery]
  );

  const clampedSearchIdx =
    searchMatchIds.length > 0
      ? Math.min(activeSearchIdx, searchMatchIds.length - 1)
      : 0;
  const activeSearchMsgId =
    searchMatchIds.length > 0 ? searchMatchIds[clampedSearchIdx]! : null;

  const scrollToSearchMatch = useCallback(
    (targetId: string) => {
      const idx = messagesRef.current.findIndex((m) => m.id === targetId);
      if (idx >= 0) {
        const neededVisible = messagesRef.current.length - idx;
        setVisibleCount((prev) =>
          neededVisible > prev ? neededVisible + 10 : prev
        );
      }
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const el = scrollRef.current?.querySelector<HTMLElement>(
            `[data-colibri-msg-id="${targetId}"]`
          );
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      });
    },
    []
  );

  const handleSearchNext = useCallback(() => {
    if (searchMatchIds.length === 0) return;
    const nextIdx = (clampedSearchIdx + 1) % searchMatchIds.length;
    setActiveSearchIdx(nextIdx);
    scrollToSearchMatch(searchMatchIds[nextIdx]!);
  }, [clampedSearchIdx, scrollToSearchMatch, searchMatchIds]);

  const handleSearchPrev = useCallback(() => {
    if (searchMatchIds.length === 0) return;
    const prevIdx =
      (clampedSearchIdx - 1 + searchMatchIds.length) % searchMatchIds.length;
    setActiveSearchIdx(prevIdx);
    scrollToSearchMatch(searchMatchIds[prevIdx]!);
  }, [clampedSearchIdx, scrollToSearchMatch, searchMatchIds]);

  const handleSelectImageFiles = useCallback(async (files: Array<File | Blob>) => {
    if (files.length === 0) return;
    setVoiceError(null);
    setShowCameraQuickCta(false);
    setIsCompressingImages(true);

    const added: ComposerPendingImage[] = [];
    try {
      for (const file of files.slice(0, 4)) {
        const rawErr = validateRawImageFile(file);
        if (rawErr) {
          setVoiceError(rawErr);
          continue;
        }
        try {
          const compressed = await compressImageForVision(file, {
            maxDimension: 1600,
            quality: 0.85,
            skipIfBelowBytes: 220 * 1024,
            maxSkipDimension: 2048,
          });
          const postErr = validateCompressedImageBytes(compressed.compressedBytes);
          if (postErr) {
            setVoiceError(postErr);
            continue;
          }
          const kbNow = Math.max(1, Math.round(compressed.compressedBytes / 1024));
          const kbOrig = Math.max(1, Math.round(compressed.originalBytes / 1024));
          added.push({
            id: makeId(),
            dataUrl: compressed.dataUrl,
            info:
              compressed.wasCompressed && kbNow < kbOrig
                ? `${kbOrig} KB → ${kbNow} KB`
                : `${kbNow} KB`,
          });
        } catch (err) {
          setVoiceError(
            err instanceof Error
              ? err.message
              : "No se pudo leer una de las imágenes seleccionadas."
          );
        }
      }
    } finally {
      setIsCompressingImages(false);
    }

    if (added.length > 0) {
      setPendingImages((prev) => {
        const next = [...prev, ...added];
        if (next.length > 4) {
          setVoiceError("Máximo 4 imágenes por mensaje en Colibrí.");
        }
        return next.slice(0, 4);
      });
    }
  }, []);

  const handledPasteEventsRef = useRef<WeakSet<Event>>(new WeakSet());
  const pasteGestureSeqRef = useRef(0);

  const handleClipboardPasteEvent = useCallback(
    (nativeEvent: ClipboardEvent, preventDefault: () => void) => {
      if (!isOpen || isAnalyzing || lightboxImageUrl !== null) return;
      if (handledPasteEventsRef.current.has(nativeEvent)) return;
      handledPasteEventsRef.current.add(nativeEvent);

      const extracted = extractClipboardImagesFromDataTransfer(
        nativeEvent.clipboardData
      );

      if (extracted.images.length > 0) {
        pasteGestureSeqRef.current += 1;
        preventDefault();
        void handleSelectImageFiles(extracted.images);
        return;
      }

      if (!extracted.needsAsyncFallback) return;

      const shouldPreventSyncDefault =
        !extracted.plainText.trim() ||
        extracted.tiffImages.length > 0 ||
        looksLikeSingleImageFilename(extracted.plainText);
      if (shouldPreventSyncDefault) {
        preventDefault();
      }

      const seqBefore = ++pasteGestureSeqRef.current;
      // Invoke navigator.clipboard.read() synchronously inside the paste user gesture
      // so Safari & Chromium keep transient user activation and transcode macOS TIFF/Finder items to PNG.
      void readClipboardImagesAsync().then((asyncImages) => {
        if (pasteGestureSeqRef.current !== seqBefore) return;
        if (asyncImages.length > 0) {
          void handleSelectImageFiles(asyncImages);
          return;
        }
        if (extracted.tiffImages.length > 0) {
          void handleSelectImageFiles(extracted.tiffImages);
        }
      });
    },
    [handleSelectImageFiles, isAnalyzing, isOpen, lightboxImageUrl]
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (e.defaultPrevented) return;
      handleClipboardPasteEvent(e.nativeEvent, () => e.preventDefault());
    },
    [handleClipboardPasteEvent]
  );

  // Desktop lazy-mount focus handoff: if AgentModalHost opened while this dynamic chunk was still loading,
  // focus stays on the modal heading; promote it cleanly to the composer without stealing user focus.
  useEffect(() => {
    if (!isOpen || typeof window === "undefined" || window.innerWidth < 1024) return;
    const active = document.activeElement;
    const isFallbackFocus =
      !active ||
      active === document.body ||
      active.hasAttribute("data-agent-modal-heading");
    if (!isFallbackFocus) return;
    const frameId = window.requestAnimationFrame(() => {
      const textarea = document.querySelector<HTMLTextAreaElement>(
        "textarea[data-chat-composer]"
      );
      if (textarea && textarea.offsetParent !== null) {
        textarea.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [isOpen]);

  // Capture-phase document paste + non-editable Cmd+V/Ctrl+V keydown fallback while Colibrí is open:
  // works reliably inside native <dialog>.showModal() top-layer even when focus isn't inside <textarea>.
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;

    const onDocumentPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      handleClipboardPasteEvent(e, () => e.preventDefault());
    };

    const onDocumentKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isAnalyzing || lightboxImageUrl !== null) return;
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== "v") return;
      if (isEditableKeyboardTarget(document.activeElement)) return;

      const seqBefore = pasteGestureSeqRef.current;
      void readClipboardImagesAsync().then((asyncImages) => {
        if (asyncImages.length === 0) return;
        // Skip if a native `paste` event already processed this same keyboard shortcut
        if (pasteGestureSeqRef.current !== seqBefore) return;
        pasteGestureSeqRef.current += 1;
        void handleSelectImageFiles(asyncImages);
      });
    };

    document.addEventListener("paste", onDocumentPaste, true);
    document.addEventListener("keydown", onDocumentKeyDown, true);
    return () => {
      document.removeEventListener("paste", onDocumentPaste, true);
      document.removeEventListener("keydown", onDocumentKeyDown, true);
    };
  }, [
    handleClipboardPasteEvent,
    handleSelectImageFiles,
    isAnalyzing,
    isOpen,
    lightboxImageUrl,
  ]);

  const hiddenOlderCount = Math.max(0, messages.length - visibleCount);
  const visibleMessages = useMemo(
    () => (hiddenOlderCount > 0 ? messages.slice(hiddenOlderCount) : messages),
    [hiddenOlderCount, messages]
  );

  // CRITICAL 60fps optimization: memoize visible message thread strictly WITHOUT `inputText`
  const renderedMessages = useMemo(() => {
    const now = new Date();
    let lastDayKey: string | null = null;

    return visibleMessages.map((msg) => {
      const msgDayKey =
        typeof msg.createdAt === "number" && msg.createdAt > 0
          ? getLocalDayKey(msg.createdAt)
          : null;
      const showDateDivider = msgDayKey !== null && msgDayKey !== lastDayKey;
      if (msgDayKey !== null) {
        lastDayKey = msgDayKey;
      }
      const dateDividerNode = showDateDivider ? (
        <div
          key={`date-${msg.id}`}
          className="flex justify-center py-1"
          aria-label={`Mensajes de ${formatDateDividerLabel(msg.createdAt!, now)}`}
        >
          <span className="rounded-full border border-line bg-surface-raised/90 px-2.5 py-0.5 text-[10px] font-semibold text-subtle shadow-2xs">
            {formatDateDividerLabel(msg.createdAt!, now)}
          </span>
        </div>
      ) : null;

      const timeLabel = formatMessageTime(msg.createdAt);
      const isSearchHit = activeSearchMsgId === msg.id;
      const hitRingClass = isSearchHit
        ? "ring-2 ring-primary/70 rounded-2xl transition-shadow"
        : "";

      if (msg.kind === "user") {
        const isQueued = msg.deliveryStatus === "queued";
        return (
          <div key={msg.id} data-colibri-msg-id={msg.id} className="space-y-2">
            {dateDividerNode}
            <div className="colibri-msg-in flex justify-end">
              <div
                className={`max-w-[85%] rounded-2xl rounded-br-md border border-line-strong bg-surface-soft px-3.5 py-2.5 text-xs sm:text-sm text-ink space-y-2 ${hitRingClass}`}
              >
                {msg.imagePreviewUrls && msg.imagePreviewUrls.length > 1 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {msg.imagePreviewUrls.map((url, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxImageUrl(url)}
                        aria-label={`Ver captura ${idx + 1} en pantalla completa`}
                        className="block rounded-lg overflow-hidden border border-line bg-surface-raised hover:opacity-95 transition"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={`Captura adjunta ${idx + 1}`}
                          className="h-24 w-24 object-cover"
                        />
                      </button>
                    ))}
                  </div>
                ) : msg.imagePreviewUrl ? (
                  <button
                    type="button"
                    onClick={() => setLightboxImageUrl(msg.imagePreviewUrl!)}
                    aria-label="Ver captura en pantalla completa"
                    className="block rounded-lg overflow-hidden border border-line bg-surface-raised hover:opacity-95 transition"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={msg.imagePreviewUrl}
                      alt="Captura adjunta"
                      className="max-h-36 object-contain"
                    />
                  </button>
                ) : msg.hadImage ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-raised px-2 py-0.5 text-[10px] text-muted">
                    <ImageIcon size={11} /> Imagen adjunta
                  </span>
                ) : null}
                {msg.voiceNote ? (
                  <VoiceNoteBubble
                    messageId={msg.id}
                    voiceNote={msg.voiceNote}
                    transcript={msg.text}
                    onRetryTranscribe={handleRetryVoiceNote}
                  />
                ) : (
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                )}
                {(isQueued || timeLabel) && (
                  <div className="flex items-center justify-end gap-2 pt-0.5 text-[10px] text-subtle tabular-nums">
                    {isQueued && (
                      <span className="inline-flex items-center gap-1 text-warning font-medium">
                        <Clock size={10} aria-hidden="true" />
                        <span>Pendiente de conexión</span>
                        {!isOffline && (
                          <button
                            type="button"
                            onClick={() => void handleFlushQueuedMessages()}
                            className="ml-1 underline hover:text-ink cursor-pointer"
                          >
                            Enviar ahora
                          </button>
                        )}
                      </span>
                    )}
                    {timeLabel && <span>{timeLabel}</span>}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      }

      if (msg.kind === "assistant") {
        return (
          <div key={msg.id} data-colibri-msg-id={msg.id} className="space-y-2">
            {dateDividerNode}
            <div className="colibri-msg-in flex items-start gap-2">
              {/* Static hummingbird on historical messages -> zero composited animation lag */}
              <span className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-raised">
                <HummingbirdMascot size={22} animated={false} facing="right" />
              </span>
              <div
                className={`max-w-[88%] rounded-2xl rounded-bl-md border border-line bg-surface-raised px-3.5 py-2.5 text-xs sm:text-sm text-ink ${hitRingClass}`}
              >
                <MarkdownMessage
                  text={msg.text}
                  timestampLabel={timeLabel || undefined}
                  badgeLabel={
                    msg.instantZeroQuota ? "Instantáneo · 0 cuota" : undefined
                  }
                />
              </div>
            </div>
          </div>
        );
      }

      if (msg.kind === "draft") {
        if (msg.confirmed) return null;
        if (msg.dismissed) {
          return (
            <div key={msg.id} className="colibri-msg-in pl-7">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-surface-soft/50 px-3 py-2 text-xs text-muted">
                <span>Borrador descartado</span>
                <button
                  type="button"
                  onClick={() => handleRestoreDraft(msg.id)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2.5 py-1 text-xs font-semibold text-primary-bright transition hover:border-primary"
                >
                  <Undo2 size={12} aria-hidden="true" />
                  Restaurar
                </button>
              </div>
            </div>
          );
        }
        const mapped = buildBosqueActionDraft(msg.operation, catalogs, catalogs.today);
        return (
          <div key={msg.id} className="colibri-msg-in pl-7">
            <DraftCard
              draft={mapped}
              isActive={msg.id === resolvedActiveDraftId}
              executing={executingId === msg.id || batchConfirming}
              onPatchDraft={(nextOp) => handlePatchDraft(msg.id, nextOp)}
              onPatchAndConfirm={(nextOp) => {
                handlePatchDraft(msg.id, nextOp);
                void handleConfirmDraft(msg.id, nextOp);
              }}
              onConfirm={() => void handleConfirmDraft(msg.id)}
              onDiscard={() => handleDiscardDraft(msg.id)}
              onOpenManual={handleOpenManual}
            />
          </div>
        );
      }

      if (msg.kind === "receipt") {
        return (
          <div key={msg.id} data-colibri-msg-id={msg.id} className="space-y-2">
            {dateDividerNode}
            <div className="colibri-msg-in pl-7">
            <div
              className={`rounded-2xl border p-3 space-y-1.5 text-xs ${hitRingClass} ${
                msg.undone
                  ? "border-line bg-surface-soft/35 opacity-70"
                  : "border-line bg-surface-raised"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  <CheckCircle2
                    size={14}
                    className={`mt-0.5 shrink-0 ${
                      msg.undone
                        ? "text-subtle"
                        : "text-success"
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`font-semibold text-ink ${msg.undone ? "line-through" : ""}`}
                    >
                      {msg.title}
                    </p>
                    {msg.detail && (
                      <p className="text-[11px] text-muted">{msg.detail}</p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {msg.undoTarget?.kind === "FINANCE_ACCOUNT_CREATED" &&
                    !msg.undone &&
                    editingReceiptId !== msg.id && (
                      <button
                        type="button"
                        onClick={() => {
                          const numMatch = /(\d+(?:,\d{3})*(?:\.\d{1,2})?)/.exec(
                            msg.detail || ""
                          );
                          setEditingReceiptId(msg.id);
                          setEditingReceiptBalance(
                            numMatch ? numMatch[1]!.replace(/,/g, "") : ""
                          );
                        }}
                        className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                      >
                        <Pencil size={11} aria-hidden="true" />
                        <span>Saldo</span>
                      </button>
                    )}

                  {msg.domainHref && !msg.undone && (() => {
                    const isAutopilot = msg.domainHref.includes("autopilotAmount=");
                    return (
                      <button
                        type="button"
                        onClick={() => handleOpenManual(msg.domainHref!)}
                        className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                          isAutopilot
                            ? "border-line-strong bg-surface-soft text-ink hover:bg-hover"
                            : "border-line bg-surface-soft/60 text-muted hover:border-line-strong hover:text-ink"
                        }`}
                      >
                        <span>{isAutopilot ? "Plan reparto" : "Ver"}</span>
                        <ExternalLink size={11} aria-hidden="true" />
                      </button>
                    );
                  })()}

                  {msg.undone ? (
                    <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-subtle">
                      Revertido
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={undoingId === msg.id}
                      onClick={() => void handleUndoReceipt(msg.id, msg.undoTarget)}
                      className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-soft/60 px-2.5 py-1 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                    >
                      <Undo2 size={12} aria-hidden="true" />
                      {undoingId === msg.id ? "Deshaciendo…" : "Deshacer"}
                    </button>
                  )}
                </div>
              </div>

              {editingReceiptId === msg.id &&
                msg.undoTarget?.kind === "FINANCE_ACCOUNT_CREATED" &&
                !msg.undone && (() => {
                  const targetAccountId = msg.undoTarget.accountId;
                  return (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveInlineAccountBalance(
                        msg.id,
                        targetAccountId,
                        editingReceiptBalance
                      );
                    }}
                    className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface-soft/65 p-2"
                  >
                    <label
                      htmlFor={`receipt-bal-${msg.id}`}
                      className="text-[11px] font-medium text-muted shrink-0"
                    >
                      Saldo real:
                    </label>
                    <input
                      id={`receipt-bal-${msg.id}`}
                      type="text"
                      inputMode="decimal"
                      autoFocus
                      value={editingReceiptBalance}
                      onChange={(e) => setEditingReceiptBalance(e.target.value)}
                      placeholder="0.00"
                      className="min-h-9 w-28 rounded-lg border border-line bg-surface-raised px-2.5 text-xs font-semibold text-ink tabular-nums focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingReceiptId === msg.id}
                      className="btn-primary min-h-9 !py-1 !px-3 text-xs font-semibold cursor-pointer"
                    >
                      {savingReceiptId === msg.id ? "Guardando…" : "Guardar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingReceiptId(null);
                        setEditingReceiptBalance("");
                      }}
                      className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs text-muted hover:text-ink transition cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </form>
                  );
                })()}

              {msg.detailLines.length > 0 && !msg.undone && (
                <ul className="space-y-1 pl-5 text-[11px] text-ink/90">
                  {msg.detailLines.map((line, i) => (
                    <li key={i} className="list-disc">
                      {line}
                    </li>
                  ))}
                </ul>
              )}

              {msg.followUpNote && !msg.undone && (
                <div className="mt-2 rounded-xl border border-warning-line bg-warning-soft/55 p-2.5 space-y-2">
                  <p className="text-[11px] text-ink leading-relaxed">
                    {msg.followUpNote}
                  </p>
                  {msg.followUpActions && msg.followUpActions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {msg.followUpActions.map((act, idx) => (
                        <button
                          key={`${act.label}-${idx}`}
                          type="button"
                          onClick={() => {
                            if (act.href) {
                              handleOpenManual(act.href);
                            } else if (act.prompt) {
                              void sendMessage(act.prompt, []);
                            }
                          }}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line-strong bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary hover:bg-surface-soft transition cursor-pointer"
                        >
                          <span>{act.label}</span>
                          {act.href && <ExternalLink size={11} aria-hidden="true" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {timeLabel && (
                <div className="flex justify-end pt-0.5">
                  <span className="text-[10px] text-subtle tabular-nums">{timeLabel}</span>
                </div>
              )}
            </div>
            </div>
          </div>
        );
      }

      // Error bubble with 1-tap retry and SaaS quota/plan recovery CTA
      return (
        <div key={msg.id} className="colibri-msg-in pl-7">
          <div
            role="alert"
            className="rounded-2xl border border-danger-line bg-danger-soft p-3 text-xs text-danger-text space-y-2"
          >
            <p>{msg.text}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {isSaasCustomer && msg.isQuotaOrPlanError && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseModal();
                    openPlanModal();
                  }}
                  className="btn-primary min-h-9 !py-1 !px-3 text-[11px] font-semibold cursor-pointer"
                >
                  Activar plan / Ver cuotas
                </button>
              )}
              {msg.retryText && (
                <button
                  type="button"
                  onClick={() =>
                    void sendMessage(
                      msg.retryText!,
                      msg.retryImageDataUrls ??
                        (msg.retryImageDataUrl ? [msg.retryImageDataUrl] : [])
                    )
                  }
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-danger-line bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary cursor-pointer"
                >
                  <RotateCcw size={11} aria-hidden="true" /> Reintentar
                </button>
              )}
            </div>
          </div>
        </div>
      );
    });
  }, [
    activeSearchMsgId,
    batchConfirming,
    catalogs,
    editingReceiptBalance,
    editingReceiptId,
    executingId,
    handleConfirmDraft,
    handleDiscardDraft,
    handleFlushQueuedMessages,
    handleOpenManual,
    handlePatchDraft,
    handleSaveInlineAccountBalance,
    savingReceiptId,
    handleRestoreDraft,
    handleRetryVoiceNote,
    handleUndoReceipt,
    isOffline,
    isSaasCustomer,
    onCloseModal,
    openPlanModal,
    resolvedActiveDraftId,
    sendMessage,
    undoingId,
    visibleMessages,
  ]);

  const readyDraftsCount = useMemo(
    () =>
      openDraftMessages.filter(
        (m) =>
          buildBosqueActionDraft(m.operation, catalogs, catalogs.today).isReadyToConfirm
      ).length,
    [catalogs, openDraftMessages]
  );

  // Contextual follow-up chips positioned within thumb reach above composer
  const contextualChips = useMemo<string[]>(() => {
    if (isAnalyzing || voiceRecorder.isActive) return [];
    if (pendingImages.length > 0) {
      return isSaasSurface
        ? [...FINANCE_SAAS_IMAGE_CONTEXT_CHIPS]
        : [...IMAGE_CONTEXT_CHIPS];
    }
    if (guidedStep !== null) return [];
    if (messages.length === 0 || openDraftMessages.length > 0) return [];
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.kind === "receipt" && !lastMsg.undone) {
      if (isSaasSurface) {
        return [
          "¿Qué tarjeta vence pronto?",
          "¿Cuánto llevo gastado este mes?",
        ];
      }
      if (lastMsg.domainHref === "/trading") {
        return [
          "Programar recordatorio",
          "¿Qué alertas tengo activas?",
          "¿Cuánto llevo gastado en IA?",
        ];
      }
      if (lastMsg.domainHref === "/panico") {
        return ["Anotar en mi diario", "¿Cómo voy con mis pilares hoy?"];
      }
      return ["¿Qué me falta hoy?", "¿Cuánto llevo gastado en IA?"];
    }
    return [];
  }, [
    guidedStep,
    isAnalyzing,
    isSaasSurface,
    messages,
    openDraftMessages.length,
    pendingImages.length,
    voiceRecorder.isActive,
  ]);

  const analyzingText = analyzingHasImage
    ? analyzingStage === 0
      ? "Analizando imagen…"
      : "Clasificando y preparando acción…"
    : analyzingStage === 0
      ? isSaasSurface
        ? "Consultando tus finanzas…"
        : "Consultando tu Bosque (agenda, rutinas, metas)…"
      : "Preparando respuesta…";

  const starterPrompts = useMemo<StarterPromptItem[]>(
    () =>
      isSaasSurface
        ? FINANCE_SAAS_STARTER_PROMPTS
        : getTimeAwareStarterPrompts().map((text) => ({
            label: text,
            text,
            mode: "send" as const,
          })),
    [isSaasSurface]
  );

  const handleSelectStarterPrompt = (item: StarterPromptItem) => {
    if (item.mode === "prefill") {
      setInputText(item.text);
      window.requestAnimationFrame(() => {
        const textarea = document.querySelector<HTMLTextAreaElement>(
          "textarea[data-chat-composer]"
        );
        if (textarea) {
          textarea.focus();
          textarea.setSelectionRange(item.text.length, item.text.length);
        }
      });
      return;
    }
    void sendMessage(item.text);
  };

  return (
    <div onPaste={handlePaste} className="relative flex min-h-0 flex-1 flex-col">
      {/* In-Chat Search Ribbon (Cmd/Ctrl+F or Header Search Button) */}
      {searchOpen && (
        <ColibriChatSearchBar
          query={searchQuery}
          onChangeQuery={(next) => {
            setSearchQuery(next);
            setActiveSearchIdx(0);
            const hits = searchColibriMessages(messages, next);
            if (hits.length > 0) {
              scrollToSearchMatch(hits[0]!);
            }
          }}
          matchCount={searchMatchIds.length}
          activeMatchIndex={clampedSearchIdx}
          onPrev={handleSearchPrev}
          onNext={handleSearchNext}
          onClose={() => {
            setSearchOpen(false);
            setSearchQuery("");
            setActiveSearchIdx(0);
          }}
        />
      )}

      {/* Calm Offline Status Strip (WhatsApp-style queuing notice) */}
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="shrink-0 flex items-center gap-2 border-b border-warning-line bg-warning-soft px-3.5 py-1.5 text-[11px] font-medium text-warning"
        >
          <WifiOff size={12} className="shrink-0" aria-hidden="true" />
          <span>
            Sin conexión · Puedes escribir o grabar notas de voz y se enviarán solas al volver la señal.
          </span>
        </div>
      )}

      {/* 1-Time Contextual Micro-Hint for WhatsApp voice + 0-quota queries */}
      {!isOffline && !guidedStep && !chatGesturesHintSeen && (
        <div className="shrink-0 flex items-center justify-between gap-2 border-b border-line bg-surface-soft/75 px-3.5 py-1.5 text-[11px] text-muted">
          <div className="flex items-center gap-1.5 min-w-0">
            <Lightbulb
              size={12}
              className="text-primary-bright shrink-0"
              aria-hidden="true"
            />
            <span className="leading-snug">
              <strong className="text-ink">Tip:</strong> mantén el micrófono para notas de voz offline, pregunta «¿Qué vence pronto?» (0 cuota) o busca con ⌘F.
            </span>
          </div>
          <button
            type="button"
            aria-label="Ocultar consejo rápido del chat"
            onClick={() => markContextualHintSeen(userId, "chat-whatsapp-gestures")}
            className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded-md text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* In-Chat Personal Memory Drawer */}
      {memoryOpen && (
        <ColibriMemoryDrawer
          isSaasSurface={isSaasSurface}
          onClose={() => setMemoryOpen(false)}
        />
      )}

      {/* Compact Guided Onboarding Step Progress Strip (4 clickable steps) */}
      {guidedStep && (
        <div className="shrink-0 border-b border-line bg-surface-soft/55 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {(
              [
                { id: "liquid", label: "1. Capital" },
                { id: "card", label: "2. Tarjetas" },
                { id: "obligations", label: "3. Deudas" },
                { id: "guide", label: "4. Guía" },
              ] as const
            ).map((item, idx) => {
              const order = {
                liquid: 0,
                card: 1,
                obligations: 2,
                guide: 3,
                done: 4,
              } as const;
              const currentIdx = order[guidedStep];
              const isDone = idx < currentIdx;
              const isActive = idx === currentIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (guidedStep !== item.id) {
                      handleAdvanceGuidedStep(item.id);
                    }
                  }}
                  className={`inline-flex min-h-8 sm:min-h-6 items-center gap-1 rounded-full px-2.5 py-0.5 font-medium transition cursor-pointer ${
                    isActive
                      ? "bg-primary text-on-primary"
                      : isDone
                        ? "bg-success-soft text-success hover:opacity-90"
                        : "bg-surface-raised text-subtle border border-line hover:text-ink"
                  }`}
                >
                  {isDone && <Check size={10} aria-hidden="true" />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            {isSaasCustomer && (
              <button
                type="button"
                onClick={() => {
                  const targetStep: GuidedOnboardingStep =
                    guidedStep === "card" ||
                    guidedStep === "obligations" ||
                    guidedStep === "guide"
                      ? guidedStep
                      : "liquid";
                  setGuidedStep(null);
                  onCloseModal();
                  window.requestAnimationFrame(() =>
                    openColibriSetupWizard({ startStep: targetStep })
                  );
                }}
                className="inline-flex min-h-9 sm:min-h-7 items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 text-[11px] font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
              >
                <SlidersHorizontal size={11} className="text-primary-bright" aria-hidden="true" />
                <span>Guía rápida (0 cuota)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuidedStep(null)}
              className="inline-flex min-h-9 sm:min-h-7 items-center rounded-lg px-2 text-[11px] font-medium text-muted hover:text-ink hover:bg-hover transition cursor-pointer"
            >
              Salir de guía
            </button>
          </div>
        </div>
      )}

      {/* Proactive Due-Date Card Minimum Confirmation Reminder Strip (0 AI tokens) */}
      {visibleProactiveDueCards.length > 0 && (
        <div className="shrink-0 border-b border-line bg-surface-soft/70 px-3.5 py-2.5 space-y-2">
          {visibleProactiveDueCards.slice(0, 2).map((card) => {
            const cardLabel = formatAccountDisplayName(card);
            const pMin = card.minimumPayment ?? 0;
            const sMin = card.secondaryCurrency ? card.secondaryMinimumPayment ?? 0 : 0;
            const minParts: string[] = [];
            if (pMin > 0) minParts.push(formatMoney(pMin, card.currency));
            if (card.secondaryCurrency && sMin > 0) {
              minParts.push(formatMoney(sMin, card.secondaryCurrency));
            }
            const dueBadge =
              card.daysUntilDue === 0
                ? "Vence HOY"
                : card.daysUntilDue === 1
                  ? "Vence mañana"
                  : `Vence en ${card.daysUntilDue}d (${card.nextDueDate})`;
            return (
              <div
                key={card.id}
                className="rounded-xl border border-line bg-surface-raised px-3 py-2.5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CreditCard size={13} className="text-primary-bright shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-ink truncate">
                        {cardLabel}
                      </span>
                      <span className="rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                        {dueBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted tabular-nums">
                      {minParts.length > 0
                        ? `Pago mínimo registrado: ${minParts.join(" + ")}`
                        : "Sin pago mínimo registrado este ciclo"}
                      {card.needsFreshStatementCapture
                        ? ` · Corte del día ${card.cutOffDay ?? "—"} sin actualizar`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismissCardReminder(card)}
                    aria-label={`Ocultar recordatorio de ${cardLabel} por hoy`}
                    className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg text-subtle hover:text-ink hover:bg-hover shrink-0 cursor-pointer"
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenProactiveMinimumDraft(card)}
                    className="btn-primary min-h-9 !py-1 !px-3 text-[11px] font-semibold cursor-pointer"
                  >
                    Confirmar pago mínimo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const onStandaloneColibri =
                        typeof window !== "undefined" &&
                        isColibriHost(window.location.host);
                      if (onStandaloneColibri) {
                        handlePrefillComposer(
                          `Actualiza el corte y pago mínimo de ${cardLabel}`
                        );
                      } else {
                        handleOpenManual(`/finanzas?tab=tarjetas&scanCard=${card.id}`);
                      }
                    }}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-soft px-2.5 py-1 text-[11px] font-medium text-ink hover:border-primary transition cursor-pointer"
                  >
                    <span>Actualizar corte</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Scrollable Chat Thread (`data-sheet-scroll` enables pull-down-to-close at scrollTop=0) */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Conversación con Colibrí"
        data-sheet-scroll
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3"
      >
        {messages.length === 0 ? (
          <div className="py-4 space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-brand-accent/45 bg-surface-raised shadow-md">
              <HummingbirdMascot size={46} animated facing="right" />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-ink">
                {isSaasSurface
                  ? "¿Cómo quieres registrar hoy?"
                  : "¿Qué organizamos o registramos hoy?"}
              </p>
              <p className="text-xs sm:text-sm text-muted max-w-sm mx-auto leading-relaxed">
                {isSaasSurface
                  ? "Elige hablar por voz, tomar foto a un recibo, subir una captura bancaria o escribir abajo."
                  : "Registra rutinas y hábitos, organiza recordatorios en tu calendario o revisa tus tickets de trading. Escribe, dicta por voz o pega una captura."}
              </p>
            </div>

            {/* Direct synchronous multimodal triggers inside user tap gesture (zero modal handoff) */}
            {isSaasSurface && (
              <div className="mx-auto grid max-w-sm grid-cols-3 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setVoiceError(null);
                    if (voiceRecorder.isActive) {
                      void voiceRecorder.finishRecording();
                    } else {
                      void voiceRecorder.startRecording("locked");
                    }
                  }}
                  disabled={isAnalyzing}
                  className="min-h-14 rounded-2xl border border-brand-accent-line bg-brand-accent-soft px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-ink hover:border-brand-accent transition cursor-pointer disabled:opacity-50"
                >
                  <Mic size={18} className="text-brand-accent" aria-hidden="true" />
                  <span>Nota de voz</span>
                </button>
                <button
                  type="button"
                  onClick={() => composerActionsRef.current?.openCamera()}
                  disabled={isAnalyzing || isCompressingImages}
                  className="min-h-14 rounded-2xl border border-line bg-surface-raised px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer disabled:opacity-50"
                >
                  <Camera size={18} className="text-brand-accent" aria-hidden="true" />
                  <span>Cámara</span>
                </button>
                <button
                  type="button"
                  onClick={() => composerActionsRef.current?.openGallery()}
                  disabled={isAnalyzing || isCompressingImages}
                  className="min-h-14 rounded-2xl border border-line bg-surface-raised px-2 py-2.5 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus size={18} className="text-brand-accent" aria-hidden="true" />
                  <span>Subir foto</span>
                </button>
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt.label}
                  type="button"
                  onClick={() => handleSelectStarterPrompt(prompt)}
                  className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface-raised px-3 py-1.5 text-xs font-medium text-ink hover:border-primary hover:bg-surface-soft transition text-left cursor-pointer"
                >
                  {prompt.icon === "card" && (
                    <CreditCard size={13} className="text-brand-accent shrink-0" aria-hidden="true" />
                  )}
                  {prompt.icon === "chart" && (
                    <PieChart size={13} className="text-brand-accent shrink-0" aria-hidden="true" />
                  )}
                  {prompt.icon === "expense" && (
                    <ArrowUpRight size={13} className="text-brand-accent shrink-0" aria-hidden="true" />
                  )}
                  {prompt.icon === "income" && (
                    <ArrowDownLeft size={13} className="text-brand-accent shrink-0" aria-hidden="true" />
                  )}
                  <span>{prompt.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {hiddenOlderCount > 0 && (
              <div className="flex justify-center pb-1">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + LOAD_MORE_STEP)}
                  className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface-raised px-3.5 text-[11px] font-semibold text-muted hover:border-primary hover:text-ink transition cursor-pointer"
                >
                  Cargar mensajes anteriores ({hiddenOlderCount})
                </button>
              </div>
            )}
            {renderedMessages}
          </>
        )}

        {/* Active staged thinking indicator — animated flying hummingbird ONLY here */}
        {isAnalyzing && (
          <div
            role="status"
            aria-live="polite"
            className="colibri-msg-in flex flex-wrap items-center gap-2"
          >
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-surface-raised">
              <HummingbirdMascot size={24} animated flying facing="right" />
            </span>
            <div className="inline-flex items-center gap-2 rounded-2xl border border-line bg-surface-raised px-3.5 py-2 text-xs text-muted">
              <span>{analyzingText}</span>
              <span className="colibri-thinking-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </div>
            <button
              type="button"
              onClick={handleStopAnalyzing}
              aria-label="Detener respuesta"
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-xl border border-line bg-surface-soft px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-danger-line hover:text-danger-text cursor-pointer"
            >
              <Square size={11} className="fill-current" aria-hidden="true" />
              <span>Detener</span>
            </button>
          </div>
        )}
      </div>

      {/* Floating Scroll-to-Bottom Pill when reading older messages */}
      {showScrollDown && (
        <div className="pointer-events-none absolute bottom-24 right-4 z-20 flex justify-end">
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label="Bajar al último mensaje"
            className="pointer-events-auto inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-line bg-surface-raised/95 px-3 text-xs font-medium text-ink shadow-lg backdrop-blur-md transition hover:border-primary cursor-pointer"
          >
            <ArrowDown size={13} aria-hidden="true" />
            <span>Último</span>
          </button>
        </div>
      )}

      {/* Multi-Draft Queue Bar (shown only when 2+ active drafts are open) */}
      {openDraftMessages.length >= 2 && (
        <div className="shrink-0 border-t border-line bg-surface-raised/85 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-subtle">
              <Layers size={11} aria-hidden="true" />
              Cola ({openDraftMessages.length})
            </span>
            {openDraftMessages.map((m, idx) => {
              const active = m.id === resolvedActiveDraftId;
              const td =
                m.operation.operation_type === "TRADE_CREATE"
                  ? m.operation.trade_create_data
                  : null;
              const tradePillLabel =
                td?.symbol && td.strike
                  ? `${td.symbol} ${td.short_strike ? `${td.strike}/${td.short_strike}` : td.strike}${td.option_type === "PUT" ? "P" : td.option_type === "CALL" ? "C" : ""}`
                  : null;
              const label =
                tradePillLabel ??
                BOSQUE_OPERATION_LABELS[m.operation.operation_type] ??
                m.operation.operation_type;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveDraftMsgId(m.id)}
                  className={`min-h-11 sm:min-h-9 rounded-full border px-3 text-[11px] font-semibold transition cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  #{idx + 1} {label}
                </button>
              );
            })}
          </div>

          {readyDraftsCount >= 2 && (
            <button
              type="button"
              disabled={batchConfirming || executingId !== null}
              onClick={() => void handleConfirmAllReady()}
              className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-3 text-xs font-semibold cursor-pointer"
            >
              {batchConfirming
                ? "Confirmando…"
                : `Confirmar todos (${readyDraftsCount})`}
            </button>
          )}
        </div>
      )}

      {/* Composer Footer */}
      <div className="shrink-0 border-t border-line bg-surface-raised/95 px-3 py-2.5 space-y-2 safe-bottom">
        {/* Contextual Thumb-Zone Follow-Up Chips */}
        {contextualChips.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {contextualChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void sendMessage(chip)}
                className="shrink-0 min-h-11 sm:min-h-9 rounded-full border border-line bg-surface-soft/80 px-3 py-1 text-xs font-medium text-ink hover:border-primary transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Contextual Guided Onboarding Quick-Reply Chips (zero AI quota to skip/advance) */}
        {guidedStep && !isAnalyzing && openDraftMessages.length === 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
            {guidedStep === "liquid" && (
              <>
                <button
                  type="button"
                  onClick={() => handlePrefillComposer("Tengo Q en mi cuenta ", 7)}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  Cuenta bancaria…
                </button>
                <button
                  type="button"
                  onClick={() => handlePrefillComposer("Tengo Q en efectivo", 7)}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  Efectivo…
                </button>
                <button
                  type="button"
                  onClick={() => handleAdvanceGuidedStep("card")}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line-strong bg-surface-soft px-3 text-xs font-semibold text-ink hover:bg-hover transition cursor-pointer"
                >
                  Listo con cuentas → Tarjetas
                </button>
              </>
            )}

            {guidedStep === "card" && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    handlePrefillComposer(
                      "Tengo tarjeta  terminación  y debo Q",
                      14
                    )
                  }
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  {guidedCardAdded ? "Otra tarjeta…" : "Escribir tarjeta…"}
                </button>
                <button
                  type="button"
                  onClick={() => composerActionsRef.current?.openCamera()}
                  className="inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  <Camera size={12} aria-hidden="true" />
                  <span>Tomar foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => composerActionsRef.current?.openGallery()}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  Subir captura
                </button>
                <button
                  type="button"
                  onClick={() => handleAdvanceGuidedStep("obligations")}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line-strong bg-surface-soft px-3 text-xs font-semibold text-ink hover:bg-hover transition cursor-pointer"
                >
                  {guidedCardAdded
                    ? "Listo con tarjetas → Deudas"
                    : "No tengo tarjetas →"}
                </button>
              </>
            )}

            {guidedStep === "obligations" && (
              <>
                <button
                  type="button"
                  onClick={() => handlePrefillComposer("Le debo Q a ", 9)}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  Registrar deuda…
                </button>
                <button
                  type="button"
                  onClick={() => handlePrefillComposer("Pago Q de  cada día ", 6)}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line bg-surface-raised px-3 text-xs font-medium text-ink hover:border-line-strong hover:bg-hover transition cursor-pointer"
                >
                  Gasto fijo…
                </button>
                <button
                  type="button"
                  onClick={() => handleAdvanceGuidedStep("guide")}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-full border border-line-strong bg-surface-soft px-3 text-xs font-semibold text-ink hover:bg-hover transition cursor-pointer"
                >
                  Listo → Ver guía rápida
                </button>
              </>
            )}

            {guidedStep === "guide" && (
              <>
                {COLIBRI_GUIDE_TOPICS.map((topic) => {
                  const seen = seenGuideTopics.includes(topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => handleShowGuideTopic(topic.id)}
                      className={`inline-flex min-h-11 sm:min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-medium transition cursor-pointer ${
                        seen
                          ? "border-success-line bg-success-soft text-success"
                          : "border-line bg-surface-raised text-ink hover:border-line-strong hover:bg-hover"
                      }`}
                    >
                      {seen && <Check size={11} aria-hidden="true" />}
                      <span>{topic.shortLabel}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setGuidedStep(null);
                    onCloseModal();
                  }}
                  className="btn-primary min-h-11 sm:min-h-8 !py-1 !px-3.5 text-xs font-semibold cursor-pointer"
                >
                  Ir a mi panel
                </button>
              </>
            )}

            {guidedStep === "done" && (
              <button
                type="button"
                onClick={() => {
                  setGuidedStep(null);
                  onCloseModal();
                }}
                className="btn-primary min-h-11 sm:min-h-9 !py-1.5 !px-4 text-xs font-semibold cursor-pointer"
              >
                Ver mi panel completo
              </button>
            )}
          </div>
        )}

        {showCameraQuickCta && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-primary/35 bg-primary/10 px-3 py-2">
            <span className="text-xs text-ink">
              Toca para abrir la cámara y fotografiar tu ticket o recibo:
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowCameraQuickCta(false);
                  composerActionsRef.current?.openCamera();
                }}
                className="btn-primary min-h-10 sm:min-h-8 !py-1.5 !px-3 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera size={13} aria-hidden="true" />
                <span>Abrir cámara</span>
              </button>
              <button
                type="button"
                onClick={() => setShowCameraQuickCta(false)}
                aria-label="Ocultar acceso rápido de cámara"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-subtle hover:text-ink cursor-pointer"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <ChatComposer
          value={inputText}
          onChange={setInputText}
          onSubmit={() => {
            voiceRecorder.cancelRecording();
            void sendMessage(inputText);
          }}
          disabled={isAnalyzing}
          voice={{
            supported: voiceRecorder.voiceSupported,
            status: voiceRecorder.status,
            elapsedSec: voiceRecorder.elapsedSec,
            isNearLimit: voiceRecorder.isNearLimit,
            subscribeLiveLevel: voiceRecorder.subscribeLiveLevel,
            previewAudioUrl: voiceRecorder.previewAudioUrl,
            previewWaveform: voiceRecorder.previewWaveform,
            previewDurationSec: voiceRecorder.previewDurationSec,
            onStartHold: () => {
              setVoiceError(null);
              void voiceRecorder.startRecording("hold");
            },
            onStartLocked: () => {
              setVoiceError(null);
              void voiceRecorder.startRecording("locked");
            },
            onLock: voiceRecorder.lockRecording,
            onPause: voiceRecorder.pauseRecording,
            onResume: voiceRecorder.resumeRecording,
            onCancel: voiceRecorder.cancelRecording,
            onSend: () => void voiceRecorder.finishRecording(),
          }}
          onPickImageFiles={(files) => void handleSelectImageFiles(files)}
          pendingImages={pendingImages}
          onRemovePendingImage={(id) =>
            setPendingImages((prev) => prev.filter((img) => img.id !== id))
          }
          onClearAllPendingImages={() => setPendingImages([])}
          voiceError={voiceError}
          isCompressingImages={isCompressingImages}
          actionsRef={composerActionsRef}
          onComposerFocus={() => scrollToBottom(false)}
          onPaste={handlePaste}
        />

        {lastUsage && isColibriDebugEnabled() && (
          <p className="text-[10px] font-mono text-subtle flex items-center justify-between gap-2 px-1 tabular-nums">
            <span className="truncate">
              {lastUsage.model}
              {lastUsage.usedFallback ? " (fallback)" : ""} · {lastUsage.latencyMs} ms
            </span>
            <span className="shrink-0">
              {formatUsd(lastUsage.estimatedCostUsd)}
              {lastUsage.cachedTokens > 0
                ? ` · caché ${Math.round((lastUsage.cachedTokens / Math.max(1, lastUsage.promptTokens)) * 100)}%`
                : ""}
            </span>
          </p>
        )}
      </div>

      {/* Fullscreen Image Preview Lightbox (native top-layer <dialog>) */}
      <dialog
        ref={lightboxDialogRef}
        aria-label="Vista previa de captura"
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setLightboxImageUrl(null);
        }}
        onClose={(e) => {
          e.stopPropagation();
          setLightboxImageUrl(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) {
            setLightboxImageUrl(null);
          }
        }}
        className="fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none items-center justify-center border-0 bg-scrim p-4 backdrop-blur-xs backdrop:bg-transparent open:flex [&:not([open])]:hidden"
      >
        {lightboxImageUrl && (
          <>
            <button
              type="button"
              onClick={() => setLightboxImageUrl(null)}
              aria-label="Cerrar vista previa"
              className="fixed right-4 top-4 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong bg-surface-raised text-ink shadow-md hover:bg-surface-soft"
            >
              <X size={18} aria-hidden="true" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxImageUrl}
              alt="Imagen adjunta ampliada"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] max-w-[94vw] rounded-xl border border-line-strong object-contain shadow-2xl"
            />
          </>
        )}
      </dialog>
    </div>
  );
}
