import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { THEME_BOOT_SCRIPT } from "@/lib/theme-boot";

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

export const metadata: Metadata = {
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

export const viewport: Viewport = {
  themeColor: "#071a12",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      data-theme="bosque"
      data-theme-mode="dark"
      data-theme-style="immersive"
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
