import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { THEME_BOOT_SCRIPT } from "@/lib/theme-boot";
import { isColibriHost, isFinanceHost } from "@/lib/pwa/host-manifest";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

async function getRequestHost(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-host") || h.get("host");
}

export async function generateMetadata(): Promise<Metadata> {
  const host = await getRequestHost();

  if (isFinanceHost(host)) {
    return {
      title: "Colibrí Finanzas",
      description:
        "Deja de adivinar cuánto te queda libre este mes. Tarjetas en Q y US$, deudas, liquidez libre a 30 días y registro por voz o captura bancaria.",
      manifest: "/manifest.webmanifest",
      icons: {
        icon: [
          { url: "/icons/colibri-96.png?v=3", sizes: "96x96", type: "image/png" },
          { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
          { url: "/icons/colibri-512.png?v=3", sizes: "512x512", type: "image/png" },
        ],
        apple: [
          { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
        ],
      },
      appleWebApp: {
        capable: true,
        title: "Colibrí Finanzas",
        statusBarStyle: "default",
      },
      openGraph: {
        title: "Colibrí Finanzas — Tu liquidez real en Q y US$",
        description:
          "Dicta un gasto en 5 segundos o sube una captura bancaria. Tarjetas bimoneda, cuentas por cobrar, deudas y liquidez libre a 30 días.",
        type: "website",
      },
    };
  }

  if (isColibriHost(host)) {
    return {
      title: "Colibrí",
      description: "Tu asistente Colibrí de voz, texto y capturas.",
      manifest: "/manifest.webmanifest",
      icons: {
        icon: [
          { url: "/icons/colibri-96.png?v=3", sizes: "96x96", type: "image/png" },
          { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
        ],
        apple: [
          { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
        ],
      },
      appleWebApp: {
        capable: true,
        title: "Colibrí",
        statusBarStyle: "black-translucent",
      },
    };
  }

  return {
    title: "Bosque de Restauración",
    description:
      "Reprograma lo que se grabó en el subconsciente: verdades, calma, cuerpo y propósito — un día a la vez. Práctica diaria, no un chat.",
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/icons/bosque-192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon.svg", type: "image/svg+xml" },
      ],
      apple: [{ url: "/icons/bosque-192.png", sizes: "192x192", type: "image/png" }],
    },
    appleWebApp: {
      capable: true,
      title: "Bosque",
      statusBarStyle: "black-translucent",
    },
    openGraph: {
      title: "Bosque de Restauración",
      description:
        "El poder de la repetición para reescribir la mente. Protocolo de pánico, verdades, ancla y rutina.",
      type: "website",
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const host = await getRequestHost();
  const financeHost = isFinanceHost(host);
  return {
    themeColor: financeHost ? "#f6f7f8" : "#071a12",
    width: "device-width",
    initialScale: 1,
    interactiveWidget: "resizes-content",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const host = await getRequestHost();
  const financeHost = isFinanceHost(host);

  return (
    <html
      lang="es"
      data-theme={financeHost ? "blanco" : "bosque"}
      data-theme-mode={financeHost ? "light" : "dark"}
      data-theme-style={financeHost ? "flat" : "immersive"}
      suppressHydrationWarning
    >
      <head>
        {/* Paints the saved theme before first paint (no dark flash on light themes). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
