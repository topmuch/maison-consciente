import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,

  /* ── Tree-shaking agressif des librairies « barrel » ─────── */
  // lucide-react est importé dans 112 fichiers et framer-motion dans
  // tout le dashboard : sans cette option, Next inclut des pans entiers
  // de ces paquets dans chaque chunk → bundles gonflés, navigation
  // lente sur tablette. L'option réécrit les imports nommés en imports
  // par-module → uniquement les icônes/animations réellement utilisées.
  experimental: {
    optimizePackageImports: ["lucide-react", "framer-motion"],
  },

  /* ── Production build resilience (Docker/Coolify) ────────── */
  // TS is validated locally during dev; prod Docker builds skip re-checking
  typescript: { ignoreBuildErrors: true },

  /* ── Security headers ────────────────────────────────────── */
  async headers() {
    return [
      {
        // Le service worker doit être re-validé à chaque visite :
        // sinon un navigateur peut garder l'ancien SW jusqu'à 24 h
        // et servir du HTML périmé après un redéploiement.
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https: http: https://www.themealdb.com https://image.tmdb.org https://*.googleusercontent.com https://images.unsplash.com https://via.placeholder.com",
              "font-src 'self' data:",
              "connect-src 'self' https://*.onesignal.com https://api.open-meteo.com https://api.themoviedb.org https://translate.googleapis.com https://*.sentry.io wss://",
              // media-src data: — messages vocaux du QR entrée rejouis en
              // data-URL (MAELLIS_AUDIO:) ; aligné sur la CSP du middleware.
              "media-src 'self' blob: https: data:",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            // camera=(self) : autorise la caméra same-origin (scanner code-barres
            // du dashboard) tout en la bloquant pour les tiers embarqués.
            value: "camera=(self), microphone=(self), geolocation=(self)",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },

  /* ── Landing à la racine ─────────────────────────────────── */
  // HISTORIQUE : le rewrite "/" → /landing/index.html avait été retiré
  // (commit cdc7de7) pour servir la page Next.js maintenue V16→V18 —
  // le landing statique dérivait des vraies mises à jour du site.
  // DÉCISION UTILISATEUR (24/12) : la landing v.11 (design premium,
  // identique aux fichiers actuels de public/landing/) redevient LA
  // page d'accueil, enrichie du grand logo QRdomotik sans transparence.
  // beforeFiles = priorité sur la page Next.js (filesystem).
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/landing/index.html" },
        { source: "/landing", destination: "/landing/index.html" },
        { source: "/landing/login", destination: "/landing/login.html" },
        // Site public multipages (landing v.11 découpée en vraies pages)
        { source: "/pourquoi-maellis", destination: "/landing/pourquoi-maellis.html" },
        { source: "/qr-codes", destination: "/landing/qr-codes.html" },
        { source: "/fonctionnalites", destination: "/landing/fonctionnalites.html" },
        { source: "/temoignages", destination: "/landing/temoignages.html" },
        { source: "/tarifs", destination: "/landing/tarifs.html" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },

  /* ── Image remote patterns ───────────────────────────────── */
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "www.themealdb.com" },
      { protocol: "https", hostname: "themealdb.com" },
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: "*.googleusercontent.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "via.placeholder.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "*.tile.openstreetmap.org" },
      { protocol: "https", hostname: "upload.wikimedia.org" },
    ],
  },
};

export default nextConfig;
