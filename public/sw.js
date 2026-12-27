/* Service Worker for Bosque de Restauración — Web Push Notifications & Android Share Target */

const COLIBRI_SHARE_CACHE = "colibri-share-v1";
const SHARED_IMAGE_KEY = "/__colibri_shared_image";
const SHARED_META_KEY = "/__colibri_shared_meta";
const MAX_SHARED_IMAGE_BYTES = 15 * 1024 * 1024;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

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
  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    url.pathname === "/colibri/share-target" &&
    event.request.method === "POST"
  ) {
    event.respondWith(handleColibriSharePost(event.request));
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
      ? "/icons/colibri-192.png?v=3"
      : "/icons/bosque-192.png?v=3";
  const fallbackPath = isFinanceOrigin ? "/finanzas" : "/rutina";
  const targetPath =
    typeof payload.url === "string" &&
    payload.url.startsWith("/") &&
    !payload.url.startsWith("//")
      ? payload.url
      : fallbackPath;
  const canonicalUrl = resolveSafeNotificationUrl(payload.canonicalUrl, targetPath);

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon,
      badge: icon,
      tag: payload.tag || (isFinanceOrigin ? "colibri-finance" : "bosque-routine"),
      renotify: true,
      vibrate: [180, 90, 180],
      actions: [
        {
          action: "open",
          title: payload.actionLabel || "Abrir",
        },
      ],
      data: {
        url: targetPath,
        canonicalUrl,
      },
    })
  );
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
