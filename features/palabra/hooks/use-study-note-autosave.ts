"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type PendingSave = { bookKey: string; chapter: number; text: string };

type Options = {
  bookKey: string;
  chapter: number;
  savedText: string;
  save: (bookKey: string, chapter: number, text: string) => void;
  /** Called after every persisted save (used to auto-mark Palabra). */
  onSaved?: (text: string) => void;
  delayMs?: number;
};

/** Keyed draft + debounced autosave for the per-chapter study note. */
export function useStudyNoteAutosave({
  bookKey,
  chapter,
  savedText,
  save,
  onSaved,
  delayMs = 900,
}: Options) {
  const docKey = `${bookKey}:${chapter}`;
  const [draft, setDraft] = useState<{ key: string; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<PendingSave | null>(null);
  const saveRef = useRef(save);
  const onSavedRef = useRef(onSaved);
  useEffect(() => {
    saveRef.current = save;
    onSavedRef.current = onSaved;
  }, [save, onSaved]);

  const commitPending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    saveRef.current(pending.bookKey, pending.chapter, pending.text);
    onSavedRef.current?.(pending.text);
    setDirty(false);
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    commitPending();
  }, [commitPending]);

  /* Persist the pending draft on unmount instead of dropping it */
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const pending = pendingRef.current;
      if (pending) {
        pendingRef.current = null;
        saveRef.current(pending.bookKey, pending.chapter, pending.text);
        onSavedRef.current?.(pending.text);
      }
    },
    []
  );

  const text = draft && draft.key === docKey ? draft.text : savedText;

  const onChange = useCallback(
    (value: string) => {
      setDraft({ key: docKey, text: value });
      setDirty(true);
      pendingRef.current = { bookKey, chapter, text: value };
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        commitPending();
      }, delayMs);
    },
    [bookKey, chapter, commitPending, delayMs, docKey]
  );

  const reset = useCallback(() => {
    setDraft(null);
    setDirty(false);
  }, []);

  return { docKey, text, dirty, onChange, flush, reset };
}
