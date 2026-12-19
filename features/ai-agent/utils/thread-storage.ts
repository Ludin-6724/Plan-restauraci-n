import type { BosqueOperation } from "../types/bosque-operations";
import type { ReceiptUndoTarget } from "../types/envelope";

export type PersistedChatMessage =
  | {
      id: string;
      kind: "user";
      text: string;
      hadImage?: boolean;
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
      domainHref?: string;
      undone?: boolean;
    }
  | {
      id: string;
      kind: "error";
      text: string;
      retryText?: string;
      retryImageDataUrl?: string | null;
    };

const STORAGE_KEY = "bosque:colibri-thread:v1";
const MAX_STORED_MESSAGES = 30;
const THREAD_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredThreadEnvelope {
  v: 1;
  updatedAt: number;
  messages: PersistedChatMessage[];
}

export function loadPersistedColibriThread(): PersistedChatMessage[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredThreadEnvelope>;
    if (
      parsed.v !== 1 ||
      typeof parsed.updatedAt !== "number" ||
      !Array.isArray(parsed.messages)
    ) {
      return [];
    }
    if (Date.now() - parsed.updatedAt > THREAD_TTL_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      return [];
    }
    return parsed.messages.slice(-MAX_STORED_MESSAGES);
  } catch {
    return [];
  }
}

/**
 * Persists recent Colibrí messages without heavy base64 data URLs so
 * refreshing or app-switching on Android keeps your active conversation intact.
 */
export function savePersistedColibriThread(messages: PersistedChatMessage[]): void {
  if (typeof window === "undefined") return;
  try {
    if (messages.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
      return;
    }
    const sanitized: PersistedChatMessage[] = messages
      .slice(-MAX_STORED_MESSAGES)
      .map((msg) => {
        if (msg.kind === "user") {
          return {
            id: msg.id,
            kind: "user",
            text: msg.text,
            hadImage: Boolean(msg.hadImage || msg.imagePreviewUrl),
          };
        }
        if (msg.kind === "error") {
          return {
            id: msg.id,
            kind: "error",
            text: msg.text,
            retryText: msg.retryText,
          };
        }
        return msg;
      });

    const payload: StoredThreadEnvelope = {
      v: 1,
      updatedAt: Date.now(),
      messages: sanitized,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota / privacy mode restrictions */
  }
}

export function clearPersistedColibriThread(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
