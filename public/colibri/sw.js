/* Scoped Service Worker for Standalone Colibrí PWA (/colibri) — Android Share Target */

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

    return Response.redirect("/colibri?shared=1", 303);
  } catch {
    return Response.redirect("/colibri?share_error=parse_failed", 303);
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
