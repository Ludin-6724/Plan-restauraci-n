"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useData } from "@/lib/data-context";
import { GlassCard } from "@/components/ui/Glass";
import { ArrowRight, Lock, Users } from "lucide-react";
import type { RoutineInvitation } from "@/features/routine-sharing/types";

export default function AcompanarIndexPage() {
  const { user, ready } = useData();
  const router = useRouter();
  const [partnerships, setPartnerships] = useState<RoutineInvitation[]>([]);
  const [fetchedForUserId, setFetchedForUserId] = useState<string | null>(null);

  useEffect(() => {
    if (!ready || !user) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/routines/invitations", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as {
          received?: RoutineInvitation[];
        };
        const active = (json.received ?? []).filter(
          (i) => i.status === "accepted" && !i.revoked_at
        );
        if (cancelled) return;
        setPartnerships(active);
        if (active.length === 1) {
          router.replace(`/acompanar/${active[0].token}`);
        }
      } finally {
        if (!cancelled) setFetchedForUserId(user.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, user, router]);

  const loading = !ready || (Boolean(user) && fetchedForUserId !== user?.id);

  if (loading) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center text-muted text-sm">
        Cargando tus acompañamientos…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto pt-8">
        <GlassCard className="space-y-3 text-center py-8">
          <Lock size={26} className="mx-auto text-primary-bright" />
          <h1 className="text-lg font-semibold text-ink">Acceso por invitación</h1>
          <p className="text-sm text-muted">
            Para ver una rutina compartida abre el enlace que recibiste en tu correo electrónico.
          </p>
        </GlassCard>
      </div>
    );
  }

  if (partnerships.length === 0) {
    return (
      <div className="max-w-md mx-auto pt-8">
        <GlassCard className="space-y-3 text-center py-8">
          <Users size={26} className="mx-auto text-primary-bright" />
          <h1 className="text-lg font-semibold text-ink">Sin acompañamientos activos</h1>
          <p className="text-sm text-muted">
            Cuando aceptes una invitación por correo para compartir rutinas diarias, aparecerá aquí para volver cada día.
          </p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-ink">Tus rutinas compartidas</h1>
        <p className="text-sm text-muted">Elige un acompañamiento para entrar.</p>
      </div>
      <div className="space-y-2.5">
        {partnerships.map((p) => (
          <Link
            key={p.id}
            href={`/acompanar/${p.token}`}
            className="glass-card flex items-center justify-between gap-3 hover:border-primary-bright/60 transition"
          >
            <div>
              <p className="text-base font-semibold text-ink">
                Rutina de {p.owner_display_name || "Tu acompañante"}
              </p>
              <p className="text-xs text-subtle">Acompañamiento activo</p>
            </div>
            <ArrowRight size={18} className="text-primary-bright shrink-0" />
          </Link>
        ))}
      </div>
    </div>
  );
}
