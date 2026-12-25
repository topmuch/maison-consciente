import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/rate-limit';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP — ITINÉRAIRE : supermarchés réels autour de l'utilisateur

   GET /api/shop/places?lat=14.72&lng=-17.46&radius=2500

   Source : OpenStreetMap Overpass API (données ODbL publiques) —
   amenity=supermarket / hypermarket / convenience / department_store
   autour du point. Aucune clé API, aucun stockage : cache mémoire
   10 min par zone (~110 m) pour ménager l'API publique OSM.

   Réponse : { success, places: [{ id, name, lat, lng, distM, kind, address }], cached }
   Erreurs : 400 paramètres · 429 rate-limit · 502 Overpass indisponible
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

interface PlaceT {
  id: string;
  name: string;
  lat: number;
  lng: number;
  distM: number;
  kind: string;
  address: string;
}

/* Cache mémoire { "lat3,lng3:radius" → { at, places } } — évite de
   marteler Overpass quand la famille rouvre l'onglet Itinéraire. */
const cache = new Map<string, { at: number; places: PlaceT[] }>();
const CACHE_TTL = 10 * 60_000;
const MAX_CACHE_ENTRIES = 200;

/* Deux endpoints Overpass officiels — l'un répond en secours de l'autre. */
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const KIND_LABELS: Record<string, string> = {
  supermarket: 'Supermarché',
  hypermarket: 'Hypermarket',
  convenience: 'Supérette',
  department_store: 'Grand magasin',
};

function haversineM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

function buildQuery(lat: number, lng: number, radius: number): string {
  return [
    '[out:json][timeout:20];',
    '(',
    `node["amenity"~"^(supermarket|hypermarket|convenience|department_store)$"](around:${radius},${lat},${lng});`,
    `way["amenity"~"^(supermarket|hypermarket|convenience|department_store)$"](around:${radius},${lat},${lng});`,
    ');',
    'out center 60;',
  ].join('\n');
}

interface OverpassElement {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function fetchOverpass(query: string, signal: AbortSignal): Promise<OverpassElement[] | null> {
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal,
        cache: 'no-store',
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { elements?: OverpassElement[] };
      if (Array.isArray(json.elements)) return json.elements;
    } catch {
      /* endpoint suivant */
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const limit = rateLimit('shop-places', 30, 60_000);
    if (limit.limited) {
      return NextResponse.json(
        { success: false, error: 'Trop de recherches — réessayez dans une minute' },
        { status: 429 },
      );
    }

    const sp = request.nextUrl.searchParams;
    const lat = Number(sp.get('lat'));
    const lng = Number(sp.get('lng'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json(
        { success: false, error: 'Coordonnées invalides' },
        { status: 400 },
      );
    }
    const radius = Math.min(10_000, Math.max(300, Math.round(Number(sp.get('radius') ?? 2500)) || 2500));

    /* Clé de cache arrondie à ~110 m pour mutualiser les recherches proches */
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}:${radius}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) {
      return NextResponse.json({ success: true, places: hit.places, cached: true });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    const elements = await fetchOverpass(buildQuery(lat, lng, radius), controller.signal);
    clearTimeout(timeout);

    if (!elements) {
      return NextResponse.json(
        { success: false, error: 'Cartes OpenStreetMap indisponibles — réessayez ou utilisez Google Maps' },
        { status: 502 },
      );
    }

    const places: PlaceT[] = [];
    for (const el of elements) {
      const tags = el.tags ?? {};
      const name = (tags.name ?? tags.brand ?? '').trim();
      if (!name) continue; // Les entrées OSM sans nom ne sont pas affichables
      const plat = el.lat ?? el.center?.lat;
      const plng = el.lon ?? el.center?.lon;
      if (typeof plat !== 'number' || typeof plng !== 'number') continue;
      const amenity = (tags.amenity ?? 'supermarket').toLowerCase();
      const addrParts = [
        tags['addr:street'],
        tags['addr:housenumber'],
        tags['addr:suburb'],
        tags['addr:city'],
      ].filter(Boolean) as string[];
      places.push({
        id: `${el.type}/${el.id}`,
        name: name.slice(0, 80),
        lat: plat,
        lng: plng,
        distM: haversineM(lat, lng, plat, plng),
        kind: KIND_LABELS[amenity] ?? 'Magasin',
        address: addrParts.join(' ').slice(0, 120),
      });
    }
    places.sort((a, b) => a.distM - b.distM);
    const top = places.slice(0, 25);

    if (cache.size >= MAX_CACHE_ENTRIES) {
      /* Cache borné : purge des entrées les plus anciennes */
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 50);
      for (const [k] of oldest) cache.delete(k);
    }
    cache.set(key, { at: Date.now(), places: top });

    return NextResponse.json({ success: true, places: top, cached: false });
  } catch (err) {
    console.error('[ShopPlaces] error:', err);
    return NextResponse.json(
      { success: false, error: 'Recherche des magasins impossible — réessayez' },
      { status: 500 },
    );
  }
}
