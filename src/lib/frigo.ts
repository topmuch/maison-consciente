/* ═══════════════════════════════════════════════════════════════
   FRIGO INTELLIGENT — helpers partagés (client + serveur)

   Catégories, dates de péremption par défaut, calcul des jours
   restants, statuts (urgent / bientôt / frais), mapping des
   catégories SmartShop → frigo et formatage français.
   ═══════════════════════════════════════════════════════════════ */

/* ── Catégories du frigo (labels FR) ── */

export const FRIGO_CATEGORIES = [
  'laitier',
  'viande',
  'fruits_legumes',
  'boulangerie',
  'conserves',
  'congele',
  'autre',
] as const;

export type FrigoCategory = (typeof FRIGO_CATEGORIES)[number];

export const FRIGO_CATEGORY_LABELS: Record<FrigoCategory, string> = {
  laitier: 'Produit laitier',
  viande: 'Viande & poisson',
  fruits_legumes: 'Fruits & légumes',
  boulangerie: 'Boulangerie',
  conserves: 'Conserves',
  congele: 'Congelé',
  autre: 'Autre',
};

/** Icône emoji par catégorie (affichage compact sans dépendance) */
export const FRIGO_CATEGORY_EMOJI: Record<FrigoCategory, string> = {
  laitier: '🥛',
  viande: '🍗',
  fruits_legumes: '🍎',
  boulangerie: '🥖',
  conserves: '🥫',
  congele: '🧊',
  autre: '📦',
};

/* ── Durées de péremption par défaut (spec : option hybride) ── */

export const FRIGO_EXPIRY_DAYS: Record<FrigoCategory, number> = {
  laitier: 7,
  viande: 3,
  fruits_legumes: 7,
  boulangerie: 2,
  conserves: 180,
  congele: 90,
  autre: 7,
};

/** Date de péremption par défaut pour une catégorie (fin de jour J+N) */
export function defaultExpiryFor(category: string, from: Date = new Date()): Date {
  const cat = (FRIGO_CATEGORIES as readonly string[]).includes(category)
    ? (category as FrigoCategory)
    : 'autre';
  const days = FRIGO_EXPIRY_DAYS[cat];
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

/* ── Emplacements ── */

export const FRIGO_LOCATIONS = ['frigo', 'congelateur', 'placard'] as const;
export type FrigoLocation = (typeof FRIGO_LOCATIONS)[number];

export const FRIGO_LOCATION_LABELS: Record<FrigoLocation, string> = {
  frigo: 'Frigo',
  congelateur: 'Congélateur',
  placard: 'Placard',
};

/* ── Unités ── */

export const FRIGO_UNITS = ['pièce', 'litre', 'kg', 'paquet'] as const;

/* ── Jours restants & statut ── */

/** Jours entiers restants avant péremption (0 = aujourd'hui, négatif = dépassé) */
export function daysLeft(expiration: Date | string, now: Date = new Date()): number {
  const exp = typeof expiration === 'string' ? new Date(expiration) : expiration;
  const startOfExp = new Date(exp.getFullYear(), exp.getMonth(), exp.getDate());
  const startOfNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((startOfExp.getTime() - startOfNow.getTime()) / (24 * 60 * 60 * 1000));
}

export type FrigoStatus = 'expired' | 'urgent' | 'soon' | 'fresh';

/** Statut d'un produit : dépassé/J-0 = urgent, J-1..J-3 = bientôt, sinon frais */
export function frigoStatus(expiration: Date | string, now: Date = new Date()): FrigoStatus {
  const d = daysLeft(expiration, now);
  if (d <= 0) return 'urgent'; // dépassé ou expire aujourd'hui
  if (d <= 3) return 'soon';
  return 'fresh';
}

/* ── Mapping catégories SmartShop → frigo ── */

/** Catégories SmartShop non alimentaires (pas d'ajout au frigo proposé) */
export function smartShopToFrigoCategory(shopCategory: string | null | undefined): FrigoCategory | null {
  const c = (shopCategory ?? '').toLowerCase().trim();
  if (!c) return 'autre';
  if (c.includes('laitier')) return 'laitier';
  if (c.includes('viande') || c.includes('poisson')) return 'viande';
  if (c.includes('légume') || c.includes('legume') || c.includes('fruit')) return 'fruits_legumes';
  if (c.includes('boulanger') || c.includes('pain')) return 'boulangerie';
  if (c.includes('conserve') || c.includes('condiment')) return 'conserves';
  if (c.includes('surgel') || c.includes('gel')) return 'congele';
  if (c.includes('hygiène') || c.includes('hygiene') || c.includes('nettoyage') || c.includes('entretien')) {
    return null; // non alimentaire — pas de frigo
  }
  return 'autre';
}

/* ── Formatage français ── */

/** Date courte française JJ/MM/AAAA */
export function shortFR(input: Date | string | number): string {
  const d = new Date(input);
  return d.toLocaleDateString('fr-FR'); // JJ/MM/AAAA
}

/** Libellé humain de la péremption : « Aujourd'hui » / « Demain » / « dans X jours » / « dépassé » */
export function expiryLabel(expiration: Date | string, now: Date = new Date()): { text: string; tone: 'red' | 'orange' | 'green' } {
  const d = daysLeft(expiration, now);
  if (d < 0) return { text: `Dépassé depuis ${-d} j`, tone: 'red' };
  if (d === 0) return { text: "Aujourd'hui", tone: 'red' };
  if (d === 1) return { text: 'Demain', tone: 'red' };
  if (d <= 3) return { text: `dans ${d} jours`, tone: 'orange' };
  return { text: `dans ${d} jours`, tone: 'green' };
}

/** Montant en FCFA depuis des centimes (convention SmartShop) */
export function centsToFcfa(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return `${Math.round(cents / 100).toLocaleString('fr-FR')} F`;
}

/* ── Notifications (cron) ── */

export interface FrigoNotifFlags {
  j3?: boolean;
  j1?: boolean;
  j0?: boolean;
}

/** Parse sûr du JSON notifications (colonne String SQLite) */
export function parseNotifFlags(raw: string | null | undefined): FrigoNotifFlags {
  try {
    const parsed = JSON.parse(raw || '{}') as FrigoNotifFlags;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/* ── Client shape partagé (API ↔ composants) ── */

export interface FrigoItemDTO {
  id: string;
  name: string;
  category: FrigoCategory;
  quantity: number;
  unit: string;
  purchaseDate: string | null;
  expirationDate: string;
  barcode: string | null;
  location: FrigoLocation;
  addedBy: string | null;
  addedFrom: string;
  estimatedPriceCents: number | null;
  consumed: boolean;
  consumedAt: string | null;
  consumedBy: string | null;
  daysLeft: number;
  status: FrigoStatus;
}

export interface FrigoStatsDTO {
  totalItems: number;
  urgentItems: number;
  expiringSoon: number;
  freshItems: number;
  consumedThisMonth: number;
  wastePreventedCents: number; // somme estimée des produits consommés (au lieu d'être jetés)
}
