"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  CheckCircle2,
  ImagePlus,
  Layers,
  Mic,
  MicOff,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react";
import { todayISO } from "@/lib/plan-calendar";
import type {
  AiRequestUsageMeta,
  ChatTurn,
  ReceiptUndoTarget,
} from "../types/envelope";
import type {
  AgentContextCatalogs,
  BosqueAgentEnvelope,
  BosqueOperation,
} from "../types/bosque-operations";
import {
  interpretLocalFollowUp,
  type BosqueLocalPatch,
} from "../utils/local-fast-path";
import { buildBosqueActionDraft } from "../utils/map-to-domain";
import { useSpeechDictation } from "../hooks/use-speech-dictation";
import { DraftCard } from "./draft-card";
import { HummingbirdMascot } from "./hummingbird-mascot";

const CLIENT_TIMEOUT_MS = 18_000;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

const STARTER_PROMPTS = [
  "¿Qué tickets tengo guardados o abiertos?",
  "¿Cómo voy con mi meta y sesiones de software esta semana?",
  "¿Cómo voy con mis pilares y actividades hoy?",
  "Registra 60 min de software avanzando mi proyecto",
] as const;

type ChatMessage =
  | {
      id: string;
      kind: "user";
      text: string;
      imagePreviewUrl?: string | null;
    }
  | {
      id: string;
      kind: "assistant";
      text: string;
    }
  | {
      id: string;
      kind: "draft";
      operation: BosqueOperation;
      dismissed?: boolean;
      confirmed?: boolean;
    }
  | {
      id: string;
      kind: "receipt";
      title: string;
      detail: string;
      detailLines: string[];
      undoTarget: ReceiptUndoTarget;
      undone?: boolean;
    }
  | {
      id: string;
      kind: "error";
      text: string;
      retryText?: string;
      retryImageDataUrl?: string | null;
    };

export interface BosqueAiAssistantHandle {
  attachSharedPayload: (payload: { imageDataUrl?: string | null; text?: string | null }) => void;
  startVoice: () => void;
}

export interface BosqueAiAssistantProps {
  isOpen: boolean;
  autoListenToken: number;
  onCloseModal: () => void;
  onActivitiesMutated: () => Promise<void>;
  /** Optional imperative handle for standalone `/colibri` shared media & voice handoff. */
  apiRef?: RefObject<BosqueAiAssistantHandle | null>;
  /** Optional callback invoked when speech recognition fails; return true to handle UI externally. */
  onVoiceErrorCode?: (code: string) => boolean | void;
}

function makeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });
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
  if (patch.routineStatus && op.operation_type === "ROUTINE_LOG" && op.routine_data) {
    return {
      ...op,
      routine_data: { ...op.routine_data, status: patch.routineStatus },
    };
  }
  return op;
}

const EMPTY_CATALOGS: AgentContextCatalogs = {
  today: "",
  trades: [],
  alerts: [],
  routineItems: [],
  coolOffActive: false,
  coolOffReason: "",
  maxRiskPerTradeUsd: 200,
};

export function BosqueAiAssistant({
  isOpen,
  autoListenToken,
  onCloseModal,
  onActivitiesMutated,
  apiRef,
  onVoiceErrorCode,
}: BosqueAiAssistantProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [catalogs, setCatalogs] = useState<AgentContextCatalogs>(() => ({
    ...EMPTY_CATALOGS,
    today: todayISO(),
  }));
  const [activeDraftMsgId, setActiveDraftMsgId] = useState<string | null>(null);
  const [inputText, setInputText] = useState("");
  const [pendingImageDataUrl, setPendingImageDataUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const [batchConfirming, setBatchConfirming] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [lastUsage, setLastUsage] = useState<AiRequestUsageMeta | null>(null);

  // Derive open draft queue (max 5 active drafts)
  const openDraftMessages = useMemo(
    () =>
      messages
        .filter(
          (m): m is Extract<ChatMessage, { kind: "draft" }> =>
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

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, isAnalyzing, scrollToBottom]);

  const notifyDomainUpdated = useCallback(
    async (domain: "trading" | "activities") => {
      if (domain === "trading") {
        window.dispatchEvent(new CustomEvent("bosque:trading-updated"));
      } else {
        await onActivitiesMutated();
      }
    },
    [onActivitiesMutated]
  );

  const handleConfirmDraft = useCallback(
    async (draftMsgId: string, overrideOp?: BosqueOperation): Promise<boolean> => {
      const targetMsg = messages.find(
        (m): m is Extract<ChatMessage, { kind: "draft" }> =>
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
          domainRefresh?: "trading" | "activities";
          catalogs?: AgentContextCatalogs;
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

        setMessages((prev) => [
          ...prev.map((m) =>
            m.id === draftMsgId && m.kind === "draft"
              ? { ...m, operation: op, confirmed: true }
              : m
          ),
          {
            id: makeId(),
            kind: "receipt",
            title: payload.receiptTitle || "Operación guardada",
            detail: payload.receiptDetail || "",
            detailLines: payload.detailLines || [],
            undoTarget: payload.undoTarget!,
          },
        ]);

        if (payload.domainRefresh) {
          await notifyDomainUpdated(payload.domainRefresh);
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
    [messages, notifyDomainUpdated]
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
          domainRefresh?: "trading" | "activities";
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
        }
      } finally {
        setUndoingId(null);
      }
    },
    [notifyDomainUpdated]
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

  const handleOpenManual = useCallback(
    (href: string) => {
      onCloseModal();
      router.push(href);
    },
    [onCloseModal, router]
  );

  /**
   * Builds bounded chat history; trims history after the last confirmed receipt
   * once the draft queue is empty so completed turns never contaminate new commands.
   */
  const buildTrimmedHistory = useCallback((): ChatTurn[] => {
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
      if (m.kind === "user") {
        turns.push({ role: "user", text: m.text.slice(0, 580) });
      } else if (m.kind === "assistant") {
        turns.push({ role: "assistant", text: m.text.slice(0, 580) });
      }
    }
    return turns.slice(-6);
  }, [messages, openDraftMessages.length]);

  const sendMessage = useCallback(
    async (rawText: string, explicitImageDataUrl?: string | null) => {
      const text = rawText.trim();
      const imageToSend =
        explicitImageDataUrl !== undefined
          ? explicitImageDataUrl
          : pendingImageDataUrl;
      if (!text && !imageToSend) return;
      const effectiveMessage =
        text ||
        "Lee esta captura de IBKR: si es una orden ejecutada o compra nueva, prepara el registro del trade con sus alertas; si es una cotización de un trade abierto, revisa su rentabilidad.";

      setVoiceError(null);
      setInputText("");
      setPendingImageDataUrl(null);

      // 1) Local <5ms fast-path ONLY when an active draft exists and NO image is attached
      if (resolvedActiveDraftId && !imageToSend) {
        const activeDraftMsg = openDraftMessages.find(
          (m) => m.id === resolvedActiveDraftId
        );
        if (activeDraftMsg) {
          const fast = interpretLocalFollowUp(effectiveMessage, {
            activeOperationType: activeDraftMsg.operation.operation_type,
          });
          if (fast.action === "cancel") {
            setMessages((prev) => [
              ...prev,
              { id: makeId(), kind: "user", text: effectiveMessage },
              {
                id: makeId(),
                kind: "assistant",
                text: fast.summary || "Borrador descartado.",
              },
            ]);
            handleDiscardDraft(activeDraftMsg.id);
            return;
          }
          if (fast.action === "modify") {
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
            setMessages((prev) => [
              ...prev,
              { id: makeId(), kind: "user", text: effectiveMessage },
              {
                id: makeId(),
                kind: "assistant",
                text: fast.summary || "Borrador actualizado.",
              },
            ]);
            handlePatchDraft(activeDraftMsg.id, patched);
            return;
          }
          if (fast.action === "confirm") {
            const nextOp = fast.patch
              ? applyLocalPatchToOperation(activeDraftMsg.operation, fast.patch)
              : activeDraftMsg.operation;
            setMessages((prev) => [
              ...prev,
              { id: makeId(), kind: "user", text: effectiveMessage },
            ]);
            if (fast.patch) handlePatchDraft(activeDraftMsg.id, nextOp);
            await handleConfirmDraft(activeDraftMsg.id, nextOp);
            return;
          }
        }
      }

      // 2) Remote Gemini Multi-Intent Router with 18s client AbortController
      setMessages((prev) => [
        ...prev,
        {
          id: makeId(),
          kind: "user",
          text: effectiveMessage,
          imagePreviewUrl: imageToSend,
        },
      ]);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const clientTimer = window.setTimeout(
        () => controller.abort(),
        CLIENT_TIMEOUT_MS
      );

      setIsAnalyzing(true);
      try {
        const draftQueueOps = openDraftMessages.map((m) => m.operation);
        const activeIdx = resolvedActiveDraftId
          ? openDraftMessages.findIndex((m) => m.id === resolvedActiveDraftId)
          : null;

        const res = await fetch("/api/ai/parse-intent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: effectiveMessage,
            history: buildTrimmedHistory(),
            draftQueue: draftQueueOps,
            activeDraftIndex: activeIdx !== null && activeIdx >= 0 ? activeIdx : null,
            clientDate: todayISO(),
            clientTimezoneOffsetMin: new Date().getTimezoneOffset(),
            imageDataUrl: imageToSend,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as {
          error?: string;
          envelope?: BosqueAgentEnvelope;
          catalogs?: AgentContextCatalogs;
          usage?: AiRequestUsageMeta;
        };

        if (!res.ok || !payload.envelope) {
          throw new Error(
            payload.error || `Error del asistente (HTTP ${res.status}).`
          );
        }

        if (payload.catalogs) setCatalogs(payload.catalogs);
        if (payload.usage) setLastUsage(payload.usage);

        const env = payload.envelope;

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
          setMessages((prev) => {
            const next = prev.map((m) =>
              m.id === targetDraft.id && m.kind === "draft"
                ? { ...m, operation: updatedOp }
                : m
            );
            if (env.assistant_reply) {
              next.push({
                id: makeId(),
                kind: "assistant",
                text: env.assistant_reply,
              });
            }
            return next;
          });
          setActiveDraftMsgId(targetDraft.id);
          return;
        }

        if (
          env.conversation_action === "CREATE_OPERATIONS" &&
          env.operations.length > 0
        ) {
          const createdDraftMsgs: ChatMessage[] = env.operations.map((op) => ({
            id: makeId(),
            kind: "draft",
            operation: op,
          }));
          const lastCreatedId = createdDraftMsgs[createdDraftMsgs.length - 1]!.id;
          setMessages((prev) => [
            ...prev,
            ...(env.assistant_reply
              ? [
                  {
                    id: makeId(),
                    kind: "assistant" as const,
                    text: env.assistant_reply,
                  },
                ]
              : []),
            ...createdDraftMsgs,
          ]);
          setActiveDraftMsgId(lastCreatedId);
          return;
        }

        // CONVERSATION
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "assistant",
            text:
              env.assistant_reply ||
              "¿Qué deseas revisar o registrar en tus tickets o actividades?",
          },
        ]);
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === "AbortError";
        setMessages((prev) => [
          ...prev,
          {
            id: makeId(),
            kind: "error",
            text: isAbort
              ? "La solicitud tardó más de 18 segundos. Puedes reintentar o usar la vista manual."
              : err instanceof Error
                ? err.message
                : "No se pudo conectar con el asistente.",
            retryText: effectiveMessage,
            retryImageDataUrl: imageToSend,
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
      handleConfirmDraft,
      handleDiscardDraft,
      handleOpenManual,
      handlePatchDraft,
      openDraftMessages,
      pendingImageDataUrl,
      resolvedActiveDraftId,
    ]
  );

  const speech = useSpeechDictation({
    lang: "es-MX",
    isOpen,
    autoListenToken,
    onTranscriptChange: (t) => setInputText(t),
    onAutoSubmit: (finalText) => {
      void sendMessage(finalText);
    },
    onError: (code) => {
      const handled = onVoiceErrorCode?.(code);
      if (handled) return;
      setVoiceError(
        code === "not-allowed"
          ? "Permiso de micrófono denegado en el navegador."
          : "No se pudo usar el micrófono. Escribe tu mensaje."
      );
    },
  });

  useImperativeHandle(
    apiRef,
    () => ({
      attachSharedPayload: ({ imageDataUrl, text }) => {
        if (imageDataUrl) {
          setPendingImageDataUrl(imageDataUrl);
          setVoiceError(null);
        }
        if (text) {
          setInputText((prev) => (prev.trim() ? prev : text));
        }
      },
      startVoice: () => {
        setVoiceError(null);
        speech.startListening();
      },
    }),
    [speech]
  );

  const handleSelectImageFile = useCallback(async (file: File) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setVoiceError("Formato no soportado. Usa PNG, JPEG o WEBP.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      setVoiceError("La imagen debe pesar menos de 5 MB.");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      setPendingImageDataUrl(dataUrl);
      setVoiceError(null);
    } catch {
      setVoiceError("No se pudo leer la imagen seleccionada.");
    }
  }, []);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleSelectImageFile(blob);
            break;
          }
        }
      }
    },
    [handleSelectImageFile]
  );

  // CRITICAL 60fps optimization: memoize message thread strictly WITHOUT `inputText`
  const renderedMessages = useMemo(() => {
    return messages.map((msg) => {
      if (msg.kind === "user") {
        return (
          <div key={msg.id} className="flex justify-end">
            <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-xs sm:text-sm space-y-2 shadow-xs" style={{ color: "var(--on-primary)" }}>
              {msg.imagePreviewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={msg.imagePreviewUrl}
                  alt="Captura adjunta"
                  className="max-h-36 rounded-lg border border-white/25 object-contain bg-black/20"
                />
              )}
              <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
            </div>
          </div>
        );
      }

      if (msg.kind === "assistant") {
        return (
          <div key={msg.id} className="flex items-start gap-2">
            {/* Static hummingbird on historical messages -> zero composited animation lag */}
            <span className="mt-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-500/30 bg-surface-raised">
              <HummingbirdMascot size={22} animated={false} facing="right" />
            </span>
            <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-line bg-surface-raised px-3.5 py-2.5 text-xs sm:text-sm text-ink whitespace-pre-wrap leading-relaxed">
              {msg.text}
            </div>
          </div>
        );
      }

      if (msg.kind === "draft") {
        if (msg.dismissed || msg.confirmed) return null;
        const mapped = buildBosqueActionDraft(msg.operation, catalogs, catalogs.today);
        return (
          <div key={msg.id} className="pl-7">
            <DraftCard
              draft={mapped}
              isActive={msg.id === resolvedActiveDraftId}
              executing={executingId === msg.id || batchConfirming}
              onPatchDraft={(nextOp) => handlePatchDraft(msg.id, nextOp)}
              onConfirm={() => void handleConfirmDraft(msg.id)}
              onDiscard={() => handleDiscardDraft(msg.id)}
              onOpenManual={handleOpenManual}
            />
          </div>
        );
      }

      if (msg.kind === "receipt") {
        return (
          <div key={msg.id} className="pl-7">
            <div
              className={`rounded-2xl border p-3 space-y-1.5 text-xs ${
                msg.undone
                  ? "border-line bg-surface-soft/35 opacity-70"
                  : "border-emerald-600/45 bg-emerald-600/[0.08]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-1.5 min-w-0">
                  <CheckCircle2
                    size={14}
                    className={`mt-0.5 shrink-0 ${
                      msg.undone ? "text-subtle" : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`font-semibold text-ink ${msg.undone ? "line-through" : ""}`}
                    >
                      {msg.title}
                    </p>
                    {msg.detail && <p className="text-[11px] text-muted">{msg.detail}</p>}
                  </div>
                </div>

                {msg.undone ? (
                  <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[10px] font-medium text-subtle">
                    Revertido
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={undoingId === msg.id}
                    onClick={() => void handleUndoReceipt(msg.id, msg.undoTarget)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 py-1 text-[11px] font-semibold text-ink hover:border-primary transition"
                  >
                    <Undo2 size={11} />
                    {undoingId === msg.id ? "Deshaciendo…" : "Deshacer"}
                  </button>
                )}
              </div>

              {msg.detailLines.length > 0 && !msg.undone && (
                <ul className="space-y-1 pl-5 text-[11px] text-ink/90">
                  {msg.detailLines.map((line, i) => (
                    <li key={i} className="list-disc">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        );
      }

      // Error bubble with 1-tap retry
      return (
        <div key={msg.id} className="pl-7">
          <div className="rounded-2xl border border-rose-500/45 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-2">
            <p>{msg.text}</p>
            {msg.retryText && (
              <button
                type="button"
                onClick={() =>
                  void sendMessage(msg.retryText!, msg.retryImageDataUrl ?? null)
                }
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-surface-raised px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-primary"
              >
                <RotateCcw size={11} /> Reintentar
              </button>
            )}
          </div>
        </div>
      );
    });
  }, [
    batchConfirming,
    catalogs,
    executingId,
    handleConfirmDraft,
    handleDiscardDraft,
    handleOpenManual,
    handlePatchDraft,
    handleUndoReceipt,
    messages,
    resolvedActiveDraftId,
    sendMessage,
    undoingId,
  ]);

  const readyDraftsCount = useMemo(
    () =>
      openDraftMessages.filter(
        (m) => buildBosqueActionDraft(m.operation, catalogs, catalogs.today).isReadyToConfirm
      ).length,
    [catalogs, openDraftMessages]
  );

  return (
    <div onPaste={handlePaste} className="flex min-h-0 flex-1 flex-col">
      {/* Scrollable Chat Thread (`data-sheet-scroll` enables pull-down-to-close at scrollTop=0) */}
      <div
        ref={scrollRef}
        data-sheet-scroll
        className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3"
      >
        {messages.length === 0 ? (
          <div className="py-4 space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-500/40 bg-surface-raised shadow-md">
              <HummingbirdMascot size={46} animated facing="right" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">
                ¿Qué revisamos o registramos hoy?
              </p>
              <p className="text-xs text-muted max-w-sm mx-auto leading-relaxed">
                Pregúntame por tus tickets de IBKR, recordatorios o pilares del día, pega una
                captura de compra/precio o díctame acciones por voz.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-full border border-line bg-surface-raised px-3 py-1.5 text-[11px] font-medium text-ink hover:border-primary transition text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          renderedMessages
        )}

        {/* Active thinking indicator — animated flying hummingbird ONLY here */}
        {isAnalyzing && (
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-surface-raised">
              <HummingbirdMascot size={24} animated flying facing="right" />
            </span>
            <div className="rounded-2xl border border-line bg-surface-raised px-3 py-2 text-xs text-muted">
              Analizando…
            </div>
          </div>
        )}
      </div>

      {/* Multi-Draft Queue Bar (up to 5 selectable chips + Confirmar todos) */}
      {openDraftMessages.length > 0 && (
        <div className="border-t border-line bg-surface-raised/85 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-subtle">
              <Layers size={11} />
              Cola ({openDraftMessages.length})
            </span>
            {openDraftMessages.map((m, idx) => {
              const active = m.id === resolvedActiveDraftId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setActiveDraftMsgId(m.id)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                    active
                      ? "border-primary bg-primary text-white"
                      : "border-line bg-surface-soft text-muted hover:text-ink"
                  }`}
                >
                  #{idx + 1} {m.operation.operation_type.replace(/_/g, " ")}
                </button>
              );
            })}
          </div>

          {readyDraftsCount >= 2 && (
            <button
              type="button"
              disabled={batchConfirming || executingId !== null}
              onClick={() => void handleConfirmAllReady()}
              className="btn-primary !py-1 !px-2.5 text-[11px] font-semibold"
            >
              {batchConfirming
                ? "Confirmando…"
                : `Confirmar todos (${readyDraftsCount})`}
            </button>
          )}
        </div>
      )}

      {/* Composer Footer */}
      <div className="border-t border-line bg-surface-raised/95 px-3 py-2.5 space-y-2 safe-bottom">
        {voiceError && (
          <p className="text-[11px] text-rose-500 px-1">{voiceError}</p>
        )}

        {pendingImageDataUrl && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-surface-soft/70 px-2.5 py-1.5">
            <div className="flex items-center gap-2 min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pendingImageDataUrl}
                alt="Vista previa IBKR"
                className="h-9 w-9 rounded-md object-cover border border-line"
              />
              <span className="text-[11px] text-ink truncate">
                Captura lista para enviar a Gemini
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingImageDataUrl(null)}
              aria-label="Quitar imagen"
              className="rounded-md p-1 text-subtle hover:text-ink"
            >
              <X size={13} />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            speech.stopListening(true);
            void sendMessage(inputText);
          }}
          className="flex items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Adjuntar captura de IBKR"
            title="Adjuntar captura de compra o cotización (o Ctrl+V)"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-soft text-muted hover:text-ink hover:border-primary transition"
          >
            <ImagePlus size={15} />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleSelectImageFile(f);
              e.target.value = "";
            }}
          />

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={
              speech.isListening
                ? "Escuchando… habla ahora"
                : "Escribe, dicta o pega captura (Ctrl+V)…"
            }
            className="input-field !py-2 text-xs sm:text-sm flex-1"
          />

          {speech.speechSupported && (
            <button
              type="button"
              onClick={speech.toggleVoice}
              aria-label={speech.isListening ? "Detener dictado" : "Dictar por voz"}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                speech.isListening
                  ? "ai-orb-listening border-rose-500 bg-rose-600 text-white"
                  : "border-line bg-surface-soft text-muted hover:text-ink hover:border-primary"
              }`}
            >
              {speech.isListening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
          )}

          <button
            type="submit"
            disabled={isAnalyzing || (!inputText.trim() && !pendingImageDataUrl)}
            aria-label="Enviar mensaje"
            className="btn-primary !h-9 !w-9 !p-0 shrink-0 !rounded-xl"
          >
            <ArrowUp size={16} />
          </button>
        </form>

        {lastUsage && (
          <p className="text-[10px] font-mono text-subtle flex items-center justify-between px-1">
            <span>
              {lastUsage.model}
              {lastUsage.usedFallback ? " (fallback)" : ""} · {lastUsage.latencyMs} ms
            </span>
            <span>
              {lastUsage.cachedTokens > 0
                ? `caché ${Math.round((lastUsage.cachedTokens / Math.max(1, lastUsage.promptTokens)) * 100)}%`
                : "listo"}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
