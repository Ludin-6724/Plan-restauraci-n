import { headers } from "next/headers";
import { AppShell } from "@/components/shell/AppShell";
import { isFinanceHost } from "@/lib/pwa/host-manifest";
import { getServerAuthenticatedUser } from "@/lib/supabase/server-auth-fast";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const isFinHost = isFinanceHost(host);
  const isPublicFinanzasRoute = h.get("x-finanzas-public-route") === "1";

  if (isFinHost && isPublicFinanzasRoute) {
    const serverUser = await getServerAuthenticatedUser();
    if (!serverUser) {
      return children;
    }
  }

  return <AppShell initialIsFinanceHost={isFinHost}>{children}</AppShell>;
}
