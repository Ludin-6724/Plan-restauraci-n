"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useData } from "@/lib/data-context";
import { signInWithEmail, signInWithGoogle, signOut } from "@/lib/supabase/auth";
import { tryCreateClient } from "@/lib/supabase/client";
import { todayISO } from "@/lib/plan-calendar";
import { GlassCard, PrimaryButton, SecondaryButton } from "@/components/ui/Glass";
import {
  CheckCircle2,
  Lock,
  LogOut,
  Mail,
  MessageSquareHeart,
  Radio,
  ShieldAlert,
  TreePine,
  Users,
} from "lucide-react";
import type { InvitationPreview, RoutineInvitation } from "../types";
import { useSharedPartnership } from "../hooks/useSharedPartnership";
import { PartnerRoutineViewer } from "./PartnerRoutineViewer";
import { CustomRoutineEditor } from "./CustomRoutineEditor";
import { AccountabilityFeed } from "./AccountabilityFeed";
import { SharedProgressHero } from "./SharedProgressHero";
import { PushToggleCard } from "@/features/notifications/components/PushToggleCard";

export function SharedRoutineWorkspace({ token }: { token: string }) {
  const { user } = useData();
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [partnership, setPartnership] = useState<RoutineInvitation | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Login form state
  const [emailInput, setEmailInput] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authHint, setAuthHint] = useState<string | null>(null);

  // Accept form state
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [acceptBusy, setAcceptBusy] = useState(false);

  const defaultDisplayName = useMemo(() => {
    if (!user) return "";
    return (
      (typeof user.user_metadata?.full_name === "string" && user.user_metadata.full_name) ||
      (typeof user.user_metadata?.name === "string" && user.user_metadata.name) ||
      user.email?.split("@")[0] ||
      ""
    );
  }, [user]);

  const displayName = displayNameDraft ?? defaultDisplayName;

  // Workspace view state
  const [selectedDate, setSelectedDate] = useState<string>(() => todayISO());
  const [mobileTab, setMobileTab] = useState<"partner" | "mine" | "feed">("partner");

  const nextPath = `/acompanar/${token}`;

  const fetchPreviewAndPartnership = useCallback(async () => {
    const res = await fetch(`/api/routines/invitations/${encodeURIComponent(token)}`, {
      cache: "no-store",
    });
    if (res.status === 404) {
      return { notFound: true as const, preview: null, partnership: null, error: null };
    }
    const json = (await res.json()) as { preview?: InvitationPreview; error?: string };
    if (!res.ok || !json.preview) {
      return {
        notFound: false as const,
        preview: null,
        partnership: null,
        error: json.error || "No se pudo cargar la invitación.",
      };
    }

    let partnerRow: RoutineInvitation | null = null;
    if (json.preview.partnershipId && user) {
      const sb = tryCreateClient();
      if (sb) {
        const { data: row } = await sb
          .from("routine_invitations")
          .select("*")
          .eq("id", json.preview.partnershipId)
          .maybeSingle();
        partnerRow = (row as RoutineInvitation | null) ?? null;
      }
    }

    return {
      notFound: false as const,
      preview: json.preview,
      partnership: partnerRow,
      error: null,
    };
  }, [token, user]);

  const loadInvitation = useCallback(async () => {
    setLoading(true);
    try {
      const out = await fetchPreviewAndPartnership();
      setNotFound(out.notFound);
      setPreview(out.preview);
      setPartnership(out.partnership);
      setErrorMsg(out.error);
    } catch {
      setErrorMsg("Error de conexión cargando la invitación.");
    } finally {
      setLoading(false);
    }
  }, [fetchPreviewAndPartnership]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const out = await fetchPreviewAndPartnership();
        if (cancelled) return;
        setNotFound(out.notFound);
        setPreview(out.preview);
        setPartnership(out.partnership);
        setErrorMsg(out.error);
      } catch {
        if (!cancelled) setErrorMsg("Error de conexión cargando la invitación.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchPreviewAndPartnership]);

  const shared = useSharedPartnership(partnership, user?.id ?? null);

  const handleGoogle = async () => {
    setAuthBusy(true);
    setAuthHint(null);
    try {
      const { data, error } = await signInWithGoogle(nextPath);
      if (error) setAuthHint(error.message);
      else if (data?.url) window.location.href = data.url;
    } catch (e) {
      setAuthHint(e instanceof Error ? e.message : "Error conectando con Google.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setAuthBusy(true);
    setAuthHint(null);
    const { error } = await signInWithEmail(emailInput, nextPath);
    if (error) setAuthHint(error.message);
    else setAuthHint("Listo. Revisa tu correo y abre el enlace para volver directamente aquí.");
    setAuthBusy(false);
  };

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setAcceptBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/routines/invitations/${encodeURIComponent(token)}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: displayName.trim() }),
      });
      const json = (await res.json()) as { partnership?: RoutineInvitation; error?: string };
      if (!res.ok || !json.partnership) {
        setErrorMsg(json.error || "No se pudo aceptar la invitación.");
        return;
      }
      setPartnership(json.partnership);
      await loadInvitation();
    } catch {
      setErrorMsg("Error de red al aceptar la invitación.");
    } finally {
      setAcceptBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    await signOut();
    setPartnership(null);
    await loadInvitation();
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-muted text-sm">
        Cargando rutina compartida…
      </div>
    );
  }

  if (notFound || !preview) {
    return (
      <div className="max-w-lg mx-auto pt-8">
        <GlassCard className="space-y-3 text-center py-8">
          <ShieldAlert size={28} className="mx-auto text-warning" />
          <h1 className="text-lg font-semibold text-ink">Invitación no encontrada</h1>
          <p className="text-sm text-muted">
            Este enlace no es válido o ya no existe. Pide a tu acompañante que te envíe una nueva invitación.
          </p>
        </GlassCard>
      </div>
    );
  }

  // Revoked or expired state
  if (preview.status === "revoked" || preview.status === "expired") {
    return (
      <div className="max-w-lg mx-auto pt-8">
        <GlassCard className="space-y-3 text-center py-8">
          <ShieldAlert size={28} className="mx-auto text-warning" />
          <h1 className="text-lg font-semibold text-ink">
            {preview.status === "revoked" ? "Acceso revocado" : "Invitación vencida"}
          </h1>
          <p className="text-sm text-muted">
            {preview.status === "revoked"
              ? `${preview.ownerName} cerró este acompañamiento compartido.`
              : `Esta invitación de ${preview.ownerName} expiró. Pídele que te la reenvíe desde su rutina.`}
          </p>
        </GlassCard>
      </div>
    );
  }

  // Owner opened their own invite link
  if (preview.authState === "owner_self") {
    return (
      <div className="max-w-lg mx-auto pt-8">
        <GlassCard className="space-y-4 text-center py-7">
          <TreePine size={28} className="mx-auto text-primary-bright" />
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-ink">Esta es tu propia invitación</h1>
            <p className="text-sm text-muted">
              Comparte este enlace con <strong>{preview.maskedInviteeEmail}</strong> para que acepte y entren en modo acompañamiento.
            </p>
          </div>
          <Link
            href="/rutina"
            className="btn-primary inline-flex items-center justify-center text-sm"
            style={{ color: "var(--on-primary)" }}
          >
            Ir a mi rutina
          </Link>
        </GlassCard>
      </div>
    );
  }

  // Anonymous: sign in to unlock invitation
  if (!user || preview.authState === "anonymous") {
    return (
      <div className="max-w-md mx-auto pt-6 space-y-4">
        <GlassCard className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
              <Users size={13} /> Invitación a rutina compartida
            </p>
            <h1 className="text-xl font-semibold text-ink">
              {preview.ownerName} te invitó a acompañarse en sus rutinas diarias
            </h1>
            <p className="text-sm text-muted">
              Podrás ver el avance de su rutina, animarle y crear tu propia rutina diaria en este espacio.
            </p>
          </div>

          {preview.personalMessage && (
            <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm text-ink">
              <p className="text-[11px] text-primary-bright uppercase tracking-wide mb-1">
                Mensaje de {preview.ownerName}
              </p>
              <p>{preview.personalMessage}</p>
            </div>
          )}

          <div className="rounded-xl border border-line bg-surface-raised p-3 text-xs text-muted flex items-start gap-2">
            <Lock size={15} className="text-primary-bright shrink-0 mt-0.5" />
            <span>
              Inicia sesión con el correo invitado (<strong>{preview.maskedInviteeEmail}</strong>). Solo verás las rutinas compartidas, nunca el resto de la cuenta.
            </span>
          </div>

          <PrimaryButton
            disabled={authBusy}
            onClick={() => void handleGoogle()}
            className="w-full"
          >
            {authBusy ? "Conectando…" : "Continuar con Google"}
          </PrimaryButton>

          <div className="flex items-center gap-3 text-[11px] text-subtle">
            <span className="h-px flex-1 bg-line" />
            <span>o con enlace mágico</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={handleMagicLink} className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-xs text-muted">Correo invitado ({preview.maskedInviteeEmail})</span>
              <input
                type="email"
                required
                className="input-field !py-2.5 text-sm"
                placeholder="Escribe tu correo"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
              />
            </label>
            <SecondaryButton
              type="submit"
              disabled={authBusy || !emailInput.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 text-sm"
            >
              <Mail size={15} />
              Enviar enlace mágico
            </SecondaryButton>
          </form>

          {authHint && <p className="text-xs text-primary-bright">{authHint}</p>}
        </GlassCard>
      </div>
    );
  }

  // Signed in with wrong email
  if (preview.authState === "wrong_email") {
    return (
      <div className="max-w-md mx-auto pt-8">
        <GlassCard className="space-y-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert size={20} className="text-warning shrink-0 mt-0.5" />
            <div>
              <h1 className="text-base font-semibold text-ink">Este enlace pertenece a otro correo</h1>
              <p className="text-sm text-muted mt-1">
                Iniciaste sesión como <strong>{preview.signedInEmail}</strong>, pero la invitación de{" "}
                <strong>{preview.ownerName}</strong> está reservada para{" "}
                <strong>{preview.maskedInviteeEmail}</strong>.
              </p>
            </div>
          </div>
          <SecondaryButton
            onClick={() => void handleSwitchAccount()}
            className="w-full inline-flex items-center justify-center gap-1.5 text-sm"
          >
            <LogOut size={15} />
            Cerrar sesión y cambiar de correo
          </SecondaryButton>
        </GlassCard>
      </div>
    );
  }

  // Matching user, still pending acceptance
  if (preview.status === "pending" || !partnership) {
    return (
      <div className="max-w-md mx-auto pt-8">
        <GlassCard className="space-y-4">
          <div className="space-y-1">
            <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold">
              Un paso más
            </p>
            <h1 className="text-xl font-semibold text-ink">
              Aceptar invitación de {preview.ownerName}
            </h1>
            <p className="text-sm text-muted">
              Al aceptar podrás ver el progreso diario de {preview.ownerName}, enviar ánimo y crear tu propia rutina para que también te acompañe.
            </p>
          </div>

          {preview.personalMessage && (
            <div className="rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm text-ink">
              {preview.personalMessage}
            </div>
          )}

          <form onSubmit={handleAccept} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs text-muted">¿Cómo quieres aparecer para {preview.ownerName}?</span>
              <input
                type="text"
                required
                className="input-field !py-2.5 text-sm"
                placeholder="Tu nombre"
                value={displayName}
                onChange={(e) => setDisplayNameDraft(e.target.value)}
                maxLength={80}
              />
            </label>
            <PrimaryButton
              type="submit"
              disabled={acceptBusy || !displayName.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 size={16} />
              {acceptBusy ? "Entrando…" : "Aceptar y abrir rutina compartida"}
            </PrimaryButton>
          </form>

          {errorMsg && <p className="text-xs text-danger-text">{errorMsg}</p>}
        </GlassCard>
      </div>
    );
  }

  // Active interactive partnership workspace!
  const allItems = [...shared.myItems, ...shared.partnerItems];
  const todayInteractionsCount = shared.interactions.filter(
    (i) => i.date === selectedDate
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-primary-bright font-semibold flex items-center gap-1.5">
            <Radio size={12} /> Sincronización en vivo · Solo rutinas
          </p>
          <h1 className="text-2xl font-semibold text-ink tracking-tight">
            Acompañamiento con {shared.partnerName}
          </h1>
        </div>
        <div className="text-xs text-subtle flex items-center gap-2">
          <span>
            Hoy: {shared.partnerName} {shared.partnerStats.todaySummary.pct}% · Tú{" "}
            {shared.myStats.todaySummary.pct}%
          </span>
        </div>
      </div>

      {shared.error && (
        <GlassCard className="border-danger/40 text-xs text-danger-text">
          {shared.error}
        </GlassCard>
      )}

      <PushToggleCard compact isInviteeOnly />

      <SharedProgressHero
        myName={shared.myName}
        partnerName={shared.partnerName}
        myToday={shared.mySharedToday}
        partnerToday={shared.partnerStats.todaySummary}
        days14={shared.sharedProgress.days14}
        sharedStreak={shared.sharedProgress.sharedStreak}
        bothCount14={shared.sharedProgress.bothCount14}
        partnerLastActivityAt={shared.partnerLastActivityAt}
        onSelectDate={setSelectedDate}
      />

      {/* Mobile tab selector */}
      <div className="grid grid-cols-3 gap-1.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("partner")}
          className={`py-2 px-2 rounded-xl text-xs font-medium border transition truncate ${
            mobileTab === "partner"
              ? "border-primary-bright bg-primary/20 text-ink"
              : "border-line bg-surface-raised text-muted"
          }`}
        >
          {shared.partnerName}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("mine")}
          className={`py-2 px-2 rounded-xl text-xs font-medium border transition ${
            mobileTab === "mine"
              ? "border-primary-bright bg-primary/20 text-ink"
              : "border-line bg-surface-raised text-muted"
          }`}
        >
          Mi rutina
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("feed")}
          className={`py-2 px-2 rounded-xl text-xs font-medium border transition inline-flex items-center justify-center gap-1 ${
            mobileTab === "feed"
              ? "border-primary-bright bg-primary/20 text-ink"
              : "border-line bg-surface-raised text-muted"
          }`}
        >
          <MessageSquareHeart size={13} />
          Notas ({todayInteractionsCount})
        </button>
      </div>

      {/* Desktop 2-column comparison + Mobile active tab */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className={mobileTab === "partner" ? "block" : "hidden lg:block"}>
          <PartnerRoutineViewer
            myUserId={user.id}
            partnerName={shared.partnerName}
            partnerUserId={shared.partnerId}
            items={shared.partnerItems}
            entries={shared.partnerEntries}
            week={shared.partnerStats.week}
            streak={shared.partnerStats.streak}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            interactions={shared.interactions}
            onInteract={shared.sendInteraction}
            onToggleVerify={shared.toggleVerify}
          />
        </div>

        <div className={mobileTab === "mine" ? "block" : "hidden lg:block"}>
          <CustomRoutineEditor
            title={`Mi rutina (${shared.myName})`}
            myUserId={user.id}
            partnerName={shared.partnerName}
            interactions={shared.interactions}
            items={shared.myItems}
            entries={shared.myEntries}
            week={shared.myStats.week}
            streak={shared.myStats.streak}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            onCycleItem={shared.cycleMyItem}
            onAddItem={shared.addMyItem}
            onEditItem={shared.editMyItem}
            onDeleteItem={shared.removeMyItem}
            onApplyStarterTemplate={shared.applyStarterTemplate}
            onApplyFivePillarsTemplate={shared.applyFivePillarsTemplate}
          />
        </div>
      </div>

      <div className={mobileTab === "feed" ? "block" : "hidden lg:block"}>
        <AccountabilityFeed
          myUserId={user.id}
          myName={shared.myName}
          partnerUserId={shared.partnerId}
          partnerName={shared.partnerName}
          selectedDate={selectedDate}
          interactions={shared.interactions}
          allItems={allItems}
          onSend={shared.sendInteraction}
          onDelete={shared.removeInteraction}
        />
      </div>
    </div>
  );
}
