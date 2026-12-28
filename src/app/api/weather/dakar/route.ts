import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fail,
  idleRateLimit,
  resolvePortalScope,
} from "@/lib/portal-scope";

/* ═══════════════════════════════════════════════════════════════
   MÉTÉO DE L'ÉCRAN DE VEILLE PREMIUM (v42)

   GET /api/weather/dakar            → Dakar (défaut, marché cible)
   GET /api/weather/dakar?zone=<slug> → météo du LIEU du foyer
        (coordonnées du foyer si renseignées, sinon géocodage de
        sa ville — même règle que le portail /api/scan)

   Source : Open-Meteo (gratuit, sans clé — déjà utilisé partout
   dans l'app). Cache DISQUE WeatherCache (modèle v42) — TTL
   30 min ; en cas d'indisponibilité upstream, la dernière valeur
   connue est servie (stale:true) pour que la veille n'affiche
   jamais un bloc météo vide.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const DAKAR = { lat: 14.7167, lon: -17.4677, city: "Dakar" };
const TTL_MS = 30 * 60 * 1000; // 30 minutes

interface WeatherPayload {
  city: string;
  latitude: number;
  longitude: number;
  temperature: number;
  humidity: number;
  windSpeed: number;
  condition: string;
  icon: string;
  sunset: string; // HH:mm
  sunrise: string; // HH:mm
  isDay: boolean;
  updatedAt: string;
}

function weatherDescription(code: number): { condition: string; icon: string } {
  if (code === 0) return { condition: "Ensoleillé", icon: "☀️" };
  if ([1, 2].includes(code)) return { condition: "Peu nuageux", icon: "🌤️" };
  if (code === 3) return { condition: "Couvert", icon: "☁️" };
  if ([45, 48].includes(code)) return { condition: "Brouillard", icon: "🌫️" };
  if ([51, 53, 55, 56, 57].includes(code)) return { condition: "Bruine", icon: "🌦️" };
  if ([61, 63, 65, 66, 67].includes(code)) return { condition: "Pluie", icon: "🌧️" };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: "Neige", icon: "❄️" };
  if ([80, 81, 82].includes(code)) return { condition: "Averses", icon: "🌧️" };
  if ([95, 96, 99].includes(code)) return { condition: "Orage", icon: "⛈️" };
  return { condition: "Variable", icon: "⛅" };
}

/** HH:mm depuis une heure ISO (Open-Meteo renvoie sunrise/sunset
 *  déjà dans le fuseau du lieu via timezone=auto). */
function hhmm(iso: string | undefined | null): string {
  if (!iso) return "--:--";
  const m = iso.match(/T(\d{2}:\d{2})/);
  return m ? m[1] : iso.slice(11, 16);
}

function cacheKeyFor(city: string, lat: number, lon: number): string {
  return `geo-${lat.toFixed(2)},${lon.toFixed(2)}`;
}

async function geocodeCity(city: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const geo = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr&format=json`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!geo.ok) return null;
    const g = (await geo.json()) as {
      results?: Array<{ latitude: number; longitude: number }>;
    };
    if (!g.results?.[0]) return null;
    return { lat: g.results[0].latitude, lon: g.results[0].longitude };
  } catch {
    return null;
  }
}

async function fetchLive(
  lat: number,
  lon: number,
  city: string
): Promise<WeatherPayload | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m` +
      `&daily=sunrise,sunset&timezone=auto&forecast_days=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        is_day?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
      daily?: { sunrise?: string[]; sunset?: string[] };
    };
    const c = data.current;
    if (!c || c.temperature_2m === undefined) return null;
    const { condition, icon } = weatherDescription(c.weather_code ?? -1);
    return {
      city,
      latitude: lat,
      longitude: lon,
      temperature: Math.round(c.temperature_2m),
      humidity: Math.round(c.relative_humidity_2m ?? 0),
      windSpeed: Math.round(c.wind_speed_10m ?? 0),
      condition,
      icon,
      sunset: hhmm(data.daily?.sunset?.[0]),
      sunrise: hhmm(data.daily?.sunrise?.[0]),
      isDay: c.is_day !== 0,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  if (!idleRateLimit(req, "weather")) {
    return fail(429, "Trop de requêtes — réessayez dans une minute.");
  }

  // Lieu : foyer de la zone (si fournie), sinon Dakar par défaut
  let city = DAKAR.city;
  let lat = DAKAR.lat;
  let lon = DAKAR.lon;
  const scope = await resolvePortalScope(req).catch(() => null);
  if (scope) {
    const hh = await prisma.household.findUnique({
      where: { id: scope.householdId },
      select: { cityName: true, coordinates: true },
    });
    const rawCoords = hh?.coordinates as
      | { lat?: number; lon?: number; latitude?: number; longitude?: number }
      | string
      | null;
    const coords: {
      lat?: number;
      lon?: number;
      latitude?: number;
      longitude?: number;
    } | null =
      typeof rawCoords === "string"
        ? (() => {
            try {
              return JSON.parse(rawCoords) as {
                lat?: number;
                lon?: number;
                latitude?: number;
                longitude?: number;
              };
            } catch {
              return null;
            }
          })()
        : rawCoords;
    const explicitLat = coords?.lat ?? coords?.latitude;
    const explicitLon = coords?.lon ?? coords?.longitude;
    if (typeof explicitLat === "number" && typeof explicitLon === "number") {
      lat = explicitLat;
      lon = explicitLon;
      city = hh?.cityName || city;
    } else if (hh?.cityName) {
      city = hh.cityName;
      const geo = await geocodeCity(city);
      if (geo) {
        lat = geo.lat;
        lon = geo.lon;
      }
    }
  }

  const key = cacheKeyFor(city, lat, lon);

  // 1. Cache frais → servi immédiatement (0 appel upstream)
  const cached = await prisma.weatherCache.findUnique({ where: { cacheKey: key } });
  if (cached && Date.now() - cached.fetchedAt.getTime() < TTL_MS) {
    try {
      const payload = JSON.parse(cached.payload) as WeatherPayload;
      return NextResponse.json({ success: true, ...payload, source: "cache" });
    } catch {
      /* payload corrompu → re-fetch live */
    }
  }

  // 2. Live Open-Meteo
  const live = await fetchLive(lat, lon, city);
  if (live) {
    await prisma.weatherCache.upsert({
      where: { cacheKey: key },
      create: { cacheKey: key, payload: JSON.stringify(live), fetchedAt: new Date() },
      update: { payload: JSON.stringify(live), fetchedAt: new Date() },
    });
    return NextResponse.json({ success: true, ...live, source: "live" });
  }

  // 3. Upstream indisponible → dernière valeur connue (stale)
  if (cached) {
    try {
      const payload = JSON.parse(cached.payload) as WeatherPayload;
      return NextResponse.json({ success: true, ...payload, source: "stale" });
    } catch {
      /* ignore */
    }
  }

  return NextResponse.json(
    { success: false, error: "Météo indisponible pour le moment." },
    { status: 503 },
  );
}
