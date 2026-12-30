/**
 * Local-first long chat archive in IndexedDB (`colibri-chat-history-v1`).
 * - Stores up to 500 sanitized messages per user (180-day local retention) at zero Postgres cost.
 * - Powers instant WhatsApp-style search (`Cmd/Ctrl+F`) and "Cargar mensajes anteriores" pagination.
 * - Degrades safely to no-op / empty when IndexedDB is unavailable (private browsing).
 */

import {
  sanitizeColibriMessages,
  type PersistedChatMessage,
} from "../utils/thread-storage";

const DB_NAME = "colibri-chat-history-v1";
const DB_VERSION = 1;
const STORE_NAME = "threads";
export const MAX_LOCAL_ARCHIVE_MESSAGES = 500;
const ARCHIVE_TTL_MS = 180 * 24 * 60 * 60 * 1000;

interface StoredArchiveRecord {
  userKey: string;
  updatedAt: number;
  messages: PersistedChatMessage[];
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function normalizeUserKey(userId?: string | null): string {
  return userId && userId.trim().length > 0 ? userId.trim() : "anon";
}

function openHistoryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "userKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => resolve(null);
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function loadLocalChatArchive(
  userId?: string | null
): Promise<{ messages: PersistedChatMessage[]; updatedAt: number }> {
  const db = await openHistoryDb();
  if (!db) return { messages: [], updatedAt: 0 };

  const userKey = normalizeUserKey(userId);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(userKey);
      req.onsuccess = () => {
        const rec = req.result as StoredArchiveRecord | undefined;
        if (!rec || !Array.isArray(rec.messages)) {
          resolve({ messages: [], updatedAt: 0 });
          return;
        }
        if (Date.now() - rec.updatedAt > ARCHIVE_TTL_MS) {
          void clearLocalChatArchive(userId);
          resolve({ messages: [], updatedAt: 0 });
          return;
        }
        resolve({
          messages: rec.messages.slice(-MAX_LOCAL_ARCHIVE_MESSAGES),
          updatedAt: rec.updatedAt,
        });
      };
      req.onerror = () => resolve({ messages: [], updatedAt: 0 });
    } catch {
      resolve({ messages: [], updatedAt: 0 });
    }
  });
}

export async function saveLocalChatArchive(
  messages: PersistedChatMessage[],
  userId?: string | null
): Promise<void> {
  if (messages.length === 0) {
    await clearLocalChatArchive(userId);
    return;
  }
  const db = await openHistoryDb();
  if (!db) return;

  const record: StoredArchiveRecord = {
    userKey: normalizeUserKey(userId),
    updatedAt: Date.now(),
    messages: sanitizeColibriMessages(messages, MAX_LOCAL_ARCHIVE_MESSAGES),
  };

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearLocalChatArchive(
  userId?: string | null
): Promise<void> {
  const db = await openHistoryDb();
  if (!db) return;

  const userKey = normalizeUserKey(userId);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(userKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
