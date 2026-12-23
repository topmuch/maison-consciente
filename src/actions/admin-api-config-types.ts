/* ═══════════════════════════════════════════════════════
   TYPES CLIENT-SAFE — Config API SuperAdmin

   Un module 'use server' ne peut exporter QUE des fonctions
   async : les types partagés entre le serveur et le client
   vivent ici (module normal), sinon Turbopack génère un
   runtime binding invalide (« ApiConfigPublic is not
   defined ») et toutes les Server Actions du dashboard
   plantent.
   ═══════════════════════════════════════════════════════ */

export const SUPPORTED_SERVICES = [
  // ── 📍 Localisation ──
  'FOURSQUARE',
  'GOOGLE_PLACES',
  // ── 🌤️ Météo ──
  'OPENWEATHER',
  'OPEN_METEO',
  // ── 🎵 Audio & Radio ──
  'ICECAST',
  'RADIO_BROWSER',
  // ── 📰 Actualités ──
  'NEWS_API',
  'GNEWS',
  'WIKIPEDIA',
  // ── ⚽ Sport ──
  'SPORTS',
  'THESPORTSDB',
  // ── ✈️ Transport ──
  'TRANSIT',
  'OPENSKY',
  'NAVITIA',
  // ── 🍽️ Alimentation ──
  'YELP',
  'OPENFOODFACTS',
  // ── 🎬 Divertissement ──
  'TMDB',
  'NASA',
  'OFFICIAL_JOKE',
  // ── 🧠 Culture ──
  'QUOTEGARDEN',
  // ── 🛠️ Utilitaires ──
  'DEEPL',
  'STRIPE',
  'RESEND',
  'HOLIDAYS',
  'DICTIONARY',
  'TIMEZONEDB',
  // ── 🤖 Intelligence Artificielle ──
  'GEMINI',
  'RETELL_AI',
] as const;

export type ServiceKey = (typeof SUPPORTED_SERVICES)[number];

export interface ApiConfigPublic {
  id: string;
  serviceKey: string;
  maskedKey: string;
  baseUrl: string | null;
  isActive: boolean;
  status: string;
  lastTested: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestResult {
  success: boolean;
  message: string;
  latencyMs: number;
}
