// Voyara PWA App-Shell Service Worker
// Security contract (docs/02-ux.md & docs/04-security-and-permissions.md):
// ONLY public static assets (/brand/*, /og/*, /_next/static/*) may be cached.
// NEVER cache /api/*, authenticated HTML (/spaces, /s/*, /account/*, /invites/*, /auth/*), attachments, or AI responses.

const CACHE_NAME = "voyara-static-v2";
const PRECACHE_ASSETS = [
  "/brand/voyara-logo.svg",
  "/brand/voyara-icon-192.png",
  "/brand/voyara-apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isImmutableNextStatic = url.pathname.startsWith("/_next/static/");
  const isPublicBrandAsset =
    url.pathname.startsWith("/brand/") || url.pathname.startsWith("/og/");

  if (!isImmutableNextStatic && !isPublicBrandAsset) {
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return res;
      });
    })
  );
});
