"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing, CheckCircle2, Smartphone } from "lucide-react";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import {
  isIosBrowserNotStandalone,
  isPushSupportedInBrowser,
  urlBase64ToUint8Array,
} from "../push-client";

export function PushToggleCard({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [supported] = useState(() => isPushSupportedInBrowser());
  const [iosNeedsInstall] = useState(() => isIosBrowserNotStandalone());
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null
  );
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/push/subscribe", { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as {
            configured?: boolean;
            publicKey?: string | null;
          };
          if (!cancelled) {
            setServerConfigured(Boolean(json.configured));
            if (json.publicKey) setPublicKey(json.publicKey);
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
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supported]);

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

      setSubscribed(true);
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

  const sendTest = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/push/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "test" }),
      });
      const json = (await res.json()) as { sent?: number; reason?: string; error?: string };
      if (!res.ok) {
        setMsg(json.error || "Error enviando notificación de prueba.");
      } else if ((json.sent ?? 0) > 0) {
        setMsg("✓ Notificación de prueba enviada.");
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
              Recibe avisos al instante cuando tu acompañante te dé OK ✓, te anime a completar un pilar o complete sus 5 pilares.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {subscribed ? (
            <>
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
