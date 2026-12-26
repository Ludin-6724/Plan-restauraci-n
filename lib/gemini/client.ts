import "server-only";
import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const DEFAULT_GEMINI_VISION_MODEL = "gemini-helium";
export const FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";

/** Error thrown when neither GEMINI_API_KEY nor GOOGLE_GENERATIVE_AI_API_KEY is configured. */
export class GeminiConfigError extends Error {
  constructor(
    message = "GEMINI_API_KEY no está configurada en el servidor."
  ) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

/** Returns the configured primary Gemini model, defaulting to low-latency Flash-Lite. */
export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

/**
 * Returns the configured multimodal vision model for screenshot/OCR turns in Colibrí,
 * defaulting to the workspace's configured IBKR vision model (`gemini-helium`).
 */
export function getGeminiVisionModel(): string {
  const raw = (
    process.env.GEMINI_VISION_MODEL ||
    process.env.GOOGLE_VISION_MODEL ||
    process.env.AI_GATEWAY_VISION_MODEL ||
    ""
  ).trim();
  const clean = raw.replace(/^google\//i, "").trim();
  return clean || DEFAULT_GEMINI_VISION_MODEL;
}

/** Resolves the server API key (prefers GEMINI_API_KEY, falls back to GOOGLE_GENERATIVE_AI_API_KEY). */
export function resolveGeminiApiKey(): string | null {
  const key =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    "";
  return key || null;
}

export function isGeminiConfigured(): boolean {
  return resolveGeminiApiKey() !== null;
}

/** Creates a server-side @google/genai SDK client. */
export function getGeminiClient(): GoogleGenAI {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new GeminiConfigError();
  }
  return new GoogleGenAI({ apiKey });
}
