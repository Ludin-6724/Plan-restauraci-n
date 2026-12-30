/* Service Worker for Bosque de Restauración — Web Push Notifications & Android Share Target */

const COLIBRI_SHARE_CACHE = "colibri-share-v1";
const PWA_STATIC_CACHE = "colibri-pwa-static-v3";
const SHARED_IMAGE_KEY = "/__colibri_shared_image";
const SHARED_META_KEY = "/__colibri_shared_meta";
const MAX_SHARED_IMAGE_BYTES = 15 * 1024 * 1024;
const PRECACHE_ICON_URLS = [
  "/icons/colibri-96.png?v=5",
  "/icons/colibri-apple-touch-180.png?v=5",
  "/icons/colibri-192.png?v=5",
  "/icons/colibri-512.png?v=5",
  "/icons/colibri-mark-light.png?v=5",
  "/icons/colibri-mark-dark.png?v=5",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PWA_STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ICON_URLS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (k) => k.startsWith("colibri-pwa-static-") && k !== PWA_STATIC_CACHE
              )
              .map((k) => caches.delete(k))
          )
        )
        .catch(() => {}),
      self.registration.navigationPreload
        ? self.registration.navigationPreload.enable().catch(() => {})
        : Promise.resolve(),
    ]).then(() => self.clients.claim())
  );
});

function buildOfflineHtmlResponse() {
  const title = isFinanceOriginHost()
    ? "Colibrí Finanzas"
    : isColibriOriginHost()
      ? "Colibrí"
      : "Bosque de Restauración";
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>${title} · Sin conexión</title><style>body{margin:0;min-height:100dvh;display:flex;align-items:center;justify-content:center;background:#0c0e11;color:#f3f4f6;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:340px;border:1px solid #262b33;border-radius:20px;padding:24px;background:#14181f}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#9ca3af;line-height:1.5;margin:0 0 18px}button{background:#10b981;color:#052e16;border:0;border-radius:12px;padding:11px 18px;font-weight:600;font-size:13px;cursor:pointer;width:100%}</style></head><body><div class="card"><h1>Sin conexión a internet</h1><p>${title} necesita conexión para sincronizar tus datos. Verifica tu señal e intenta de nuevo.</p><button onclick="location.reload()">Reintentar</button></div></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

async function handleColibriSharePost(request) {
  try {
    const formData = await request.formData();
    const cache = await caches.open(COLIBRI_SHARE_CACHE);

    await Promise.all([cache.delete(SHARED_IMAGE_KEY), cache.delete(SHARED_META_KEY)]);

    const title = typeof formData.get("title") === "string" ? String(formData.get("title")).trim() : "";
    const text = typeof formData.get("text") === "string" ? String(formData.get("text")).trim() : "";
    const sharedUrl = typeof formData.get("url") === "string" ? String(formData.get("url")).trim() : "";

    if (title || text || sharedUrl) {
      await cache.put(
        SHARED_META_KEY,
        new Response(JSON.stringify({ title, text, url: sharedUrl }), {
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    const imageEntry = formData.get("image");
    if (
      imageEntry &&
      typeof imageEntry === "object" &&
      "size" in imageEntry &&
      "type" in imageEntry &&
      imageEntry.size > 0 &&
      imageEntry.size <= MAX_SHARED_IMAGE_BYTES
    ) {
      const contentType = imageEntry.type || "image/png";
      await cache.put(
        SHARED_IMAGE_KEY,
        new Response(imageEntry, {
          headers: { "Content-Type": contentType },
        })
      );
    }

    const targetBase = self.location.hostname.toLowerCase().startsWith("colibri")
      ? "/"
      : "/colibri";
    return Response.redirect(`${targetBase}?shared=1`, 303);
  } catch {
    const targetBase = self.location.hostname.toLowerCase().startsWith("colibri")
      ? "/"
      : "/colibri";
    return Response.redirect(`${targetBase}?share_error=parse_failed`, 303);
  }
}

self.addEventListener("fetch", (event) => {
  if (
    event.request.cache === "only-if-cached" &&
    event.request.mode !== "same-origin"
  ) {
    return;
  }

  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    url.pathname === "/colibri/share-target" &&
    event.request.method === "POST"
  ) {
    event.respondWith(handleColibriSharePost(event.request));
    return;
  }

  // Let hard reloads (Cmd+Shift+R / Ctrl+Shift+R) bypass SW mediation completely.
  if (
    event.request.cache === "reload" ||
    event.request.cache === "no-cache"
  ) {
    return;
  }

  // Never intercept API or auth redirects; only provide clean offline fallback for page navigations
  if (
    event.request.mode === "navigate" &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/auth/")
  ) {
    event.respondWith(
      (async () => {
        try {
          const preloaded = await event.preloadResponse;
          if (preloaded) return preloaded;
          return await fetch(event.request);
        } catch {
          return buildOfflineHtmlResponse();
        }
      })()
    );
  }
});

const DEFAULT_BOSQUE_ORIGIN = "https://plan-restauraci-n.vercel.app";
const DEFAULT_COLIBRI_ORIGIN = "https://colibri-bosque.vercel.app";
const ALLOWED_PROJECT_ORIGIN_RE =
  /^https:\/\/(?:plan-restauraci-n|colibri-bosque|finanzas[a-z0-9-]*)(?:-[a-z0-9-]+)?\.vercel\.app$/i;

function isFinanceOriginHost() {
  return self.location.hostname.toLowerCase().startsWith("finanzas");
}

function isColibriOriginHost() {
  return self.location.hostname.toLowerCase().startsWith("colibri");
}

function resolveSafeNotificationUrl(rawCanonicalUrl, rawTargetPath) {
  const defaultPath = isFinanceOriginHost() ? "/finanzas" : "/rutina";
  const safePath =
    typeof rawTargetPath === "string" &&
    rawTargetPath.startsWith("/") &&
    !rawTargetPath.startsWith("//") &&
    !rawTargetPath.includes("\\")
      ? rawTargetPath
      : defaultPath;

  if (typeof rawCanonicalUrl === "string" && /^https?:\/\//i.test(rawCanonicalUrl)) {
    try {
      const parsed = new URL(rawCanonicalUrl);
      const origin = parsed.origin.toLowerCase();
      if (
        origin === self.location.origin.toLowerCase() ||
        origin === DEFAULT_BOSQUE_ORIGIN ||
        origin === DEFAULT_COLIBRI_ORIGIN ||
        ALLOWED_PROJECT_ORIGIN_RE.test(origin)
      ) {
        return parsed.href;
      }
    } catch {
      // Fall back to safe origin below
    }
  }

  return new URL(safePath, isFinanceOriginHost() ? self.location.origin : DEFAULT_BOSQUE_ORIGIN).href;
}

self.addEventListener("push", (event) => {
  const isFinanceOrigin = isFinanceOriginHost();
  let payload = isFinanceOrigin
    ? {
        title: "Colibrí Finanzas",
        body: "Tienes un recordatorio financiero pendiente.",
        url: "/finanzas",
        canonicalUrl: "",
        tag: "colibri-finance",
        actionLabel: "Abrir",
      }
    : {
        title: "Bosque de Restauración",
        body: "Tienes una actualización en tu rutina compartida.",
        url: "/rutina",
        canonicalUrl: "",
        tag: "bosque-routine",
        actionLabel: "Abrir",
      };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const icon =
    isColibriOriginHost() || isFinanceOrigin
      ? "/icons/colibri-192.png?v=5"
      : "/icons/bosque-192.png?v=3";
  const fallbackPath = isFinanceOrigin ? "/finanzas" : "/rutina";
  const targetPath =
    typeof payload.url === "string" &&
    payload.url.startsWith("/") &&
    !payload.url.startsWith("//")
      ? payload.url
      : fallbackPath;
  const canonicalUrl = resolveSafeNotificationUrl(payload.canonicalUrl, targetPath);

  const safeTitle =
    typeof payload.title === "string" && payload.title.trim().length > 0
      ? payload.title.trim()
      : isFinanceOrigin
        ? "Colibrí Finanzas"
        : "Bosque de Restauración";
  const safeBody =
    typeof payload.body === "string" && payload.body.trim().length > 0
      ? payload.body.trim()
      : isFinanceOrigin
        ? "Tienes un recordatorio financiero pendiente."
        : "Tienes una actualización pendiente.";

  const minimalOptions = {
    body: safeBody,
    icon,
    tag: payload.tag || (isFinanceOrigin ? "colibri-finance" : "bosque-routine"),
    data: {
      url: targetPath,
      canonicalUrl,
    },
  };

  const richOptions = {
    ...minimalOptions,
    badge: icon,
    renotify: true,
    vibrate: [180, 90, 180],
    actions: [
      {
        action: "open",
        title: payload.actionLabel || "Abrir",
      },
    ],
  };

  // Apple WebKit revokes subscriptions after 3 push events that fail to show a notification.
  // Always fall back to minimal standard options if rich options reject on any browser.
  const showPromise = self.registration
    .showNotification(safeTitle, richOptions)
    .catch(() => self.registration.showNotification(safeTitle, minimalOptions));

  const badgePromise =
    self.navigator && typeof self.navigator.setAppBadge === "function"
      ? self.navigator.setAppBadge().catch(() => {})
      : Promise.resolve();

  event.waitUntil(Promise.all([showPromise, badgePromise]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const fallbackPath = isFinanceOriginHost() ? "/finanzas" : "/rutina";
  const targetPath =
    typeof data.url === "string" &&
    data.url.startsWith("/") &&
    !data.url.startsWith("//")
      ? data.url
      : fallbackPath;
  const canonicalUrl = resolveSafeNotificationUrl(data.canonicalUrl, targetPath);

  const isColibriOrigin = isColibriOriginHost();
  const isColibriRoute = targetPath === "/" || targetPath.startsWith("/colibri");

  event.waitUntil(
    (async () => {
      if (self.navigator && typeof self.navigator.clearAppBadge === "function") {
        await self.navigator.clearAppBadge().catch(() => {});
      }

      // If a Bosque route notification arrived on Colibrí's origin, launch Bosque directly
      if (isColibriOrigin && !isColibriRoute && self.clients.openWindow) {
        try {
          const opened = await self.clients.openWindow(canonicalUrl);
          if (opened) return opened;
        } catch {
          // Fall back to same-origin window handling below
        }
      }

      const targetUrl = new URL(targetPath, self.location.origin).href;
      const clientList = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const client of clientList) {
        if (!client.url || !client.url.startsWith(self.location.origin)) continue;
        try {
          if ("navigate" in client && typeof client.navigate === "function") {
            const navigated = await client.navigate(targetUrl);
            if (navigated && "focus" in navigated) {
              return await navigated.focus();
            }
          }
          if ("focus" in client) {
            return await client.focus();
          }
        } catch {
          // Frozen Android WebAPK clients can reject navigate(); fall through to openWindow
        }
      }

      if (self.clients.openWindow) {
        return await self.clients.openWindow(targetUrl);
      }
      return undefined;
    })()
  );
});
