import type { Metadata, Viewport } from "next";
import { getTheme } from "@/lib/themes";
import { resolveFinanceOrigin } from "@/lib/pwa/app-surface";

const financeOrigin = resolveFinanceOrigin();

export const metadata: Metadata = {
  title: "Colibrí Finanzas — Tu liquidez real en Q y US$",
  description:
    "Deja de adivinar cuánto te queda libre este mes. Tarjetas en Q y US$, deudas, liquidez libre a 30 días y registro por voz o captura bancaria.",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/icons/colibri-96.png?v=3", sizes: "96x96", type: "image/png" },
      { url: "/icons/colibri-192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/icons/colibri-512.png?v=3", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      {
        url: "/icons/colibri-apple-touch-180.png?v=4",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "Finanzas",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    title: "Colibrí Finanzas — Tu liquidez real en Q y US$",
    description:
      "Dicta un gasto en 5 segundos o sube una captura bancaria. Tarjetas bimoneda, cuentas por cobrar, deudas y liquidez libre a 30 días.",
    url: financeOrigin,
    siteName: "Colibrí Finanzas",
    locale: "es_GT",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Colibrí Finanzas — Tu liquidez real en Q y US$",
    description:
      "Dicta un gasto en 5 segundos o sube una captura bancaria. Tarjetas en Q y US$ y liquidez libre a 30 días.",
  },
};

export const viewport: Viewport = {
  themeColor: getTheme("grafito").themeColor,
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function FinanzasLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
