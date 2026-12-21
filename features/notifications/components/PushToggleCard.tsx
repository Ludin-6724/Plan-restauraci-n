"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Smartphone,
} from "lucide-react";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import {
  buildBosqueCanonicalUrl,
  isColibriHost,
} from "@/lib/pwa/host-manifest";
import {
  isIosBrowserNotStandalone,
  isPushSupportedInBrowser,
  urlBase64ToUint8Array,
} from "../push-client";

interface ReminderPreferences {
  timezone: string;
  morning_enabled: boolean;
  morning_time: string;
  night_enabled: boolean;
  night_time: string;
  partner_rescue_enabled: boolean;
  partner_rescue_time: string;
}

function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Mexico_City";
  } catch {
    return "America/Mexico_City";
  }
}

export function PushToggleCard({
  compact = false,
  isInviteeOnly = false,
}: {
  compact?: boolean;
  isInviteeOnly?: boolean;
}) {
  const [supported] = useState(() => isPushSupportedInBrowser());
  const [iosNeedsInstall] = useState(() => isIosBrowserNotStandalone());
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null
  );
  const [subscribed, setSubscribed] = useState(false);
  const [onColibriOrigin] = useState(() =>
    typeof window !== "undefined" ? isColibriHost(window.location.host) : false
  );
  const [hasColibriSubscriptions, setHasColibriSubscriptions] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [busy, setBusy] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [prefs, setPrefs] = useState<ReminderPreferences>(() => ({
    timezone: detectBrowserTimezone(),
    morning_enabled: true,
    morning_time: "06:30",
    night_enabled: !isInviteeOnly,
    night_time: "21:30",
    partner_rescue_enabled: !isInviteeOnly,
    partner_rescue_time: "11:30",
  }));
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [subRes, prefsRes] = await Promise.all([
          fetch("/api/push/subscribe", { cache: "no-store" }),
          fetch("/api/push/preferences", { cache: "no-store" }),
        ]);

        if (subRes.ok) {
          const json = (await subRes.json()) as {
            configured?: boolean;
            publicKey?: string | null;
            hasColibriSubscriptions?: boolean;
          };
          if (!cancelled) {
            setServerConfigured(Boolean(json.configured));
            if (json.publicKey) setPublicKey(json.publicKey);
            setHasColibriSubscriptions(Boolean(json.hasColibriSubscriptions));
          }
        }

        if (prefsRes.ok) {
          const pjson = (await prefsRes.json()) as {
            preferences?: ReminderPreferences;
            hasSaved?: boolean;
          };
          if (!cancelled && pjson.preferences) {
            setPrefs(
              pjson.hasSaved
                ? pjson.preferences
                : { ...pjson.preferences, timezone: detectBrowserTimezone() }
            );
          }
        }
      } catch {
        /* ignore */
      }

      if (!supported) return;
      try {
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        const existing = await reg?.pushManager.getSubscription();
        if (!cancelled) {
          setSubscribed(Boolean(existing));
        }
        // Silently re-sync active Bosque subscription so app_host is recorded and stale server deletions self-heal
        if (
          existing &&
          !onColibriOrigin &&
          typeof Notification !== "undefined" &&
          Notification.permission === "granted"
        ) {
          const subJson = existing.toJSON();
          if (subJson.keys?.p256dh && subJson.keys?.auth) {
            void fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                endpoint: existing.endpoint,
                keys: subJson.keys,
              }),
            }).catch(() => {
              /* non-blocking self-heal sync */
            });
          }
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onColibriOrigin, supported]);

  const savePreferences = async (nextPrefs: ReminderPreferences, silent = false) => {
    setPrefsBusy(true);
    if (!silent) setMsg(null);
    try {
      const res = await fetch("/api/push/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPrefs),
      });
      if (!res.ok) {
        if (!silent) setMsg("No se pudieron guardar los horarios.");
        return;
      }
      if (!silent) setMsg("✓ Horarios de recordatorios guardados.");
    } catch {
      if (!silent) setMsg("Error de red al guardar horarios.");
    } finally {
      setPrefsBusy(false);
    }
  };

  const enablePush = async () => {
    if (!supported) return;
    setBusy(true);
    setMsg(null);
    try {
      const vapidKey = publicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
      if (!vapidKey) {
        setMsg("Falta configurar las llaves VAPID en el servidor (Vercel).");
        return;
      }

      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setMsg("Permiso denegado. Activa las notificaciones para este sitio en los ajustes del navegador.");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }

      const subJson = sub.toJSON();
      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          keys: subJson.keys,
        }),
      });
      if (!saveRes.ok) {
        const err = (await saveRes.json().catch(() => ({}))) as { error?: string };
        setMsg(err.error || "No se pudo guardar la suscripción push.");
        return;
      }

      // Persist detected timezone + default reminder schedule immediately
      const syncedPrefs: ReminderPreferences = {
        ...prefs,
        timezone: detectBrowserTimezone(),
      };
      setPrefs(syncedPrefs);
      void savePreferences(syncedPrefs, true);

      setSubscribed(true);
      setShowSchedule(true);
      setMsg("✓ Notificaciones activadas en este dispositivo.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "No se pudieron activar las notificaciones.");
    } finally {
      setBusy(false);
    }
  };

  const disablePush = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setMsg("Notificaciones desactivadas en este dispositivo.");
    } catch {
      setMsg("No se pudo desactivar la suscripción.");
    } finally {
      setBusy(false);
    }
  };

  const clearColibriSubscriptions = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope: "colibri" }),
      });
      if (!res.ok) {
        setMsg("No se pudieron limpiar las notificaciones de Colibrí.");
        return;
      }
      setHasColibriSubscriptions(false);
      setMsg("✓ Notificaciones antiguas de Colibrí limpiadas. Todas llegarán por Bosque.");
    } catch {
      setMsg("Error de red al limpiar suscripciones de Colibrí.");
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/push/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "test" }),
      });
      const json = (await res.json()) as {
        sent?: number;
        failed?: number;
        reason?: string;
        error?: string;
      };
      if (!res.ok) {
        setMsg(json.error || "Error enviando notificación de prueba.");
      } else if ((json.sent ?? 0) > 0) {
        setMsg(
          `✓ Notificación de prueba enviada (${json.sent} ${json.sent === 1 ? "dispositivo" : "dispositivos"}).`
        );
      } else if (json.reason === "vapid_not_configured") {
        setMsg("Aún faltan las llaves VAPID en las variables de entorno de Vercel.");
      } else {
        setMsg("No hay dispositivos suscritos activos todavía.");
      }
    } catch {
      setMsg("Error de red al probar la notificación.");
    } finally {
      setBusy(false);
    }
  };

  if (iosNeedsInstall) {
    return (
      <GlassCard className={`space-y-2 ${compact ? "!p-3.5" : ""}`}>
        <div className="flex items-start gap-2.5">
          <Smartphone size={17} className="text-primary-bright shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-ink">Notificaciones push en iPhone / iPad</p>
            <p className="text-xs text-muted">
              Para recibir alertas push en iOS, toca <strong>Compartir</strong> en Safari →{" "}
              <strong>Añadir a pantalla de inicio</strong>, abre la app desde el ícono y vuelve aquí para activarlas.
            </p>
          </div>
        </div>
      </GlassCard>
    );
  }

  if (!supported) {
    return null;
  }

  if (onColibriOrigin) {
    return (
      <GlassCard className={`space-y-2.5 ${compact ? "!p-3.5" : ""}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <Bell size={17} className="text-primary-bright shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-ink">
                Notificaciones en Bosque de Restauración
              </p>
              <p className="text-xs text-muted mt-0.5">
                Activa tus recordatorios directamente en la app de Bosque para recibirlos con acceso directo a tu calendario.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <a
              href={buildBosqueCanonicalUrl("/ajustes#notificaciones")}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary !py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <span>Abrir Bosque</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
            {subscribed && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void disablePush()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-line text-xs text-muted hover:text-danger-text transition"
              >
                <BellOff size={12} />
                Desactivar en Colibrí
              </button>
            )}
          </div>
        </div>
        {msg && <p className="text-xs text-primary-bright">{msg}</p>}
      </GlassCard>
    );
  }

  return (
    <GlassCard className={`space-y-2.5 ${compact ? "!p-3.5" : ""}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          {subscribed ? (
            <BellRing size={17} className="text-primary-bright shrink-0 mt-0.5" />
          ) : (
            <Bell size={17} className="text-primary-bright shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-semibold text-ink flex items-center gap-1.5 flex-wrap">
              <span>Notificaciones push</span>
              {subscribed && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary/20 text-primary-bright border border-primary/40">
                  <CheckCircle2 size={10} /> Activas
                </span>
              )}
            </p>
            <p className="text-xs text-muted mt-0.5">
              Avisos al instante (OK ✓, ánimo 💪, 5/5 pilares) y recordatorios diarios programados.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {subscribed ? (
            <>
              <button
                type="button"
                onClick={() => setShowSchedule((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-line bg-surface-raised text-xs text-ink hover:border-primary/50 transition"
              >
                <Clock size={12} className="text-primary-bright" />
                Horarios
                {showSchedule ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
              <SecondaryButton
                disabled={busy}
                onClick={() => void sendTest()}
                className="!py-1.5 !px-3 text-xs"
              >
                Probar
              </SecondaryButton>
              <button
                type="button"
                disabled={busy}
                onClick={() => void disablePush()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-line text-xs text-muted hover:text-danger-text transition"
              >
                <BellOff size={12} />
                Desactivar
              </button>
            </>
          ) : (
            <PrimaryButton
              disabled={busy || serverConfigured === false}
              onClick={() => void enablePush()}
              className="!py-2 !px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              <Bell size={13} />
              {busy ? "Activando…" : "Activar notificaciones"}
            </PrimaryButton>
          )}
        </div>
      </div>

      {/* Scheduled reminder times editor */}
      {subscribed && showSchedule && (
        <div className="pt-3 border-t border-line space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs font-semibold text-ink">
              Recordatorios automáticos diarios
            </p>
            <span className="text-[11px] text-subtle">
              Zona horaria: <strong className="text-muted">{prefs.timezone}</strong>
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised px-3 py-2">
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.morning_enabled}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, morning_enabled: e.target.checked }))
                  }
                  className="accent-primary"
                />
                <span>☀️ Recordatorio matutino (5 pilares)</span>
              </label>
              <input
                type="time"
                disabled={!prefs.morning_enabled}
                value={prefs.morning_time}
                onChange={(e) => setPrefs((p) => ({ ...p, morning_time: e.target.value }))}
                className="input-field !py-1 !px-2 text-xs !w-auto disabled:opacity-40"
              />
            </div>

            {!isInviteeOnly && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised px-3 py-2">
                  <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs.night_enabled}
                      onChange={(e) =>
                        setPrefs((p) => ({ ...p, night_enabled: e.target.checked }))
                      }
                      className="accent-primary"
                    />
                    <span>🌙 Santuario nocturno (preparar mañana)</span>
                  </label>
                  <input
                    type="time"
                    disabled={!prefs.night_enabled}
                    value={prefs.night_time}
                    onChange={(e) => setPrefs((p) => ({ ...p, night_time: e.target.value }))}
                    className="input-field !py-1 !px-2 text-xs !w-auto disabled:opacity-40"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised px-3 py-2">
                  <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prefs.partner_rescue_enabled}
                      onChange={(e) =>
                        setPrefs((p) => ({
                          ...p,
                          partner_rescue_enabled: e.target.checked,
                        }))
                      }
                      className="accent-primary"
                    />
                    <span>👀 Avisar a mi acompañante si sigo en 0/5</span>
                  </label>
                  <input
                    type="time"
                    disabled={!prefs.partner_rescue_enabled}
                    value={prefs.partner_rescue_time}
                    onChange={(e) =>
                      setPrefs((p) => ({ ...p, partner_rescue_time: e.target.value }))
                    }
                    className="input-field !py-1 !px-2 text-xs !w-auto disabled:opacity-40"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <button
              type="button"
              onClick={() =>
                setPrefs((p) => ({ ...p, timezone: detectBrowserTimezone() }))
              }
              className="text-[11px] text-subtle hover:text-ink underline"
            >
              Actualizar zona horaria
            </button>
            <PrimaryButton
              disabled={prefsBusy}
              onClick={() => void savePreferences(prefs)}
              className="!py-1.5 !px-3.5 text-xs"
            >
              {prefsBusy ? "Guardando…" : "Guardar horarios"}
            </PrimaryButton>
          </div>
        </div>
      )}

      {!onColibriOrigin && subscribed && hasColibriSubscriptions && (
        <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-line bg-surface-soft/50 px-3 py-2">
          <p className="text-[11px] text-muted">
            Detectamos una suscripción previa en la app de Colibrí. Puedes limpiarla para recibir todo solo en Bosque.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void clearColibriSubscriptions()}
            className="text-[11px] font-medium text-primary-bright hover:underline shrink-0"
          >
            Limpiar alertas en Colibrí
          </button>
        </div>
      )}
      {serverConfigured === false && (
        <p className="text-[11px] text-warning">
          Pendiente: configura `NEXT_PUBLIC_VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en Vercel y haz Redeploy para activarlas en producción.
        </p>
      )}
      {permission === "denied" && (
        <p className="text-[11px] text-danger-text">
          El navegador tiene bloqueadas las notificaciones para este sitio. Habilítalas en el candado de la barra de direcciones.
        </p>
      )}
      {msg && <p className="text-xs text-primary-bright">{msg}</p>}
    </GlassCard>
  );
}
