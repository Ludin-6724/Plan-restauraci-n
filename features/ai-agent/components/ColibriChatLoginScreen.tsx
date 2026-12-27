"use client";

import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";
import { HummingbirdMascot } from "./hummingbird-mascot";

/**
 * Compact sign-in for the owner-only Colibrí chat PWA (`colibri-bosque.vercel.app`).
 * Returns to `/` on the same host so the chat opens right after login.
 */
export function ColibriChatLoginScreen({ errorHint }: { errorHint?: string | null }) {
  const [email, setEmail] = useState("");
  const [busyMode, setBusyMode] = useState<"google" | "email" | null>(null);
  const [msg, setMsg] = useState<string>(errorHint ?? "");
  const [isSuccess, setIsSuccess] = useState(false);

  const handleGoogle = async () => {
    setBusyMode("google");
    setMsg("");
    setIsSuccess(false);
    try {
      const { data, error } = await signInWithGoogle("/");
      if (error) setMsg(error.message);
      else if (data?.url) window.location.href = data.url;
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "No se pudo conectar con Google. Intenta de nuevo.");
    } finally {
      setBusyMode(null);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusyMode("email");
    setMsg("");
    setIsSuccess(false);
    try {
      const { error } = await signInWithEmail(email.trim(), "/");
      if (error) {
        setMsg(error.message);
      } else {
        setIsSuccess(true);
        setMsg("Revisa tu correo: te enviamos un enlace para entrar a Colibrí.");
      }
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <main className="relative z-10 flex min-h-[100dvh] items-center justify-center bg-canvas px-5 text-ink">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <HummingbirdMascot size={72} animated flying facing="right" />
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Colibrí</h1>
            <p className="text-sm text-muted">Inicia sesión para hablar con tu asistente.</p>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-line bg-surface-1 p-4">
          <button
            type="button"
            onClick={() => void handleGoogle()}
            disabled={busyMode !== null}
            className="btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {busyMode === "google" && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            <span>Continuar con Google</span>
          </button>

          <div className="flex items-center gap-2 text-[11px] text-subtle">
            <span className="h-px flex-1 bg-line" />
            <span>o con tu correo</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={(e) => void handleEmail(e)} className="space-y-2">
            <label htmlFor="colibri-login-email" className="sr-only">
              Correo electrónico
            </label>
            <input
              id="colibri-login-email"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="input-field min-h-11 w-full text-sm"
              required
            />
            <button
              type="submit"
              disabled={busyMode !== null || !email.trim()}
              className="btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-medium cursor-pointer disabled:opacity-60"
            >
              {busyMode === "email" ? (
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
              ) : (
                <Mail size={15} aria-hidden="true" />
              )}
              <span>Enviarme enlace de acceso</span>
            </button>
          </form>

          {msg && (
            <p
              role={isSuccess ? "status" : "alert"}
              className={`rounded-xl border px-3 py-2 text-xs ${
                isSuccess
                  ? "border-success-line bg-success-soft text-success"
                  : "border-danger-line bg-danger-soft text-danger-text"
              }`}
            >
              {msg}
            </p>
          )}
        </div>

        <p className="text-center text-[11px] text-subtle">
          Colibrí chat es la app personal del propietario.
        </p>
      </div>
    </main>
  );
}
