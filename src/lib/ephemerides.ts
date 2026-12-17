/* ═════════════════════════════════════════════════════════
   ÉPHÉMÉRIDES — « Un jour dans l'histoire » (Wikipédia FR)

   Source : API Wikimedia Feed « onthisday » (gratuite, sans clé).
   Cache mémoire partagé (TTL 6 h) pour ne frapper l'API qu'une
   fois par demi-journée quel que soit le nombre de scans.
   Fallback : liste statique si l'API est injoignable.
   ═════════════════════════════════════════════════════════ */

export interface EphemerisEvent {
  year: number;
  text: string;
}

interface CacheEntry {
  events: EphemerisEvent[];
  fetchedAt: number;
  dayKey: string;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 heures
const cache = new Map<string, CacheEntry>();

const FETCH_TIMEOUT_MS = 6000;

/* ── Fallback statique : choisi selon le jour de l'année ── */
const FALLBACK_EVENTS: EphemerisEvent[] = [
  { year: 1960, text: "indépendance du Sénégal et de plusieurs pays d'Afrique de l'Ouest — le drapeau au vert est hissé." },
  { year: 1963, text: 'fondation de l’Organisation de l’unité africaine, ancêtre de l’Union africaine, à Addis-Abeba.' },
  { year: 1889, text: 'inauguration de la tour Eiffel à Paris, plus haute structure du monde pendant 41 ans.' },
  { year: 1969, text: 'premier pas de l’Homme sur la Lune, diffusé en direct dans le monde entier.' },
  { year: 1994, text: 'fin de l’apartheid en Afrique du Sud : Nelson Mandela devient président.' },
  { year: 1985, text: 'Live Aid, plus grand concert caritatif de l’histoire, réunit 1,5 milliard de téléspectateurs.' },
  { year: 1928, text: 'Alexander Fleming découvre la pénicilline, première véritable utilisation d’un antibiotique.' },
  { year: 1955, text: 'Rosa Parks refuse de céder sa place dans un bus à Montgomery : le mouvement des droits civiques s’embrase.' },
];

function dayKey(date: Date): string {
  return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Trie par notoriété (présence de pages Wikipédia liées) puis ancienneté. */
function rank(events: Array<{ year: number; text: string; pages?: unknown[] }>): EphemerisEvent[] {
  return events
    .map((e) => ({ year: e.year, text: e.text, score: (e.pages?.length ?? 0) }))
    .sort((a, b) => b.score - a.score || a.year - b.year)
    .slice(0, 5)
    .map(({ year, text }) => ({ year, text }));
}

/**
 * 5 faits historiques du jour (jour et mois courants).
 * Ne lève jamais : renvoie le fallback en cas d'échec.
 */
export async function getEphemerides(date = new Date()): Promise<EphemerisEvent[]> {
  const key = dayKey(date);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.fetchedAt < CACHE_TTL_MS && hit.dayKey === key) return hit.events;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(
      `https://api.wikimedia.org/feed/v1/wikipedia/fr/onthisday/events/${key}`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'MaellisApp/1.0 (portail familial)' },
        next: { revalidate: 3600 },
      } as RequestInit,
    );
    clearTimeout(timer);
    if (!res.ok) throw new Error(`wikimedia ${res.status}`);
    const data = (await res.json()) as {
      events?: Array<{ year: number; text: string; pages?: unknown[] }>;
    };
    const events = rank(data.events ?? []);
    if (!events.length) throw new Error('vide');
    cache.set(key, { events, fetchedAt: now, dayKey: key });
    return events;
  } catch {
    // Fallback déterministe selon le jour de l'année
    const idx = Math.floor(
      (date.getTime() - new Date(date.getFullYear(), 0, 0).getTime()) / 86400000,
    );
    const events = [0, 1, 2, 3].map(
      (i) => FALLBACK_EVENTS[(idx * 4 + i) % FALLBACK_EVENTS.length],
    );
    return events;
  }
}
