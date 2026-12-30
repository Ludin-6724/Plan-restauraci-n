export type ContextualHintId =
  | "chat-whatsapp-gestures"
  | "accounts-ocr-shortcut"
  | "payables-voice-tip";

const HINT_PREFIX = "colibri-hint-seen:v1:";
const HINT_CHANGE_EVENT = "colibri:contextual-hint-changed";

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function getSafeStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildContextualHintKey(
  userId: string,
  hintId: ContextualHintId
): string {
  return `${HINT_PREFIX}${userId.trim()}:${hintId}`;
}

export function subscribeContextualHints(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", cb);
  window.addEventListener(HINT_CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(HINT_CHANGE_EVENT, cb);
  };
}

export function isContextualHintSeen(
  userId: string | null | undefined,
  hintId: ContextualHintId,
  storage?: StorageLike | null
): boolean {
  if (!userId?.trim()) return true;
  const s = getSafeStorage(storage);
  if (!s) return false;
  try {
    return s.getItem(buildContextualHintKey(userId, hintId)) === "1";
  } catch {
    return false;
  }
}

export function markContextualHintSeen(
  userId: string | null | undefined,
  hintId: ContextualHintId,
  storage?: StorageLike | null
): void {
  if (!userId?.trim()) return;
  const s = getSafeStorage(storage);
  if (!s) return;
  try {
    s.setItem(buildContextualHintKey(userId, hintId), "1");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(HINT_CHANGE_EVENT));
    }
  } catch {
    /* ignore restricted storage */
  }
}

export function clearContextualHintSeen(
  userId: string | null | undefined,
  hintId: ContextualHintId,
  storage?: StorageLike | null
): void {
  if (!userId?.trim()) return;
  const s = getSafeStorage(storage);
  if (!s?.removeItem) return;
  try {
    s.removeItem(buildContextualHintKey(userId, hintId));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(HINT_CHANGE_EVENT));
    }
  } catch {
    /* ignore restricted storage */
  }
}
