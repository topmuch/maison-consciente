/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Global Auth Middleware

   Lightweight cookie check for protected routes.
   Full session validation happens in layout/api routes.

   Protected: /dashboard/*
   Public: /, /demo/*, /contact, /display/*, /guest/*,
           /api/auth/*, /api/health, /api/scan, /api/qrcode, /api/sse,
           /api/display/*, /api/webhooks/*,
           /api/cron/*
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE = "mc-session";

// Routes that require authentication
// /admin = console superadmin (rôle vérifié côté serveur dans le layout)
const PROTECTED_PATHS = ["/dashboard", "/admin"];

// Routes that are always public (no auth needed)
const PUBLIC_API_PATHS = [
  "/api/auth",
  "/api/health",
  "/api/scan",
  "/api/media/progress", // Continue watching — GET ?mediaId public (QR physique) ; ?list=1 requiert l'auth interne
  "/api/scan-actions", // Actions publiques du QR (visiteur : ajout liste, produit manquant)
  "/api/scan-voice", // Assistant vocal du QR (slug = autorisation, mode invité)
  "/api/scan-sse", // Flux temps réel du QR (slug = autorisation)
  "/api/maison", // Public QR "Maison" hub — scan anonyme sans session
  "/api/tv/pairing", // Association TV par QR — autorisée par token/session de pairing (usage unique, 10 min) + zoneSlug pour la vérif foyer
  "/api/tv/youtube", // Télécommande YouTube TV — autorisée par le code TV à usage unique échangé contre screenId + loungeToken (pairing lounge officiel)
  "/api/qrcode",
  "/api/sse",
  "/api/display",
  "/api/webhooks",
  "/api/cron",
  "/api/themealdb",
  "/api/news", // Flux RSS publics (widget News sur les pages scan)
  "/api/media", // GET?id= inline public (scan) — liste/upload/suppression authentifiés dans le handler
  "/api/soundscapes",
  "/api/smart-grocery",
  "/api/enrichment",
  "/api/internal", // Internal API for mini-services (key management)
  "/api/demo",     // Demo voice & chat APIs (no auth required for demos)
  "/api/location", // Family geolocation tracking (trackingToken-based auth)
  "/api/family/scan", // Détection famille au portail (zoneSlug + memberId/scanQrToken — anonyme comme /api/scan)
  "/api/family/scan-zones", // Listing des pièces pour la page QR personnel /m/[token] (token = autorisation)
  "/api/admin/qr", // Mode Admin du QR personnel du propriétaire (token membre + statut owner vérifiés dans le handler)
  "/api/family/status", // "Qui est à la maison ?" — public via zoneSlug, sinon auth interne
  "/api/housekeeper", // QR Femme de ménage — portal public par slug (config: auth dans le handler)
  "/api/guest-passes/portal", // QR Invité — portail public par token (le token EST l'autorisation)
  "/api/assistant-name", // Nom public de l'assistant du foyer (orbe/annonces des portails QR)
  "/api/family-tasks", // Tâches familiales : dashboard protégé par guards ; portail public par zoneSlug
  "/api/voice-messages", // Messages vocaux des QR : POST public autorisé par zoneSlug ; GET/audio par token du membre (boîte du portail personnel /m/<token>, visite sans session) — le handler valide tout lui-même
  "/api/portal-events", // Événements du portail QR (panique, checklist de nuit) — autorisés par zoneSlug
  "/api/portal-life", // Vie pratique du portail QR (favoris courses, tâches ménage) — autorisée par zoneSlug ;
  // SANS cette entrée, le middleware renvoyait 401 sur CHAQUE appel du QR anonyme
  // (bouton « il manque… » → « Ajout impossible — réessayez ») alors que le
  // handler valide déjà le zoneSlug (le QR scanné EST l'autorisation,
  // même modèle que /api/scan-actions). Prouvé en prod le 2026-12-23 :
  // 401 "Authentication required" sur zone inexistante au lieu du 400/404 du handler.
  "/api/smart-shop/portal", // SmartShop centralisé v27 — mutations des QR (zone OU token membre, validés dans le handler, rate-limit 60/min)
  "/api/smart-shop/v2", // SmartShop v2 unifié — session OU token du QR personnel (résolution foyer dans le handler, rate-limit 120/min) ; PWA /shop?token=… ouverte depuis /m/<token>
  "/api/frigo-portal", // Frigo Intelligent v29 — lecture/mutations des QR (zone OU token membre, validés dans le handler, rate-limit 60/min)
  "/api/smart-shop/sse", // SSE SmartShop — session OU token QR membre OU slug de zone (résolution foyer dans le handler)
  "/api/shop/places", // Itinéraire SmartShop — supermarchés proches via OpenStreetMap Overpass (données OSM publiques, rate-limit + cache dans le handler, aucune donnée foyer)
  "/api/shop/geocode", // Géocodage du supermarché v38 — Nominatim (données OSM publiques, rate-limit + cache dans le handler, aucune donnée foyer)
  "/api/calls", // Sonnette interne v39 — appels entre pièces (zone OU token membre, validés dans le handler, rate-limit 60/min, SSE + push)
  "/api/calls/dnd", // Sonnette interne v39 — Ne pas déranger du membre (SON token, validé dans le handler)
  "/api/quick-messages", // Sonnette interne v39 — messages rapides personnalisés (zone OU token membre, CRUD validé dans le handler)
  "/api/weather", // Écran de veille premium v42 — météo Open-Meteo du lieu du foyer (zone optionnelle, cache disque WeatherCache, rate-limit dans le handler ; données météo publiques)
  "/api/menu", // Écran de veille premium v42 — menu du jour par foyer (houseId du chemin + zoneSlug re-validés : la zone doit APPARTENIR au foyer ; /api/menu dashboard garde son requireHousehold dans le handler)
  "/api/events", // Écran de veille premium v42 — prochain RDV/agenda (houseId + zoneSlug re-validés dans le handler)
  "/api/photos", // Écran de veille premium v42 — slideshow photos de la famille (houseId + zoneSlug re-validés ; /api/photos/google garde son requireHousehold + state OAuth dans le handler)
  "/api/fridge", // Écran de veille premium v42 — alertes péremption frigo (houseId + zoneSlug re-validés ; /api/fridge dashboard garde son requireRole dans le handler)
  "/api/alerts", // Alertes familiales — protégé par CRON_SECRET en interne
  "/api/voice/command", // Orbe vocal du portail — foyer dérivé de la session OU du zoneSlug
  "/api/voice/history", // Historique vocal du portail — foyer dérivé du zoneSlug
  "/api/voice/feedback", // Correction vocale du portail — foyer dérivé du zoneSlug
  "/api/seed-admin", // Internal: auto-seed superadmin at container startup
];

// Static assets
const STATIC_EXTENSIONS = [".js", ".css", ".png", ".jpg", ".svg", ".ico", ".webp", ".woff", ".woff2", ".json"];

/* ── Security headers helper ──────────────────────────────── */

function securityHeaders(): Record<string, string> {
  return {
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // camera=(self) : le scanner code-barres du dashboard a besoin de la
    // caméra same-origin — les origines tierces restent bloquées.
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(self)",
    "X-XSS-Protection": "1; mode=block",
    // Content-Security-Policy — strict baseline with sensible defaults
    // Blocks inline scripts, restricts sources to same-origin + known CDNs
    "Content-Security-Policy": [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://js.stripe.com",
      "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
      "img-src 'self' data: blob: https: http: https://*.googleapis.com https://*.gstatic.com https://*.stripe.com",
      "font-src 'self' data: https://cdn.jsdelivr.net",
      "connect-src 'self' https: wss: ws: https://api.stripe.com https://onesignal.com",
      "frame-src https://js.stripe.com https://hooks.stripe.com https://www.youtube-nocookie.com https://www.youtube.com",
      // media-src data: — les messages vocaux du QR entrée (MAELLIS_AUDIO:)
      // sont stockés et rejouis en data-URL (audio/webm, audio/mp4 iPhone) ;
      // sans data:, la réécoute et l'écoute famille étaient muettes (CSP).
      "media-src 'self' blob: https: data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https:",
    ].join('; '),
    // HSTS — enforce HTTPS in production
    ...(process.env.NODE_ENV === 'production' ? {
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
    } : {}),
  };
}

function withSecurityHeaders(response: NextResponse): NextResponse {
  const headers = securityHeaders();
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value);
  }
  return response;
}

/* ── Audit logging helper ──────────────────────────────── */

function logAuthCheck(pathname: string, hasCookie: boolean, action: string) {
  const timestamp = new Date().toISOString().slice(0, 19);
  const status = hasCookie ? '✓' : '✗';
  console.log(`[AUTH] ${timestamp} ${status} ${action} ${pathname} (cookie: ${hasCookie})`);
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Skip static assets and _next internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/logo") ||
    STATIC_EXTENSIONS.some((ext) => pathname.endsWith(ext))
  ) {
    return withSecurityHeaders(NextResponse.next());
  }

  // Skip manifest.json
  if (pathname === "/manifest.json") {
    return withSecurityHeaders(NextResponse.next());
  }

  // Check if this is a protected path
  const isProtectedRoute = PROTECTED_PATHS.some(
    (path) => pathname === path || pathname.startsWith(path + "/")
  );

  // Check if this is a protected API route (everything under /api/* except public ones)
  const isProtectedApi =
    pathname.startsWith("/api/") &&
    !PUBLIC_API_PATHS.some((path) => pathname === path || pathname.startsWith(path + "/"));

  if (!isProtectedRoute && !isProtectedApi) {
    return withSecurityHeaders(NextResponse.next());
  }

  // Check for session cookie
  let sessionCookie = request.cookies.get(SESSION_COOKIE);

  // ── Fallback: session passed via ?s= query param (for iframe/proxy contexts) ──
  const sessionParam = request.nextUrl.searchParams.get("s");
  if (!sessionCookie?.value && sessionParam) {
    const url = request.nextUrl.clone();
    url.searchParams.delete("s");
    // Preserve other query params like ?tab= for admin
    const response = NextResponse.redirect(url);
    response.cookies.set(SESSION_COOKIE, sessionParam, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });
    logAuthCheck(pathname, true, 'SESSION_FROM_PARAM');
    return withSecurityHeaders(response);
  }

  // ── Fallback: session passed via x-session-id header (for fetch calls without cookies) ──
  const sessionHeader = request.headers.get("x-session-id");
  const hasSession = sessionCookie?.value || sessionHeader;

  if (!hasSession) {
    // Audit log the blocked attempt
    logAuthCheck(pathname, false, isProtectedApi ? 'API_BLOCKED' : 'REDIRECT');

    // For API routes, return 401
    if (isProtectedApi) {
      const response = NextResponse.json(
        { success: false, error: "Authentication required" },
        { status: 401 }
      );
      return withSecurityHeaders(response);
    }
    // For page routes, redirect to home
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.searchParams.set("auth", "required");
    return withSecurityHeaders(NextResponse.redirect(url));
  }

  // If session comes from header but not cookie, forward it via a rewritten cookie
  // so downstream API routes can read it normally
  if (!sessionCookie?.value && sessionHeader) {
    const response = NextResponse.next();
    response.cookies.set(SESSION_COOKIE, sessionHeader, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      maxAge: 30 * 24 * 60 * 60,
    });
    logAuthCheck(pathname, true, 'SESSION_FROM_HEADER');
    return withSecurityHeaders(response);
  }

  return withSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico, logo.svg
     * - public files
     */
    "/((?!_next/static|_next/image|favicon\\.ico|logo\\.svg|sw\\.js|manifest\\.json).*)",
  ],
};
