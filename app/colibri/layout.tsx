import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Colibrí · Asistente Bosque",
  description:
    "Acceso directo al asistente Colibrí para tickets IBKR, recordatorios y actividades por voz, texto o captura.",
  manifest: "/colibri/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/colibri-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/colibri-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/colibri-192.png", sizes: "192x192", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Colibrí",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#071a12",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function ColibriLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
