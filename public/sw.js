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
     /api/recipes, /api/menu/today) : NETWORK-FIRST (v27 — ex
     STALE-WHILE-REVALIDATE : le cache immédiat masquait les
     mises à jour temps réel du SmartShop centralisé — un article
     coché au supermarché n'apparaissait qu'au cycle suivant).
     En ligne = toujours frais ; hors-ligne = secours par le cache.
     Les autres /api/* restent exclus du cache (toujours en
     direct), y compris tous les POST/PUT/DELETE.
   • Activate : purge des caches des versions précédentes.

   • Version: maellis-v17 (purge totale des caches v16 — SmartShop
     temps réel : API ciblées passées en network-first)
   • Version: maellis-v22 (v37 — purge des caches v21 : scanner
     résolution native, voix navigation/clôture, famille corrigée)
   • Version: maellis-v25 (v40 — purge des caches v24 : veille 6 blocs + confirmation)
   • Version: maellis-v33 (v47 — purge des caches v31 : calque de
     veille allégé — les photos Google apparaissent enfin, halo de
     lisibilité derrière l'horloge ; portail QR salon/chambre :
     slideshow lent des photos du foyer en fondu croisé 20 s)
   • Version: maellis-v31 (v46 — téléchargement Google Photos réparé :
     baseUrl Picker API exige header Bearer + paramètre =w…-h… ou =d)
   • Version: maellis-v30 (v45 — purge des caches v29 : erreur Google
     « API non activée » traduite en bannière rouge avec lien
     d'activation DIRECT de la Photos Picker API)
   • Version: maellis-v29 (v44 — purge des caches v28 : scopes Google
     Photos vérifiés à la connexion ET au refresh, bannière
     « Réautoriser Google » si autorisation obsolète)
   • Version: maellis-v28 (v43 — purge des caches v27 : connexion
     Google Photos réparée — scope photospicker.mediaitems.readonly,
     endpoint photospicker.googleapis.com, sync par session)
   • Version: maellis-v27 (v42 — purge des caches v26 : écran de veille
     PREMIUM 9 zones — sidebar pièces néon, météo cache disque,
     RDV fusionné, frigo, orbe Amina, slideshow photos, mode nuit)
   • Version: maellis-v24 (v39 — purge des caches v23 : sonnette interne)
   • Version: maellis-v23 (v38 — purge des caches v22 : géocodage
     supermarché OSM + carte épingle dans le formulaire admin)
   ═══════════════════════════════════════════════════════ */

const CACHE_VERSION = "maellis-v33";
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

// ─── Network-first (API GET ciblées — v27 SmartShop temps réel) ───
// Règle critique : en ligne, la réponse est TOUJOURS fraîche — les
// mutations SmartShop (cochage au supermarché, ajout depuis un QR)
// doivent apparaître immédiatement dans tous les espaces. Le cache
// n'est utilisé qu'en SECOURS hors-ligne (données du dernier état
// connu). Échec réseau sans cache : 503 JSON.
async function networkFirst(event) {
  const { request } = event;
  const cache = await caches.open(API_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      // cache.put peut rejeter (Set-Cookie, etc.) → toléré
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return new Response(
      JSON.stringify({ success: false, error: "Hors ligne — aucune donnée en cache." }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }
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

  // ─── API : uniquement les GET ciblés en network-first ───
  // (v27 — ex stale-while-revalidate : le cache immédiat masquait les
  // mises à jour temps réel du SmartShop — un article coché au
  // supermarché n'apparaissait qu'au cycle de cache suivant)
  // Tout le reste de /api/* reste en direct, sans interception.
  if (url.pathname.startsWith("/api/")) {
    if (SWR_API_PATHS.has(url.pathname)) {
      event.respondWith(networkFirst(event));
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
