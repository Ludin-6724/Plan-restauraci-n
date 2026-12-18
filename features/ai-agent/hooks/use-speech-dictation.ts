"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognitionErrorEvent {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const emptySubscribe = () => () => {};
const getSpeechSupportedClient = () => getSpeechRecognitionCtor() !== null;
const getSpeechSupportedServer = () => false;

export interface UseSpeechDictationOptions {
  /** BCP-47 locale tag, e.g. "es-MX", "es-GT", "en-US". */
  lang?: string;
  /** Stops active microphone immediately whenever the host modal closes. */
  isOpen?: boolean;
  /** Increment to auto-start listening on 1-tap voice triggers (e.g. mobile FAB). */
  autoListenToken?: number;
  /** Called on every interim & final transcript update. */
  onTranscriptChange: (transcript: string) => void;
  /** Called automatically when recognition ends with a valid utterance (>= 2 chars). */
  onAutoSubmit: (finalTranscript: string) => void;
  /** Optional error callback for microphone/permission failures. */
  onError?: (errorCode: string) => void;
}

/**
 * SSR-safe Web Speech API dictation hook (useSyncExternalStore) with 1-tap
 * auto-listen support, automatic modal-close cleanup, and ref-safe auto-submit.
 */
export function useSpeechDictation({
  lang = "es-MX",
  isOpen = true,
  autoListenToken = 0,
  onTranscriptChange,
  onAutoSubmit,
  onError,
}: UseSpeechDictationOptions) {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const latestTranscriptRef = useRef("");
  const shouldAutoSendRef = useRef(false);
  const onAutoSubmitRef = useRef(onAutoSubmit);
  const onTranscriptChangeRef = useRef(onTranscriptChange);
  const onErrorRef = useRef(onError);
  const [isListening, setIsListening] = useState(false);

  useEffect(() => {
    onAutoSubmitRef.current = onAutoSubmit;
    onTranscriptChangeRef.current = onTranscriptChange;
    onErrorRef.current = onError;
  }, [onAutoSubmit, onError, onTranscriptChange]);

  const speechSupported = useSyncExternalStore(
    emptySubscribe,
    getSpeechSupportedClient,
    getSpeechSupportedServer
  );

  const stopListening = useCallback((cancelAutoSend = true) => {
    if (cancelAutoSend) {
      shouldAutoSendRef.current = false;
    }
    recognitionRef.current?.stop();
  }, []);

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onErrorRef.current?.("unsupported");
      return;
    }

    recognitionRef.current?.stop();

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = true;

    latestTranscriptRef.current = "";
    shouldAutoSendRef.current = true;

    recognition.onstart = () => setIsListening(true);

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        transcript += event.results[i]?.[0]?.transcript ?? "";
      }
      const cleaned = transcript.trim();
      latestTranscriptRef.current = cleaned;
      onTranscriptChangeRef.current(cleaned);
    };

    recognition.onerror = (event) => {
      shouldAutoSendRef.current = false;
      setIsListening(false);
      if (event.error !== "aborted" && event.error !== "no-speech") {
        onErrorRef.current?.(event.error);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (shouldAutoSendRef.current) {
        shouldAutoSendRef.current = false;
        const captured = latestTranscriptRef.current.trim();
        if (captured.length >= 2) {
          onAutoSubmitRef.current(captured);
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      shouldAutoSendRef.current = false;
      setIsListening(false);
      onErrorRef.current?.("start-failed");
    }
  }, [lang]);

  const toggleVoice = useCallback(() => {
    if (isListening) {
      recognitionRef.current?.stop();
      return;
    }
    startListening();
  }, [isListening, startListening]);

  // Stop microphone immediately when parent modal closes
  useEffect(() => {
    if (!isOpen) {
      shouldAutoSendRef.current = false;
      recognitionRef.current?.stop();
    }
  }, [isOpen]);

  // Support 1-tap auto-listen launch from mobile FAB or header mic button
  useEffect(() => {
    if (autoListenToken <= 0) return;
    const frameId = requestAnimationFrame(() => startListening());
    return () => cancelAnimationFrame(frameId);
  }, [autoListenToken, startListening]);

  useEffect(() => {
    return () => {
      shouldAutoSendRef.current = false;
      recognitionRef.current?.stop();
    };
  }, []);

  return {
    speechSupported,
    isListening,
    startListening,
    stopListening,
    toggleVoice,
  };
}
