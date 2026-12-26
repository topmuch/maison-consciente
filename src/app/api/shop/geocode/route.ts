import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP — GÉOCODAGE du supermarché (v38 — onglet Stats)

   GET /api/shop/geocode?q=Auchan+Liberté+6+Dakar
     → recherche du supermarché PAR NOM sur OpenStreetMap (Nominatim)
       : { success, results: [{ id, name, lat, lng, address, kind }] }

   GET /api/shop/geocode?lat=14.7167&lng=-17.4667
     → géocodage INVERSE (l'admin déplace l'épingle sur la mini-carte
       et vérifie l'adresse) : { success, address }

   Pourquoi un proxy serveur : Nominatim exige un User-Agent
   identifiable (impossible à définir depuis le navigateur) et
   limite la cadence — on ajoute un cache mémoire 10 min et un
   rate-limit, même logique que /api/shop/places (Overpass).

   Référence : https://operations.osmfoundation.org/policies/nominatim/
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

interface GeoResult {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address: string;
  kind: string;
}

/* Cache mémoire 10 min — ménage l'API publique Nominatim quand la
   famille cherche plusieurs fois le même magasin. */
const cache = new Map<string, { at: number; payload: unknown }>();
const CACHE_TTL = 10 * 60_000;
const MAX_CACHE_ENTRIES = 200;

const cacheGet = (key: string): unknown | null => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.payload;
  return null;
};

const cachePut = (key: string, payload: unknown): void => {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), payload });
};

/* Nominatim renvoie class (place/shop) + type (supermarket, …) —
   on traduit les principaux en libellés FR lisibles. */
const KIND_LABELS: Record<string, string> = {
  supermarket: 'Supermarché',
  hypermarket: 'Hypermarket',
  convenience: 'Supérette',
  department_store: 'Grand magasin',
  marketplace: 'Marché',
  pharmacy: 'Pharmacie',
  fuel: 'Station-service',
};

interface NominatimPlace {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  class?: string;
  type?: string;
  address?: Record<string, string>;
}

const NOMINATIM_UA = 'MaisonConsciente/1.0 (SmartShop geocoding; contact@qrdomotik.com)';

/* Nominatim : /search renvoie un TABLEAU, /reverse renvoie un OBJET
   (ou { error: … } pour un point hors carte) — les deux acceptés ici. */
async function nominatimFetch(url: string, signal: AbortSignal): Promise<NominatimPlace[] | NominatimPlace | null> {
  try {
    const r = await fetch(url, {
      signal,
      headers: { 'User-Agent': NOMINATIM_UA, 'Accept-Language': 'fr' },
    });
    if (!r.ok) return null;
    const j = (await r.json()) as NominatimPlace[] | NominatimPlace | null;
    if (!j || typeof j !== 'object') return null;
    if (Array.isArray(j)) return j;
    if ('error' in (j as Record<string, unknown>)) return null; /* { error: … } = point introuvable */
    return j as NominatimPlace;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const limit = rateLimit('shop-geocode', 30, 60_000);
  if (limit.limited) {
    return NextResponse.json(
      { success: false, error: 'Trop de recherches — réessayez dans une minute' },
      { status: 429 },
    );
  }

  const sp = request.nextUrl.searchParams;
  const q = (sp.get('q') ?? '').trim();
  const lat = Number(sp.get('lat'));
  const lng = Number(sp.get('lng'));

  /* ── Mode 1 : géocodage inverse (lat/lng → adresse) ── */
  if (!q) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ success: false, error: 'Paramètres invalides' }, { status: 400 });
    }
    const rKey = `rev:${lat.toFixed(5)},${lng.toFixed(5)}`;
    const rHit = cacheGet(rKey);
    if (rHit !== null) return NextResponse.json({ success: true, address: rHit, cached: true });

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const url =
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}` +
      `&format=jsonv2&addressdetails=1&accept-language=fr&zoom=18`;
    const places = await nominatimFetch(url, controller.signal);
    clearTimeout(timeout);

    const p = Array.isArray(places) ? places[0] : places;
    if (!p || !p.display_name) {
      /* Le point est peut-être dans l'eau / zone non cartographiée —
         réponse vide mais réussie : l'admin garde ses coordonnées. */
      return NextResponse.json({ success: true, address: null });
    }
    const address = (p.display_name ?? '').slice(0, 200) || null;
    cachePut(rKey, address);
    return NextResponse.json({ success: true, address, cached: false });
  }

  /* ── Mode 2 : recherche par nom ── */
  if (q.length < 3) {
    return NextResponse.json({ success: false, error: 'Tapez au moins 3 caractères' }, { status: 400 });
  }
  const sKey = `q:${q.toLowerCase().slice(0, 120)}`;
  const sHit = cacheGet(sKey);
  if (sHit !== null) {
    return NextResponse.json({ success: true, results: sHit, cached: true });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  const url =
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q.slice(0, 150))}` +
    `&format=jsonv2&addressdetails=1&accept-language=fr&limit=6` +
    `&featuretype=shop&namedetails=1`;
  const r1 = await nominatimFetch(url, controller.signal);

  /* Repli : la contrainte featuretype=shop peut exclure les grands
     ensembles (Auchan, Carrefour mappés en amenity) — on élargit. */
  const r2 = Array.isArray(r1) && r1.length
    ? r1
    : await nominatimFetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q.slice(0, 150))}` +
          `&format=jsonv2&addressdetails=1&accept-language=fr&limit=6`,
        controller.signal,
      );
  clearTimeout(timeout);

  /* Nominatim injoignable (null) → 502 ; tableau vide → résultats vides. */
  if (!r2) {
    return NextResponse.json(
      { success: false, error: 'OpenStreetMap indisponible — saisissez les coordonnées à la main' },
      { status: 502 },
    );
  }

  /* /search renvoie un tableau — si un objet isolé arrive, on l'enveloppe.
     null = Nominatim injoignable (502) ; tableau vide = aucun résultat (200). */
  const list: NominatimPlace[] = Array.isArray(r2) ? r2 : r2 ? [r2] : [];

  const results: GeoResult[] = [];
  for (const p of list) {
    const plat = Number(p.lat);
    const plng = Number(p.lon);
    if (!Number.isFinite(plat) || !Number.isFinite(plng)) continue;
    const name = (p.name ?? '').trim() || (p.display_name ?? '').split(',')[0].trim();
    if (!name) continue;
    const a = p.address ?? {};
    const addrParts = [
      [a.house_number, a.road].filter(Boolean).join(' '),
      a.suburb || a.neighbourhood || a.city_district,
      a.city || a.town || a.village || a.municipality,
      a.country,
    ].filter(Boolean) as string[];
    results.push({
      id: `${p.osm_type ?? 'n'}/${p.osm_id ?? p.place_id ?? results.length}`,
      name: name.slice(0, 80),
      lat: plat,
      lng: plng,
      address: addrParts.join(', ').slice(0, 200),
      kind: KIND_LABELS[p.type ?? ''] ?? KIND_LABELS[p.class ?? ''] ?? 'Lieu',
    });
  }

  cachePut(sKey, results);
  return NextResponse.json({ success: true, results, cached: false });
}
