/* ═══════════════════════════════════════════════════════
   MAELLIS — Maison Consciente — Service Worker v4

   Correctif « Application error » après redéploiement :
   • Navigations (HTML) : NETWORK-FIRST — jamais de HTML périmé.
     (L'ancienne version servait le HTML en cache via
     stale-while-revalidate : après un déploiement, la page
     chargée en mémoire perdait ses chunks JS supprimés →
     ChunkLoadError → « Application error ».)
   • /_next/static/* (assets hashés, immuables) : CACHE-FIRST.
   • Images : CACHE-FIRST (30 jours).
   • Activate : purge des caches des versions précédentes.

   • Version: maellis-v8 (purge totale des caches v7 au redéploiement — nouveau hero salon + calque sombre)
   ═══════════════════════════════════════════════════════ */

const CACHE_VERSION = "maellis-v8";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;

// Page de secours hors-ligne (HTML frais mis en cache à chaque navigation réussie)
const OFFLINE_FALLBACK = "/";

// ─── Install ───
self.addEventListener("install", (event) => {
  event.waitUntil(
    // addAll échoue tout l'install si une seule URL 404 → on tolère les échecs
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        [OFFLINE_FALLBACK, "/manifest.json", "/logo.svg", "/icon-192.png", "/icon-512.png"].map(
          (url) => cache.add(url)
        )
      )
    )
  );
  self.skipWaiting();
});

// ─── Activate ───
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== IMAGE_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// ─── Fetch ───
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET
  if (request.method !== "GET") return;

  // Skip API calls — toujours en direct
  if (url.pathname.startsWith("/api/")) return;

  // Skip Chrome extensions & autres origines (CDN externes)
  if (url.protocol === "chrome-extension:") return;
  if (url.origin !== self.location.origin) return;

  // ─── 1) Navigations (documents HTML): NETWORK-FIRST ───
  // Règle critique: ne JAMAIS répondre avec un HTML périmé,
  // sinon la page charge des chunks qui n'existent plus.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(OFFLINE_FALLBACK))
            .then((fallback) => fallback || new Response("Hors ligne", { status: 503 }))
        )
    );
    return;
  }

  // ─── 2) Images: CACHE-FIRST (30 jours) ───
  if (
    request.destination === "image" ||
    url.pathname.match(/\.(png|jpg|jpeg|svg|gif|webp|ico)$/i)
  ) {
    event.respondWith(
      caches.open(IMAGE_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request)
            .then((response) => {
              if (response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
            .catch(() => cached || new Response("Offline", { status: 503 }));
        })
      )
    );
    return;
  }

  // ─── 3) Assets statiques hashés de Next (_next/static): CACHE-FIRST ───
  // URL hashée = contenu immuable → cache-first est sûr et rapide.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(request).then(
          (cached) =>
            cached ||
            fetch(request).then((response) => {
              if (response.ok) {
                cache.put(request, response.clone());
              }
              return response;
            })
        )
      )
    );
    return;
  }

  // ─── 4) Autres ressources locales: NETWORK-FIRST (fallback cache hors-ligne) ───
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached || new Response("Offline", { status: 503 }))
      )
  );
});

// ─── Push Notifications ───
self.addEventListener("push", (event) => {
  const data = event.data?.json() || { title: "Maison Consciente", body: "Nouvelle notification" };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      vibrate: [100, 50, 100],
      data: { url: data.url || "/" },
    })
  );
});

// ─── Notification Click Handler ───
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const urlToOpen = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      // Focus existing window if possible
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(urlToOpen);
          return client.focus();
        }
      }
      // No open window — open a new one
      return self.clients.openWindow(urlToOpen);
    })
  );
});
