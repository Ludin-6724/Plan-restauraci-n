"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mail, RefreshCw } from "lucide-react";
import { FinanceModalFrame } from "@/features/finance/components/FinanceModalFrame";
import { signInWithEmail, signInWithGoogle } from "@/lib/supabase/auth";
import { DEFAULT_FOUNDER_PRICE_GTQ, TRIAL_DURATION_DAYS } from "../types";
import { translateAuthErrorEs } from "../utils/landing-content";

export type ColibriAuthMode = "signup" | "login";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ColibriAuthModal({
  initialMode = "signup",
  initialFocusEmail = false,
  initialErrorHint = null,
  onClose,
}: {
  initialMode?: ColibriAuthMode;
  initialFocusEmail?: boolean;
  initialErrorHint?: string | null;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<ColibriAuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [sentEmail, setSentEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [msg, setMsg] = useState(
    initialErrorHint ? translateAuthErrorEs(initialErrorHint) : ""
  );
  const [isSuccess, setIsSuccess] = useState(false);
  const [busyMode, setBusyMode] = useState<"google" | "email" | null>(null);

  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const busy = busyMode !== null;

  useEffect(() => {
    if (!initialFocusEmail) return;
    const id = window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(id);
  }, [initialFocusEmail]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [resendCooldown]);

  const handleGoogle = async () => {
    if (busy) return;
    setBusyMode("google");
    setMsg("");
    setIsSuccess(false);
    try {
      const { data, error } = await signInWithGoogle("/finanzas");
      if (error) {
        setMsg(translateAuthErrorEs(error.message));
      } else if (data?.url) {
        window.location.href = data.url;
      }
    } catch (e) {
      setMsg(translateAuthErrorEs(e instanceof Error ? e.message : null));
    } finally {
      setBusyMode(null);
    }
  };

  const sendMagicLink = async (rawTarget: string) => {
    const clean = rawTarget.trim().toLowerCase();
    if (!clean) {
      setIsSuccess(false);
      setMsg("Escribe tu correo electrónico para enviarte tu enlace de acceso.");
      emailInputRef.current?.focus();
      return;
    }
    if (!EMAIL_PATTERN.test(clean)) {
      setIsSuccess(false);
      setMsg("Ese correo no parece válido. Ejemplo: nombre@correo.com.");
      emailInputRef.current?.focus();
      return;
    }

    setBusyMode("email");
    setMsg("");
    setIsSuccess(false);
    try {
      const { error } = await signInWithEmail(clean, "/finanzas");
      if (error) {
        setMsg(translateAuthErrorEs(error.message));
      } else {
        setSentEmail(clean);
        setResendCooldown(60);
        setIsSuccess(true);
        setMsg(
          `Enviamos un enlace directo a ${clean}. Si no aparece en 1 minuto, revisa Spam o Promociones.`
        );
      }
    } catch (e) {
      setMsg(translateAuthErrorEs(e instanceof Error ? e.message : null));
    } finally {
      setBusyMode(null);
    }
  };

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    void sendMagicLink(email);
  };

  const isSignup = mode === "signup";

  return (
    <FinanceModalFrame
      title={
        isSignup
          ? `Empieza tus ${TRIAL_DURATION_DAYS} días gratis`
          : "Iniciar sesión"
      }
      subtitle={
        isSignup
          ? "Sin tarjeta al iniciar · Sin contraseñas bancarias · Cancela cuando quieras."
          : "Entra a tu espacio de Colibrí Finanzas con el mismo Google o correo."
      }
      onClose={onClose}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Modo de acceso"
          className="grid grid-cols-2 rounded-xl border border-line bg-canvas p-0.5 gap-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isSignup}
            onClick={() => {
              setMode("signup");
              setMsg("");
            }}
            className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
              isSignup
                ? "bg-surface-raised border border-line-strong text-ink"
                : "border border-transparent text-muted hover:text-ink"
            }`}
          >
            Crear cuenta gratis
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isSignup}
            onClick={() => {
              setMode("login");
              setMsg("");
            }}
            className={`min-h-10 rounded-lg px-3 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
              !isSignup
                ? "bg-surface-raised border border-line-strong text-ink"
                : "border border-transparent text-muted hover:text-ink"
            }`}
          >
            Ya tengo cuenta
          </button>
        </div>

        {/* 1-Tap Google OAuth */}
        <button
          type="button"
          disabled={busy}
          aria-busy={busyMode === "google"}
          onClick={() => void handleGoogle()}
          className="btn-primary w-full min-h-12 text-sm font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
        >
          {busyMode === "google" ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : (
            <GoogleMark />
          )}
          <span>
            {busyMode === "google"
              ? "Conectando con Google…"
              : isSignup
                ? "Continuar con Google"
                : "Entrar con Google"}
          </span>
        </button>

        <div className="flex items-center gap-3 text-xs text-subtle">
          <span className="h-px flex-1 bg-line" />
          <span>o continúa con tu correo</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        {/* Magic-Link Email Flow */}
        {sentEmail ? (
          <div className="rounded-xl border border-line-strong bg-surface-soft/55 p-3.5 space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-ink">
                Enlace enviado a <span className="font-mono">{sentEmail}</span>
              </p>
              <p className="text-xs text-muted leading-relaxed text-pretty">
                Abre tu correo y toca el enlace para entrar directo. Si no aparece en un
                minuto, revisa Spam o Promociones.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || resendCooldown > 0}
                onClick={() => void sendMagicLink(sentEmail)}
                className="btn-secondary min-h-10 px-3 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw
                  size={13}
                  className={busyMode === "email" ? "animate-spin" : ""}
                  aria-hidden="true"
                />
                <span>
                  {resendCooldown > 0
                    ? `Reenviar en ${resendCooldown}s`
                    : "Reenviar enlace"}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setSentEmail(null);
                  setResendCooldown(0);
                  setMsg("");
                  setIsSuccess(false);
                }}
                className="inline-flex min-h-10 items-center px-2 text-xs font-medium text-muted hover:text-ink transition-colors motion-reduce:transition-none cursor-pointer"
              >
                Usar otro correo
              </button>
            </div>
          </div>
        ) : (
          <form noValidate onSubmit={handleEmailSubmit} className="space-y-2.5">
            <label className="sr-only" htmlFor="colibri-modal-email">
              Correo electrónico
            </label>
            <div className="relative">
              <Mail
                size={15}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              />
              <input
                id="colibri-modal-email"
                ref={emailInputRef}
                type="email"
                name="email"
                inputMode="email"
                autoComplete="email"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (msg && !isSuccess) setMsg("");
                }}
                aria-invalid={Boolean(msg && !isSuccess)}
                aria-describedby={msg ? "colibri-modal-feedback" : undefined}
                placeholder="tu@correo.com…"
                className="input-field min-h-11 w-full !pl-9 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              aria-busy={busyMode === "email"}
              className="btn-secondary w-full min-h-11 px-4 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {busyMode === "email" && (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              )}
              <span>
                {busyMode === "email"
                  ? "Enviando enlace…"
                  : isSignup
                    ? "Enviar enlace para empezar"
                    : "Enviar enlace de acceso"}
              </span>
            </button>
          </form>
        )}

        {msg && !sentEmail && (
          <p
            id="colibri-modal-feedback"
            role={isSuccess ? "status" : "alert"}
            aria-live={isSuccess ? "polite" : "assertive"}
            className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
              isSuccess
                ? "border-success-line bg-success-soft text-success"
                : "border-danger-line bg-danger-soft text-danger-text"
            }`}
          >
            {msg}
          </p>
        )}

        <div className="border-t border-line pt-3 space-y-1 text-xs text-subtle leading-relaxed">
          {isSignup && (
            <p className="text-pretty">
              Prueba completa por {TRIAL_DURATION_DAYS} días. Luego{" "}
              <span translate="no" className="font-mono font-medium text-ink tabular-nums">
                Q{DEFAULT_FOUNDER_PRICE_GTQ}/mes
              </span>{" "}
              por tarjeta (Recurrente) o transferencia 0% solo si decides quedarte.
            </p>
          )}
          <p className="text-pretty">
            Al continuar aceptas los{" "}
            <Link
              href="/terminos"
              onClick={onClose}
              className="underline hover:text-ink transition-colors motion-reduce:transition-none"
            >
              Términos y privacidad
            </Link>
            .
          </p>
        </div>
      </div>
    </FinanceModalFrame>
  );
}

export function GoogleMark() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.48-1.7 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.17 3.2 7.22 3.2 3.2 7.22 3.2 12.5s4.02 9.3 8.97 9.3c5.18 0 8.62-3.64 8.62-8.77 0-.59-.06-1.04-.14-1.93Z"
      />
    </svg>
  );
}
