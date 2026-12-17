/* ═══════════════════════════════════════════════════════
   NEWS SERVICE — Agrégation des flux RSS du foyer

   Bug 6 : les flux RSS configurés dans les réglages ne
   s'affichaient nulle part (ni scan, ni test). Ce service
   mutualise la récupération avec un cache mémoire partagé
   (scan + /api/news/headlines), TTL 15 min, timeout 5 s.
   ═══════════════════════════════════════════════════════ */

import { parseRssFeed } from '@/lib/rss-parser';

export interface NewsItem {
  title: string;
  source: string;
  sourceId: string;
  publishedAt: string | null;
}

/* ── Catalogue des sources (ids = RSS_SOURCES_LIST du panneau réglages) ── */
export const NEWS_SOURCES: Record<string, { name: string; url: string }> = {
  aps: {
    name: 'APS (Sénégal)',
    url: 'https://aps.sn/feed/',
  },
  senenews: {
    name: 'SeneNews',
    url: 'https://senenews.com/feed',
  },
  franceinfo: {
    name: 'France Info',
    url: 'https://www.francetvinfo.fr/titres.rss',
  },
  lemonde: {
    name: 'Le Monde',
    url: 'https://www.lemonde.fr/rss/une.xml',
  },
  lequipe: {
    name: "L'Équipe",
    url: 'https://www.lequipe.fr/rss/actu_actualites.xml',
  },
  leparisien: {
    name: 'Le Parisien',
    url: 'https://www.leparisien.fr/rss/index.xml',
  },
  horoscope: {
    name: 'Horoscope',
    url: 'https://www.20minutes.fr/feeds/rss-horoscope.xml',
  },
};

export const DEFAULT_NEWS_SOURCES = Object.keys(NEWS_SOURCES);

/* ── Cache mémoire partagé (module-level) ── */
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FETCH_TIMEOUT_MS = 5000;

interface CacheEntry {
  items: NewsItem[];
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry>();

/**
 * Récupère les titres des sources demandées, avec cache mémoire.
 * Les sources invalides ou en erreur sont ignorées (résilience).
 */
export async function getCachedHeadlines(
  sourceIds: string[],
  limit = 8,
): Promise<NewsItem[]> {
  const now = Date.now();
  const ids = sourceIds.filter((id) => id in NEWS_SOURCES);
  if (ids.length === 0) ids.push(...DEFAULT_NEWS_SOURCES);

  const results: NewsItem[] = [];

  await Promise.all(
    ids.map(async (id) => {
      const cached = cache.get(id);
      if (cached && now - cached.fetchedAt < CACHE_TTL_MS) {
        results.push(...cached.items);
        return;
      }
      try {
        const source = NEWS_SOURCES[id];
        const fetchWithTimeout = (async () => {
          const items = await parseRssFeed(source.url, source.name);
          const mapped: NewsItem[] = items.slice(0, limit).map((it) => ({
            title: it.title,
            source: source.name,
            sourceId: id,
            publishedAt: it.pubDate ?? null,
          }));
          cache.set(id, { items: mapped, fetchedAt: Date.now() });
          results.push(...mapped);
        })();
        await Promise.race([
          fetchWithTimeout,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), FETCH_TIMEOUT_MS),
          ),
        ]);
      } catch {
        // source injoignable : on la saute silencieusement
      }
    }),
  );

  // Interleave les sources pour varier les titres
  const bySource = new Map<string, NewsItem[]>();
  for (const item of results) {
    const arr = bySource.get(item.sourceId) || [];
    arr.push(item);
    bySource.set(item.sourceId, arr);
  }
  const interleaved: NewsItem[] = [];
  const queues = Array.from(bySource.values());
  for (let i = 0; i < limit; i++) {
    for (const q of queues) {
      if (q[i]) interleaved.push(q[i]);
    }
  }
  return interleaved.slice(0, limit);
}
