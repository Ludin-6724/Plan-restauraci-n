export interface WebAppManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose?: "any" | "maskable" | "monochrome";
}

export interface WebAppManifestShortcut {
  name: string;
  short_name: string;
  description: string;
  url: string;
  icons: WebAppManifestIcon[];
}

export interface WebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description: string;
  start_url: string;
  scope: string;
  display: "standalone";
  display_override?: Array<"standalone" | "minimal-ui" | "window-controls-overlay">;
  orientation?: "portrait-primary";
  categories?: string[];
  background_color: string;
  theme_color: string;
  lang: string;
  icons: WebAppManifestIcon[];
  shortcuts: WebAppManifestShortcut[];
  share_target: {
    action: string;
    method: "POST";
    enctype: "multipart/form-data";
    params: {
      title: string;
      text: string;
      url: string;
      files: Array<{ name: string; accept: string[] }>;
    };
  };
}

const SHARED_IMAGE_SHARE_TARGET: WebAppManifest["share_target"] = {
  action: "/colibri/share-target",
  method: "POST",
  enctype: "multipart/form-data",
  params: {
    title: "title",
    text: "text",
    url: "url",
    files: [
      {
        name: "image",
        accept: [
          "image/png",
          "image/jpeg",
          "image/webp",
          ".png",
          ".jpg",
          ".jpeg",
          ".webp",
        ],
      },
    ],
  },
};

import { isAllowedAppOrigin, sanitizeRelativePath } from "@/lib/security/origins";

export const DEFAULT_BOSQUE_ORIGIN = "https://plan-restauraci-n.vercel.app";

export function normalizeHostHeader(hostHeader: string | null | undefined): string {
  if (!hostHeader) return "";
  // In case x-forwarded-host contains a comma-separated proxy chain, take the first entry
  return hostHeader.split(",")[0]!.trim().toLowerCase();
}

export function isColibriHost(hostHeader: string | null | undefined): boolean {
  const host = normalizeHostHeader(hostHeader);
  return host.startsWith("colibri");
}

function getConfiguredFinanceHosts(): string[] {
  return (process.env.NEXT_PUBLIC_FINANCE_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
    .filter(Boolean);
}

/**
 * Identifies dedicated Colibrí Finanzas SaaS hosts (configured via `NEXT_PUBLIC_FINANCE_HOSTS`
 * or any subdomain starting with `finanzas`, e.g. `finanzas-colibri.vercel.app`).
 */
export function isFinanceHost(hostHeader: string | null | undefined): boolean {
  const host = normalizeHostHeader(hostHeader);
  if (!host) return false;
  const hostNoPort = host.split(":")[0] ?? host;
  if (hostNoPort.startsWith("finanzas")) return true;
  const configured = getConfiguredFinanceHosts();
  return configured.some((entry) => {
    const entryNoPort = entry.split(":")[0] ?? entry;
    return host === entry || hostNoPort === entryNoPort;
  });
}

export function resolveBosqueOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Fall back to canonical production Bosque origin
    }
  }
  return DEFAULT_BOSQUE_ORIGIN;
}

export function buildBosqueCanonicalUrl(pathOrUrl: string): string {
  const trimmed = (pathOrUrl || "/").trim();
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (isAllowedAppOrigin(parsed.origin)) {
        return parsed.toString();
      }
    } catch {
      /* fall through to canonical origin */
    }
    return new URL("/", resolveBosqueOrigin()).toString();
  }
  const safePath = sanitizeRelativePath(
    trimmed.startsWith("/") ? trimmed : `/${trimmed}`
  );
  return new URL(safePath, resolveBosqueOrigin()).toString();
}

export interface PwaInstallIdentity {
  surface: "finanzas" | "colibri" | "bosque";
  appName: string;
  homeScreenName: string;
  iconSrc: string;
  startPath: string;
  pushBenefitNote: string;
}

/**
 * Resolves the exact branding, Home Screen label, icon, and canonical start path
 * for PWA install banners and iOS Safari instructions based on the active host.
 */
export function resolvePwaInstallIdentity(
  hostHeader: string | null | undefined
): PwaInstallIdentity {
  if (isFinanceHost(hostHeader)) {
    return {
      surface: "finanzas",
      appName: "Colibrí Finanzas",
      homeScreenName: "Finanzas",
      iconSrc: "/icons/colibri-apple-touch-180.png?v=5",
      startPath: "/finanzas",
      pushBenefitNote:
        "podrás activar notificaciones push en tu iPhone para cortes de tarjeta y pagos",
    };
  }
  if (isColibriHost(hostHeader)) {
    return {
      surface: "colibri",
      appName: "Colibrí",
      homeScreenName: "Colibrí",
      iconSrc: "/icons/colibri-apple-touch-180.png?v=5",
      startPath: "/",
      pushBenefitNote:
        "podrás abrir Colibrí al instante para dictar gastos, notas o subir capturas",
    };
  }
  return {
    surface: "bosque",
    appName: "Bosque de Restauración",
    homeScreenName: "Bosque",
    iconSrc: "/icons/bosque-192.png?v=3",
    startPath: "/",
    pushBenefitNote:
      "podrás activar notificaciones push en tu iPhone para tu rutina, calendario y finanzas",
  };
}

/**
 * Dynamically builds the Web App Manifest based on the incoming request host so
 * `colibri-bosque.vercel.app` and `plan-restauraci-n.vercel.app` mint completely
 * independent Android WebAPKs from the exact same Vercel deployment.
 */
export function buildWebManifestForHost(
  hostHeader: string | null | undefined
): WebAppManifest {
  if (isFinanceHost(hostHeader)) {
    return {
      id: "/?app=finanzas",
      name: "Colibrí Finanzas",
      short_name: "Finanzas",
      description:
        "Finanzas personales inteligentes en Guatemala: tarjetas bimoneda, deudas, cuentas por cobrar y registro por voz.",
      start_url: "/finanzas?source=pwa",
      scope: "/",
      display: "standalone",
      display_override: ["standalone", "minimal-ui"],
      orientation: "portrait-primary",
      categories: ["finance", "productivity"],
      background_color: "#ffffff",
      theme_color: "#ffffff",
      lang: "es",
      icons: [
        {
          src: "/icons/colibri-96.png?v=5",
          sizes: "96x96",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-apple-touch-180.png?v=5",
          sizes: "180x180",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-192.png?v=5",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-512.png?v=5",
          sizes: "512x512",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-maskable-512.png?v=5",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
      shortcuts: [
        {
          name: "Dictar movimiento",
          short_name: "Dictar",
          description: "Registra un gasto o ingreso dictando a Colibrí",
          url: "/finanzas?voice=1&source=shortcut",
          icons: [
            {
              src: "/icons/colibri-voice-96.png?v=5",
              sizes: "96x96",
              type: "image/png",
            },
            {
              src: "/icons/colibri-voice-192.png?v=5",
              sizes: "192x192",
              type: "image/png",
            },
          ],
        },
      ],
      share_target: SHARED_IMAGE_SHARE_TARGET,
    };
  }

  if (isColibriHost(hostHeader)) {
    return {
      id: "/?app=colibri",
      name: "Colibrí",
      short_name: "Colibrí",
      description: "Tu asistente Colibrí de voz, texto y capturas",
      start_url: "/",
      scope: "/",
      display: "standalone",
      orientation: "portrait-primary",
      background_color: "#141414",
      theme_color: "#141414",
      lang: "es",
      icons: [
        {
          src: "/icons/colibri-96.png?v=5",
          sizes: "96x96",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-192.png?v=5",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-512.png?v=5",
          sizes: "512x512",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/icons/colibri-maskable-512.png?v=5",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
      shortcuts: [
        {
          name: "Hablar con Colibrí",
          short_name: "Hablar",
          description: "Inicia dictado rápido por voz con Colibrí",
          url: "/?voice=1&source=shortcut",
          icons: [
            {
              src: "/icons/colibri-voice-96.png?v=5",
              sizes: "96x96",
              type: "image/png",
            },
            {
              src: "/icons/colibri-voice-192.png?v=5",
              sizes: "192x192",
              type: "image/png",
            },
          ],
        },
      ],
      share_target: SHARED_IMAGE_SHARE_TARGET,
    };
  }

  return {
    id: "/",
    name: "Bosque de Restauración",
    short_name: "Bosque",
    description: "Plan de restauración: fe, mente, cuerpo, pánico, software y trading",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#071a12",
    theme_color: "#071a12",
    lang: "es",
    icons: [
      {
        src: "/icons/bosque-192.png?v=3",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/bosque-512.png?v=3",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/bosque-maskable-512.png?v=3",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Colibrí",
        short_name: "Colibrí",
        description: "Abre directamente tu asistente Colibrí",
        url: "/colibri?source=shortcut",
        icons: [
          {
            src: "/icons/colibri-96.png?v=5",
            sizes: "96x96",
            type: "image/png",
          },
          {
            src: "/icons/colibri-192.png?v=5",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Hablar con Colibrí",
        short_name: "Dictar",
        description: "Abre Colibrí listo para dictado por voz",
        url: "/colibri?voice=1&source=shortcut",
        icons: [
          {
            src: "/icons/colibri-voice-96.png?v=5",
            sizes: "96x96",
            type: "image/png",
          },
          {
            src: "/icons/colibri-voice-192.png?v=5",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Tickets IBKR",
        short_name: "Trading",
        description: "Revisa tus tickets guardados y operaciones abiertas",
        url: "/trading?source=shortcut",
        icons: [
          {
            src: "/icons/trading-shortcut-96.png?v=3",
            sizes: "96x96",
            type: "image/png",
          },
          {
            src: "/icons/trading-shortcut-192.png?v=3",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
    share_target: SHARED_IMAGE_SHARE_TARGET,
  };
}
