import type { BosqueOperation } from "../types/bosque-operations";
import type { ReceiptUndoTarget } from "../types/envelope";
import type { CardPaymentFollowUpAction } from "./card-payment-reconciliation";

export interface VoiceNoteMessageMeta {
  /** Key in IndexedDB (`colibri-voice-notes-v1`) to replay the local 16 kHz WAV blob. */
  audioId: string;
  /** Duration in seconds (e.g. 7.4). */
  durationSec: number;
  /** Normalized amplitude bars (10..100) sampled during recording for the waveform. */
  waveform: number[];
  /** Optimistic UI lifecycle status while TinyASR runs off the main thread. */
  status: "downloading" | "transcribing" | "ready" | "error";
  /** First-run model download percentage (0..100), never persisted. */
  downloadProgress?: number;
  /** Optional error label when transcription fails (enables 1-tap retry without re-recording). */
  errorMessage?: string;
}

export type PersistedChatMessage =
  | {
      id: string;
      kind: "user";
      text: string;
      createdAt?: number;
      hadImage?: boolean;
      imagePreviewUrl?: string | null;
      imagePreviewUrls?: string[];
      voiceNote?: VoiceNoteMessageMeta;
      deliveryStatus?: "sent" | "queued";
      /** Ephemeral offline attachment retry payload (never synced to Postgres). */
      queuedImageDataUrls?: string[];
    }
  | {
      id: string;
      kind: "assistant";
      text: string;
      createdAt?: number;
      /** True when resolved deterministically without Gemini tokens or SaaS quota. */
      instantZeroQuota?: boolean;
    }
  | {
      id: string;
      kind: "draft";
      operation: BosqueOperation;
      createdAt?: number;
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
      createdAt?: number;
      domainHref?: string;
      undone?: boolean;
      followUpNote?: string | null;
      followUpActions?: CardPaymentFollowUpAction[];
    }
  | {
      id: string;
      kind: "error";
      text: string;
      createdAt?: number;
      retryText?: string;
      retryImageDataUrl?: string | null;
      retryImageDataUrls?: string[];
      isQuotaOrPlanError?: boolean;
    };

const LEGACY_STORAGE_KEY = "bosque:colibri-thread:v1";
const MAX_STORED_MESSAGES = 30;
const THREAD_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface StoredThreadEnvelope {
  v: 2;
  updatedAt: number;
  messages: PersistedChatMessage[];
}

function storageKeyForUser(userId?: string | null): string {
  return `bosque:colibri-thread:v2:${userId || "anon"}`;
}

export function sanitizeColibriMessages(
  messages: PersistedChatMessage[],
  maxMessages = MAX_STORED_MESSAGES
): PersistedChatMessage[] {
  return messages.slice(-maxMessages).map((msg) => {
    if (msg.kind === "user") {
      const cleanedVoiceNote: VoiceNoteMessageMeta | undefined = msg.voiceNote
        ? {
            audioId: msg.voiceNote.audioId,
            durationSec: msg.voiceNote.durationSec,
            waveform: msg.voiceNote.waveform.slice(0, 48),
            status:
              msg.voiceNote.status === "error"
                ? "error"
                : msg.text.trim().length > 0
                  ? "ready"
                  : msg.voiceNote.status === "ready"
                    ? "ready"
                    : "error",
            ...(msg.voiceNote.errorMessage
              ? { errorMessage: msg.voiceNote.errorMessage }
              : {}),
          }
        : undefined;
      return {
        id: msg.id,
        kind: "user",
        text: msg.text,
        ...(typeof msg.createdAt === "number" ? { createdAt: msg.createdAt } : {}),
        hadImage: Boolean(msg.hadImage || msg.imagePreviewUrl),
        ...(cleanedVoiceNote ? { voiceNote: cleanedVoiceNote } : {}),
        ...(msg.deliveryStatus === "queued" ? { deliveryStatus: "queued" as const } : {}),
      };
    }
    if (msg.kind === "error") {
      return {
        id: msg.id,
        kind: "error",
        text: msg.text,
        ...(typeof msg.createdAt === "number" ? { createdAt: msg.createdAt } : {}),
        retryText: msg.retryText,
        isQuotaOrPlanError: msg.isQuotaOrPlanError,
      };
    }
    return msg;
  });
}

/**
 * Returns true when any message is mid-download, mid-transcription, or queued offline
 * so debounced cloud PUTs wait until the turn reaches a stable state.
 */
export function hasTransientColibriMessages(
  messages: readonly PersistedChatMessage[]
): boolean {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i]!;
    if (m.kind === "user") {
      if (m.deliveryStatus === "queued") return true;
      if (
        m.voiceNote &&
        (m.voiceNote.status === "downloading" || m.voiceNote.status === "transcribing")
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes a stable JSON signature of the cloud-synced tail so identical payloads
 * never trigger redundant `PUT /api/ai/thread` writes to Supabase.
 */
export function computeThreadCloudDigest(
  messages: PersistedChatMessage[]
): string {
  return JSON.stringify(sanitizeColibriMessages(messages, MAX_STORED_MESSAGES));
}

export function loadPersistedColibriThread(
  userId?: string | null
): { messages: PersistedChatMessage[]; updatedAt: number } {
  if (typeof window === "undefined") return { messages: [], updatedAt: 0 };
  try {
    // Clear legacy un-scoped key so shared browsers never leak threads across accounts
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    const key = storageKeyForUser(userId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return { messages: [], updatedAt: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredThreadEnvelope>;
    if (
      parsed.v !== 2 ||
      typeof parsed.updatedAt !== "number" ||
      !Array.isArray(parsed.messages)
    ) {
      return { messages: [], updatedAt: 0 };
    }
    if (Date.now() - parsed.updatedAt > THREAD_TTL_MS) {
      window.localStorage.removeItem(key);
      return { messages: [], updatedAt: 0 };
    }
    return {
      messages: parsed.messages.slice(-MAX_STORED_MESSAGES),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return { messages: [], updatedAt: 0 };
  }
}

/**
 * Persists recent Colibrí messages user-scoped without heavy base64 data URLs
 * as an instant local cache alongside Supabase cross-device sync.
 */
export function savePersistedColibriThread(
  messages: PersistedChatMessage[],
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    const key = storageKeyForUser(userId);
    if (messages.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    const payload: StoredThreadEnvelope = {
      v: 2,
      updatedAt: Date.now(),
      messages: sanitizeColibriMessages(messages),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    /* ignore storage quota / privacy mode restrictions */
  }
}

export function clearPersistedColibriThread(userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    window.localStorage.removeItem(storageKeyForUser(userId));
  } catch {
    /* ignore */
  }
}

export async function fetchCloudColibriThread(): Promise<{
  messages: PersistedChatMessage[];
  updatedAt: number;
} | null> {
  try {
    const res = await fetch("/api/ai/thread", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      messages?: PersistedChatMessage[];
      updatedAt?: string | null;
    };
    const updatedMs = json.updatedAt ? Date.parse(json.updatedAt) : 0;
    return {
      messages: Array.isArray(json.messages) ? json.messages.slice(-MAX_STORED_MESSAGES) : [],
      updatedAt: Number.isNaN(updatedMs) ? 0 : updatedMs,
    };
  } catch {
    return null;
  }
}

export async function saveCloudColibriThread(
  messages: PersistedChatMessage[]
): Promise<void> {
  try {
    await fetch("/api/ai/thread", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: sanitizeColibriMessages(messages) }),
    });
  } catch {
    /* non-blocking cross-device sync */
  }
}

export async function clearCloudColibriThread(): Promise<void> {
  try {
    await fetch("/api/ai/thread", { method: "DELETE" });
  } catch {
    /* non-blocking */
  }
}
