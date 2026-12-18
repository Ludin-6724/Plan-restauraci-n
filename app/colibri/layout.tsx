import type { Metadata, Viewport } from "next";

/**
 * Isolated layout for `/colibri`.
 * Intentionally inherits the single root `/manifest.webmanifest` on the main domain
 * (preventing Android Chrome nested-manifest scope conflicts so WebAPK `shortcuts`
 * can be dragged directly to the Android Home Screen as a 1-tap Colibrí icon).
 */
export const metadata: Metadata = {
  title: "Colibrí",
  description: "Tu asistente Colibrí de voz, texto y capturas.",
  icons: {
    icon: [
      { url: "/icons/colibri-96.png?v=3", sizes: "96x96", type: "image/png" },
      { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/icons/colibri-512.png?v=3", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" }],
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
