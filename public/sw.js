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

self.addEventListener("push", (event) => {
  let payload = {
    title: "Bosque de Restauración",
    body: "Tienes una actualización en tu rutina compartida.",
    url: "/rutina",
    tag: "bosque-routine",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/bosque-192.png",
      badge: "/icons/bosque-192.png",
      tag: payload.tag || "bosque-routine",
      renotify: true,
      data: { url: payload.url || "/rutina" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetPath =
    (event.notification && event.notification.data && event.notification.data.url) || "/rutina";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        const targetUrl = new URL(targetPath, self.location.origin).href;
        for (const client of clientList) {
          if ("focus" in client && client.url.startsWith(self.location.origin)) {
            client.focus();
            if ("navigate" in client) {
              return client.navigate(targetUrl);
            }
            return client;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
