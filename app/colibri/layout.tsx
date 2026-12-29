import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { isFinanceHost } from "@/lib/pwa/host-manifest";

/**
 * Isolated layout for `/colibri`.
 * Host-aware so Android Share Target captures arriving on `finanzas*` domains
 * keep Colibrí Finanzas's Papel `#ffffff` chrome instead of flashing Bosque's dark green.
 */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const financeHost = isFinanceHost(host);

  return {
    title: financeHost ? "Colibrí Finanzas" : "Colibrí",
    description: financeHost
      ? "Asistente financiero de voz y capturas bancarias."
      : "Tu asistente Colibrí de voz, texto y capturas.",
    icons: {
      icon: [
        { url: "/icons/colibri-96.png?v=5", sizes: "96x96", type: "image/png" },
        { url: "/icons/colibri-192.png?v=5", sizes: "192x192", type: "image/png" },
        { url: "/icons/colibri-512.png?v=5", sizes: "512x512", type: "image/png" },
      ],
      apple: [
        {
          url: "/icons/colibri-apple-touch-180.png?v=5",
          sizes: "180x180",
          type: "image/png",
        },
      ],
    },
    appleWebApp: {
      capable: true,
      title: financeHost ? "Finanzas" : "Colibrí",
      statusBarStyle: financeHost ? "default" : "black-translucent",
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const financeHost = isFinanceHost(host);
  return {
    themeColor: financeHost ? "#ffffff" : "#141414",
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    interactiveWidget: "resizes-content",
  };
}

export default function ColibriLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
