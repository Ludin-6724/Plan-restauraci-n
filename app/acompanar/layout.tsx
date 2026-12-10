"use client";

import Link from "next/link";
import { useData } from "@/lib/data-context";
import { signOut } from "@/lib/supabase/auth";
import { LogOut, TreePine } from "lucide-react";
import { NotificationBell } from "@/features/notifications/components/NotificationBell";

/**
 * Isolated layout for routine-sharing guests (/acompanar and /acompanar/[token]).
 * Intentionally lives outside app/(app)/ so guests NEVER see AppNav, Bosque onboarding,
 * or private modules (Diario, Pánico, Santidad, Verdades, Trading, etc.).
 */
export default function AcompanarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useData();

  return (
    <div className="min-h-screen relative z-20 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link href="/acompanar" className="flex items-center gap-2 text-ink font-semibold">
            <TreePine size={20} className="text-primary-bright" />
            <span className="text-sm sm:text-base">Bosque · Rutinas compartidas</span>
          </Link>

          {user && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-xs text-subtle truncate hidden sm:inline max-w-[200px]">
                {user.email}
              </span>
              <NotificationBell scope="guest" />
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  window.location.reload();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line bg-surface-raised text-xs text-muted hover:text-ink transition"
              >
                <LogOut size={13} />
                Salir
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 pb-12">
        {children}
      </main>
    </div>
  );
}
