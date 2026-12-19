/* ═══════════════════════════════════════════════════════════════
   GÉOCODAGE MÉTÉO — coordonnées du foyer

   Le foyer renseigne sa VILLE (ex: « Dakar ») ou ses coordonnées
   GPS dans le dashboard (module maison). Si les coordonnées sont
   absentes, on géocode la ville via Open-Meteo Geocoding (cache
   24 h par ville) — la météo affichée sur les QR correspond
   enfin au LIEU du foyer (25°C à Dakar, pas 10°C à Paris).
   ═══════════════════════════════════════════════════════════════ */

interface ResolvedCoords {
  lat?: number;
  lon?: number;
}

const geoCache = new Map<string, { lat: number; lon: number; at: number }>();
const GEO_TTL_MS = 24 * 60 * 60 * 1000;

export async function resolveCoords(
  lat?: number | null,
  lon?: number | null,
  cityName?: string | null,
): Promise<ResolvedCoords> {
  // 1. Coordonnées explicites du foyer → toujours prioritaires
  if (typeof lat === "number" && typeof lon === "number") {
    return { lat, lon };
  }
  const city = (cityName || "").trim();
  if (!city) return {};

  // 2. Cache géocodage
  const key = city.toLowerCase();
  const hit = geoCache.get(key);
  if (hit && Date.now() - hit.at < GEO_TTL_MS) {
    return { lat: hit.lat, lon: hit.lon };
  }

  // 3. Géocodage Open-Meteo (FR, 1er résultat)
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr&format=json`;
    const res = await fetch(url, { next: { revalidate: 86400 } });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      results?: Array<{ latitude: number; longitude: number }>;
    };
    const first = data.results?.[0];
    if (!first) return {};
    geoCache.set(key, { lat: first.latitude, lon: first.longitude, at: Date.now() });
    return { lat: first.latitude, lon: first.longitude };
  } catch {
    return {};
  }
}
