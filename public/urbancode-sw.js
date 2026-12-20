const CACHE_NAME = "urbancode-shell-v4";
const OFFLINE_FALLBACK = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll([OFFLINE_FALLBACK, "/urbancode-icon.svg"]);
    for (const path of ["/ops/site-diary", "/ops/artisans"]) {
      try {
        const response = await fetch(path, { credentials: "include" });
        if (response.ok && new URL(response.url).pathname === path && response.headers.get("content-type")?.includes("text/html")) {
          await cache.put(`${path}-shell`, response.clone());
        }
      } catch { /* The shell will be cached on the next online visit. */ }
    }
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("urbancode-shell-") && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        throw new Error("Next.js asset is unavailable offline");
      }
    })());
    return;
  }

  if (request.mode === "navigate" && ["/ops/site-diary", "/ops/artisans"].includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok && response.headers.get("content-type")?.includes("text/html")) {
          if (new URL(response.url).pathname === url.pathname) await cache.put(`${url.pathname}-shell`, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(`${url.pathname}-shell`)) || (await cache.match(OFFLINE_FALLBACK));
      }
    })());
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag !== "urbancode-site-reports") return;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: "URBANCODE_SYNC_PENDING" });
  })());
});
