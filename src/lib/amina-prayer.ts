/* ═══════════════════════════════════════════════════════════════
   AMINA — HEURES DE PRIÈRE (v28.0, Phase 1)

   Source officielle : API Aladhan (gratuite, sans clé) — horaires
   calculés pour les COORDONNÉES réelles du foyer (méthode 2 :
   Islamic Society of North America, standard utilisé par l'app).

   Cache mémoire par (lat, lon, date locale du foyer) : un seul
   appel réseau par foyer et par jour, recalculé automatiquement
   le lendemain. Les heures renvoyées (HH:MM) sont comparées à
   l'heure locale du foyer — même fuseau pour les foyers cibles.
   ═══════════════════════════════════════════════════════════════ */

export interface PrayerInfo {
  name: string;   // Fajr | Dhuhr | Asr | Maghrib | Isha
  label: string;  // Libellé français
  time: string;   // "05:40" (HH:MM local)
}

const PRAYER_LABELS: Record<string, string> = {
  Fajr: 'Fajr', Dhuhr: 'Dhuhr', Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha',
};

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // revalide au plus toutes les 6 h
const FETCH_TIMEOUT_MS = 6000;

const globalForPrayer = globalThis as unknown as {
  mcAminaPrayerCache?: Map<string, { prayers: PrayerInfo[]; timezone: string; fetchedAt: number }>;
};

function cacheKey(lat: number, lon: number, dateKey: string): string {
  return `${lat.toFixed(3)},${lon.toFixed(3)},${dateKey}`;
}

/* ── Clé de date locale (fmt : "24/12") — stable pour le cache du jour ── */
export function localDateKey(date: Date, tz: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' });
    return fmt.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Nettoie « 05:40 (GMT) » → « 05:40 » */
const cleanTime = (t: string): string => (t || '').split(' ')[0].trim().slice(0, 5);

/* ═══════════════════════════════════════════════════════════════
   HORAIRES DU JOUR — avec cache mémoire
   Renvoie null si indisponible (pas de coordonnées, réseau down,
   API en erreur) : les règles de prière sont simplement sautées.

   ⚠️ Fetch via le module node:https en IPv4 forcé : certains
   environnements (sandbox, VPS sans IPv6 routable) n'ont pas de
   route IPv6 — fetch/undici tente l'AAAA d'abord et bloque en
   ETIMEDOUT. IPv4 explicite = fiable partout.
   ═══════════════════════════════════════════════════════════════ */

async function fetchJsonIPv4(url: string, timeoutMs: number): Promise<{ data?: { timings?: Record<string, string> } }> {
  const { request } = await import('node:https');
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = request(
      {
        hostname: u.hostname,
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        family: 4,
        timeout: timeoutMs,
        headers: { Accept: 'application/json' },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            reject(new Error('Réponse Aladhan JSON invalide'));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('Délai Aladhan dépassé')));
    req.end();
  });
}

export async function getPrayerTimes(lat: number, lon: number, dateKey: string): Promise<PrayerInfo[] | null> {
  const ctx = await getPrayerContext(lat, lon, dateKey);
  return ctx?.prayers ?? null;
}

export interface PrayerContext {
  prayers: PrayerInfo[];
  /** Fuseau des coordonnées (Aladhan meta.timezone) — les horaires sont
      des événements solaires : ils doivent être comparés à l'heure LOCALE
      DU LIEU, pas à celle du foyer si elle diffère. */
  timezone: string;
}

export async function getPrayerContext(lat: number, lon: number, dateKey: string): Promise<PrayerContext | null> {
  const key = cacheKey(lat, lon, dateKey);
  const cache = (globalForPrayer.mcAminaPrayerCache ??= new Map());
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < CACHE_TTL_MS) return { prayers: hit.prayers, timezone: hit.timezone };

  try {
    const [d, m, y] = dateKey.split('/');
    const url = `https://api.aladhan.com/v1/timings/${d}-${m}-${y}?latitude=${lat}&longitude=${lon}&method=2`;
    const json = await fetchJsonIPv4(url, FETCH_TIMEOUT_MS);
    const t = json.data?.timings;
    const metaTz = (json.data as { meta?: { timezone?: string } } | undefined)?.meta?.timezone;
    if (!t?.Fajr || !t?.Isha) throw new Error('Timings Aladhan incomplets');

    const prayers: PrayerInfo[] = [
      { name: 'Fajr', label: PRAYER_LABELS.Fajr, time: cleanTime(t.Fajr) },
      { name: 'Dhuhr', label: PRAYER_LABELS.Dhuhr, time: cleanTime(t.Dhuhr) },
      { name: 'Asr', label: PRAYER_LABELS.Asr, time: cleanTime(t.Asr) },
      { name: 'Maghrib', label: PRAYER_LABELS.Maghrib, time: cleanTime(t.Maghrib) },
      { name: 'Isha', label: PRAYER_LABELS.Isha, time: cleanTime(t.Isha) },
    ];

    cache.set(key, { prayers, timezone: metaTz || 'UTC', fetchedAt: Date.now() });
    // garde le cache léger (max 200 entrées)
    if (cache.size > 200) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)[0];
      if (oldest) cache.delete(oldest[0]);
    }
    return { prayers, timezone: metaTz || 'UTC' };
  } catch (err) {
    console.error('[AMINA-PRAYER] Aladhan:', err instanceof Error ? err.message : err);
    return hit ? { prayers: hit.prayers, timezone: hit.timezone } : null; // en cas d'échec réseau, sert le cache même périmé
  }
}

/* ═══════════════════════════════════════════════════════════════
   LECTURES UTILES
   ═══════════════════════════════════════════════════════════════ */

/** Prière en cours EXACTEMENT à hh:mm (précision du tick 60 s) */
export function prayerAtTime(prayers: PrayerInfo[], hhmm: string): PrayerInfo | null {
  return prayers.find((p) => p.time === hhmm) ?? null;
}

/** Prochaine prière après hh:mm (ou Fajr si toutes passées) */
export function nextPrayer(prayers: PrayerInfo[], hhmm: string): PrayerInfo | null {
  return prayers.find((p) => p.time > hhmm) ?? prayers[0] ?? null;
}
