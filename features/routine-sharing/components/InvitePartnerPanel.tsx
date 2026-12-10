"use client";

import { useState } from "react";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import { Check, Copy, Mail, RefreshCw, ShieldOff, UserPlus, Users } from "lucide-react";
import type { RoutineInvitation } from "../types";

export function InvitePartnerPanel({
  ownerDisplayName,
  sentInvitations,
  origin,
  smtpConfigured,
  selectedPartnershipId,
  onSelectPartnership,
  onRefreshList,
}: {
  ownerDisplayName: string;
  sentInvitations: RoutineInvitation[];
  origin: string;
  smtpConfigured: boolean;
  selectedPartnershipId: string | null;
  onSelectPartnership: (id: string) => void;
  onRefreshList: () => Promise<void>;
}) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "warn" | "err"; text: string } | null>(null);
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renderedAtMs] = useState(() => Date.now());

  const activePartners = sentInvitations.filter((i) => i.status === "accepted" && !i.revoked_at);
  const pendingInvites = sentInvitations.filter(
    (i) => (i.status === "pending" || i.status === "expired") && !i.revoked_at
  );

  const copyLink = async (url: string, key: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setStatusMsg({ type: "warn", text: `Copia manualmente este enlace: ${url}` });
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    setLastInviteUrl(null);
    try {
      const res = await fetch("/api/routines/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          personalMessage: message.trim(),
          ownerDisplayName,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        inviteUrl?: string;
        emailSent?: boolean;
        emailReason?: string;
      };
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error || "No se pudo enviar la invitación." });
        return;
      }

      setEmail("");
      setMessage("");
      setLastInviteUrl(json.inviteUrl ?? null);

      if (json.emailSent) {
        setStatusMsg({
          type: "ok",
          text: "Invitación enviada por correo. También puedes copiar el enlace directo abajo.",
        });
      } else if (json.emailReason === "smtp_not_configured") {
        setStatusMsg({
          type: "warn",
          text: "Invitación creada. Aún no hay SMTP configurado en el servidor — comparte el enlace directo abajo o configura SMTP_USER/SMTP_PASS.",
        });
      } else {
        setStatusMsg({
          type: "warn",
          text: `Invitación creada, pero el correo falló (${json.emailReason || "error SMTP"}). Puedes compartir el enlace directo.`,
        });
      }

      await onRefreshList();
    } catch {
      setStatusMsg({ type: "err", text: "Error de red al crear la invitación." });
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (inv: RoutineInvitation, action: "resend" | "revoke") => {
    setActionBusyId(inv.id);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/routines/invitations/${encodeURIComponent(inv.token)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as {
        error?: string;
        emailSent?: boolean;
        emailReason?: string;
      };
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json.error || "No se pudo completar la acción." });
        return;
      }

      if (action === "revoke") {
        setStatusMsg({
          type: "ok",
          text: `Acceso revocado para ${inv.invitee_email}. Ya no puede ver tu rutina.`,
        });
      } else if (json.emailSent) {
        setStatusMsg({
          type: "ok",
          text: `Correo reenviado a ${inv.invitee_email} (válido por 7 días más).`,
        });
      } else {
        setStatusMsg({
          type: "warn",
          text: "Expiración extendida 7 días. Comparte el enlace copiable si el SMTP aún no está activo.",
        });
      }

      await onRefreshList();
    } catch {
      setStatusMsg({ type: "err", text: "Error de red al actualizar la invitación." });
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <GlassCard className="space-y-3">
        <div className="flex items-start gap-2.5">
          <UserPlus size={18} className="text-primary-bright shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-ink">Invitar acompañante por correo</h2>
            <p className="text-xs text-muted mt-0.5">
              Solo verá tu <strong>rutina diaria</strong> desde un enlace privado y podrá crear la suya para acompañarse mutuamente. Nunca tendrá acceso a tu diario, pánico ni otros módulos.
            </p>
          </div>
        </div>

        <form onSubmit={handleInvite} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs text-muted">Correo del invitado</span>
              <input
                type="email"
                required
                className="input-field !py-2 text-sm"
                placeholder="amigo@correo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-muted">Mensaje personal (opcional)</span>
              <input
                type="text"
                className="input-field !py-2 text-sm"
                placeholder="¿Me ayudas a rendir cuentas con mi rutina?"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={300}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PrimaryButton
              type="submit"
              disabled={busy || !email.trim()}
              className="text-xs !py-2.5 !px-4 inline-flex items-center gap-1.5"
            >
              <Mail size={14} />
              {busy ? "Enviando…" : "Enviar invitación por correo"}
            </PrimaryButton>
            {!smtpConfigured && (
              <span className="text-[11px] text-subtle">
                SMTP aún sin configurar: se generará enlace directo para copiar.
              </span>
            )}
          </div>
        </form>

        {statusMsg && (
          <div
            className={`rounded-xl border p-2.5 text-xs space-y-2 ${
              statusMsg.type === "err"
                ? "border-danger/40 bg-danger/10 text-danger-text"
                : statusMsg.type === "warn"
                  ? "border-warning/40 bg-warning/10 text-ink"
                  : "border-primary/40 bg-primary/10 text-ink"
            }`}
          >
            <p>{statusMsg.text}</p>
            {lastInviteUrl && (
              <div className="flex items-center gap-2 flex-wrap">
                <code className="text-[11px] bg-surface-raised px-2 py-1 rounded-lg border border-line break-all flex-1">
                  {lastInviteUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void copyLink(lastInviteUrl, "latest")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-line bg-surface-raised text-ink hover:border-primary-bright"
                >
                  {copiedId === "latest" ? <Check size={13} /> : <Copy size={13} />}
                  {copiedId === "latest" ? "Copiado" : "Copiar enlace"}
                </button>
              </div>
            )}
          </div>
        )}
      </GlassCard>

      {/* Active companions */}
      {activePartners.length > 0 && (
        <GlassCard className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-primary-bright" />
            <h3 className="text-sm font-semibold text-ink">
              Acompañantes activos ({activePartners.length})
            </h3>
          </div>
          <div className="space-y-2">
            {activePartners.map((inv) => {
              const selected = inv.id === selectedPartnershipId;
              const name = inv.invitee_display_name || inv.invitee_email.split("@")[0];
              return (
                <div
                  key={inv.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                    selected
                      ? "border-primary-bright bg-primary/14"
                      : "border-line bg-surface-raised"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPartnership(inv.id)}
                    className="text-left flex-1 min-w-0"
                  >
                    <p className="text-sm font-medium text-ink truncate">{name}</p>
                    <p className="text-[11px] text-subtle truncate">{inv.invitee_email}</p>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!selected && (
                      <SecondaryButton
                        onClick={() => onSelectPartnership(inv.id)}
                        className="!py-1 !px-2.5 text-xs"
                      >
                        Ver
                      </SecondaryButton>
                    )}
                    <button
                      type="button"
                      disabled={actionBusyId === inv.id}
                      onClick={() => void handleAction(inv, "revoke")}
                      title="Revocar acceso a tu rutina"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-line text-[11px] text-muted hover:text-danger-text hover:border-danger/40 transition"
                    >
                      <ShieldOff size={12} />
                      Revocar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* Pending invitations */}
      {pendingInvites.length > 0 && (
        <GlassCard className="space-y-2.5">
          <h3 className="text-sm font-semibold text-ink">
            Invitaciones pendientes ({pendingInvites.length})
          </h3>
          <div className="space-y-2">
            {pendingInvites.map((inv) => {
              const url = `${origin}/acompanar/${inv.token}`;
              const expired =
                inv.status === "expired" || new Date(inv.expires_at).getTime() < renderedAtMs;
              return (
                <div
                  key={inv.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl border border-line bg-surface-raised"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">{inv.invitee_email}</p>
                    <p className="text-[11px] text-subtle">
                      {expired ? "Expirada" : "Pendiente de aceptación"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyLink(url, inv.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line text-xs text-ink hover:border-primary-bright"
                    >
                      {copiedId === inv.id ? <Check size={12} /> : <Copy size={12} />}
                      {copiedId === inv.id ? "Copiado" : "Enlace"}
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === inv.id}
                      onClick={() => void handleAction(inv, "resend")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line text-xs text-muted hover:text-ink"
                    >
                      <RefreshCw size={12} />
                      Reenviar
                    </button>
                    <button
                      type="button"
                      disabled={actionBusyId === inv.id}
                      onClick={() => void handleAction(inv, "revoke")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-line text-xs text-muted hover:text-danger-text"
                    >
                      <ShieldOff size={12} />
                      Cancelar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </GlassCard>
      )}
    </div>
  );
}
