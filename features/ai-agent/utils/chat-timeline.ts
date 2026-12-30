import type { PersistedChatMessage } from "./thread-storage";

const SHORT_MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

/**
 * Formats an epoch timestamp (ms) into local `HH:mm` (24h, tabular-friendly).
 */
export function formatMessageTime(ts?: number): string {
  if (typeof ts !== "number" || !Number.isFinite(ts) || ts <= 0) return "";
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return "";
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Returns local calendar day key `YYYY-MM-DD` for grouping date dividers.
 */
export function getLocalDayKey(ts: number): string {
  const dt = new Date(ts);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Formats a WhatsApp-style date divider label ("Hoy", "Ayer", "28 dic", or "28 dic 2025").
 */
export function formatDateDividerLabel(ts: number, now: Date = new Date()): string {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return "";

  const targetDay = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((today.getTime() - targetDay.getTime()) / 86_400_000);

  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Ayer";

  const dayNum = dt.getDate();
  const monthLabel = SHORT_MONTHS_ES[dt.getMonth()] ?? "";
  if (dt.getFullYear() === now.getFullYear()) {
    return `${dayNum} ${monthLabel}`;
  }
  return `${dayNum} ${monthLabel} ${dt.getFullYear()}`;
}

function normalizeSearchableText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSearchableContent(msg: PersistedChatMessage): string {
  if (msg.kind === "user" || msg.kind === "assistant" || msg.kind === "error") {
    return msg.text;
  }
  if (msg.kind === "receipt") {
    return [msg.title, msg.detail, ...(msg.detailLines ?? []), msg.followUpNote ?? ""].join(" ");
  }
  return msg.operation.operation_type;
}

/**
 * Accent- and case-insensitive search across all visible chat bubbles (text, voice transcripts, receipts).
 * Returns matching message IDs in chronological order.
 */
export function searchColibriMessages(
  messages: readonly PersistedChatMessage[],
  rawQuery: string
): string[] {
  const needle = normalizeSearchableText(rawQuery);
  if (needle.length < 1) return [];
  const terms = needle.split(" ").filter(Boolean);
  if (terms.length === 0) return [];

  const matches: string[] = [];
  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i]!;
    if (msg.kind === "draft" && (msg.confirmed || msg.dismissed)) continue;
    const haystack = normalizeSearchableText(extractSearchableContent(msg));
    if (!haystack) continue;
    if (terms.every((t) => haystack.includes(t))) {
      matches.push(msg.id);
    }
  }
  return matches;
}

function mergeSingleMessage(
  existing: PersistedChatMessage,
  incoming: PersistedChatMessage
): PersistedChatMessage {
  // Prefer richer metadata (local timestamps, local audio voiceNote, latest confirmed/undone flags)
  const createdAt = existing.createdAt ?? incoming.createdAt;

  if (existing.kind === "user" && incoming.kind === "user") {
    return {
      ...incoming,
      ...existing,
      text: existing.text.trim().length >= incoming.text.trim().length ? existing.text : incoming.text,
      hadImage: Boolean(existing.hadImage || incoming.hadImage),
      voiceNote: existing.voiceNote ?? incoming.voiceNote,
      deliveryStatus:
        existing.deliveryStatus === "sent" || incoming.deliveryStatus === "sent"
          ? "sent"
          : existing.deliveryStatus ?? incoming.deliveryStatus,
      ...(createdAt !== undefined ? { createdAt } : {}),
    };
  }

  if (existing.kind === "receipt" && incoming.kind === "receipt") {
    return {
      ...existing,
      ...incoming,
      undone: Boolean(existing.undone || incoming.undone),
      ...(createdAt !== undefined ? { createdAt } : {}),
    };
  }

  if (existing.kind === "draft" && incoming.kind === "draft") {
    return {
      ...existing,
      ...incoming,
      confirmed: Boolean(existing.confirmed || incoming.confirmed),
      dismissed: Boolean(existing.dismissed || incoming.dismissed),
      ...(createdAt !== undefined ? { createdAt } : {}),
    };
  }

  return createdAt !== undefined ? { ...existing, createdAt } : existing;
}

/**
 * Non-destructive merge between local history (IndexedDB/localStorage) and cloud thread (Supabase).
 * Deduplicates by message `id`, preserves local audio metadata and older archive entries,
 * and keeps chronological ordering without clobbering messages sent on another device.
 */
export function mergeColibriThreads(
  localMessages: readonly PersistedChatMessage[],
  cloudMessages: readonly PersistedChatMessage[],
  maxMessages = 500
): PersistedChatMessage[] {
  if (localMessages.length === 0) return cloudMessages.slice(-maxMessages);
  if (cloudMessages.length === 0) return localMessages.slice(-maxMessages);

  const byId = new Map<string, { msg: PersistedChatMessage; order: number }>();
  let orderCounter = 0;

  for (const msg of localMessages) {
    byId.set(msg.id, { msg, order: orderCounter++ });
  }

  for (const msg of cloudMessages) {
    const found = byId.get(msg.id);
    if (found) {
      found.msg = mergeSingleMessage(found.msg, msg);
    } else {
      byId.set(msg.id, { msg, order: orderCounter++ });
    }
  }

  const merged = [...byId.values()];
  merged.sort((a, b) => {
    const ta = a.msg.createdAt;
    const tb = b.msg.createdAt;
    if (typeof ta === "number" && typeof tb === "number" && ta !== tb) {
      return ta - tb;
    }
    return a.order - b.order;
  });

  return merged.map((entry) => entry.msg).slice(-maxMessages);
}
