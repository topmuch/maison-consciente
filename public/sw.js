/* ═══════════════════════════════════════════════════════
   MAELLIS — Maison Consciente — Service Worker v5

   Stratégies de cache :
   • Navigations (HTML) : NETWORK-FIRST — jamais de HTML périmé.
     (L'ancienne version servait le HTML en cache via
     stale-while-revalidate : après un déploiement, la page
     chargée en mémoire perdait ses chunks JS supprimés →
     ChunkLoadError → « Application error ».)
     Fallback hors-ligne : page dédiée /offline.
   • /_next/static/* (assets hashés, immuables) : CACHE-FIRST.
   • Images : CACHE-FIRST (30 jours).
   • GET /api ciblés (/api/family/scan-zones, /api/scan,
     /api/recipes, /api/menu/today) : STALE-WHILE-REVALIDATE —
     réponse du cache immédiate + refresh réseau en arrière-plan
     (cache API mis à jour si succès). Les autres /api/* restent
     exclus du cache (toujours en direct), y compris tous les
     POST/PUT/DELETE.
   • Activate : purge des caches des versions précédentes.

   • Version: maellis-v9 (purge totale des caches v8 — mode
     hors-ligne renforcé : SWR API + fallback /offline)
   ═══════════════════════════════════════════════════════ */

const CACHE_VERSION = "maellis-v10";
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const IMAGE_CACHE = `${CACHE_VERSION}-images`;
const API_CACHE = `${CACHE_VERSION}-api`;

// Page de secours hors-ligne (HTML frais mis en cache à l'install
// puis à chaque navigation réussie)
const OFFLINE_FALLBACK = "/offline";

// ─── API ciblées : stale-while-revalidate (GET uniquement) ───
// Match exact sur le pathname — la query string est préservée dans
// la clé de cache (ex. /api/scan?slug=cuisine). Les autres routes
// /api/* restent exclues du cache comme auparavant.
const SWR_API_PATHS = new Set([
  "/api/family/scan-zones",
  "/api/scan",
  "/api/recipes",
  "/api/menu/today",
]);

// ─── Install ───
self.addEventListener("install", (event) => {
  event.waitUntil(
    // addAll échoue tout l'install si une seule URL 404 → on tolère les échecs
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(
        ["/", OFFLINE_FALLBACK, "/manifest.json", "/logo.svg", "/icon-192.png", "/icon-512.png"].map(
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
          .filter(
            (key) => key !== STATIC_CACHE && key !== IMAGE_CACHE && key !== API_CACHE
          )
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// ─── Stale-while-revalidate (API GET ciblées) ───
// Réponse du cache immédiate si disponible ; le réseau rafraîchit
// le cache en arrière-plan. Premier passage (cache froid) : on
// attend la réponse réseau. Échec réseau sans cache : 503 JSON.
async function staleWhileRevalidate(event) {
  const { request } = event;
  const cache = await caches.open(API_CACHE);
  const cached = await cache.match(request);

  const refresh = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        // cache.put peut rejeter (Set-Cookie, etc.) → toléré
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    // Réponse immédiate depuis le cache + refresh en arrière-plan
    event.waitUntil(refresh);
    return cached;
  }

  const response = await refresh;
  if (response && response.ok) return response;
  return new Response(
    JSON.stringify({ success: false, error: "Hors ligne — aucune donnée en cache." }),
    { status: 503, headers: { "Content-Type": "application/json" } }
  );
}

// ─── Fetch ───
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET (POST /api/family/scan, /api/scan/actions, etc.
  // ne sont JAMAIS interceptés ni mis en cache)
  if (request.method !== "GET") return;

  // Skip Chrome extensions & autres origines (CDN externes)
  if (url.protocol === "chrome-extension:") return;
  if (url.origin !== self.location.origin) return;

  // ─── API : uniquement les GET ciblés en stale-while-revalidate ───
  // Tout le reste de /api/* reste en direct, sans interception.
  if (url.pathname.startsWith("/api/")) {
    if (SWR_API_PATHS.has(url.pathname)) {
      event.respondWith(staleWhileRevalidate(event));
    }
    return;
  }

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
