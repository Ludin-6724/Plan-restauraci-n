/**
 * Local IndexedDB audio blob store for Colibrí WhatsApp-style voice notes.
 * - Stores 16 kHz mono WAV blobs (~32 KB/s) for instant offline playback and retry.
 * - Scoped by userId, auto-pruned to at most 30 notes per user and a 7-day TTL.
 * - Gracefully degrades to an in-memory Map when IndexedDB is unavailable (strict private mode).
 */

const DB_NAME = "colibri-voice-notes-v1";
const DB_VERSION = 1;
const STORE_NAME = "notes";
const MAX_NOTES_PER_USER = 30;
const NOTE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface StoredVoiceNoteRecord {
  id: string;
  userKey: string;
  blob: Blob;
  createdAt: number;
}

const memoryFallback = new Map<string, StoredVoiceNoteRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function normalizeUserKey(userId?: string | null): string {
  return userId && userId.trim().length > 0 ? userId.trim() : "anon";
}

function openVoiceDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("by_user", "userKey", { unique: false });
          store.createIndex("by_created", "createdAt", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function pruneMemoryForUser(userKey: string) {
  const now = Date.now();
  const userEntries: StoredVoiceNoteRecord[] = [];
  for (const [id, rec] of memoryFallback.entries()) {
    if (now - rec.createdAt > NOTE_TTL_MS) {
      memoryFallback.delete(id);
      continue;
    }
    if (rec.userKey === userKey) userEntries.push(rec);
  }
  if (userEntries.length > MAX_NOTES_PER_USER) {
    userEntries.sort((a, b) => a.createdAt - b.createdAt);
    const toDelete = userEntries.length - MAX_NOTES_PER_USER;
    for (let i = 0; i < toDelete; i += 1) {
      memoryFallback.delete(userEntries[i]!.id);
    }
  }
}

async function pruneIndexedDbForUser(db: IDBDatabase, userKey: string): Promise<void> {
  const now = Date.now();
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("by_user");
      const req = index.getAll(userKey);
      req.onsuccess = () => {
        const rows = (req.result as StoredVoiceNoteRecord[]) || [];
        const kept: StoredVoiceNoteRecord[] = [];
        for (const row of rows) {
          if (now - row.createdAt > NOTE_TTL_MS) {
            store.delete(row.id);
          } else {
            kept.push(row);
          }
        }
        if (kept.length > MAX_NOTES_PER_USER) {
          kept.sort((a, b) => a.createdAt - b.createdAt);
          const excess = kept.length - MAX_NOTES_PER_USER;
          for (let i = 0; i < excess; i += 1) {
            store.delete(kept[i]!.id);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveVoiceNoteAudio(
  audioId: string,
  blob: Blob,
  userId?: string | null
): Promise<void> {
  const userKey = normalizeUserKey(userId);
  const record: StoredVoiceNoteRecord = {
    id: audioId,
    userKey,
    blob,
    createdAt: Date.now(),
  };

  // Always retain in memory cache for instant zero-latency playback in the current session
  memoryFallback.set(audioId, record);
  pruneMemoryForUser(userKey);

  const db = await openVoiceDb();
  if (!db) return;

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

  await pruneIndexedDbForUser(db, userKey);
}

export async function loadVoiceNoteAudio(audioId: string): Promise<Blob | null> {
  const mem = memoryFallback.get(audioId);
  if (mem) {
    if (Date.now() - mem.createdAt > NOTE_TTL_MS) {
      memoryFallback.delete(audioId);
    } else {
      return mem.blob;
    }
  }

  const db = await openVoiceDb();
  if (!db) return null;

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(audioId);
      req.onsuccess = () => {
        const rec = req.result as StoredVoiceNoteRecord | undefined;
        if (!rec || !rec.blob) {
          resolve(null);
          return;
        }
        if (Date.now() - rec.createdAt > NOTE_TTL_MS) {
          void deleteVoiceNoteAudio(audioId);
          resolve(null);
          return;
        }
        memoryFallback.set(audioId, rec);
        resolve(rec.blob);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteVoiceNoteAudio(audioId: string): Promise<void> {
  memoryFallback.delete(audioId);
  const db = await openVoiceDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(audioId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearVoiceNotesForUser(userId?: string | null): Promise<void> {
  const userKey = normalizeUserKey(userId);
  for (const [id, rec] of memoryFallback.entries()) {
    if (rec.userKey === userKey) {
      memoryFallback.delete(id);
    }
  }

  const db = await openVoiceDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("by_user");
      const req = index.getAllKeys(userKey);
      req.onsuccess = () => {
        const keys = (req.result as IDBValidKey[]) || [];
        for (const key of keys) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}
