import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Colibrí",
  description: "Tu asistente Colibrí de voz, texto y capturas.",
  manifest: "/colibri/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/colibri-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/colibri-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/colibri-192.png?v=2", sizes: "192x192", type: "image/png" }],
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
