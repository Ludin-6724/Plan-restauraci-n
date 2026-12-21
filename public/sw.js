/* Service Worker for Bosque de Restauración — Web Push Notifications & Android Share Target */

const COLIBRI_SHARE_CACHE = "colibri-share-v1";
const SHARED_IMAGE_KEY = "/__colibri_shared_image";
const SHARED_META_KEY = "/__colibri_shared_meta";
const MAX_SHARED_IMAGE_BYTES = 5 * 1024 * 1024;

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

self.addEventListener("push", (event) => {
  let payload = {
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

  const isColibriOrigin = self.location.hostname.toLowerCase().startsWith("colibri");
  const icon = isColibriOrigin ? "/icons/colibri-192.png?v=3" : "/icons/bosque-192.png?v=3";
  const targetPath = typeof payload.url === "string" && payload.url ? payload.url : "/rutina";
  const canonicalUrl =
    typeof payload.canonicalUrl === "string" && /^https?:\/\//i.test(payload.canonicalUrl)
      ? payload.canonicalUrl
      : new URL(targetPath, DEFAULT_BOSQUE_ORIGIN).href;

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon,
      badge: icon,
      tag: payload.tag || "bosque-routine",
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
  const targetPath = typeof data.url === "string" && data.url ? data.url : "/rutina";
  const canonicalUrl =
    typeof data.canonicalUrl === "string" && /^https?:\/\//i.test(data.canonicalUrl)
      ? data.canonicalUrl
      : new URL(targetPath, DEFAULT_BOSQUE_ORIGIN).href;

  const isColibriOrigin = self.location.hostname.toLowerCase().startsWith("colibri");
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
