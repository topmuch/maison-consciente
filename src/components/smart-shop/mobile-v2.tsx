'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP V2 — MOBILE (PWA « QR Personnel », montée sur /shop)

   11 écrans : Splash (l'utilisateur appuie pour entrer) → Accueil
   (grille photo 2×3 + Supermarché proche + Frigo/Stats) → Liste
   guidée → Scanner EAN (ouverture caméra accélérée, fond image
   supermarché) → Fiche produit (historique de prix + NutriScore) →
   Promos → Itinéraire (carte + géofencing) → Frigo par rubrique →
   Historique (tickets) → Favoris → Clôture (confettis + frigo).

   Design system (spec v33) : Light = fond #F5F5F0 / cartes blanches /
   header gradient violet · Dark = fond #0a0a0f / cartes #1a1a24 /
   header gradient violet nuit — bascule dans le header, sauvegardée
   en localStorage, transitions 0.4 s cubic-bezier. Sora, violet
   #6B46C1, teal #22E3C0, coral #FF7A59, texte #1F2937.
   Navigation basse MULTICOLORE (v34) : Accueil violet · Liste verte ·
   [Scanner corail] · Promos ambre · Frigo bleu — bouton central
   flottant Scanner.
   Scan réussi → DING-DONG FORT (gains 0.9) + vibration + flash.
   Amina : événements vocaux réels (frigo_expiring, shopping_suggestion,
   inflation prix, géofencing magasin, supermarché le plus proche).

   Images : cards WebP compressées (~40-90 Ko vs 2 Mo PNG) préchargées
   LCP — chargement quasi instantané même en 3G.

   Synchro temps réel SSE (useShopRealtime) avec l'admin et les
   QR Salon/Personnel — mêmes listes, mêmes événements.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft, X, Check, Plus, Minus, Trash2, ShoppingCart, ScanLine, Star,
  History, Home as HomeIcon, MapPin, Refrigerator, Snowflake, Package,
  AlertTriangle, Camera, Keyboard, Image as ImageIcon, Download,
  MessageCircle, RefreshCw, ArrowUp, ArrowDown, Sparkles, Loader2,
  CalendarDays, Wallet, Bell, Share2, MoreVertical, Sun, Moon, Tag,
  Navigation, ExternalLink, Store, LocateFixed,
} from 'lucide-react';
import { toast } from 'sonner';
import 'leaflet/dist/leaflet.css';
import {
  playLoudDingDong, playLoudError, playLoudPop, playLoudFanfare, unlockDingDong,
} from '@/lib/ding-dong';
import { fireConfetti } from '@/lib/confetti';
import { downloadTicketPNG, shareTicketWhatsApp, type TicketData } from '@/lib/ticket-receipt';
import { useShopRealtime } from '@/hooks/use-shop-realtime';

/* ─────────────────────────────────────────────────────────
   DESIGN TOKENS
   ───────────────────────────────────────────────────────── */

const PURPLE = '#6B46C1';
const TEAL = '#22E3C0';
const CORAL = '#FF7A59';
const INK = '#1F2937';
const MUTED = '#6B7280';
const CARD_SHADOW = '0 4px 20px rgba(0,0,0,0.06)';

const EASE = [0.22, 1, 0.36, 1] as [number, number, number, number];

const CATEGORIES = [
  'légumes', 'viande', 'produits laitiers', 'boulangerie', 'boissons',
  'surgelés', 'alimentaire', 'hygiène', 'entretien', 'autre',
];
const UNITS = ['pièce', 'kg', 'litre', 'pack', 'boîte', 'sachet'];

const CAT_COLORS: Record<string, string> = {
  légumes: '#10B981', viande: '#EF4444', 'produits laitiers': '#6B46C1',
  boulangerie: '#F59E0B', boissons: '#22E3C0', 'surgelés': '#0EA5E9',
  alimentaire: '#A16207', 'hygiène': '#EC4899', entretien: '#64748B', autre: '#6B7280',
};

/* Emojis catégorie (fiches, listes, favoris) */
const CAT_EMOJIS: Record<string, string> = {
  légumes: '🥬', viande: '🍗', 'produits laitiers': '🥛', boulangerie: '🍞',
  boissons: '🥤', 'surgelés': '🧊', alimentaire: '🥫', 'hygiène': '🧴', entretien: '🧽', autre: '🛒',
};

/* ── Rubriques du frigo (spec v34 : Jus · Eau · Viande · Poulets ·
   Fruits & légumes…) — mots-clés du nom d'abord, puis catégorie. ── */
type RubriqueKey =
  | 'jus' | 'eau' | 'poulets' | 'viande' | 'poissons' | 'legumes'
  | 'laitiers' | 'boulangerie' | 'surgeles' | 'epicerie' | 'maison' | 'autres';

const RUBRIQUES: Array<{ key: RubriqueKey; label: string; emoji: string; color: string }> = [
  { key: 'jus', label: 'Jus & boissons', emoji: '🧃', color: '#0d9488' },
  { key: 'eau', label: 'Eau', emoji: '💧', color: '#0EA5E9' },
  { key: 'poulets', label: 'Poulets', emoji: '🍗', color: '#F59E0B' },
  { key: 'viande', label: 'Viande', emoji: '🥩', color: '#EF4444' },
  { key: 'poissons', label: 'Poissons', emoji: '🐟', color: '#3B82F6' },
  { key: 'legumes', label: 'Fruits & légumes', emoji: '🥬', color: '#10B981' },
  { key: 'laitiers', label: 'Produits laitiers', emoji: '🥛', color: '#6B46C1' },
  { key: 'boulangerie', label: 'Boulangerie', emoji: '🍞', color: '#D97706' },
  { key: 'surgeles', label: 'Surgelés', emoji: '🧊', color: '#06B6D4' },
  { key: 'epicerie', label: 'Épicerie', emoji: '🥫', color: '#A16207' },
  { key: 'maison', label: 'Hygiène & entretien', emoji: '🧴', color: '#EC4899' },
  { key: 'autres', label: 'Autres', emoji: '📦', color: '#6B7280' },
];

function frigoRubrique(item: { name: string; category: string }): RubriqueKey {
  const n = (item.name ?? '').toLowerCase();
  const c = (item.category ?? '').toLowerCase();
  if (/\beau\b|eau minérale|eau min|water|cristaline|évian|evian|volvic/.test(n)) return 'eau';
  if (/jus|soda|nectar|sirop|limonade|coca|boisson|bissap|gingembre/.test(n)) return 'jus';
  if (/poulet|poussin|chicken/.test(n)) return 'poulets';
  if (c === 'viande' || /viande|bœuf|boeuf|mouton|agneau|porc|dinde|steak|merguez|kebab|brochette/.test(n)) return 'viande';
  if (/poisson|thon|sardine|maquereau|crevette|saumon|tilapia|capitaine/.test(n)) return 'poissons';
  if (c === 'légumes' || /légume|fruit|tomate|oignon|salade|carotte|avocat|citron|pomme de terre|banane|mangue|pomme$/.test(n)) return 'legumes';
  if (c === 'produits laitiers' || /\blait\b|yaourt|yoghurt|fromage|beurre|crème/.test(n)) return 'laitiers';
  if (c === 'boulangerie' || /\bpain\b|baguette|viennoiserie|croissant|gâteau|biscuit|pâtisserie/.test(n)) return 'boulangerie';
  if (c === 'surgelés' || /surgel|congel|frites|glace à l/.test(n)) return 'surgeles';
  if (c === 'hygiène' || c === 'entretien' || /savon|shampooing|shampoing|dentifrice|lessive|javel|nettoyant|papier hyg|serviette/.test(n)) return 'maison';
  if (c === 'boissons') return 'jus';
  if (c === 'alimentaire' || /\briz\b|\brice\b|huile|sucre|farine|pâtes|café|thé\b|conserve|haricot|lentil|céréale|chocolat/.test(n)) return 'epicerie';
  return 'autres';
}

/* Règles de péremption par catégorie (auto-remplissage frigo) */
const EXPIRATION_RULES: Record<string, { days: number; label: string }> = {
  'produits laitiers': { days: 7, label: 'Laitier = +7 jours' },
  viande: { days: 3, label: 'Viande = +3 jours' },
  'légumes': { days: 7, label: 'Fruits & légumes = +7 jours' },
  boulangerie: { days: 2, label: 'Boulangerie = +2 jours' },
  'surgelés': { days: 90, label: 'Congelé = +90 jours' },
  boissons: { days: 180, label: 'Conserve = +180 jours' },
  alimentaire: { days: 180, label: 'Conserve = +180 jours' },
  'hygiène': { days: 180, label: 'Non périssable = +180 jours' },
  entretien: { days: 365, label: 'Non périssable = +365 jours' },
  autre: { days: 7, label: 'Autre = +7 jours' },
};

const SCORE_LABELS: Record<string, string> = {
  a: 'Excellent', b: 'Bon', c: 'Moyen', d: 'Mauvais', e: 'Très mauvais',
};
const NUTRI_COLORS: Record<string, string> = {
  a: '#16A34A', b: '#84CC16', c: '#EAB308', d: '#F97316', e: '#DC2626',
};
const scoreWidth = (g: string): number => {
  const w: Record<string, number> = { a: 100, b: 80, c: 60, d: 40, e: 20 };
  return w[g.toLowerCase()] ?? 50;
};

const daysUntil = (iso: string | Date): number =>
  Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);

const fmt = (cents: number | null | undefined): string =>
  `${Math.round((cents ?? 0) / 100).toLocaleString('fr-FR')} F`;

const MUTED_STYLE = { color: 'var(--shop-muted)' } as const;

const fmtDate = (iso: string | Date | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '—';

const fmtDateTime = (iso: string | Date | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

/* Voix Amina locale (TTS navigateur) — alertes hausse de prix,
   annonces d'ajout produit, de clôture de caisse et de navigation (v37) */
function speakFr(text: string): void {
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    u.rate = 1;
    const v = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('fr'));
    if (v) u.voice = v;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* TTS indisponible */
  }
}

/* Libellés vocaux des écrans — annoncés à chaque navigation utilisateur */
const SCREEN_VOICE: Record<Screen, string> = {
  splash: '',
  home: 'Accueil',
  list: 'Liste de courses',
  scanner: 'Scanner',
  product: '',
  itinerary: 'Itinéraire',
  promos: 'Promotions',
  history: 'Historique',
  favorites: 'Favoris',
  frigo: 'Frigo',
  close: 'Clôture de la caisse',
};

/* ─────────────────────────────────────────────────────────
   TYPES + API
   ───────────────────────────────────────────────────────── */

interface ShopItem {
  id: string; listId: string; barcode: string | null; productName: string;
  brand: string | null; priceCents: number; quantity: number; unit: string;
  category: string | null; imageUrl: string | null; isChecked: boolean;
  checkedAt: string | null; checkedBy: string | null; aisle: string | null;
  sortOrder: number; suggestedBy: string;
}
interface ShopListT {
  id: string; name: string; budgetCents: number; spentCents: number;
  storeName: string | null; status: string; guidedMode: boolean;
  startedAt: string; completedAt: string | null; items: ShopItem[];
}
interface SessionItemT {
  barcode: string | null; name: string; brand: string | null; imageUrl: string | null;
  category: string | null; quantity: number; unit: string; unitPriceCents: number;
}
interface SessionT {
  id: string; status: string; currency: string; items: SessionItemT[];
  totalCents: number; storeName: string | null; openedAt: string; closedAt: string | null;
}
interface FridgeItemT {
  id: string; name: string; category: string; quantity: number; unit: string;
  expirationDate: string; barcode: string | null; location: string;
  addedBy: string | null; addedFrom: string; estimatedPriceCents: number | null;
}
interface FavoriteT { id: string; name: string; unit: string; category: string; sortOrder: number; }
interface PromoT {
  id: string; title: string; storeName: string; category: string;
  oldPriceCents: number; newPriceCents: number; imageUrl: string | null;
  note: string | null; active: boolean; startsAt: string | null;
  endsAt: string | null; createdByName: string;
}
/* Supermarché du foyer saisi par l'admin (lat/lng — v35) */
interface SupermarketT {
  id: string; name: string; lat: number; lng: number;
  address: string | null; isDefault: boolean;
}
interface StateData {
  lists: ShopListT[];
  sessions: SessionT[];
  completedLists: (ShopListT & { items: ShopItem[] })[];
  fridge: FridgeItemT[];
  fridgeStats: { total: number; expiringSoon: number; expired: number; consumedMonth: number; wastePreventedCents: number };
  favorites: FavoriteT[];
  promos: PromoT[];
  supermarkets: SupermarketT[];
  stats: { monthTotalCents: number; monthSessions: number; byCategory: Record<string, number>; avgSessionCents: number };
  me: string;
}
interface PricePoint { priceCents: number; recordedAt: string; storeName: string | null; }
interface ScanResult {
  found: boolean; barcode: string;
  product: {
    name: string; brand: string | null; imageUrl: string | null; category: string | null;
    nutriscore: string | null; ecoscore: string | null; ingredients: string | null;
    allergens: string | null; source: string;
  } | null;
  lastPriceCents: number | null;
  priceHistory: PricePoint[];
  changePercent: number | null;
  inList: boolean;
  isFavorite: boolean;
  alert: { oldPriceCents: number; newPriceCents: number; changePercent: number } | null;
}

type Screen = 'splash' | 'home' | 'list' | 'scanner' | 'product' | 'itinerary' | 'promos' | 'history' | 'favorites' | 'frigo' | 'close';

/* Écrans où la barre de navigation basse est affichée (hors flux
   plein écran scanner / fiche produit / clôture). Favoris reste
   accessible depuis la card Accueil — la barre reste visible. */
const NAV_SCREENS: Screen[] = ['home', 'list', 'promos', 'favorites', 'frigo', 'itinerary', 'history'];

/* Couleurs par bouton de la navigation basse (spec v34 — multicolore) */
const NAV_COLORS: Record<string, string> = {
  home: '#6B46C1',
  list: '#10B981',
  promos: '#F59E0B',
  frigo: '#3B82F6',
  favorites: '#EC4899',
};

/* Module scanner PRÉCHARGÉ — l'import (~300 Ko) se fait dès l'entrée
   dans l'app, pendant que l'utilisateur est sur l'accueil. Quand il
   tape « Scanner », la caméra démarre quasi instantanément (v34).
   v36 : si l'import échoue UNE fois (chunk perdu après une mise à
   jour, réseau instable), la promesse en cache est réinitialisée —
   sinon le scanner restait mort pour toute la session. */
let scannerModulePromise: Promise<typeof import('html5-qrcode')> | null = null;
function loadScannerModule(): Promise<typeof import('html5-qrcode')> {
  if (!scannerModulePromise) scannerModulePromise = import('html5-qrcode');
  return scannerModulePromise.catch((e: unknown) => {
    scannerModulePromise = null; /* autorise un nouvel essai */
    throw e;
  });
}

/* ─────────────────────────────────────────────────────────
   THÈME LIGHT / DARK (spec v33) — bascule header, sauvegarde
   localStorage, transitions 0.4 s cubic-bezier. Les couleurs des
   composants Tailwind du fichier (bg-white, teintes pastel, bordures)
   sont réinterprétées en CSS quand [data-theme=dark] est actif.
   ───────────────────────────────────────────────────────── */

const THEME_STORAGE_KEY = 'smartshop-theme';

const SHOP_THEME_CSS = `
[data-theme] { transition: background-color .4s cubic-bezier(.4,0,.2,1), color .4s cubic-bezier(.4,0,.2,1); }
[data-theme] .bg-white,
[data-theme] .bg-white\\/95 { transition: background-color .4s cubic-bezier(.4,0,.2,1); }
[data-theme='dark'] .bg-white { background-color: #1a1a24 !important; }
[data-theme='dark'] .bg-white\\/95 { background-color: rgba(26,26,36,.96) !important; }
[data-theme='dark'] .bg-\\[\\#F9FAFB\\] { background-color: #22222e !important; }
[data-theme='dark'] .bg-\\[\\#F3F4F6\\] { background-color: #22222e !important; }
[data-theme='dark'] .bg-\\[\\#F3F0FF\\] { background-color: rgba(139,92,246,.14) !important; }
[data-theme='dark'] .bg-\\[\\#FFF3EF\\] { background-color: rgba(255,122,89,.14) !important; }
[data-theme='dark'] .bg-\\[\\#E6FAF6\\] { background-color: rgba(34,227,192,.12) !important; }
[data-theme='dark'] .bg-\\[\\#D9FBEF\\] { background-color: rgba(16,185,129,.16) !important; }
[data-theme='dark'] .bg-\\[\\#FEF2F2\\] { background-color: rgba(239,68,68,.16) !important; }
[data-theme='dark'] .bg-\\[\\#F5F5F0\\] { background-color: #0a0a0f !important; }
[data-theme='dark'] .bg-\\[\\#F5F5F0\\]\\/95 { background-color: rgba(10,10,15,.94) !important; }
[data-theme='dark'] .bg-black\\/5 { background-color: rgba(255,255,255,.08) !important; }
[data-theme='dark'] .bg-black\\/10 { background-color: rgba(255,255,255,.12) !important; }
[data-theme='dark'] .border-black\\/5 { border-color: rgba(255,255,255,.08) !important; }
[data-theme='dark'] .border-black\\/10 { border-color: rgba(255,255,255,.12) !important; }
[data-theme='dark'] .text-\\[\\#9CA3AF\\] { color: #6B7280 !important; }
[data-theme='dark'] .text-\\[\\#6B7280\\] { color: #9CA3AF !important; }
[data-theme='dark'] .text-\\[\\#1F2937\\] { color: #F3F4F6 !important; }
[data-theme='dark'] .placeholder\\:text-white\\/35::placeholder { color: rgba(255,255,255,.35); }

/* Animations v35 — mise en évidence */
@keyframes shopPulse {
  0%, 100% { opacity: 1; box-shadow: inset 0 0 0 3px rgba(255,122,89,.85); }
  50% { opacity: .55; box-shadow: inset 0 0 0 6px rgba(255,122,89,.45); }
}
@keyframes shopRing {
  0% { transform: scale(.72); opacity: .9; }
  70% { transform: scale(1.45); opacity: 0; }
  100% { transform: scale(1.45); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .shop-anim-pulse, .shop-anim-ring { animation: none !important; }
}
`;

/* Scanner html5-qrcode — interface minimale typée.
   ⚠ html5-qrcode n'accepte que facingMode STRING ou { exact } —
   l'objet { ideal } (v34) était REJETÉ avec « 'facingMode' should be
   string or object with exact as key » → scanner mort (bug v36). */
interface ScannerLike {
  start(
    camera: string | { facingMode: string | { exact: string } },
    config: { fps: number; qrbox: { width: number; height: number } },
    onSuccess: (text: string) => void,
    onError: (err: string) => void,
  ): Promise<void>;
  stop(): Promise<void>;
  clear(): void;
  applyVideoConstraints(constraints: MediaTrackConstraints): Promise<void>;
  scanFile(file: File, showImage?: boolean): Promise<string>;
}

/* ── Itinéraire : supermarchés OSM + carte Leaflet (interfaces minimales) ── */
interface PlaceT {
  id: string; name: string; lat: number; lng: number;
  distM: number; kind: string; address: string;
}
interface MapLike {
  remove(): void;
  setView(center: [number, number], zoom?: number): MapLike;
  invalidateSize(): MapLike;
}
interface LeafletMarkerLike {
  addTo(map: MapLike): LeafletMarkerLike;
  bindPopup(content: string): LeafletMarkerLike;
}
interface LeafletStatic {
  map(el: HTMLElement, opts?: Record<string, unknown>): MapLike;
  tileLayer(url: string, opts?: Record<string, unknown>): { addTo(map: MapLike): unknown };
  marker(latlng: [number, number], opts?: Record<string, unknown>): LeafletMarkerLike;
  divIcon(opts: Record<string, unknown>): unknown;
}

/* Distance haversine (mêmes maths que le serveur /api/shop/places) */
function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

/* Token QR Personnel : quand la PWA est ouverte depuis le portail
   /m/<token> via /shop?token=…, le token du membre EST
   l'autorisation (même modèle que /api/smart-shop/portal) —
   aucun compte dashboard requis pour un membre de la famille. */
let MEMBER_TOKEN: string | null = null;

function setMemberToken(token: string | null | undefined) {
  MEMBER_TOKEN = typeof token === 'string' && token.trim() ? token.trim() : null;
}

async function shopApi<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch('/api/smart-shop/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({
      action,
      ...payload,
      ...(MEMBER_TOKEN ? { memberToken: MEMBER_TOKEN } : {}),
    }),
  });
  if (res.status === 401) {
    window.location.href = '/connexion?next=' + encodeURIComponent('/shop');
    throw new Error('Connexion requise');
  }
  const data = (await res.json().catch(() => null)) as (T & { success?: boolean; error?: string }) | null;
  if (!res.ok || !data?.success) throw new Error(data?.error ?? 'Erreur réseau');
  return data;
}

/* ─────────────────────────────────────────────────────────
   PETITS COMPOSANTS
   ───────────────────────────────────────────────────────── */

function Sparkline({ points, accent = PURPLE }: { points: PricePoint[]; accent?: string }) {
  if (points.length < 2) {
    return (
      <p className="text-xs text-[#9CA3AF] py-4 text-center">
        Historique insuffisant — le graphique apparaît dès le 2ᵉ passage en caisse.
      </p>
    );
  }
  const asc = [...points].reverse();
  const values = asc.map((p) => p.priceCents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const W = 280;
  const H = 72;
  const coords = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (W - 8) + 4;
    const y = H - 8 - ((v - min) / span) * (H - 16);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Historique des prix">
        <polyline
          points={coords.join(' ')}
          fill="none"
          stroke={accent}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {coords.map((c, i) => {
          const [x, y] = c.split(',');
          return <circle key={i} cx={x} cy={y} r={i === coords.length - 1 ? 4 : 2.5} fill={i === coords.length - 1 ? TEAL : accent} />;
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-[#9CA3AF] mt-1">
        <span>{fmtDate(asc[0]?.recordedAt)}</span>
        <span className="tabular-nums">
          min {fmt(min)} · max {fmt(max)}
        </span>
        <span>{fmtDate(asc[asc.length - 1]?.recordedAt)}</span>
      </div>
    </div>
  );
}

function NutriChip({ grade }: { grade: string }) {
  const g = grade.toLowerCase();
  return (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-md text-white text-xs font-extrabold"
      style={{ background: NUTRI_COLORS[g] ?? '#9CA3AF' }}
      aria-label={`Score ${g.toUpperCase()}`}
    >
      {g.toUpperCase()}
    </span>
  );
}

function ExpBadge({ date }: { date: string }) {
  const d = new Date(date);
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
  const label = days < 0 ? 'Périmé' : days === 0 ? "Aujourd'hui" : `J-${days}`;
  const color = days < 0 ? '#DC2626' : days <= 3 ? CORAL : days <= 7 ? '#F59E0B' : '#10B981';
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white" style={{ background: color }}>
      {label}
    </span>
  );
}

function CategoryChip({ cat }: { cat: string | null }) {
  if (!cat) return null;
  const c = CAT_COLORS[cat] ?? '#6B7280';
  return (
    <span
      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
      style={{ background: `${c}1A`, color: c }}
    >
      {cat}
    </span>
  );
}

/* ─────────────────────────────────────────────────────────
   COMPOSANT PRINCIPAL
   ───────────────────────────────────────────────────────── */

export function MobileShopV2({
  initialEan,
  initialToken = null,
}: {
  initialEan: string | null;
  initialToken?: string | null;
}) {
  /* Token membre du QR Personnel — installé avant tout effet pour
     que le 1er get-state parte déjà autorisé par ?token=… */
  setMemberToken(initialToken);
  /* État global */
  const [screen, setScreen] = useState<Screen>('splash');
  /* Miroir de `screen` — permet à go() d'annoncer la voix sans closure périmée */
  const screenRef = useRef<Screen>('splash');
  screenRef.current = screen;
  const [data, setData] = useState<StateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [product, setProduct] = useState<ScanResult | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);

  /* Formulaire ajout manuel */
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addQty, setAddQty] = useState(1);
  const [addUnit, setAddUnit] = useState('pièce');
  const [addCat, setAddCat] = useState('alimentaire');
  const [addPrice, setAddPrice] = useState('');

  /* Création produit inconnu */
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCat, setNewCat] = useState('alimentaire');
  const [newPrice, setNewPrice] = useState('');
  const [newQty, setNewQty] = useState(1);
  const [newSaving, setNewSaving] = useState(false);

  /* Fiche produit : quantité + saisie prix caisse */
  const [pQty, setPQty] = useState(1);
  const [pUnit, setPUnit] = useState('pièce');
  const [pPrice, setPPrice] = useState('');
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [priceModalValue, setPriceModalValue] = useState('');
  const [addingProduct, setAddingProduct] = useState(false);
  const alertSpokenRef = useRef<string | null>(null);
  /* Compteur de frames décodées (diagnostic scanner, dev seulement) */
  const scanDbgRef = useRef(0);
  /* Flux caméra natif du scanner (torche + libération des pistes) */
  const streamRef = useRef<MediaStream | null>(null);

  /* Clôture */
  const [storeName, setStoreName] = useState('');
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const [closeResult, setCloseResult] = useState<{
    receipt: TicketData & { sessionId: string };
    fridgeItems: FridgeItemT[];
  } | null>(null);

  /* Favoris */
  const [favName, setFavName] = useState('');
  const [favCat, setFavCat] = useState('alimentaire');
  const [favUnit, setFavUnit] = useState('pièce');

  /* Création liste */
  const [listModalOpen, setListModalOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  /* Frigo — filtre emplacement de l'onglet Frigo (v34) */
  const [frigoLoc, setFrigoLoc] = useState<'tous' | 'frigo' | 'placard' | 'congelateur'>('tous');

  /* Supermarché proche — géolocalisation réelle + OSM (v34) */
  const [nearest, setNearest] = useState<PlaceT | null>(null);
  const [nearestStatus, setNearestStatus] = useState<'idle' | 'locating' | 'denied' | 'ready'>('idle');
  const nearestSpokenRef = useRef(false);

  /* Panneau d'alertes (cloche) + menu liste (⋮) */
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [listMenuOpen, setListMenuOpen] = useState(false);

  /* Scanner : mode vidéo ou photo (galerie) */
  const [scanMode, setScanMode] = useState<'scan' | 'photo'>('scan');

  /* Ticket */
  const [receiptModal, setReceiptModal] = useState<TicketData | null>(null);

  /* Scanner */
  const [camStatus, setCamStatus] = useState<'starting' | 'running' | 'denied'>('starting');
  /* v36 — message d'erreur caméra explicite + clé de relance (bouton
     « Réessayer ») + génération anti-scan fantôme */
  const [camError, setCamError] = useState<string>('');
  const [scanRetryKey, setScanRetryKey] = useState(0);
  const camGenRef = useRef(0);
  const [manualCode, setManualCode] = useState('');
  const [flash, setFlash] = useState<'ok' | 'err' | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const scannerRef = useRef<ScannerLike | null>(null);
  const handleCodeRef = useRef<(code: string) => void>(() => {});
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const busyRef = useRef(false);

  /* Thème light/dark (spec v33) — bascule header, sauvegarde localStorage */
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const toggleTheme = useCallback(() => {
    setDark((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
      } catch {
        /* navigation privée — le thème reste pour la session */
      }
      return next;
    });
  }, []);

  /* ── ITINÉRAIRE : géolocalisation, magasins OSM, carte Leaflet, géofencing ── */
  const [geoStatus, setGeoStatus] = useState<'idle' | 'locating' | 'denied' | 'ready'>('idle');
  const [userPos, setUserPos] = useState<{ lat: number; lng: number } | null>(null);
  const [places, setPlaces] = useState<PlaceT[] | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLike | null>(null);
  const geofenceFiredRef = useRef<Set<string>>(new Set());
  const watchIdRef = useRef<number | null>(null);

  /* ── Chargement + SSE ── */
  const refresh = useCallback(async () => {
    try {
      const d = await shopApi<StateData>('get-state');
      setData(d);
      setAuthError(false);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Connexion requise')) {
        console.error('[SmartShopV2] refresh:', e);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 25_000);
    return () => clearInterval(t);
  }, [refresh]);

  const { status: rtStatus } = useShopRealtime({
    onEvent: () => void refresh(),
    onReconnect: () => void refresh(),
    enabled: !authError,
    scope: MEMBER_TOKEN ? { memberToken: MEMBER_TOKEN } : undefined,
  });

  /* Splash : reste affiché jusqu'à ce que l'utilisateur appuie pour
     entrer (v34) + unlock audio au 1er geste */
  useEffect(() => {
    const unlock = () => unlockDingDong();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  /* Entrée dans l'app après le tap du splash — précharge le module
     scanner pendant la navigation (v34) */
  const enterShop = useCallback(() => {
    setScreen((s) => (s === 'splash' ? 'home' : s));
    void loadScannerModule();
  }, []);

  /* ── VOIX AMINA SUR LA NAVIGATION (v37) ──
     Chaque changement d'onglet déclenché par l'utilisateur est annoncé
     (« Liste de courses », « Scanner », « Frigo »…). Les transitions
     techniques (retour automatique après un ajout, gardes d'écran)
     restent muettes pour ne pas parler inutilement. */
  const go = useCallback((s: Screen) => {
    if (screenRef.current !== s) {
      const phrase = SCREEN_VOICE[s];
      if (phrase) speakFr(phrase);
    }
    setScreen(s);
  }, []);

  /* Précharge le module scanner en arrière-plan dès l'entrée dans l'app
     (~300 Ko pendant que l'utilisateur regarde l'accueil) — quand il
     tape « Scanner », la caméra démarre quasi instantanément (v34) */
  const scannerPrefetchedRef = useRef(false);
  useEffect(() => {
    if (screen === 'splash' || scannerPrefetchedRef.current) return;
    scannerPrefetchedRef.current = true;
    const t = setTimeout(() => void loadScannerModule(), 500);
    return () => clearTimeout(t);
  }, [screen]);

  const activeList = useMemo(
    () => data?.lists.find((l) => l.id === activeListId) ?? data?.lists[0] ?? null,
    [data, activeListId],
  );

  /* Article « Prochain » en mode guidé : premier non coché */
  const nextItem = useMemo(() => {
    if (!activeList || !activeList.guidedMode) return null;
    return activeList.items.filter((i) => !i.isChecked).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
  }, [activeList]);

  const uncheckedCount = activeList ? activeList.items.filter((i) => !i.isChecked).length : 0;
  const allDone = activeList ? activeList.items.length > 0 && uncheckedCount === 0 : false;
  const estimatedTotal = activeList
    ? activeList.items.reduce((s, i) => s + i.priceCents * i.quantity, 0)
    : 0;

  /* Alertes réelles pour la cloche : frigo proche expiration + articles restants */
  const alertCount =
    (data?.fridge.filter((f) => daysUntil(f.expirationDate) <= 3).length ?? 0) + uncheckedCount;

  /* Suggestion de péremption pour la fiche produit (règle par catégorie) */
  const expRule = EXPIRATION_RULES[product?.product?.category ?? 'autre'] ?? EXPIRATION_RULES.autre;
  const suggestedExpDate = new Date(Date.now() + expRule.days * 86400000)
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  /* ?ean= pré-scanné (appareil photo natif) → ouvre directement la fiche */
  useEffect(() => {
    if (!initialEan || loading) return;
    void handleCode(initialEan);
  }, [initialEan, loading]);

  /* ── AMINA — événements vocaux sur données réelles ── */
  /* frigo_expiring : produits du foyer proches de la péremption */
  const fridgeAlertSpokenRef = useRef(false);
  useEffect(() => {
    if (screen !== 'home' || fridgeAlertSpokenRef.current) return;
    const soon = data?.fridgeStats.expiringSoon ?? 0;
    if (soon <= 0) return;
    fridgeAlertSpokenRef.current = true;
    speakFr(
      `Attention : ${soon} produit${soon > 1 ? 's' : ''} de votre frigo expire${soon > 1 ? 'nt' : ''} bientôt. Pensez à les consommer.`,
    );
  }, [screen, data]);

  /* shopping_suggestion : bonnes affaires réelles de l'onglet Promos */
  const promoSuggestionSpokenRef = useRef(false);
  useEffect(() => {
    if (screen !== 'promos' || promoSuggestionSpokenRef.current) return;
    const promos = data?.promos ?? [];
    if (promos.length === 0) return;
    promoSuggestionSpokenRef.current = true;
    const bestPct = promos.reduce((max, p) => {
      const pct = p.oldPriceCents > 0 ? Math.round(((p.oldPriceCents - p.newPriceCents) / p.oldPriceCents) * 100) : 0;
      return Math.max(max, pct);
    }, 0);
    speakFr(
      bestPct >= 25
        ? `Bonne affaire : ${promos.length} promotions en cours, dont une réduction de ${bestPct} pour cent.`
        : `${promos.length} promotion${promos.length > 1 ? 's' : ''} en cours dans vos magasins.`,
    );
  }, [screen, data]);

  /* ── SUPERMARCHÉ PROCHE (v34) — géolocalisation réelle + supermarchés
     OpenStreetMap autour de l'utilisateur, annonce Amina 1 fois/session.
     v35 : les supermarchés saisis par l'admin (lat/lng) sont PRIORITAIRES —
     ils s'affichent immédiatement, sans demander la géolocalisation. ── */
  const findNearestStore = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setNearestStatus('denied');
      return;
    }
    setNearestStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        fetch(`/api/shop/places?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}&radius=3000`)
          .then(async (r) => (await r.json().catch(() => null)) as { success?: boolean; places?: PlaceT[] } | null)
          .then((j) => {
            if (j?.success && Array.isArray(j.places) && j.places.length > 0) {
              setNearest(j.places[0]);
              setNearestStatus('ready');
            } else {
              setNearestStatus('denied');
            }
          })
          .catch(() => setNearestStatus('denied'));
      },
      () => setNearestStatus('denied'),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 120_000 },
    );
  }, []);

  /* Supermarché configuré par l'admin à afficher sur l'accueil :
     le plus proche si la position est connue (distance haversine),
     sinon le magasin mis en avant (isDefault) — zéro prompt GPS. */
  const supermarkets = data?.supermarkets ?? [];
  const configuredStore = useMemo(() => {
    if (!supermarkets.length) return null;
    if (userPos) {
      let best = supermarkets[0];
      let bestD = haversineM(userPos.lat, userPos.lng, best.lat, best.lng);
      for (const s of supermarkets) {
        const d = haversineM(userPos.lat, userPos.lng, s.lat, s.lng);
        if (d < bestD) { bestD = d; best = s; }
      }
      return { store: best, distM: bestD as number | null };
    }
    return { store: supermarkets[0], distM: null as number | null };
  }, [supermarkets, userPos]);

  /* 1er affichage de l'accueil → localisation automatique UNIQUEMENT si
     aucun supermarché n'a été configuré par l'admin (sinon l'accueil
     affiche déjà « supermarché Auchan · itinéraire » sans prompt GPS) */
  useEffect(() => {
    if (screen !== 'home' || nearestStatus !== 'idle') return;
    if (supermarkets.length > 0) return;
    findNearestStore();
  }, [screen, nearestStatus, findNearestStore, supermarkets.length]);

  /* Amina : « Votre supermarché le plus proche est Auchan, à 1,2 km » */
  useEffect(() => {
    if (screen !== 'home' || nearestStatus !== 'ready' || !nearest || nearestSpokenRef.current) return;
    nearestSpokenRef.current = true;
    const distTxt = nearest.distM < 1000
      ? `${nearest.distM} mètres`
      : `${(nearest.distM / 1000).toFixed(1).replace('.', ',')} kilomètres`;
    speakFr(`Votre supermarché le plus proche est ${nearest.name}, à ${distTxt}.`);
  }, [screen, nearestStatus, nearest]);

  /* Amina (v35) : magasin configuré par l'admin — « Votre supermarché
     est Auchan Liberté 6 » + distance réelle si la position est connue. */
  useEffect(() => {
    if (screen !== 'home' || !configuredStore || nearestSpokenRef.current) return;
    nearestSpokenRef.current = true;
    const distTxt = configuredStore.distM !== null
      ? configuredStore.distM < 1000
        ? `, à ${configuredStore.distM} mètres`
        : `, à ${(configuredStore.distM / 1000).toFixed(1).replace('.', ',')} kilomètres`
      : '';
    speakFr(`Votre supermarché est ${configuredStore.store.name}${distTxt}.`);
  }, [screen, configuredStore]);

  /* ── ITINÉRAIRE — géolocalisation ── */
  const locateMe = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('denied');
      setPlacesError('Géolocalisation indisponible sur cet appareil — recherchez votre magasin manuellement dans Google Maps');
      return;
    }
    setGeoStatus('locating');
    setPlacesError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoStatus('ready');
      },
      () => {
        setGeoStatus('denied');
        setPlacesError('Position refusée — autorisez la géolocalisation pour voir les magasins proches');
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }, []);

  /* 1re ouverture de l'onglet → position immédiatement */
  useEffect(() => {
    if (screen !== 'itinerary') return;
    if (userPos || geoStatus === 'locating') return;
    locateMe();
  }, [screen, userPos, geoStatus, locateMe]);

  /* Magasins réels autour de la position (OpenStreetMap via le serveur) */
  useEffect(() => {
    if (screen !== 'itinerary' || !userPos) return;
    let cancelled = false;
    setPlacesLoading(true);
    setPlacesError(null);
    fetch(`/api/shop/places?lat=${userPos.lat}&lng=${userPos.lng}&radius=2500`)
      .then(async (r) => ({ ok: r.ok, j: (await r.json().catch(() => null)) as { success?: boolean; places?: PlaceT[]; error?: string } | null }))
      .then(({ ok, j }) => {
        if (cancelled) return;
        if (ok && j?.success && Array.isArray(j.places)) setPlaces(j.places);
        else setPlacesError(j?.error ?? 'Recherche des magasins impossible');
      })
      .catch(() => {
        if (!cancelled) setPlacesError('Recherche des magasins impossible — vérifiez votre connexion');
      })
      .finally(() => {
        if (!cancelled) setPlacesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [screen, userPos]);

  /* Carte Leaflet (import dynamique — client uniquement) */
  useEffect(() => {
    if (screen !== 'itinerary' || !userPos) return;
    let disposed = false;
    (async () => {
      try {
        const L = (await import('leaflet')) as unknown as LeafletStatic;
        if (disposed || !mapDivRef.current) return;
        const map = L.map(mapDivRef.current, { zoomControl: false, attributionControl: true }).setView([userPos.lat, userPos.lng], 14);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap',
          maxZoom: 19,
        }).addTo(map);
        /* Position utilisateur — point teal pulsant */
        L.marker([userPos.lat, userPos.lng], {
          icon: L.divIcon({
            className: '',
            html: '<span style="display:block;width:18px;height:18px;border-radius:50%;background:#22E3C0;border:3px solid #fff;box-shadow:0 0 0 6px rgba(34,227,192,.28)"></span>',
            iconSize: [18, 18],
            iconAnchor: [9, 9],
          }),
        }).addTo(map).bindPopup('Vous êtes ici');
        /* Magasins — pin violet */
        for (const p of places ?? []) {
          L.marker([p.lat, p.lng], {
            icon: L.divIcon({
              className: '',
              html: '<span style="display:flex;width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#6B46C1;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);align-items:center;justify-content:center"><b style="transform:rotate(45deg);color:#fff;font-size:12px">•</b></span>',
              iconSize: [26, 26],
              iconAnchor: [13, 26],
            }),
          }).addTo(map).bindPopup(`<b>${p.name.replace(/</g, '&lt;')}</b><br>${p.kind} · ${p.distM} m`);
        }
        mapRef.current = map;
        setTimeout(() => {
          if (!disposed) map.invalidateSize();
        }, 200);
      } catch {
        /* Carte indisponible (réseau tuiles) — la liste des magasins reste utilisable */
      }
    })();
    return () => {
      disposed = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [screen, userPos, places]);

  /* Restaure les géofencings déjà déclenchés (1 fois par magasin/session) */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('shop-geofence-fired');
      if (raw) geofenceFiredRef.current = new Set(JSON.parse(raw) as string[]);
    } catch {
      /* pas de session storage — on repart à zéro */
    }
  }, []);

  /* Géofencing : à ~5 min du magasin (≈400 m à pied) → notification
     système + annonce Amina, une seule fois par magasin et par session. */
  useEffect(() => {
    if (screen !== 'itinerary') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    const WALK_5MIN_M = 400;
    const fire = (p: PlaceT) => {
      if (geofenceFiredRef.current.has(p.id)) return;
      geofenceFiredRef.current.add(p.id);
      try {
        sessionStorage.setItem('shop-geofence-fired', JSON.stringify([...geofenceFiredRef.current]));
      } catch {
        /* session storage indisponible */
      }
      const msg = `Vous êtes à environ 5 minutes de ${p.name}`;
      speakFr(msg);
      toast.success(`📍 ${msg}`, { duration: 6000 });
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('SmartShop — Maellis', { body: msg });
        } catch {
          /* notification refusée par l'OS */
        }
      }
    };
    const check = (lat: number, lng: number) => {
      for (const p of places ?? []) {
        const d = haversineM(lat, lng, p.lat, p.lng);
        if (d <= WALK_5MIN_M) fire(p);
      }
    };
    if (userPos) check(userPos.lat, userPos.lng);
    const id = navigator.geolocation.watchPosition(
      (pos) => check(pos.coords.latitude, pos.coords.longitude),
      () => {
        /* surveillance silencieuse — les erreurs ponctuelles n'interrompent pas le suivi */
      },
      { enableHighAccuracy: false, maximumAge: 15_000 },
    );
    watchIdRef.current = id;
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [screen, userPos, places]);

  /* Permission Notification demandée à la 1re ouverture de l'itinéraire (géofencing) */
  useEffect(() => {
    if (screen !== 'itinerary') return;
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => undefined);
    }
  }, [screen]);

  /* Ajout d'une promo à la liste (crée « Mes courses » si aucune liste) */
  const addPromoToList = async (promo: PromoT) => {
    let list: ShopListT | null = activeList;
    if (!list) {
      list = (await createList('Mes courses')) ?? null;
    }
    if (!list) return;
    try {
      await shopApi('add-item', {
        listId: list.id,
        name: promo.title,
        category: promo.category,
        quantity: 1,
        unit: 'pièce',
        priceCents: promo.newPriceCents,
      });
      playLoudPop();
      toast.success(`« ${promo.title} » ajouté à la liste à ${fmt(promo.newPriceCents)}`);
      speakFr(`${promo.title} ajouté à votre liste. Prix : ${fmt(promo.newPriceCents)}.`);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  /* Fiche produit vide (retour arrière) → reprendre le scanner.
     Écran clôture sans liste active → accueil, SAUF pendant une
     clôture en cours (le SSE peut arriver avant la réponse HTTP et
     vider activeList — closingRef protège l'écran étape frigo+ticket). */
  useEffect(() => {
    if (screen === 'product' && !product) setScreen('scanner');
    if (screen === 'close' && !activeList && !closeResult && !closingRef.current) {
      setScreen('home');
    }
  }, [screen, product, activeList, closeResult]);

  /* ── Scan : code-barres → API → fiche produit ou création ── */
  const handleCode = useCallback(
    async (raw: string) => {
      const ean = raw.replace(/\s+/g, '');
      const now = Date.now();
      if (lastScanRef.current.code === ean && now - lastScanRef.current.at < 2500) return;
      if (!/^[0-9]{6,14}$/.test(ean)) {
        playLoudError();
        setFlash('err');
        setTimeout(() => setFlash(null), 450);
        toast.error('Code-barres invalide');
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;
      lastScanRef.current = { code: ean, at: now };

      /* DING-DONG FORT + flash teal + vibration */
      playLoudDingDong();
      setFlash('ok');
      setTimeout(() => setFlash(null), 260);

      try {
        const res = await shopApi<ScanResult>('scan', {
          barcode: ean,
          listId: activeList?.id ?? null,
        });
        if (res.found && res.product) {
          setProduct(res);
          setPQty(1);
          setPUnit('pièce');
          setPPrice('');
          setScreen('product');
        } else {
          setUnknownBarcode(ean);
          setNewName('');
          setNewBrand('');
          setNewCat('alimentaire');
          setNewPrice('');
          setNewQty(1);
        }
      } catch (e) {
        playLoudError();
        setFlash('err');
        setTimeout(() => setFlash(null), 450);
        toast.error(e instanceof Error ? e.message : 'Scan impossible');
      } finally {
        busyRef.current = false;
      }
    },
    [activeList?.id],
  );

  handleCodeRef.current = (code: string) => void handleCode(code);

  /* ══ CAMÉRA + SCANNER v37 — DÉCODAGE À LA RÉSOLUTION NATIVE ══
     HISTORIQUE DU BUG « OUVERTURE DE LA CAMÉRA » (v36, corrigé) :
     instanciation avant montage DOM, promesses sans plafond, retours
     silencieux → watchdogs complets (waitForRegion, plafonds 12/8/6 s,
     2 essais, libération forcée des pistes).
     CAUSE RACINE v37 « le scanner ne fonctionne plus » (décodage qui
     ne se produit JAMAIS alors que la caméra s'ouvre) : html5-qrcode
     plafonne son canvas de décodage à la taille CSS de l'élément
     ([&_video]:!w-full ≈ 350 px). Un code-barres EAN-13 tenu à distance
     normale (35-60 % de la frame) n'a plus que ≈1 px par module dans ce
     canvas → ZXing renvoie NotFoundException en boucle, sans jamais
     décoder. PREUVE Playwright : la MÊME frame vidéo décodée via
     scanFile (1:1) est reconnue instantanément, mais jamais via la
     boucle interne de html5-qrcode (canvas réduit).
     CORRECTION : caméra ouverte en NATIF (getUserMedia, mêmes watchdogs)
     et décodage 1:1 à la résolution VIDÉO native (640-1280 px) :
     1. BarcodeDetector (API native Chrome/Android, quasi instantané) ;
     2. repli ZXing via scanFileV2 sur une instance cachée (Safari/iOS,
        sans BarcodeDetector) — throttlé ~3 fps, canvas toBlob PNG.
     Toute la frame est scannée (le cadre visuel reste indicatif). ── */
  useEffect(() => {
    if (screen !== 'scanner' || scanMode !== 'scan') return;
    let disposed = false;
    let intervalId: number | null = null;
    let detector: { detect: (src: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>> } | null = null;
    let zxing: { scanFileV2: (f: File, b: boolean) => Promise<{ decodedText: string }> } | null = null;
    let zxingBroken = false;
    let zxingBusy = false;
    let lastZxingAt = 0;
    let decodeCount = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const myGen = ++camGenRef.current;
    setCamStatus('starting');
    setCamError('');
    setTorchOn(false);

    /* Plafonne une promesse — sans cela, getUserMedia/play peuvent
       rester suspendus indéfiniment (permission en attente…) */
    const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('CAM_TIMEOUT')), ms);
        p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
      });

    /* Attend que l'écran scanner soit monté dans le DOM — AnimatePresence
       mode="wait" retarde le montage (~0,28 s d'animation de sortie). */
    const waitForRegion = async (): Promise<HTMLElement> => {
      const deadline = Date.now() + 5000;
      while (!disposed) {
        const el = document.getElementById('shop-scan-region');
        if (el) return el;
        if (Date.now() > deadline) throw new Error('SCAN_REGION_TIMEOUT');
        await new Promise((r) => setTimeout(r, 120));
      }
      throw new Error('disposed');
    };

    /* Libération FORCÉE : pistes MediaStream arrêtées directement + DOM
       purgé — plus de caméra verrouillée par une instance zombie. */
    const cleanupCamera = (): void => {
      if (intervalId !== null) { clearInterval(intervalId); intervalId = null; }
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } catch { /* pas de flux */ }
      streamRef.current = null;
      const region = document.getElementById('shop-scan-region');
      if (region) region.innerHTML = '';
    };

    /* Messages d'erreur compréhensibles selon la vraie cause */
    const labelFor = (e: unknown): string => {
      const msg = e instanceof Error ? `${e.name ?? ''} ${e.message}` : String(e ?? '');
      if (/CAM_TIMEOUT/.test(msg)) return "La caméra met trop de temps à s'ouvrir — fermez les autres applications et réessayez";
      if (/SCAN_REGION_TIMEOUT/.test(msg)) return "Le scanner n'a pas pu s'initialiser sur cet écran — réessayez";
      if (/NotAllowedError|Permission/i.test(msg)) return 'Autorisation caméra refusée — autorisez la caméra pour ce site puis réessayez';
      if (/NotFoundError|DevicesNotFound|no camera|OverconstrainedError/i.test(msg)) return 'Aucune caméra détectée sur cet appareil';
      if (/NotReadableError|TrackStart|InUse|busy|CouldNotStartVideo/i.test(msg)) return 'Caméra utilisée par une autre application — fermez-la puis réessayez';
      if (/SecurityError|insecure|HTTPS|mediaDevices/i.test(msg)) return 'La caméra nécessite une connexion sécurisée (HTTPS)';
      return 'Caméra indisponible — utilisez la saisie manuelle ou une photo';
    };

    /* Ouvre la caméra en natif et affiche le flux dans #shop-scan-region */
    const openCamera = async (constraints: MediaTrackConstraints): Promise<void> => {
      const region = await waitForRegion();
      cleanupCamera();
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('SecurityError: mediaDevices indisponible (HTTPS requis)');
      }
      const stream = await withTimeout(
        navigator.mediaDevices.getUserMedia({ video: constraints, audio: false }),
        8000,
      );
      if (disposed) { stream.getTracks().forEach((t) => t.stop()); throw new Error('disposed'); }
      streamRef.current = stream;
      const video = document.createElement('video');
      video.id = 'shop-scan-video';
      video.setAttribute('playsinline', 'true');
      video.muted = true;
      video.autoplay = true;
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      region.appendChild(video);
      video.srcObject = stream;
      /* la vidéo doit JOUER réellement (garde anti « cadre noir ») */
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          if (!video.paused && video.readyState >= 2) return resolve();
          const onPlaying = () => { video.removeEventListener('playing', onPlaying); resolve(); };
          video.addEventListener('playing', onPlaying);
          void video.play().catch((e) => { video.removeEventListener('playing', onPlaying); reject(e); });
        }),
        8000,
      );
      if (video.readyState < 2 || video.paused) {
        await video.play().catch(() => { /* certains navigateurs jouent tard */ });
      }
    };

    /* BarcodeDetector natif si disponible (Chrome/Android) */
    const initDetector = async (): Promise<void> => {
      try {
        const w = window as unknown as {
          BarcodeDetector?: { getSupportedFormats: () => Promise<string[]> } & (new (o: { formats: string[] }) => { detect: (s: HTMLCanvasElement) => Promise<Array<{ rawValue: string }>> });
        };
        if (!w.BarcodeDetector) return;
        const supported = await w.BarcodeDetector.getSupportedFormats();
        const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code', 'data_matrix']
          .filter((f) => supported.includes(f));
        if (want.length === 0) return;
        detector = new w.BarcodeDetector({ formats: want });
      } catch { /* BarcodeDetector indisponible → repli ZXing */ }
    };

    /* Repli ZXing (Safari/iOS) : instance html5-qrcode cachée, jamais
       démarrée — scanFileV2 décode l'image PNG native 1:1. */
    const ensureZxing = async (): Promise<void> => {
      if (zxing || zxingBroken) return;
      try {
        const mod = await loadScannerModule();
        const hidden = document.createElement('div');
        hidden.id = 'shop-scan-zxing-hidden';
        hidden.style.display = 'none';
        document.body.appendChild(hidden);
        zxing = new mod.Html5Qrcode(hidden.id, { verbose: false }) as unknown as { scanFileV2: (f: File, b: boolean) => Promise<{ decodedText: string }> };
      } catch { zxingBroken = true; }
    };

    /* Boucle de décodage 1:1 — la frame VIDÉO entière à sa résolution
       native, jamais réduite à la taille CSS de l'écran. */
    const startDecodeLoop = (): void => {
      const video = document.getElementById('shop-scan-video') as HTMLVideoElement | null;
      if (!video) return;
      const emit = (text: string) => {
        /* garde de génération : ignore les décodages d'une session morte */
        if (camGenRef.current === myGen && !disposed) handleCodeRef.current(text);
      };
      const tick = (): void => {
        if (disposed || !streamRef.current || video.readyState < 2) return;
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 480;
        /* plafond 1280 px de large — au-delà, ZXing ralentit inutilement */
        const w = Math.min(vw, 1280);
        const h = Math.round((w * vh) / vw);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        try { ctx?.drawImage(video, 0, 0, w, h); } catch { return; }
        const now = Date.now();
        decodeCount += 1;
        if (process.env.NODE_ENV !== 'production' && (decodeCount === 1 || decodeCount % 120 === 0)) {
          console.debug('[Scanner] frames décodées:', decodeCount, canvas.width + '×' + canvas.height, detector ? 'BarcodeDetector' : 'ZXing');
        }
        /* voie 1 — BarcodeDetector natif */
        if (detector) {
          detector
            .detect(canvas)
            .then((codes) => { if (codes.length > 0) emit(codes[0].rawValue); })
            .catch(() => { /* frame sans code */ });
          return;
        }
        /* voie 2 — ZXing (scanFileV2) throttlé ~3 fps */
        if (zxing && !zxingBusy && now - lastZxingAt > 320) {
          lastZxingAt = now;
          zxingBusy = true;
          canvas.toBlob((blob) => {
            if (!blob || disposed) { zxingBusy = false; return; }
            const file = new File([blob], 'frame.png', { type: 'image/png' });
            zxing!.scanFileV2(file, false)
              .then((r) => emit(r.decodedText))
              .catch(() => { /* frame sans code */ })
              .finally(() => { zxingBusy = false; });
          }, 'image/png');
        }
      };
      intervalId = window.setInterval(tick, 150);
      void tick();
    };

    (async () => {
      try {
        try {
          /* 1er essai : caméra ARRIÈRE (contrainte souple) + haute
             résolution idéale — le décodage natif s'en nourrit */
          await openCamera({ facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } });
        } catch (firstErr) {
          if (disposed) return;
          /* 2e essai : caméra EXPLICITE via enumerateDevices (étiquettes
             « back / arrière / rear ») — certains appareils ne résolvent
             pas le facingMode */
          let constraints: MediaTrackConstraints = { facingMode: { exact: 'environment' } };
          try {
            const devices = await withTimeout(navigator.mediaDevices.enumerateDevices(), 6000);
            const back = devices.find(
              (d) => d.kind === 'videoinput' && /back|arriere|arrière|rear|environment|camera 2/i.test(d.label),
            );
            if (back) constraints = { deviceId: { exact: back.deviceId } };
          } catch { /* énumération impossible → facingMode strict */ }
          if (disposed) return;
          await new Promise((r) => setTimeout(r, 350)); /* laisse la caméra se libérer */
          if (disposed) return;
          await openCamera(constraints);
          void firstErr;
        }
        if (disposed || camGenRef.current !== myGen) return;
        await initDetector();
        if (!detector) await ensureZxing();
        if (disposed || camGenRef.current !== myGen) return;
        setCamStatus('running');
        startDecodeLoop();
      } catch (e) {
        /* AUCUN retour silencieux : tout échec → message précis +
           bouton « Réessayer » (garde de génération anti-écrasement) */
        if (disposed || camGenRef.current !== myGen) return;
        cleanupCamera();
        setCamError(labelFor(e));
        setCamStatus('denied');
      }
    })();

    return () => {
      disposed = true;
      cleanupCamera();
    };
  }, [screen, scanMode, scanRetryKey]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as unknown as MediaTrackConstraintSet] });
      setTorchOn((v) => !v);
    } catch {
      toast.error('Torche indisponible sur cet appareil');
    }
  };

  /* Import photo (galerie) */
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const onPhotoPicked = async (file: File | undefined) => {
    if (!file) return;
    try {
      const mod = await import('html5-qrcode');
      const hidden = document.createElement('div');
      hidden.id = `shop-scan-hidden-${Date.now()}`;
      hidden.style.display = 'none';
      document.body.appendChild(hidden);
      const tmp = new mod.Html5Qrcode(hidden.id, { verbose: false });
      const text = await tmp.scanFile(file, false);
      await tmp.clear();
      document.body.removeChild(hidden);
      handleCodeRef.current(text);
    } catch {
      playLoudError();
      toast.error('Aucun code-barres détecté sur cette photo');
    }
  };

  /* ── Actions listes / articles ── */
  const toggleItem = async (item: ShopItem) => {
    if (!activeList) return;
    try {
      const res = await shopApi<{ spentCents: number }>('toggle-item', {
        listId: activeList.id,
        itemId: item.id,
      });
      if (!item.isChecked) {
        playLoudPop();
        /* Mode guidé conseillé : coché hors ordre → toast doux */
        if (activeList.guidedMode && nextItem && nextItem.id !== item.id) {
          toast.success(`✅ Ajouté ! (Le produit « ${nextItem.productName} » est encore à acheter)`, { duration: 3500 });
        }
      }
      void refresh();
      void res;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  const deleteItem = async (item: ShopItem) => {
    if (!activeList) return;
    try {
      await shopApi('delete-item', { listId: activeList.id, itemId: item.id });
      playLoudPop();
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const moveItem = async (item: ShopItem, dir: 'up' | 'down') => {
    if (!activeList) return;
    try {
      await shopApi('move-item', { listId: activeList.id, itemId: item.id, dir });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Déplacement impossible');
    }
  };

  const submitAddManual = async () => {
    if (!addName.trim()) {
      toast.error('Saisissez un produit');
      return;
    }
    /* Aucune liste active → création automatique « Mes courses » */
    let list = activeList;
    if (!list) {
      try {
        const res = await shopApi<{ list: ShopListT }>('create-list', { name: 'Mes courses' });
        list = res.list;
        setActiveListId(res.list.id);
        void refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Création de liste impossible');
        return;
      }
    }
    try {
      await shopApi('add-item', {
        listId: list.id,
        name: addName.trim(),
        quantity: addQty,
        unit: addUnit,
        category: addCat,
        priceCents: Math.round(parseFloat(addPrice.replace(',', '.')) * 100) || 0,
      });
      playLoudPop();
      toast.success(`« ${addName.trim()} » ajouté`);
      speakFr(`${addName.trim()} ajouté à votre liste.`);
      setAddName('');
      setAddQty(1);
      setAddPrice('');
      setAddOpen(false);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const createList = async (name: string) => {
    if (!name.trim()) return;
    setCreatingList(true);
    try {
      const res = await shopApi<{ list: ShopListT }>('create-list', { name: name.trim() });
      setActiveListId(res.list.id);
      playLoudPop();
      toast.success('Liste créée');
      setListModalOpen(false);
      setNewListName('');
      void refresh();
      return res.list;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Création impossible');
      return null;
    } finally {
      setCreatingList(false);
    }
  };

  const toggleGuided = async () => {
    if (!activeList) return;
    try {
      await shopApi('update-list', { listId: activeList.id, guidedMode: !activeList.guidedMode });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  /* ── Produit inconnu : création manuelle ── */
  const submitUnknown = async () => {
    if (!unknownBarcode) return;
    if (!newName.trim()) {
      toast.error('Saisissez le nom du produit');
      return;
    }
    setNewSaving(true);
    try {
      const priceCents = Math.round(parseFloat(newPrice.replace(',', '.')) * 100) || 0;
      /* v51 — produit inconnu scané en magasin : CRÉATION AUTO de la
         liste « Mes courses » si aucune liste (avant, le produit
         n'atterrissait NULLE PART dans la liste → clôture impossible). */
      let list = activeList;
      if (!list) {
        try {
          const res = await shopApi<{ list: ShopListT }>('create-list', { name: 'Mes courses' });
          list = res.list;
          setActiveListId(res.list.id);
          void refresh();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Création de liste impossible');
          return;
        }
      }
      {
        await shopApi('add-item', {
          listId: list.id,
          name: newName.trim(),
          brand: newBrand.trim() || null,
          category: newCat,
          quantity: newQty,
          barcode: unknownBarcode,
          priceCents,
          /* v51 — SCAN DIRECT = ACHAT (article coché, prêt pour clôture) */
          isChecked: true,
        });
      }
      if (priceCents > 0) {
        await shopApi('set-price', {
          barcode: unknownBarcode,
          priceCents,
          name: newName.trim(),
          category: newCat,
          brand: newBrand.trim() || null,
        });
      }
      playLoudPop();
      toast.success(`« ${newName.trim()} » enregistré — reconnu au prochain scan`);
      speakFr(`${newName.trim()} enregistré. Il sera reconnu au prochain scan.`);
      setUnknownBarcode(null);
      void refresh();
      setScreen('list');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setNewSaving(false);
    }
  };

  /* ── Fiche produit : ajout + prix ── */
  const addProductToList = async () => {
    if (!product || !product.product) return;
    /* v51 — CORRECTIF « impossible de clôturer » : après création AUTO de
       la liste, l'ancien code relisait activeList (mémo périmée → null)
       et abandonnait SILENCIEUSEMENT : l'article scanné n'était jamais
       ajouté à la liste tout juste créée. On utilise désormais la liste
       RENVOYÉE par createList. */
    const targetList = activeList ?? (await createList('Mes courses'));
    if (!targetList) return;
    const listId = targetList.id;
    const priceCents =
      pPrice
        ? Math.round(parseFloat(pPrice.replace(',', '.')) * 100)
        : product.lastPriceCents ?? 0;
    if (!priceCents) {
      toast.error('Premier passage : saisissez le prix constaté');
      setPriceModalOpen(true);
      setPriceModalValue('');
      return;
    }
    setAddingProduct(true);
    try {
      await shopApi('add-item', {
        listId,
        name: product.product.name,
        brand: product.product.brand,
        imageUrl: product.product.imageUrl,
        category: product.product.category ?? 'alimentaire',
        barcode: product.barcode,
        quantity: pQty,
        unit: pUnit,
        priceCents,
        /* v51 — SCAN DIRECT = ACHAT : le produit est scanné en
           magasin, il est dans le panier → article coché. La clôture
           de caisse (bouton vert) devient disponible immédiatement,
           même sans liste préparée au préalable. */
        isChecked: true,
      });
      playLoudPop();
      toast.success('Ajouté au panier — prêt pour la clôture');
      speakFr(`${product.product.name} ajouté au panier. Prix : ${fmt(priceCents)}.`);
      setProduct(null);
      void refresh();
      setScreen('scanner');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    } finally {
      setAddingProduct(false);
    }
  };

  const submitNewPrice = async () => {
    if (!product) return;
    const cents = Math.round(parseFloat(priceModalValue.replace(',', '.')) * 100);
    if (!cents || cents <= 0) {
      toast.error('Prix invalide');
      return;
    }
    try {
      const res = await shopApi<{ changePercent: number | null; alert: { oldPriceCents: number; newPriceCents: number; changePercent: number } | null }>(
        'set-price',
        {
          barcode: product.barcode,
          priceCents: cents,
          name: product.product?.name,
          category: product.product?.category,
          brand: product.product?.brand,
        },
      );
      playLoudPop();
      toast.success('Prix enregistré');
      setPriceModalOpen(false);
      if (res.alert) {
        speakFr(
          `Attention : le prix de ${product.product?.name ?? 'ce produit'} a augmenté de ${res.alert.changePercent} pour cent.`,
        );
        toast.warning(
          `Hausse de ${res.alert.changePercent} % : ${fmt(res.alert.oldPriceCents)} → ${fmt(res.alert.newPriceCents)}`,
          { icon: '⚠️', duration: 6000 },
        );
      }
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    }
  };

  /* Amina annonce la hausse (une seule fois par produit ouvert) */
  useEffect(() => {
    if (!product?.alert || !product.product) return;
    if (alertSpokenRef.current === product.barcode) return;
    alertSpokenRef.current = product.barcode;
    speakFr(
      `Attention : ${product.product.name} a augmenté de ${product.alert.changePercent} pour cent depuis votre dernier achat.`,
    );
  }, [product]);

  /* ── Clôture de session ── */
  const submitClose = async () => {
    if (!activeList) return;
    setClosing(true);
    closingRef.current = true;
    try {
      const res = await shopApi<{
        receipt: TicketData & { sessionId: string };
        fridgeItems: FridgeItemT[];
      }>('close-session', { listId: activeList.id, storeName: storeName.trim() || null });
      playLoudFanfare();
      fireConfetti(2200);
      /* Voix Amina — annonce du total et du frigo à la clôture (v37) */
      {
        const n = res.fridgeItems.length;
        speakFr(
          `Caisse clôturée ! Total : ${fmt(res.receipt.totalCents)}. ` +
            (n > 0
              ? `${n} produit${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''} au frigo.`
              : 'Bon appétit !'),
        );
      }
      setCloseResult({ receipt: res.receipt, fridgeItems: res.fridgeItems });
      void refresh();
    } catch (e) {
      closingRef.current = false;
      toast.error(e instanceof Error ? e.message : 'Clôture impossible');
    } finally {
      setClosing(false);
    }
  };

  const updateFridgeItem = async (id: string, patch: { location?: string; expirationDate?: string }) => {
    try {
      await shopApi('update-fridge-item', { itemId: id, ...patch });
      setCloseResult((r) =>
        r
          ? {
              ...r,
              fridgeItems: r.fridgeItems.map((f) => (f.id === id ? { ...f, ...patch } as FridgeItemT : f)),
            }
          : r,
      );
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Mise à jour impossible');
    }
  };

  const finishClose = () => {
    closingRef.current = false;
    setCloseResult(null);
    setStoreName('');
    go('home');
    void refresh();
  };

  /* ── Fiche produit : partage + favori ── */
  const shareProduct = async () => {
    if (!product?.product) return;
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: product.product.name, text: `${product.product.name} — SmartShop Maellis`, url });
      } else {
        await navigator.clipboard.writeText(url);
        toast.success('Lien du produit copié');
      }
    } catch {
      /* partage annulé par l'utilisateur */
    }
  };

  const toggleProductFavorite = async () => {
    if (!product?.product) return;
    if (product.isFavorite) {
      toast.info('Ce produit est déjà dans vos favoris');
      return;
    }
    try {
      await shopApi('add-favorite', {
        name: product.product.name,
        category: product.product.category ?? 'alimentaire',
        unit: 'pièce',
      });
      setProduct({ ...product, isFavorite: true });
      playLoudPop();
      toast.success('Ajouté aux favoris');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  /* Produit déjà dans la liste → bouton vert « Marquer comme acheté » */
  const markProductBought = async () => {
    if (!product || !activeList) return;
    const item = activeList.items.find((i) => i.barcode && i.barcode === product.barcode)
      ?? activeList.items.find((i) => i.productName.toLowerCase() === (product.product?.name ?? '').toLowerCase());
    if (!item) {
      toast.error('Article introuvable dans la liste');
      return;
    }
    if (!item.isChecked) await toggleItem(item);
    toast.success(`« ${item.productName} » marqué comme acheté`);
    setProduct(null);
    go('list');
  };

  /* ── Favoris : fréquence + prix moyen réels (calculés depuis les sessions) ── */
  const favStats = (name: string): { count: number; avgCents: number | null; intervalDays: number | null } => {
    const hits: { at: number; unit: number }[] = [];
    for (const s of data?.sessions ?? []) {
      const it = s.items.find((i) => i.name.toLowerCase() === name.toLowerCase());
      if (it) hits.push({ at: new Date(s.closedAt ?? s.openedAt).getTime(), unit: it.unitPriceCents });
    }
    hits.sort((a, b) => a.at - b.at);
    const count = hits.length;
    const avg = count ? Math.round(hits.reduce((x, h) => x + h.unit, 0) / count) : null;
    const interval = count >= 2 ? Math.max(1, Math.round((hits[count - 1].at - hits[0].at) / 86400000 / (count - 1))) : null;
    return { count, avgCents: avg, intervalDays: interval };
  };

  /* Produits de la session ajoutés au frigo (match par code-barres) */
  const fridgeCountForSession = (s: SessionT): number => {
    const codes = new Set(s.items.map((i) => i.barcode).filter(Boolean) as string[]);
    return (data?.fridge ?? []).filter((f) => f.barcode && codes.has(f.barcode)).length;
  };

  const downloadTicket = (t: TicketData | null) => {
    if (!t) return;
    downloadTicketPNG({ ...t, createdAt: t.createdAt ? new Date(t.createdAt) : new Date() });
  };

  const shareTicket = (t: TicketData | null) => {
    if (!t) return;
    shareTicketWhatsApp({ ...t, createdAt: t.createdAt ? new Date(t.createdAt) : new Date() });
  };

  const recreateFromSession = async (session: SessionT) => {
    try {
      const res = await shopApi<{ list: ShopListT }>('recreate-list', { sessionId: session.id });
      setActiveListId(res.list.id);
      playLoudPop();
      toast.success('Liste recréée depuis ce ticket');
      setReceiptModal(null);
      speakFr('Liste recréée depuis ce ticket.');
      go('list');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Recréation impossible');
    }
  };

  /* ── Favoris ── */
  const addFavorite = async () => {
    if (!favName.trim()) {
      toast.error('Saisissez un produit');
      return;
    }
    try {
      await shopApi('add-favorite', { name: favName.trim(), category: favCat, unit: favUnit });
      playLoudPop();
      toast.success('Favori ajouté');
      setFavName('');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const deleteFavorite = async (id: string) => {
    try {
      await shopApi('delete-favorite', { id });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const addAllFavorites = async () => {
    if (!data?.favorites.length) return;
    let list: ShopListT | null = activeList;
    if (!list) list = (await createList('Mes courses')) ?? null;
    if (!list) return;
    try {
      const res = await shopApi<{ added: number }>('add-favorites-to-list', { listId: list.id });
      playLoudPop();
      toast.success(`${res.added} favori(s) ajouté(s) à « ${list.name} »`);
      speakFr(`${res.added} favori${res.added > 1 ? 's' : ''} ajouté${res.added > 1 ? 's' : ''} à votre liste.`);
      go('list');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  /* ═══════════════════════════ RENDU ═══════════════════════════ */

  /* Splash (v34) : reste affiché tant que l'utilisateur n'a pas appuyé —
     il tape n'importe où pour entrer dans le menu. Réutilisé comme écran
     de chargement initial (données pas encore arrivées → non interactif). */
  const splashInteractive = !loading && screen === 'splash';
  const splashVisual = (
    <div
      role="button"
      tabIndex={splashInteractive ? 0 : -1}
      aria-label={splashInteractive ? 'Appuyez pour entrer dans SmartShop' : undefined}
      onClick={splashInteractive ? enterShop : undefined}
      onKeyDown={(e) => { if (splashInteractive && (e.key === 'Enter' || e.key === ' ')) enterShop(); }}
      className="relative flex min-h-screen w-full select-none flex-col items-center justify-center overflow-hidden bg-[#07050f]"
      style={{ cursor: splashInteractive ? 'pointer' : 'default' }}
    >
      <img
        src="/smartshop/splash.webp"
        alt=""
        fetchPriority="high"
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, rgba(107,70,193,0.55) 0%, rgba(7,5,15,0.45) 50%, rgba(7,5,15,0.88) 100%)' }}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, ease: EASE }}
        className="relative z-10 flex flex-col items-center gap-5"
      >
        <div
          className="flex h-24 w-24 items-center justify-center rounded-[28px]"
          style={{ background: `linear-gradient(135deg, ${PURPLE} 0%, #8B5CF6 100%)`, boxShadow: '0 16px 48px rgba(107,70,193,0.45)' }}
        >
          <ShoppingCart className="h-12 w-12 text-white" />
        </div>
        <div className="text-center">
          <h1 className="text-3xl font-extrabold tracking-tight text-white">SmartShop</h1>
          <p className="mt-1 text-sm font-semibold text-white/75">by Maellis</p>
        </div>
      </motion.div>

      {/* Bas : chargement OU pulsation « Appuyez pour entrer » (v34) */}
      <div className="absolute bottom-0 left-0 right-0 z-10 px-10 pb-10">
        {loading ? (
          <div className="flex flex-col items-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin" style={{ color: TEAL }} />
            <p className="text-xs font-semibold text-white/70">Préparation de vos courses…</p>
          </div>
        ) : splashInteractive ? (
          <motion.div
            className="mx-auto flex w-fit items-center gap-2 rounded-full px-6 py-3"
            style={{ background: 'rgba(255,255,255,0.14)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.25)' }}
            animate={{ scale: [1, 1.05, 1], opacity: [0.85, 1, 0.85] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          >
            <ScanLine className="h-4 w-4" style={{ color: TEAL }} />
            <span className="text-sm font-extrabold text-white">Appuyez pour entrer</span>
          </motion.div>
        ) : null}
      </div>
    </div>
  );

  if (loading && !data) {
    return splashVisual;
  }

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bonjour';
    if (h < 18) return 'Bon après-midi';
    return 'Bonsoir';
  })();
  void greeting;

  /* ── SPLASH — reste jusqu'au tap de l'utilisateur (v34) ── */
  if (screen === 'splash') {
    return splashVisual;
  }

  return (
    <div
      data-theme={dark ? 'dark' : 'light'}
      className="min-h-screen bg-[#F5F5F0]"
      style={{
        color: 'var(--shop-text)',
        background: dark ? '#0a0a0f' : '#F5F5F0',
        ['--shop-text' as string]: dark ? '#F3F4F6' : INK,
        ['--shop-muted' as string]: dark ? '#9CA3AF' : MUTED,
        transition: 'background-color .4s cubic-bezier(.4,0,.2,1), color .4s cubic-bezier(.4,0,.2,1)',
      } as CSSProperties}
    >
      <style>{SHOP_THEME_CSS}</style>
      <div className="relative mx-auto flex min-h-screen w-full max-w-[480px] flex-col">
        <AnimatePresence mode="wait">
          <motion.main
            key={screen + (closeResult ? '-closed' : '')}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
            className={`flex-1 ${screen === 'scanner' ? 'bg-[#07050f]' : ''}`}
          >
            {screen === 'home' && renderHome()}
            {screen === 'list' && renderList()}
            {screen === 'scanner' && renderScanner()}
            {screen === 'product' && renderProduct()}
            {screen === 'itinerary' && renderItinerary()}
            {screen === 'promos' && renderPromos()}
            {screen === 'history' && renderHistory()}
            {screen === 'favorites' && renderFavorites()}
            {screen === 'frigo' && renderFrigo()}
            {screen === 'close' && renderClose()}
          </motion.main>
        </AnimatePresence>

        {/* Navigation basse MULTICOLORE MISE EN ÉVIDENCE (v35) : chaque
            icône garde sa couleur même inactif, actif = pastille remplie
            + halo + point coloré, Scanner = anneau pulsant — la barre
            est surélevée avec une ombre marquée. */}
        {NAV_SCREENS.includes(screen) && (
          <nav
            className="sticky bottom-0 z-30 mt-auto border-t backdrop-blur"
            style={{
              paddingBottom: 'env(safe-area-inset-bottom)',
              background: dark ? 'rgba(26,26,36,.96)' : 'rgba(255,255,255,.97)',
              borderColor: dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.05)',
              boxShadow: '0 -6px 24px rgba(0,0,0,0.12)',
              transition: 'background-color .4s cubic-bezier(.4,0,.2,1)',
            }}
            aria-label="Navigation principale"
          >
            <div className="mx-auto grid w-full max-w-[480px] grid-cols-5 px-2 pb-2 pt-1">
              <NavBtn
                icon={<HomeIcon className="h-5 w-5" />}
                label="Accueil"
                color={NAV_COLORS.home}
                active={screen === 'home'}
                onClick={() => go('home')}
              />
              <NavBtn
                icon={<ListChecksIcon />}
                label="Liste"
                color={NAV_COLORS.list}
                active={screen === 'list' || screen === 'close'}
                onClick={() => go('list')}
                badge={uncheckedCount || undefined}
              />
              {/* Bouton central flottant MIS EN ÉVIDENCE (v35) — Scanner
                  corail : anneau pulsant permanent + halo renforcé */}
              <div className="relative flex justify-center">
                {/* Anneau pulsant (v35) */}
                <span
                  className="pointer-events-none absolute -top-6 h-14 w-14 rounded-full"
                  style={{
                    background: 'radial-gradient(circle, rgba(255,122,89,.38) 0%, rgba(255,122,89,0) 70%)',
                    animation: 'shopRing 2s ease-out infinite',
                  }}
                  aria-hidden="true"
                />
                <button
                  onClick={() => { void loadScannerModule(); go('scanner'); }}
                  className="absolute -top-6 flex h-14 w-14 items-center justify-center rounded-full text-white transition-transform active:scale-95"
                  style={{
                    background: 'linear-gradient(135deg, #FF7A59 0%, #6B46C1 100%)',
                    boxShadow: '0 0 0 4px rgba(255,122,89,.28), 0 12px 30px rgba(255,122,89,.55)',
                    border: `3px solid ${dark ? '#0a0a0f' : '#F5F5F0'}`,
                  }}
                  aria-label="Scanner rapide"
                >
                  <ScanLine className="h-6 w-6" />
                </button>
                <span className="absolute bottom-0 text-[10px] font-extrabold" style={{ color: '#FF7A59' }}>Scanner</span>
              </div>
              <NavBtn
                icon={<Tag className="h-5 w-5" />}
                label="Promos"
                color={NAV_COLORS.promos}
                active={screen === 'promos'}
                onClick={() => go('promos')}
                badge={(data?.promos.length ?? 0) > 0 ? data?.promos.length : undefined}
              />
              <NavBtn
                icon={<Refrigerator className="h-5 w-5" />}
                label="Frigo"
                color={NAV_COLORS.frigo}
                active={screen === 'frigo'}
                onClick={() => go('frigo')}
                badge={(data?.fridgeStats.expiringSoon ?? 0) > 0 ? data?.fridgeStats.expiringSoon : undefined}
              />
            </div>
          </nav>
        )}
      </div>

      {/* ── Modales globales ── */}
      {/* Création de liste */}
      <Modal open={listModalOpen} onClose={() => setListModalOpen(false)} title="Nouvelle liste">
        <input
          value={newListName}
          onChange={(e) => setNewListName(e.target.value)}
          placeholder="Ex. Courses de la semaine"
          className="w-full rounded-xl border border-black/10 bg-white px-4 py-3 text-sm outline-none focus:border-[#6B46C1]"
        />
        <button
          onClick={() => void createList(newListName)}
          disabled={creatingList || !newListName.trim()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}
        >
          {creatingList && <Loader2 className="h-4 w-4 animate-spin" />}
          Créer la liste
        </button>
      </Modal>

      {/* Aperçu frigo supprimé (v34) — l'onglet Frigo complet est dans la barre de navigation */}

      {/* Création produit inconnu */}
      <Modal open={Boolean(unknownBarcode)} onClose={() => setUnknownBarcode(null)} title="Produit inconnu">
        <p className="mb-3 text-xs" style={{ color: 'var(--shop-muted)' }}>
          Code <span className="font-mono font-bold">{unknownBarcode}</span> — créez la fiche une fois,
          elle sera reconnue automatiquement au prochain scan.
        </p>
        <div className="space-y-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nom du produit *"
            className="w-full rounded-xl border border-black/10 px-4 py-3 text-sm outline-none focus:border-[#6B46C1]" />
          <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Marque"
            className="w-full rounded-xl border border-black/10 px-4 py-3 text-sm outline-none focus:border-[#6B46C1]" />
          <div className="grid grid-cols-2 gap-2">
            <select value={newCat} onChange={(e) => setNewCat(e.target.value)}
              className="rounded-xl border border-black/10 px-3 py-3 text-sm outline-none focus:border-[#6B46C1]">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={newPrice} onChange={(e) => setNewPrice(e.target.value)} inputMode="decimal"
              placeholder="Prix (F)" className="rounded-xl border border-black/10 px-4 py-3 text-sm tabular-nums outline-none focus:border-[#6B46C1]" />
          </div>
        </div>
        <button onClick={() => void submitUnknown()} disabled={newSaving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}>
          {newSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          Enregistrer le produit
        </button>
      </Modal>

      {/* Changement de prix (fiche produit) */}
      <Modal open={priceModalOpen} onClose={() => setPriceModalOpen(false)} title="Prix constaté en caisse">
        <p className="mb-3 text-xs" style={{ color: 'var(--shop-muted)' }}>
          Le prix est comparé à votre historique — une hausse de plus de 10 % déclenche une alerte Amina.
        </p>
        <input
          value={priceModalValue}
          onChange={(e) => setPriceModalValue(e.target.value)}
          inputMode="decimal"
          autoFocus
          placeholder="Ex. 1250"
          className="w-full rounded-xl border border-black/10 px-4 py-3 text-lg font-bold tabular-nums outline-none focus:border-[#6B46C1]"
        />
        <button onClick={() => void submitNewPrice()}
          className="mt-4 w-full rounded-xl py-3 text-sm font-bold text-white" style={{ background: TEAL, color: '#053734' }}>
          Enregistrer le prix
        </button>
      </Modal>

      {/* Panneau d'alertes (cloche) — alertes réelles */}
      <Modal open={alertsOpen} onClose={() => setAlertsOpen(false)} title="Notifications">
        {alertCount === 0 && (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--shop-muted)' }}>
            Aucune alerte — tout va bien à la maison.
          </p>
        )}
        <div className="space-y-2">
          {activeList && uncheckedCount > 0 && (
            <button
              onClick={() => { setAlertsOpen(false); go('list'); }}
              className="flex w-full items-center gap-3 rounded-xl bg-[#F3F0FF] p-3 text-left transition-transform active:scale-[0.99]"
            >
              <ShoppingCart className="h-4 w-4 shrink-0" style={{ color: PURPLE }} />
              <span className="text-xs" style={{ color: 'var(--shop-text)' }}>
                <b>{activeList.name}</b> : {uncheckedCount} article(s) à acheter
              </span>
            </button>
          )}
          {data?.fridge
            .filter((f) => daysUntil(f.expirationDate) <= 3)
            .map((f) => (
              <button
                key={f.id}
                onClick={() => { setAlertsOpen(false); go('frigo'); }}
                className="flex w-full items-center gap-3 rounded-xl bg-[#FFF3EF] p-3 text-left transition-transform active:scale-[0.99]"
              >
                <Refrigerator className="h-4 w-4 shrink-0" style={{ color: CORAL }} />
                <span className="text-xs" style={{ color: 'var(--shop-text)' }}>
                  <b>{f.name}</b> — {daysUntil(f.expirationDate) < 0 ? 'périmé' : `J-${daysUntil(f.expirationDate)}`} · {f.location === 'congelateur' ? 'Congélateur' : f.location === 'placard' ? 'Placard' : 'Frigo'}
                </span>
              </button>
            ))}
        </div>
      </Modal>

      {/* Menu de liste (⋮) — actions réelles */}
      <Modal open={listMenuOpen} onClose={() => setListMenuOpen(false)} title={activeList?.name ?? 'Mes courses'}>
        <div className="space-y-2">
          <button
            onClick={() => { setListMenuOpen(false); setListModalOpen(true); }}
            className="flex w-full items-center gap-3 rounded-xl bg-[#F9FAFB] p-3 text-left text-sm font-semibold"
          >
            <Plus className="h-4 w-4" style={{ color: PURPLE }} /> Nouvelle liste
          </button>
          <button
            onClick={() => { void toggleGuided(); setListMenuOpen(false); }}
            className="flex w-full items-center gap-3 rounded-xl bg-[#F9FAFB] p-3 text-left text-sm font-semibold"
          >
            <MapPin className="h-4 w-4" style={{ color: PURPLE }} /> Mode guidé {activeList?.guidedMode ? 'ON' : 'OFF'}
          </button>
          <button
            onClick={() => { setListMenuOpen(false); go('frigo'); }}
            className="flex w-full items-center gap-3 rounded-xl bg-[#F9FAFB] p-3 text-left text-sm font-semibold"
          >
            <Refrigerator className="h-4 w-4" style={{ color: PURPLE }} /> Ouvrir le frigo
          </button>
        </div>
      </Modal>

      {/* Ticket (historique + clôture) */}
      <Modal open={Boolean(receiptModal)} onClose={() => setReceiptModal(null)} title="Ticket de caisse">
        {receiptModal && (
          <>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl bg-[#F9FAFB] p-3">
              {receiptModal.lines.map((l, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="truncate pr-2">{l.name} × {l.quantity}</span>
                  <span className="font-bold tabular-nums">{fmt(l.unitPriceCents * l.quantity)}</span>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-black/10 pt-2 text-base font-extrabold">
                <span>TOTAL</span>
                <span className="tabular-nums">{fmt(receiptModal.totalCents)}</span>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button onClick={() => downloadTicket(receiptModal)}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#F3F0FF] py-3 text-[11px] font-bold" style={{ color: PURPLE }}>
                <Download className="h-4 w-4" /> Ticket PNG
              </button>
              <button onClick={() => shareTicket(receiptModal)}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#E6FAF6] py-3 text-[11px] font-bold" style={{ color: '#0d9488' }}>
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </button>
              <button onClick={() => {
                const s = data?.sessions.find((x) => x.id === (receiptModal as TicketData & { sessionId?: string }).sessionId);
                if (s) void recreateFromSession(s);
                else setReceiptModal(null);
              }}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#FFF3EF] py-3 text-[11px] font-bold" style={{ color: CORAL }}>
                <RefreshCw className="h-4 w-4" /> Recréer
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );

  /* ═══════════════════════ ÉCRANS ═══════════════════════ */

  function NavBtn({ icon, label, active, onClick, badge, color }: { icon: ReactNode; label: string; active: boolean; onClick: () => void; badge?: number; color: string }) {
    return (
      <button onClick={onClick} className="relative flex flex-col items-center gap-1 py-1.5 transition-transform active:scale-95" aria-current={active ? 'page' : undefined}>
        {/* BOUTON MIS EN ÉVIDENCE (v35) : couleur du bouton TOUJOURS visible
            (icône colorée même inactif), pastille remplie + halo lumineux
            + anneau blanc quand actif — impossible à rater. */}
        <span
          className="flex h-9 w-9 items-center justify-center rounded-full transition-all duration-300"
          style={active
            ? {
                background: color,
                color: '#fff',
                boxShadow: `0 0 0 2.5px ${color}33, 0 6px 18px ${color}66`,
                transform: 'scale(1.08)',
              }
            : {
                color,
                background: `${color}1a`,
                boxShadow: `0 2px 8px ${color}22`,
              }}
        >
          {icon}
        </span>
        <span className="text-[10px] font-extrabold" style={{ color: active ? color : `${color}b3` }}>{label}</span>
        {/* Point coloré sous l'onglet actif — repérage instantané (v35) */}
        <span
          className="absolute bottom-0 h-1 w-1 rounded-full transition-opacity duration-300"
          style={{ background: color, opacity: active ? 1 : 0, boxShadow: `0 0 6px ${color}` }}
          aria-hidden="true"
        />
        {badge ? (
          <span className="absolute -top-0.5 right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white" style={{ background: CORAL, boxShadow: '0 2px 8px rgba(255,122,89,.5)' }}>
            {badge}
          </span>
        ) : null}
      </button>
    );
  }

  function ListChecksIcon() {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /><path d="M13 6h8" /><path d="M13 12h8" /><path d="M13 18h8" />
      </svg>
    );
  }

  /* ── ACCUEIL — header gradient violet + grille 2×3 + Frigo/Stats horizontales (spec v33) ── */
  function renderHome() {
    const homeCards: Array<{ img: string; label: string; badge?: number; pulse?: boolean; onClick: () => void }> = [
      {
        img: '/smartshop/courses.webp',
        label: 'Liste de courses',
        badge: activeList ? activeList.items.filter((i) => !i.isChecked).length : undefined,
        onClick: () => go('list'),
      },
      { img: '/smartshop/scanner.webp', label: 'Scanner', pulse: true, onClick: () => { void loadScannerModule(); go('scanner'); } },
      { img: '/smartshop/itinerary.webp', label: 'Itinéraire', onClick: () => go('itinerary') },
      {
        img: '/smartshop/promos.webp',
        label: 'Promos',
        badge: (data?.promos.length ?? 0) > 0 ? data?.promos.length : undefined,
        onClick: () => go('promos'),
      },
      { img: '/smartshop/historique.webp', label: 'Historique', onClick: () => go('history') },
      { img: '/smartshop/favoris.webp', label: 'Favoris', onClick: () => go('favorites') },
    ];
    return (
      <div className="pb-6">
        {/* Header gradient violet (light) / violet nuit (dark) — spec v33 */}
        <header
          className="rounded-b-[28px] px-4 pb-6 pt-6"
          style={{
            background: dark
              ? 'linear-gradient(135deg, #2E1065 0%, #4C1D95 55%, #6B46C1 100%)'
              : 'linear-gradient(135deg, #6B46C1 0%, #8B5CF6 60%, #A78BFA 100%)',
          }}
        >
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">
                {greeting} {data?.me ?? ''}
              </p>
              <h1 className="mt-1 text-[28px] font-extrabold leading-none tracking-tight text-white">SmartShop</h1>
              <p className="mt-1 text-[11px] font-semibold text-white/75">by Maellis</p>
            </div>
            <div className="flex items-center gap-2.5">
              {rtStatus !== 'online' && <span className="h-2 w-2 rounded-full bg-[#F59E0B]" title="Sync en attente" />}
              {/* Toggle Mode sombre / clair — sauvegardé en localStorage (spec) */}
              <button
                onClick={toggleTheme}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.16] backdrop-blur transition-colors hover:bg-white/25"
                aria-label={dark ? 'Passer en mode clair' : 'Passer en mode sombre'}
                aria-pressed={dark}
              >
                {dark ? <Sun className="h-5 w-5 text-[#FDE68A]" /> : <Moon className="h-5 w-5 text-white" />}
              </button>
              <button
                onClick={() => setAlertsOpen(true)}
                className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white"
                style={{ boxShadow: CARD_SHADOW }}
                aria-label={`Notifications (${alertCount})`}
              >
                <Bell className="h-5 w-5" style={{ color: INK }} />
                {alertCount > 0 && (
                  <span
                    className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white"
                    style={{ background: '#EF4444' }}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            </div>
          </div>
          {/* Avatar membre + avancement liste sur le gradient */}
          <div className="mt-4 flex w-fit items-center gap-2 rounded-full bg-white/[0.14] py-1 pl-1 pr-3 backdrop-blur">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-full text-sm font-extrabold text-white"
              style={{ background: `linear-gradient(135deg, ${TEAL}, #0d9488)` }}
              aria-hidden="true"
            >
              {(data?.me ?? 'M').charAt(0).toUpperCase()}
            </div>
            <span className="max-w-[160px] truncate text-sm font-bold text-white">{data?.me ?? 'Maellis'}</span>
            {activeList ? (
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold text-white">
                {activeList.items.filter((i) => !i.isChecked).length} à acheter
              </span>
            ) : null}
          </div>
        </header>

        {/* Grille 2 colonnes — 6 cards : image de fond + overlay + nom uniquement (spec v33) */}
        <div className="grid grid-cols-2 gap-3 px-4 pt-4">
          {homeCards.map((c) => (
            <HomeCard key={c.label} img={c.img} label={c.label} badge={c.badge} pulse={c.pulse} onClick={c.onClick} />
          ))}
        </div>

        {/* ═══ FRIGO MIS EN ÉVIDENCE (v35) — grande card gradient bleu,
            rubriques avec compteurs, halo pulsant si produits à consommer
            vite : premier bloc après la grille de cards ═══ */}
        <div className="mt-4 px-4">
          <button
            onClick={() => go('frigo')}
            className="relative w-full overflow-hidden rounded-[24px] p-5 text-left transition-transform active:scale-[0.98]"
            style={{
              background: 'linear-gradient(135deg, #1E3A8A 0%, #2563EB 55%, #3B82F6 100%)',
              boxShadow: (data?.fridgeStats.expiringSoon ?? 0) > 0
                ? '0 0 0 3px rgba(255,122,89,.75), 0 14px 34px rgba(37,99,235,.45)'
                : '0 10px 28px rgba(37,99,235,.32)',
            }}
            aria-label={`Ouvrir le frigo — ${data?.fridgeStats.total ?? 0} produits`}
          >
            {/* Halo pulsant quand des produits expirent bientôt (v35) */}
            {(data?.fridgeStats.expiringSoon ?? 0) > 0 && (
              <span
                className="pointer-events-none absolute inset-0 rounded-[24px]"
                style={{ animation: 'shopPulse 2.2s ease-in-out infinite', boxShadow: 'inset 0 0 0 3px rgba(255,122,89,.85)' }}
                aria-hidden="true"
              />
            )}
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
                  <Refrigerator className="h-6 w-6 text-white" />
                </div>
                <div>
                  <p className="text-base font-extrabold text-white">Mon frigo</p>
                  <p className="text-xs font-semibold text-white/85">
                    {data?.fridgeStats.total ?? 0} produit{(data?.fridgeStats.total ?? 0) > 1 ? 's' : ''} à la maison
                  </p>
                </div>
              </div>
              {(data?.fridgeStats.expiringSoon ?? 0) > 0 ? (
                <span
                  className="flex shrink-0 items-center gap-1 rounded-full bg-[#FF7A59] px-3 py-1.5 text-[11px] font-extrabold text-white"
                  style={{ boxShadow: '0 4px 14px rgba(255,122,89,.55)' }}
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> {data?.fridgeStats.expiringSoon} à consommer vite
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-white/20 px-3 py-1.5 text-[11px] font-extrabold text-white backdrop-blur">
                  Tout va bien ✓
                </span>
              )}
            </div>
            {/* Rubriques — aperçu réel du contenu du frigo (v35) */}
            {(() => {
              const rubCounts = new Map<string, { emoji: string; color: string; n: number }>();
              for (const f of data?.fridge ?? []) {
                const r = RUBRIQUES.find((x) => x.key === frigoRubrique(f));
                if (!r) continue;
                const cur = rubCounts.get(r.key) ?? { emoji: r.emoji, color: r.color, n: 0 };
                cur.n += f.quantity > 0 ? f.quantity : 1;
                rubCounts.set(r.key, cur);
              }
              const top = [...rubCounts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 4);
              if (!top.length) return null;
              return (
                <div className="relative mt-4 flex flex-wrap gap-2">
                  {top.map(([key, v]) => (
                    <span
                      key={key}
                      className="flex items-center gap-1.5 rounded-full bg-white/18 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur"
                    >
                      <span aria-hidden="true">{v.emoji}</span>
                      {RUBRIQUES.find((x) => x.key === key)?.label.replace(' & boissons', '').replace('Fruits & légumes', 'Fruits/lég.')}
                      <span className="rounded-full bg-white/30 px-1.5 text-[10px] tabular-nums">{v.n}</span>
                    </span>
                  ))}
                </div>
              );
            })()}
            <p className="relative mt-4 flex items-center gap-1.5 text-[11px] font-bold text-white/90">
              Voir tout le frigo par rubrique
              <ChevronLeft className="h-3.5 w-3.5 rotate-180" />
            </p>
          </button>
        </div>

        {/* Supermarché — PRIORITÉ aux magasins saisis par l'admin (v35) :
            « Votre supermarché : Auchan Liberté 6 — [Itinéraire] » affiché
            immédiatement, distance réelle si la position est connue ;
            sinon repli géolocalisation + OpenStreetMap (v34). */}
        <div className="mt-3 px-4">
          <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'rgba(245,158,11,0.12)' }}>
                  <Store className="h-5 w-5" style={{ color: NAV_COLORS.promos }} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold">{configuredStore ? 'Votre supermarché' : 'Supermarché proche'}</p>
                  {configuredStore ? (
                    <p className="truncate text-xs" style={MUTED_STYLE}>
                      {configuredStore.store.name}
                      {configuredStore.distM !== null
                        ? ` · ${configuredStore.distM < 1000 ? `${configuredStore.distM} m` : `${(configuredStore.distM / 1000).toFixed(1).replace('.', ',')} km`}`
                        : ''}
                      {configuredStore.store.address ? ` · ${configuredStore.store.address}` : ''}
                    </p>
                  ) : nearestStatus === 'ready' && nearest ? (
                    <p className="truncate text-xs" style={MUTED_STYLE}>
                      {nearest.name} · {nearest.kind} ·{' '}
                      {nearest.distM < 1000 ? `${nearest.distM} m` : `${(nearest.distM / 1000).toFixed(1).replace('.', ',')} km`}
                    </p>
                  ) : nearestStatus === 'denied' ? (
                    <p className="text-xs" style={MUTED_STYLE}>Position indisponible</p>
                  ) : (
                    <p className="text-xs" style={MUTED_STYLE}>Localisation en cours…</p>
                  )}
                </div>
              </div>
              {configuredStore ? (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${configuredStore.store.lat},${configuredStore.store.lng}&travelmode=driving`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white transition-transform active:scale-95"
                  style={{ background: `linear-gradient(135deg, ${PURPLE}, ${NAV_COLORS.promos})` }}
                >
                  <Navigation className="h-3.5 w-3.5" /> Itinéraire
                </a>
              ) : nearestStatus === 'ready' && nearest ? (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${nearest.lat},${nearest.lng}&travelmode=driving`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white transition-transform active:scale-95"
                  style={{ background: `linear-gradient(135deg, ${PURPLE}, ${NAV_COLORS.promos})` }}
                >
                  <Navigation className="h-3.5 w-3.5" /> Itinéraire
                </a>
              ) : nearestStatus === 'denied' ? (
                <button
                  onClick={findNearestStore}
                  className="flex shrink-0 items-center gap-1 rounded-xl bg-black/5 px-3 py-2 text-xs font-bold"
                  style={{ color: 'var(--shop-text)' }}
                >
                  <LocateFixed className="h-3.5 w-3.5" /> Réessayer
                </button>
              ) : (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" style={{ color: MUTED }} />
              )}
            </div>
            {(configuredStore || (nearestStatus === 'ready' && nearest)) && (
              <button
                onClick={() => go('itinerary')}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F3F0FF] py-2.5 text-xs font-bold"
                style={{ color: PURPLE }}
              >
                <MapPin className="h-3.5 w-3.5" /> Voir tous les magasins sur la carte
              </button>
            )}
            {!configuredStore && nearestStatus === 'denied' && (
              <p className="mt-2 text-[11px]" style={MUTED_STYLE}>
                Autorisez la géolocalisation pour voir votre supermarché (Auchan, Carrefour…) et son itinéraire.
              </p>
            )}
            {!configuredStore && supermarkets.length === 0 && nearestStatus === 'denied' && (
              <p className="mt-2 text-[11px]" style={MUTED_STYLE}>
                Astuce : l&apos;administrateur peut enregistrer votre supermarché (nom + GPS) depuis le dashboard —
                il s&apos;affichera ici avec son itinéraire sans géolocalisation.
              </p>
            )}
          </div>
        </div>

        {/* Section Stats — card horizontale (spec v33) */}
        <div className="mt-3 px-4">
          <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4" style={{ color: PURPLE }} />
                <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--shop-muted)' }}>Ce mois-ci</p>
              </div>
              <p className="text-lg font-extrabold tabular-nums">{fmt(data?.stats.monthTotalCents ?? 0)}</p>
            </div>
            <div className="mt-2 flex gap-4 text-xs" style={{ color: 'var(--shop-muted)' }}>
              <span>{data?.stats.monthSessions ?? 0} session(s)</span>
              <span>Moy. {fmt(data?.stats.avgSessionCents ?? 0)}</span>
              <span>Gaspillage évité : {fmt(data?.fridgeStats.wastePreventedCents ?? 0)}</span>
            </div>
          </div>
        </div>

        {/* CTA nouvelle liste */}
        {!activeList && (
          <div className="px-4">
            <button
              onClick={() => setListModalOpen(true)}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-bold text-white transition-transform active:scale-[0.98]"
              style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}
            >
              <Plus className="h-5 w-5" /> Créer ma première liste
            </button>
          </div>
        )}

        <p className="mt-6 text-center text-[11px]" style={{ color: 'var(--shop-muted)' }}>
          Maellis SmartShop v2 · scan, prix guidés, promos, itinéraire, frigo automatique
        </p>
      </div>
    );
  }

  function HomeCard({ img, label, badge, pulse, onClick }: { img: string; label: string; badge?: number; pulse?: boolean; onClick: () => void }) {
    return (
      <button onClick={onClick} className="relative h-[150px] overflow-hidden rounded-[20px] text-left transition-transform active:scale-[0.98]" style={{ boxShadow: CARD_SHADOW }} aria-label={label}>
        <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(7,5,15,0.72) 0%, rgba(7,5,15,0.28) 52%, rgba(7,5,15,0.10) 100%)' }} />
        {/* Icône dans cercle blanc 40 px + pulse optionnel (spec) */}
        <div className={`absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow ${pulse ? 'animate-pulse' : ''}`} aria-hidden="true">
          <span style={{ color: PURPLE }}>
            {label === 'Liste de courses' ? <ShoppingCart className="h-5 w-5" />
              : label === 'Scanner' ? <ScanLine className="h-5 w-5" />
              : label === 'Itinéraire' ? <Navigation className="h-5 w-5" />
              : label === 'Promos' ? <Tag className="h-5 w-5" />
              : label === 'Historique' ? <History className="h-5 w-5" />
              : <Star className="h-5 w-5" />}
          </span>
        </div>
        {/* Badge compteur — rouge si > 5 (spec) */}
        {badge !== undefined && badge > 0 && (
          <span
            className="absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-[11px] font-extrabold text-white"
            style={{ background: badge > 5 ? '#EF4444' : PURPLE }}
          >
            {badge}
          </span>
        )}
        {/* Nom de la section UNIQUEMENT — texte blanc bold, pas de sous-titre (spec v33) */}
        <div className="absolute bottom-3 left-3 right-3">
          <p className="text-[17px] font-extrabold leading-tight text-white">{label}</p>
        </div>
      </button>
    );
  }

  /* ── FRIGO — tous les produits groupés par rubrique (v34) :
     Jus · Eau · Viande · Poulets · Fruits & légumes… ── */
  function renderFrigo() {
    const items = data?.fridge ?? [];
    const filtered = frigoLoc === 'tous' ? items : items.filter((f) => f.location === frigoLoc);
    const groups = RUBRIQUES.map((r) => ({
      ...r,
      items: filtered.filter((f) => frigoRubrique(f) === r.key),
    })).filter((g) => g.items.length > 0);
    const locLabel = (loc: string) => (loc === 'congelateur' ? 'Congélateur' : loc === 'placard' ? 'Placard' : 'Frigo');

    return (
      <div className="pb-6">
        {/* En-tête collant : retour + titre + compteurs + filtre emplacement */}
        <div className="sticky top-0 z-20 border-b border-black/5 bg-[#F5F5F0]/95 px-4 pb-3 pt-5 backdrop-blur">
          <div className="flex items-center gap-2">
            <button onClick={() => go('home')} className="shrink-0" aria-label="Retour à l'accueil">
              <ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-text)' }} />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
                <Refrigerator className="h-5 w-5" style={{ color: NAV_COLORS.frigo }} /> Frigo
              </h1>
              <p className="text-[11px]" style={MUTED_STYLE}>
                {items.length} produit{items.length > 1 ? 's' : ''} ·{' '}
                <span style={{ color: (data?.fridgeStats.expiringSoon ?? 0) > 0 ? CORAL : '#10B981' }}>
                  {data?.fridgeStats.expiringSoon ?? 0} expirent bientôt
                </span>
                {(data?.fridgeStats.expired ?? 0) > 0 ? (
                  <> · <span style={{ color: '#DC2626' }}>{data?.fridgeStats.expired} périmé(s)</span></>
                ) : null}
              </p>
            </div>
          </div>
          {/* Filtre emplacement : Tous · Frigo · Placard · Congélateur */}
          <div className="mt-3 flex gap-2">
            {(['tous', 'frigo', 'placard', 'congelateur'] as const).map((loc) => (
              <button
                key={loc}
                onClick={() => setFrigoLoc(loc)}
                className="flex-1 rounded-xl py-2 text-[11px] font-bold transition-colors"
                style={frigoLoc === loc
                  ? { background: NAV_COLORS.frigo, color: '#fff' }
                  : { background: 'rgba(0,0,0,0.05)', color: 'var(--shop-text)' }}
                aria-pressed={frigoLoc === loc}
              >
                {loc === 'tous' ? 'Tous' : locLabel(loc)}
              </button>
            ))}
          </div>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white" style={{ boxShadow: CARD_SHADOW }}>
              <Refrigerator className="h-8 w-8" style={{ color: NAV_COLORS.frigo }} />
            </div>
            <p className="text-sm font-bold">Frigo vide</p>
            <p className="text-xs" style={MUTED_STYLE}>
              Les produits arrivent automatiquement à la clôture des courses (laitiers +7 j, viande +3 j…) — ou ajoutez-les depuis le QR Maison.
            </p>
          </div>
        ) : groups.length === 0 ? (
          <p className="py-10 text-center text-sm" style={MUTED_STYLE}>Aucun produit dans cet emplacement.</p>
        ) : (
          <div className="space-y-4 px-4 pt-4">
            {groups.map((g) => (
              <div key={g.key} className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
                {/* Titre rubrique : emoji + nom coloré + compteur */}
                <div className="mb-3 flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-extrabold">
                    <span className="text-base" aria-hidden="true">{g.emoji}</span>
                    <span style={{ color: g.color }}>{g.label}</span>
                  </p>
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: `${g.color}1A`, color: g.color }}>
                    {g.items.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {g.items.map((f) => (
                    <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#F9FAFB] px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{f.name}</p>
                        <p className="text-xs" style={MUTED_STYLE}>
                          {f.quantity} {f.unit} · {locLabel(f.location)}
                        </p>
                      </div>
                      <ExpBadge date={f.expirationDate} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-6 px-6 text-center text-[11px]" style={MUTED_STYLE}>
          Rouge = périmé · Corail = ≤ 3 jours · Orange = ≤ 7 jours · Vert = au-delà — rempli automatiquement à la clôture des courses
        </p>
      </div>
    );
  }

  /* ── LISTE GUIDÉE ── */
  function renderList() {
    const items = activeList
      ? [...activeList.items].sort((a, b) => {
          if (a.isChecked !== b.isChecked) return a.isChecked ? 1 : -1;
          return a.sortOrder - b.sortOrder;
        })
      : [];
    const done = activeList?.items.filter((i) => i.isChecked).length ?? 0;
    const total = activeList?.items.length ?? 0;
    const pct = total ? Math.round((done / total) * 100) : 0;

    return (
      <div className="pb-6">
        {/* En-tête collant : retour + titre + menu ⋮ + progression */}
        <div className="sticky top-0 z-20 border-b border-black/5 bg-[#F5F5F0]/95 px-4 pb-3 pt-5 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <button onClick={() => go('home')} className="shrink-0" aria-label="Retour à l'accueil">
                <ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-text)' }} />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-lg font-extrabold tracking-tight">{activeList?.name ?? 'Mes courses'}</h1>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums" style={{ boxShadow: CARD_SHADOW }}>
                    {done}/{total}
                  </span>
                </div>
                <p className="text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                  Courses maison · {activeList ? new Date(activeList.startedAt).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'numeric' }) : '—'}
                </p>
              </div>
            </div>
            <button
              onClick={() => setListMenuOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white"
              style={{ boxShadow: CARD_SHADOW }}
              aria-label="Options de la liste"
            >
              <MoreVertical className="h-4.5 w-4.5" style={{ color: 'var(--shop-text)' }} />
            </button>
          </div>
          <p className="mt-2 text-[11px] font-semibold tabular-nums" style={{ color: 'var(--shop-muted)' }}>
            {done}/{total} articles achetés · {pct}%
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/5">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: TEAL }} />
          </div>
          {/* Mode guidé */}
          <button onClick={() => void toggleGuided()} className="mt-2.5 flex w-full items-center justify-between rounded-xl bg-white px-3 py-2.5" style={{ boxShadow: CARD_SHADOW }}>
            <span className="flex items-center gap-2 text-xs font-semibold">
              <MapPin className="h-3.5 w-3.5" style={{ color: PURPLE }} />
              Mode guidé <span style={{ color: 'var(--shop-muted)', fontWeight: 400 }}>— surligne le prochain article</span>
            </span>
            <span className={`relative h-5 w-9 rounded-full transition-colors ${activeList?.guidedMode ? '' : 'bg-black/10'}`} style={activeList?.guidedMode ? { background: PURPLE } : undefined}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${activeList?.guidedMode ? 'left-[18px]' : 'left-0.5'}`} />
            </span>
          </button>
        </div>

        {!activeList || items.length === 0 ? (
          <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white" style={{ boxShadow: CARD_SHADOW }}>
              <ShoppingCart className="h-8 w-8" style={{ color: PURPLE }} />
            </div>
            <p className="text-sm font-bold">Votre liste est vide</p>
            <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>Ajoutez un produit manuellement ou scannez un code-barres en magasin.</p>
            <div className="mt-2 flex gap-2">
              <button onClick={() => setAddOpen(true)} className="rounded-xl px-4 py-2.5 text-xs font-bold text-white" style={{ background: PURPLE }}>
                Ajouter un produit
              </button>
              <button onClick={() => go('scanner')} className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold" style={{ color: PURPLE, boxShadow: CARD_SHADOW }}>
                Scanner
              </button>
            </div>
          </div>
        ) : (
          <ul className="space-y-2 px-4 pt-3">
            {items.map((item) => {
              const isNext = nextItem?.id === item.id;
              return (
                <li
                  key={item.id}
                  className={`rounded-[18px] bg-white transition-all ${isNext ? 'border-2' : 'border border-black/5'}`}
                  style={{
                    boxShadow: CARD_SHADOW,
                    ...(isNext ? { borderColor: PURPLE, background: '#EDE9FE' } : {}),
                  }}
                >
                  <div className="flex items-center gap-3 px-3 py-3">
                    {/* Case à cocher — remplie teal + check blanc (spec) */}
                    <button
                      onClick={() => void toggleItem(item)}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-all ${item.isChecked ? 'text-white' : ''}`}
                      style={item.isChecked ? { background: TEAL, borderColor: TEAL } : { borderColor: isNext ? PURPLE : '#D1D5DB' }}
                      aria-label={item.isChecked ? `Décocher ${item.productName}` : `Cocher ${item.productName}`}
                      aria-checked={item.isChecked}
                      role="checkbox"
                    >
                      {item.isChecked && <Check className="h-4 w-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isNext && (
                          <span className="flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white" style={{ background: PURPLE }}>
                            📍 Prochain
                          </span>
                        )}
                        <p className={`truncate text-sm font-bold ${item.isChecked ? 'text-[#9CA3AF] line-through' : ''}`}>
                          {item.productName}
                        </p>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] tabular-nums" style={{ color: 'var(--shop-muted)' }}>
                          {item.quantity} × {fmt(item.priceCents)}
                        </span>
                        {(item.aisle || item.category) && (
                          <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[9px] font-semibold" style={{ color: 'var(--shop-muted)' }}>
                            Rayon {(item.aisle ?? item.category ?? '').charAt(0).toUpperCase()}{(item.aisle ?? item.category ?? '').slice(1)}
                          </span>
                        )}
                        {item.checkedBy && item.isChecked && (
                          <span className="text-[9px]" style={{ color: TEAL }}>✓ {item.checkedBy}</span>
                        )}
                      </div>
                    </div>
                    {/* Prix à droite — teal si connu, gris sinon (spec) */}
                    <span className="shrink-0 text-sm font-extrabold tabular-nums" style={{ color: item.priceCents > 0 ? '#0d9488' : '#9CA3AF' }}>
                      {item.priceCents > 0 ? fmt(item.priceCents * item.quantity) : 'prix ?'}
                    </span>
                    {!item.isChecked && (
                      <div className="flex shrink-0 flex-col">
                        <button onClick={() => void moveItem(item, 'up')} className="p-0.5" aria-label="Monter"><ArrowUp className="h-3 w-3" style={{ color: 'var(--shop-muted)' }} /></button>
                        <button onClick={() => void moveItem(item, 'down')} className="p-0.5" aria-label="Descendre"><ArrowDown className="h-3 w-3" style={{ color: 'var(--shop-muted)' }} /></button>
                      </div>
                    )}
                    <button onClick={() => void deleteItem(item)} className="shrink-0 p-1" aria-label={`Supprimer ${item.productName}`}>
                      <Trash2 className="h-4 w-4" style={{ color: '#DC2626' }} />
                    </button>
                  </div>
                </li>
              );
            })}

            {/* Total estimé */}
            <li className="flex items-center justify-between rounded-[18px] bg-white px-4 py-3" style={{ boxShadow: CARD_SHADOW }}>
              <span className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--shop-muted)' }}>Total estimé</span>
              <span className="text-lg font-extrabold tabular-nums">{fmt(estimatedTotal)}</span>
            </li>

            {/* Bouton secondaire bas de liste (spec) */}
            <li>
              <button
                onClick={() => setAddOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-[18px] border-2 border-dashed py-3.5 text-sm font-bold transition-transform active:scale-[0.99]"
                style={{ borderColor: PURPLE, color: PURPLE }}
              >
                <Plus className="h-4 w-4" /> Ajouter un article manuellement
              </button>
            </li>
          </ul>
        )}

        {/* Astuce mode guidé (spec) */}
        {activeList?.guidedMode && uncheckedCount > 1 && (
          <p className="px-6 pt-2 text-center text-[11px]" style={{ color: 'var(--shop-muted)' }}>
            💡 Astuce : suivez l'ordre pour ne rien oublier (vous pouvez passer un article)
          </p>
        )}

        {/* Ajout manuel repliable */}
        {addOpen && (
          <div className="mx-4 mt-3 rounded-[18px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-bold">Ajouter un produit</p>
              <button onClick={() => setAddOpen(false)} aria-label="Fermer"><X className="h-4 w-4" style={{ color: 'var(--shop-muted)' }} /></button>
            </div>
            <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Nom du produit"
              className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div className="flex items-center rounded-xl border border-black/10">
                <button onClick={() => setAddQty((q) => Math.max(1, q - 1))} className="px-2.5 py-2.5" aria-label="Moins"><Minus className="h-3.5 w-3.5" /></button>
                <span className="flex-1 text-center text-sm font-bold tabular-nums">{addQty}</span>
                <button onClick={() => setAddQty((q) => q + 1)} className="px-2.5 py-2.5" aria-label="Plus"><Plus className="h-3.5 w-3.5" /></button>
              </div>
              <select value={addUnit} onChange={(e) => setAddUnit(e.target.value)} className="rounded-xl border border-black/10 px-2 text-sm outline-none">
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <input value={addPrice} onChange={(e) => setAddPrice(e.target.value)} inputMode="decimal" placeholder="Prix F"
                className="rounded-xl border border-black/10 px-3 text-sm tabular-nums outline-none focus:border-[#6B46C1]" />
            </div>
            <select value={addCat} onChange={(e) => setAddCat(e.target.value)} className="mt-2 w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button onClick={() => void submitAddManual()} className="mt-3 w-full rounded-xl py-2.5 text-sm font-bold text-white" style={{ background: PURPLE }}>
              Ajouter à la liste
            </button>
          </div>
        )}

        {/* CTA flottant — rond 56 px bottom-right (spec) + clôture si tout coché
            v51 — CLÔTURE EN SCAN DIRECT : le bouton vert apparaît dès qu'AU
            MOINS UN article est acheté (coché) — plus besoin que TOUTE la
            liste soit cochée (c'était impossible en scan direct sans liste
            préparée). Les articles non achetés restent dans la liste. */}
        <div className="sticky bottom-20 z-20 mt-4 px-4" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {allDone ? (
            <button
              onClick={() => go('close')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
              style={{ background: 'linear-gradient(135deg, #10B981, #059669)', boxShadow: '0 8px 24px rgba(16,185,129,0.35)' }}
            >
              <Sparkles className="h-5 w-5" /> 🎉 Clôturer la session
            </button>
          ) : done > 0 ? (
            <div className="flex items-center gap-3">
              <button
                onClick={() => go('scanner')}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white transition-transform active:scale-95"
                style={{ background: PURPLE, boxShadow: '0 8px 24px rgba(107,70,193,0.45)' }}
                aria-label="Scanner le prochain article"
              >
                <Camera className="h-6 w-6" />
              </button>
              <button
                onClick={() => go('close')}
                className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
                style={{ background: 'linear-gradient(135deg, #10B981, #059669)', boxShadow: '0 8px 24px rgba(16,185,129,0.35)' }}
              >
                <Sparkles className="h-5 w-5 shrink-0" /> 🧾 Clôturer la caisse ({done})
              </button>
            </div>
          ) : (
            <div className="flex justify-end">
              <button
                onClick={() => go('scanner')}
                className="flex h-14 w-14 items-center justify-center rounded-full text-white transition-transform active:scale-95"
                style={{ background: PURPLE, boxShadow: '0 8px 24px rgba(107,70,193,0.45)' }}
                aria-label="Scanner le prochain article"
              >
                <Camera className="h-6 w-6" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── SCANNER ── */
  function renderScanner() {
    return (
      <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#07050f]">
        {/* Fond image supermarché — le même visuel que le splash (v34) */}
        <img src="/smartshop/splash.webp" alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25" />
        <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(7,5,15,0.9) 0%, rgba(7,5,15,0.5) 45%, rgba(7,5,15,0.95) 100%)' }} />
        <div className="relative z-[1] flex flex-1 flex-col">
        {/* En-tête sombre */}
        <div className="flex items-center justify-between px-4 pb-2 pt-5">
          <button onClick={() => go('list')} className="flex items-center gap-1 text-sm font-semibold text-white/80">
            <ChevronLeft className="h-5 w-5" /> Liste
          </button>
          <p className="text-sm font-bold text-white">Scanner</p>
          <button onClick={() => void toggleTorch()} className="flex items-center gap-1 text-xs font-semibold text-white/80" aria-label="Torche">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 ${torchOn ? 'text-[#22E3C0]' : ''}`} aria-hidden="true">
              <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6" /><path d="M10 22h4" />
            </svg>
            Torche
          </button>
        </div>

        {/* Zone caméra + cadre 4 coins blancs (spec) */}
        {scanMode === 'photo' ? (
          <div className="mx-auto mt-2 w-full max-w-[420px] px-4">
            <button
              onClick={() => photoInputRef.current?.click()}
              className="flex min-h-[300px] w-full flex-col items-center justify-center gap-3 rounded-[24px] border border-white/10 bg-white/[0.05] px-6 text-center"
            >
              <ImageIcon className="h-8 w-8 text-white/40" />
              <p className="text-sm font-bold text-white">Importer une photo</p>
              <p className="text-xs text-white/55">
                Choisissez une photo du code-barres (galerie ou appareil) — la détection est automatique.
              </p>
            </button>
          </div>
        ) : (
        <div className="relative mx-auto mt-2 w-full max-w-[420px] flex-1 px-4">
          <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-black/40">
            <div id="shop-scan-region" className="min-h-[300px] w-full [&_video]:!w-full [&_video]:!object-cover" />
            {camStatus !== 'running' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#07050f]/90 px-6 text-center">
                {camStatus === 'starting' ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin" style={{ color: TEAL }} />
                    <p className="text-xs text-white/60">Ouverture de la caméra…</p>
                  </>
                ) : (
                  <>
                    <Camera className="h-8 w-8 text-white/40" />
                    {/* v36 — cause précise + bouton Réessayer : plus d'écran mort */}
                    <p className="text-xs leading-relaxed text-white/60">
                      {camError || 'Caméra indisponible ici — tapez le code sous le code-barres, ou importez une photo.'}
                    </p>
                    <button
                      onClick={() => setScanRetryKey((k) => k + 1)}
                      className="rounded-full px-5 py-2 text-[11px] font-extrabold transition-transform active:scale-95"
                      style={{ background: TEAL, color: '#053734', boxShadow: '0 4px 14px rgba(34,227,192,0.4)' }}
                    >
                      Réessayer
                    </button>
                  </>
                )}
              </div>
            )}
            {/* Cadre de visée — 4 coins blancs arrondis + ligne laser teal (spec) */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
              <div className={`relative h-[160px] w-[240px] rounded-xl transition-colors duration-200 ${flash === 'ok' ? 'bg-white/80' : flash === 'err' ? 'bg-red-500/20' : ''}`}
                style={flash === null ? { border: '2px solid rgba(255,255,255,0.28)' } : undefined}>
                {[['-top-px -left-px', 'border-t-2 border-l-2 rounded-tl-xl'], ['-top-px -right-px', 'border-t-2 border-r-2 rounded-tr-xl'], ['-bottom-px -left-px', 'border-b-2 border-l-2 rounded-bl-xl'], ['-bottom-px -right-px', 'border-b-2 border-r-2 rounded-br-xl']].map(([pos, cls], i) => (
                  <span key={i} className={`absolute h-6 w-6 ${pos} ${cls}`} style={{ borderColor: flash === 'err' ? '#EF4444' : '#FFFFFF' }} />
                ))}
                {flash === null && (
                  <motion.div
                    className="absolute left-2 right-2 h-0.5 rounded-full"
                    style={{ background: TEAL, opacity: 0.8 }}
                    initial={{ top: 10 }}
                    animate={{ top: ['10px', '140px', '10px'] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}
                  />
                )}
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-white/60">
            Placez le code-barres dans le cadre — le ding-dong confirme chaque scan
          </p>
        </div>
        )}

        {/* Toggle Scanner/Photo (spec) */}
        <div className="mx-auto mt-3 flex w-full max-w-[420px] gap-2 px-4">
          {(['scan', 'photo'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setScanMode(m)}
              className="flex-1 rounded-xl py-2 text-[11px] font-extrabold uppercase tracking-widest transition-colors"
              style={scanMode === m ? { background: TEAL, color: '#053734' } : { background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.55)' }}
              aria-pressed={scanMode === m}
            >
              {m === 'scan' ? 'Scanner' : 'Photo'}
            </button>
          ))}
        </div>

        {/* Saisie manuelle + photo */}
        <div className="mt-4 px-5 pb-8">
          <div className="flex gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3">
              <Keyboard className="h-4 w-4 text-white/40" />
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleCodeRef.current(manualCode);
                    setManualCode('');
                  }
                }}
                inputMode="numeric"
                placeholder="Code EAN manuel…"
                className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/35"
                aria-label="Code-barres manuel"
              />
            </div>
            <button
              onClick={() => photoInputRef.current?.click()}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white/70"
              aria-label="Importer une photo"
            >
              <ImageIcon className="h-5 w-5" />
            </button>
            <button
              onClick={() => {
                handleCodeRef.current(manualCode);
                setManualCode('');
              }}
              className="rounded-xl px-4 text-sm font-bold text-white"
              style={{ background: PURPLE }}
            >
              Go
            </button>
          </div>
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void onPhotoPicked(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        </div>
      </div>
    );
  }

  /* ── FICHE PRODUIT ── */
  function renderProduct() {
    if (!product || !product.product) return null;
    const p = product.product;
    const known = product.lastPriceCents ?? 0;
    return (
      <div className="pb-6">
        {/* En-tête — retour + partage + favori (spec) */}
        <div className="flex items-center justify-between px-4 pb-3 pt-5">
          <button onClick={() => go('scanner')} className="flex items-center gap-1 text-sm font-semibold" style={{ color: 'var(--shop-muted)' }}>
            <ChevronLeft className="h-5 w-5" /> Scanner
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void shareProduct()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white"
              style={{ boxShadow: CARD_SHADOW }}
              aria-label="Partager"
            >
              <Share2 className="h-4 w-4" style={{ color: 'var(--shop-text)' }} />
            </button>
            <button
              onClick={() => void toggleProductFavorite()}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white"
              style={{ boxShadow: CARD_SHADOW }}
              aria-label={product.isFavorite ? 'Déjà en favori' : 'Ajouter aux favoris'}
            >
              <Star className="h-4 w-4" fill={product.isFavorite ? '#F59E0B' : 'none'} style={{ color: product.isFavorite ? '#F59E0B' : 'var(--shop-text)' }} />
            </button>
          </div>
        </div>

        {/* Image 1:1 — badges Favori / hausse prix (spec) */}
        <div className="relative mx-4 overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: CARD_SHADOW }}>
          {p.imageUrl ? (
            <img src={p.imageUrl} alt={p.name} className="h-52 w-full object-contain p-3" />
          ) : (
            <div className="flex h-52 items-center justify-center bg-[#F9FAFB]">
              <Package className="h-12 w-12" style={{ color: '#D1D5DB' }} />
            </div>
          )}
          {product.isFavorite && (
            <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-extrabold shadow" style={{ color: '#F59E0B' }}>
              🥇 Favori
            </span>
          )}
          {product.alert && (
            <span className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white shadow" style={{ background: '#EF4444' }}>
              ⚠️ +{product.alert.changePercent} %
            </span>
          )}
        </div>

        {/* Nom + marque */}
        <div className="px-4 pt-4">
          <h1 className="text-lg font-extrabold leading-snug tracking-tight">{p.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {p.brand && <span className="text-xs font-semibold" style={{ color: 'var(--shop-muted)' }}>{p.brand}</span>}
            <CategoryChip cat={p.category} />
            {p.source === 'openfoodfacts' && (
              <span className="rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[9px] font-bold" style={{ color: '#0d9488' }}>
                OpenFoodFacts
              </span>
            )}
          </div>
        </div>

        {/* Carte prix — 💰 32 px teal (spec) */}
        <div className="mx-4 mt-4 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--shop-muted)' }}>Prix connu</p>
              <p className="text-[32px] font-extrabold leading-none tabular-nums" style={{ color: '#0d9488' }}>
                {known ? `💰 ${fmt(known)}` : '—'}
              </p>
            </div>
            <button onClick={() => { setPriceModalOpen(true); setPriceModalValue(''); }}
              className="rounded-xl bg-[#F3F0FF] px-3 py-2 text-[11px] font-bold" style={{ color: PURPLE }}>
              {known ? 'Nouveau prix ?' : 'Saisir le prix'}
            </button>
          </div>
          {product.changePercent !== null && (
            <p className={`mt-2 text-xs font-bold ${product.changePercent > 0 ? 'text-[#DC2626]' : product.changePercent < 0 ? 'text-[#10B981]' : ''}`}
              style={product.changePercent === 0 ? { color: 'var(--shop-muted)' } : undefined}>
              {product.changePercent > 0 ? '↑' : product.changePercent < 0 ? '↓' : ''} {Math.abs(product.changePercent)} % vs passage précédent
            </p>
          )}
          {/* Alerte hausse ≥ 10 % */}
          {product.alert && (
            <div className="mt-3 flex items-start gap-2 rounded-xl p-3" style={{ background: '#FFF3EF' }}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: CORAL }} />
              <div>
                <p className="text-xs font-extrabold" style={{ color: CORAL }}>
                  Hausse de {product.alert.changePercent} % détectée
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                  {fmt(product.alert.oldPriceCents)} → {fmt(product.alert.newPriceCents)} · Amina vous prévient de suivre ce prix.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Historique de prix */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <p className="mb-2 text-xs font-extrabold uppercase tracking-widest" style={{ color: 'var(--shop-muted)' }}>Historique des prix</p>
          <Sparkline points={product.priceHistory} />
        </div>

        {/* Scores — 2 cards côte à côte (spec) */}
        <div className="mx-4 mt-3 grid grid-cols-2 gap-3">
          <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--shop-muted)' }}>NutriScore</p>
            {p.nutriscore ? (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <NutriChip grade={p.nutriscore} />
                  <span className="text-xs font-extrabold">{SCORE_LABELS[p.nutriscore.toLowerCase()] ?? ''}</span>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/5">
                  <div className="h-full rounded-full" style={{ width: `${scoreWidth(p.nutriscore)}%`, background: NUTRI_COLORS[p.nutriscore.toLowerCase()] ?? '#9CA3AF' }} />
                </div>
              </>
            ) : (
              <p className="mt-2 text-xs" style={{ color: 'var(--shop-muted)' }}>Non disponible</p>
            )}
          </div>
          <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--shop-muted)' }}>EcoScore</p>
            {p.ecoscore ? (
              <>
                <div className="mt-2 flex items-center gap-2">
                  <NutriChip grade={p.ecoscore} />
                  <span className="text-xs font-extrabold">{SCORE_LABELS[p.ecoscore.toLowerCase()] ?? ''}</span>
                </div>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/5">
                  <div className="h-full rounded-full" style={{ width: `${scoreWidth(p.ecoscore)}%`, background: NUTRI_COLORS[p.ecoscore.toLowerCase()] ?? '#9CA3AF' }} />
                </div>
              </>
            ) : (
              <p className="mt-2 text-xs" style={{ color: 'var(--shop-muted)' }}>Non disponible</p>
            )}
          </div>
        </div>

        {/* Ingrédients + allergènes (badges rouges — spec) */}
        {(p.ingredients || p.allergens) && (
          <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            {p.ingredients && (
              <details>
                <summary className="cursor-pointer text-xs font-bold" style={{ color: 'var(--shop-text)' }}>📝 Ingrédients</summary>
                <p className="mt-1 text-[11px] leading-relaxed" style={{ color: 'var(--shop-muted)' }}>{p.ingredients}</p>
              </details>
            )}
            {p.allergens && (
              <div className="mt-2">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wide" style={{ color: CORAL }}>Allergènes</p>
                <div className="flex flex-wrap gap-1">
                  {p.allergens.split(/[,.]/).map((a) => a.trim()).filter(Boolean).map((a) => (
                    <span key={a} className="rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: '#EF4444' }}>
                      {a}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Suggestion péremption (spec — règles par catégorie) */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <p className="text-sm font-extrabold">📅 Date de péremption suggérée</p>
          <p className="mt-1 text-lg font-extrabold" style={{ color: PURPLE }}>{suggestedExpDate}</p>
          <p className="mt-1 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
            Pré-remplie selon la catégorie : <b>{expRule.label}</b> — ajustable à l'étape frigo de la clôture.
          </p>
        </div>

        {/* Quantité */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between rounded-xl border border-black/10 px-2">
              <button onClick={() => setPQty((q) => Math.max(1, q - 1))} className="px-2 py-3" aria-label="Moins"><Minus className="h-4 w-4" /></button>
              <span className="text-base font-extrabold tabular-nums">{pQty}</span>
              <button onClick={() => setPQty((q) => q + 1)} className="px-2 py-3" aria-label="Plus"><Plus className="h-4 w-4" /></button>
            </div>
            <select value={pUnit} onChange={(e) => setPUnit(e.target.value)} className="rounded-xl border border-black/10 px-3 text-sm outline-none">
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
          {!known && (
            <div className="mt-3">
              <label className="mb-1 block text-[11px] font-bold" style={{ color: CORAL }}>
                Premier scan — saisissez le prix constaté (F)
              </label>
              <input value={pPrice} onChange={(e) => setPPrice(e.target.value)} inputMode="decimal" placeholder="Ex. 1250"
                className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm font-bold tabular-nums outline-none focus:border-[#6B46C1]" />
            </div>
          )}
        </div>

        {/* CTA collant (spec : violet 56 px ou vert si déjà dans la liste) */}
        <div className="sticky bottom-0 mt-4 px-4 pb-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}>
          {product.inList ? (
            <button
              onClick={() => void markProductBought()}
              disabled={addingProduct}
              className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
              style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}
            >
              {addingProduct ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
              ✅ Déjà dans la liste — Marquer comme acheté
            </button>
          ) : (
            <button
              onClick={() => void addProductToList()}
              disabled={addingProduct}
              className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold uppercase text-white shadow-xl transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}
            >
              {addingProduct ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
              ➕ Ajouter à la liste
            </button>
          )}
        </div>
      </div>
    );
  }

  /* ── HISTORIQUE ── */
  function renderHistory() {
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button onClick={() => go('home')} aria-label="Retour"><ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} /></button>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Historique</h1>
            <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>
              {data?.stats.monthSessions ?? 0} course(s) ce mois · {fmt(data?.stats.monthTotalCents ?? 0)} dépensés
            </p>
          </div>
        </div>

        {!data?.sessions.length ? (
          <div className="flex flex-col items-center gap-3 py-14 text-center">
            <History className="h-10 w-10" style={{ color: '#D1D5DB' }} />
            <p className="text-sm font-bold">Aucune session clôturée</p>
            <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>Vos tickets apparaîtront ici après chaque courses terminées.</p>
          </div>
        ) : (
          <div className="relative space-y-3 border-l-2 border-black/5 pl-4">
            {data.sessions.map((s) => (
              <div key={s.id} className="relative">
                <span className="absolute -left-[22px] top-4 h-2.5 w-2.5 rounded-full border-2 border-white" style={{ background: TEAL }} />
                <button
                  onClick={() => {
                    setReceiptModal({
                      ticketId: `#${s.id.slice(0, 8).toUpperCase()}`,
                      householdName: null,
                      buyerName: null,
                      storeName: s.storeName,
                      lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents })),
                      totalCents: s.totalCents,
                      currency: 'XOF',
                      createdAt: s.closedAt ? new Date(s.closedAt) : new Date(),
                    });
                  }}
                  className="w-full rounded-[18px] bg-white p-4 text-left transition-transform active:scale-[0.99]"
                  style={{ boxShadow: CARD_SHADOW }}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-extrabold">🧾 {fmtDateTime(s.closedAt)}</p>
                      <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>
                        {s.items.length} article(s){s.storeName ? ` · ${s.storeName}` : ''}
                      </p>
                    </div>
                    <p className="text-lg font-extrabold tabular-nums" style={{ color: '#0d9488' }}>{fmt(s.totalCents)}</p>
                  </div>
                  {fridgeCountForSession(s) > 0 && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[10px] font-bold" style={{ color: '#0d9488' }}>
                      🧊 {fridgeCountForSession(s)} produit(s) au frigo
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.items.slice(0, 4).map((i, idx) => (
                      <span key={idx} className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold" style={{ color: 'var(--shop-muted)' }}>
                        {i.name.length > 18 ? `${i.name.slice(0, 17)}…` : i.name}
                      </span>
                    ))}
                    {s.items.length > 4 && (
                      <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold" style={{ color: 'var(--shop-muted)' }}>
                        +{s.items.length - 4}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  onClick={() => void recreateFromSession(s)}
                  className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-[11px] font-bold"
                  style={{ color: CORAL, boxShadow: CARD_SHADOW }}
                >
                  <RefreshCw className="h-3 w-3" /> Recréer cette liste
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ── FAVORIS ── */
  function renderFavorites() {
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => go('home')} aria-label="Retour"><ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} /></button>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">Favoris</h1>
              <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>{data?.favorites.length ?? 0} produit(s) récurrents</p>
            </div>
          </div>
          {data?.favorites.length ? (
            <button onClick={() => void addAllFavorites()} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold text-white" style={{ background: PURPLE }}>
              <ShoppingCart className="h-3.5 w-3.5" /> Tout ajouter à la liste
            </button>
          ) : null}
        </div>

        {/* Ajout */}
        <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex gap-2">
            <input value={favName} onChange={(e) => setFavName(e.target.value)} placeholder="Ex. Huile de palme"
              className="flex-1 rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            <button onClick={() => void addFavorite()} className="rounded-xl px-4 text-sm font-bold text-white" style={{ background: PURPLE }} aria-label="Ajouter le favori">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select value={favCat} onChange={(e) => setFavCat(e.target.value)} className="rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={favUnit} onChange={(e) => setFavUnit(e.target.value)} className="rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>

        {/* Liste */}
        <div className="mt-3 space-y-2">
          {!data?.favorites.length && (
            <p className="py-8 text-center text-xs" style={{ color: 'var(--shop-muted)' }}>
              Vos achats récurrents (huile, riz, sucre…) gagneront un bouton 1-clic ici.
            </p>
          )}
          {data?.favorites.map((f) => {
            const c = CAT_COLORS[f.category] ?? '#6B7280';
            const st = favStats(f.name);
            return (
              <div key={f.id} className="flex items-center gap-3 rounded-[18px] bg-white px-3 py-3" style={{ boxShadow: CARD_SHADOW }}>
                {/* Miniature produit 60×60 (emoji catégorie) */}
                <div className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: `${c}1A` }} aria-hidden="true">
                  {CAT_EMOJIS[f.category] ?? '🛒'}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{f.name}</p>
                  <p className="text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                    {st.count > 0 ? (
                      <>
                        Acheté {st.count} fois{st.intervalDays ? ` · Tous les ${st.intervalDays} jours` : ''}
                        {st.avgCents ? <span className="font-bold" style={{ color: '#0d9488' }}> · Moy. {fmt(st.avgCents)}</span> : null}
                      </>
                    ) : (
                      <>{f.category} · {f.unit}</>
                    )}
                  </p>
                </div>
                <button
                  onClick={() => {
                    let list = activeList;
                    if (!list) {
                      void createList('Mes courses').then((l) => {
                        if (l) void shopApi('add-item', { listId: l.id, name: f.name, quantity: 1, unit: f.unit, category: f.category }).then(() => refresh());
                      });
                      toast.success('Liste créée, favori ajouté');
                      return;
                    }
                    void shopApi('add-item', { listId: list.id, name: f.name, quantity: 1, unit: f.unit, category: f.category })
                      .then(() => { playLoudPop(); toast.success(`« ${f.name} » ajouté à la liste`); void refresh(); })
                      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ajout impossible'));
                  }}
                  className="rounded-xl bg-[#F3F0FF] p-2" aria-label={`Ajouter ${f.name} à la liste`}
                >
                  <Plus className="h-4 w-4" style={{ color: PURPLE }} />
                </button>
                <button onClick={() => void deleteFavorite(f.id)} className="p-1" aria-label={`Retirer ${f.name} des favoris`}>
                  <Star className="h-4 w-4" fill={CORAL} style={{ color: CORAL }} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── PROMOS — cards visuelles des promotions du foyer (spec v33) ── */
  function renderPromos() {
    const promos = data?.promos ?? [];
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button onClick={() => go('home')} aria-label="Retour">
            <ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} />
          </button>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Promos</h1>
            <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>
              {promos.length > 0 ? `${promos.length} promotion(s) en cours` : 'Promotions saisies par l\u2019admin du foyer'}
            </p>
          </div>
        </div>

        {promos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white" style={{ boxShadow: CARD_SHADOW }}>
              <Tag className="h-8 w-8" style={{ color: PURPLE }} />
            </div>
            <p className="text-sm font-bold">Aucune promo en cours</p>
            <p className="max-w-[260px] text-xs" style={{ color: 'var(--shop-muted)' }}>
              L&apos;administrateur du foyer saisit les promotions du moment depuis l&apos;écran Admin (/shop-admin) — elles apparaissent ici en temps réel.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {promos.map((p) => {
              const pct = p.oldPriceCents > 0 ? Math.round(((p.oldPriceCents - p.newPriceCents) / p.oldPriceCents) * 100) : 0;
              const expired = p.endsAt ? new Date(p.endsAt).getTime() < Date.now() : false;
              return (
                <div key={p.id} className="overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: CARD_SHADOW }}>
                  {/* Visuel : image saisie par l'admin, sinon émoji catégorie */}
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt="" className="h-24 w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-24 w-full items-center justify-center text-4xl" style={{ background: `${CAT_COLORS[p.category] ?? '#6B7280'}1A` }} aria-hidden="true">
                      {CAT_EMOJIS[p.category] ?? '🏷️'}
                    </div>
                  )}
                  <div className="p-3">
                    {pct > 0 && (
                      <span className="mb-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: pct >= 25 ? CORAL : PURPLE }}>
                        -{pct} %
                      </span>
                    )}
                    <p className="truncate text-sm font-extrabold">{p.title}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                      <Store className="h-3 w-3 shrink-0" /> {p.storeName}
                    </p>
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                      {p.oldPriceCents > 0 && (
                        <span className="text-[11px] line-through" style={{ color: 'var(--shop-muted)' }}>{fmt(p.oldPriceCents)}</span>
                      )}
                      <span className="text-base font-extrabold tabular-nums" style={{ color: '#0d9488' }}>{fmt(p.newPriceCents)}</span>
                    </div>
                    {p.note && <p className="mt-1 line-clamp-2 text-[10px]" style={{ color: 'var(--shop-muted)' }}>{p.note}</p>}
                    {p.endsAt && !expired && (
                      <p className="mt-1 text-[10px] font-bold" style={{ color: CORAL }}>
                        Jusqu&apos;au {new Date(p.endsAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                      </p>
                    )}
                    <button
                      onClick={() => void addPromoToList(p)}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-extrabold text-white transition-transform active:scale-[0.98]"
                      style={{ background: PURPLE }}
                      aria-label={`Ajouter ${p.title} à la liste`}
                    >
                      <Plus className="h-3.5 w-3.5" /> Ajouter à la liste
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="mt-5 text-center text-[11px]" style={{ color: 'var(--shop-muted)' }}>
          Amina vous signale les meilleures réductions à l&apos;ouverture de cet onglet.
        </p>
      </div>
    );
  }

  /* ── ITINÉRAIRE — carte réelle + magasins OSM + géofencing (spec v33) ── */
  function renderItinerary() {
    const gmapsUrl = userPos
      ? `https://www.google.com/maps/dir/?api=1&origin=${userPos.lat},${userPos.lng}&travelmode=driving`
      : 'https://www.google.com/maps';
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => go('home')} aria-label="Retour">
              <ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} />
            </button>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">Itinéraire</h1>
              <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>
                Supermarchés réels autour de vous · OpenStreetMap
              </p>
            </div>
          </div>
          <button
            onClick={locateMe}
            className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-bold text-white"
            style={{ background: PURPLE }}
            aria-label="Actualiser ma position"
          >
            <Navigation className="h-3.5 w-3.5" /> Ma position
          </button>
        </div>

        {/* État de géolocalisation */}
        {geoStatus === 'locating' && (
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-white p-5 text-sm" style={{ boxShadow: CARD_SHADOW }}>
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: TEAL }} /> Localisation en cours…
          </div>
        )}
        {geoStatus === 'denied' && (
          <div className="flex items-start gap-2 rounded-2xl bg-[#FFF3EF] p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: CORAL }} />
            <p className="text-xs" style={{ color: 'var(--shop-text)' }}>
              {placesError ?? 'Position indisponible'} —{' '}
              <button onClick={locateMe} className="font-extrabold underline" style={{ color: PURPLE }}>
                Réessayer
              </button>
            </p>
          </div>
        )}
        {placesError && geoStatus === 'ready' && (
          <div className="flex items-start gap-2 rounded-2xl bg-[#FFF3EF] p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: CORAL }} />
            <p className="text-xs" style={{ color: 'var(--shop-text)' }}>{placesError}</p>
          </div>
        )}

        {/* Carte réelle (Leaflet + tuiles OpenStreetMap) */}
        {userPos && (
          <div className="overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: CARD_SHADOW }}>
            <div ref={mapDivRef} className="h-[240px] w-full" style={{ background: '#E5E7EB' }} aria-label="Carte des supermarchés proches" />
            <a
              href={gmapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 border-t border-black/5 py-3 text-xs font-extrabold"
              style={{ color: PURPLE }}
            >
              <ExternalLink className="h-4 w-4" /> Ouvrir dans Google Maps
            </a>
          </div>
        )}

        {/* Géofencing — rappel du comportement */}
        {userPos && (
          <p className="mt-3 flex items-start gap-1.5 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
            <Bell className="mt-0.5 h-3 w-3 shrink-0" />
            Amina vous prévient quand vous êtes à ~5 minutes d&apos;un magasin (notification une seule fois par magasin).
          </p>
        )}

        {/* Liste des magasins triés par distance */}
        <div className="mt-3 space-y-2">
          {/* Supermarchés du foyer saisis par l'admin (lat/lng — v35) :
              épingle en priorité avec badge « Votre magasin », triés par
              distance réelle si la position est connue. */}
          {(() => {
            const stores = [...supermarkets].sort((a, b) => {
              /* Sans position : l'ordre serveur (isDefault d'abord) est conservé ;
                 avec position : tri par distance réelle haversine. */
              if (!userPos) return 0;
              return haversineM(userPos.lat, userPos.lng, a.lat, a.lng) - haversineM(userPos.lat, userPos.lng, b.lat, b.lng);
            });
            if (!stores.length) return null;
            return (
              <>
                <p className="flex items-center gap-1.5 px-1 pt-1 text-[11px] font-extrabold uppercase tracking-wide" style={{ color: PURPLE }}>
                  <Store className="h-3.5 w-3.5" /> Vos supermarchés
                </p>
                {stores.map((s) => {
                  const dM = userPos ? haversineM(userPos.lat, userPos.lng, s.lat, s.lng) : null;
                  return (
                    <div key={s.id} className="flex items-center gap-3 rounded-[18px] bg-white px-3 py-3 ring-1 ring-[#6B46C1]/25" style={{ boxShadow: CARD_SHADOW }}>
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: 'rgba(34,227,192,0.14)' }} aria-hidden="true">
                        <Store className="h-5 w-5" style={{ color: '#0d9488' }} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-sm font-bold">
                          {s.name}
                          <span className="shrink-0 rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[9px] font-extrabold" style={{ color: '#0d9488' }}>
                            VOTRE MAGASIN
                          </span>
                        </p>
                        <p className="truncate text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                          {s.address ? `${s.address} · ` : ''}
                          {dM !== null
                            ? `${dM < 1000 ? `${dM} m` : `${(dM / 1000).toFixed(1)} km`}`
                            : 'Itinéraire Google Maps'}
                        </p>
                      </div>
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=driving`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F3F0FF] px-2.5 py-2 text-[10px] font-extrabold"
                        style={{ color: PURPLE }}
                        aria-label={`Itinéraire vers ${s.name}`}
                      >
                        <Navigation className="h-3.5 w-3.5" /> Y aller
                      </a>
                    </div>
                  );
                })}
              </>
            );
          })()}
          {placesLoading && (
            <div className="flex items-center justify-center gap-2 rounded-[18px] bg-white p-4 text-xs" style={{ boxShadow: CARD_SHADOW }}>
              <Loader2 className="h-4 w-4 animate-spin" style={{ color: TEAL }} /> Recherche des magasins proches…
            </div>
          )}
          {!placesLoading && places && places.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-[18px] bg-white p-6 text-center" style={{ boxShadow: CARD_SHADOW }}>
              <MapPin className="h-7 w-7" style={{ color: '#D1D5DB' }} />
              <p className="text-sm font-bold">Aucun supermarché trouvé dans un rayon de 2,5 km</p>
              <p className="text-xs" style={{ color: 'var(--shop-muted)' }}>Élargissez la recherche dans Google Maps ci-dessus.</p>
            </div>
          )}
          {!placesLoading && (places ?? []).map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-[18px] bg-white px-3 py-3" style={{ boxShadow: CARD_SHADOW }}>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F3F0FF]" aria-hidden="true">
                <Store className="h-5 w-5" style={{ color: PURPLE }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{p.name}</p>
                <p className="truncate text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                  {p.kind} · {p.distM < 1000 ? `${p.distM} m` : `${(p.distM / 1000).toFixed(1)} km`}{p.address ? ` · ${p.address}` : ''}
                </p>
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex shrink-0 items-center gap-1 rounded-xl bg-[#F3F0FF] px-2.5 py-2 text-[10px] font-extrabold"
                style={{ color: PURPLE }}
                aria-label={`Itinéraire vers ${p.name}`}
              >
                <Navigation className="h-3.5 w-3.5" /> Y aller
              </a>
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ── CLÔTURE (confettis + frigo + ticket) ── */
  function renderClose() {
    /* Étape 2 : frigo rempli + ticket */
    if (closeResult) {
      const locations = [
        { key: 'frigo', label: 'Frigo', icon: <Refrigerator className="h-3.5 w-3.5" /> },
        { key: 'congelateur', label: 'Congél.', icon: <Snowflake className="h-3.5 w-3.5" /> },
        { key: 'placard', label: 'Placard', icon: <Package className="h-3.5 w-3.5" /> },
      ];
      return (
        <div className="px-4 pb-8 pt-8">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease: EASE }}
            className="flex flex-col items-center gap-3 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full" style={{ background: '#D9FBEF' }}>
              <Check className="h-10 w-10" style={{ color: '#10B981' }} strokeWidth={3} />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">🎉 Courses terminées !</h1>
            <p className="text-sm" style={{ color: 'var(--shop-muted)' }}>
              {closeResult.receipt.lines.length} article(s) · <span className="font-extrabold tabular-nums">{fmt(closeResult.receipt.totalCents)}</span>
            </p>
          </motion.div>

          {/* Frigo rempli — emplacements ajustables */}
          <div className="mt-6 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <p className="mb-1 text-sm font-extrabold">Frigo rempli automatiquement</p>
            <p className="mb-3 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
              Emplacement et date de péremption pré-remplis selon la catégorie — ajustez si besoin.
            </p>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {closeResult.fridgeItems.map((f) => (
                <div key={f.id} className="rounded-xl bg-[#F9FAFB] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold">{f.name}</p>
                    <span className="text-[10px] tabular-nums" style={{ color: 'var(--shop-muted)' }}>{f.quantity} {f.unit}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    {locations.map((loc) => (
                      <button
                        key={loc.key}
                        onClick={() => void updateFridgeItem(f.id, { location: loc.key })}
                        className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition-colors ${f.location === loc.key ? 'text-white' : 'text-[#6B7280] bg-white border border-black/10'}`}
                        style={f.location === loc.key ? { background: PURPLE } : undefined}
                      >
                        {loc.icon} {loc.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={new Date(f.expirationDate).toISOString().slice(0, 10)}
                      onChange={(e) => void updateFridgeItem(f.id, { expirationDate: e.target.value })}
                      className="ml-auto rounded-lg border border-black/10 bg-white px-2 py-1 text-[10px] tabular-nums outline-none"
                      aria-label={`Péremption de ${f.name}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Ticket (spec : 📥 télécharger · 📤 WhatsApp) */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={() => downloadTicket(closeResult.receipt)}
              className="flex items-center justify-center gap-2 rounded-xl bg-white py-3.5 text-xs font-bold" style={{ color: PURPLE, boxShadow: CARD_SHADOW }}>
              <Download className="h-4 w-4" /> 📥 Télécharger ticket
            </button>
            <button onClick={() => shareTicket(closeResult.receipt)}
              className="flex items-center justify-center gap-2 rounded-xl bg-white py-3.5 text-xs font-bold" style={{ color: '#0d9488', boxShadow: CARD_SHADOW }}>
              <MessageCircle className="h-4 w-4" /> 📤 WhatsApp
            </button>
          </div>

          <button onClick={finishClose}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}>
            <CalendarDays className="h-5 w-5" /> Retour à l'accueil
          </button>
        </div>
      );
    }

    /* Étape 1 : récapitulatif avant clôture */
    const checkedItems = activeList?.items.filter((i) => i.isChecked) ?? [];
    const uncheckedItems = activeList?.items.filter((i) => !i.isChecked) ?? [];
    const total = checkedItems.reduce((s, i) => s + i.priceCents * i.quantity, 0);
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button
            onClick={() => {
              closingRef.current = false;
              go('list');
            }}
            aria-label="Retour"
          >
            <ChevronLeft className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} />
          </button>
          <h1 className="text-xl font-extrabold tracking-tight">Clôturer la session</h1>
        </div>

        {checkedItems.length === 0 ? (
          /* v51 — rien d'acheté : les articles de la liste sont proposés
             au cochage ICI (plus de blocage « cochez au moins un article »
             sans moyen de le faire sur cet écran). */
          uncheckedItems.length > 0 ? (
            <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
              <p className="text-sm font-extrabold">Aucun article acheté pour l'instant</p>
              <p className="mt-0.5 mb-3 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
                Touchez un article pour le marquer comme acheté, puis clôturez la caisse.
              </p>
              <div className="space-y-2">
                {uncheckedItems.map((i) => (
                  <button
                    key={i.id}
                    onClick={() => void toggleItem(i)}
                    className="flex w-full items-center gap-3 rounded-xl bg-[#F9FAFB] px-3 py-2.5 text-left transition-transform active:scale-[0.99]"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2" style={{ borderColor: '#D1D5DB' }} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-sm font-bold">{i.productName}</span>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums" style={{ color: i.priceCents > 0 ? '#0d9488' : '#9CA3AF' }}>
                      {i.priceCents > 0 ? fmt(i.priceCents * i.quantity) : 'prix ?'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="py-10 text-center text-sm" style={{ color: 'var(--shop-muted)' }}>
              Cochez au moins un article acheté pour clôturer.
            </p>
          )
        ) : (
          <>
            <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--shop-muted)' }}>Magasin</label>
              <input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Ex. Auchan Liberté 6"
                className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            </div>

            <div className="mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--shop-muted)' }}>Récapitulatif</p>
              <div className="space-y-1.5">
                {checkedItems.map((i) => (
                  <div key={i.id} className="flex items-center justify-between text-sm">
                    <span className="truncate pr-2">{i.productName} × {i.quantity}</span>
                    <span className="font-bold tabular-nums">{fmt(i.priceCents * i.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-black/10 pt-3">
                <span className="text-base font-extrabold">TOTAL</span>
                <span className="text-xl font-extrabold tabular-nums" style={{ color: '#0d9488' }}>{fmt(total)}</span>
              </div>
            </div>

            <p className="mt-3 px-1 text-[11px]" style={{ color: 'var(--shop-muted)' }}>
              À la clôture : le frigo est rempli automatiquement (emplacements + péremptions), le ticket est généré et le prix des produits scannés est mémorisé.
            </p>

            {/* v51 — articles non achetés : cochables ici pour les ajouter à la clôture */}
            {uncheckedItems.length > 0 && (
              <div className="mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--shop-muted)' }}>
                  Pas encore achetés ({uncheckedItems.length}) — touchez pour cocher
                </p>
                <div className="space-y-1.5">
                  {uncheckedItems.map((i) => (
                    <button
                      key={i.id}
                      onClick={() => void toggleItem(i)}
                      className="flex w-full items-center gap-3 rounded-xl bg-[#F9FAFB] px-3 py-2.5 text-left transition-transform active:scale-[0.99]"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2" style={{ borderColor: '#D1D5DB' }} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{i.productName}</span>
                      <span className="shrink-0 text-xs font-bold tabular-nums" style={{ color: i.priceCents > 0 ? '#0d9488' : '#9CA3AF' }}>
                        {i.priceCents > 0 ? fmt(i.priceCents * i.quantity) : 'prix ?'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => void submitClose()}
              disabled={closing}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}
            >
              {closing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
              💾 Clôturer et ajouter au frigo
            </button>
          </>
        )}
      </div>
    );
  }
}

/* ── Modale générique ── */
function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-[24px] bg-white p-5 pb-8"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)' }}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-black/10" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer"><X className="h-5 w-5" style={{ color: 'var(--shop-muted)' }} /></button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}
