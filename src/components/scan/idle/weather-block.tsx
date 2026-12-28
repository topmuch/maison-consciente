'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 3 — WIDGET MÉTÉO (v42 veille premium)

   Carte glassmorphism en haut à droite : icône 48 px à glow
   violet, température 72 px weight 300, condition, humidité +
   coucher du soleil (données réelles /api/weather/dakar —
   Open-Meteo + cache disque WeatherCache).

   `fallback` = météo du payload scan (portail) — utilisée si
   l'API dédiée n'a jamais répondu (première seconde, réseau lent).
   ═══════════════════════════════════════════════════════════════ */

import type { WeatherData } from '@/components/scan/family-widgets';

export interface IdleWeather {
  city: string;
  temperature: number;
  humidity: number;
  windSpeed: number;
  condition: string;
  icon: string;
  sunset: string;
  sunrise: string;
  isDay: boolean;
}

export function WeatherBlock({
  weather,
  fallback,
}: {
  weather: IdleWeather | null;
  fallback: WeatherData | null;
}) {
  const shown = weather
    ? {
        icon: weather.icon,
        temperature: weather.temperature,
        condition: weather.condition,
        humidity: weather.humidity,
        sunset: weather.sunset,
        city: weather.city,
      }
    : fallback
      ? {
          icon: fallback.icon,
          temperature: Math.round(fallback.temperature),
          condition: fallback.condition,
          humidity: Math.round(fallback.humidity),
          sunset: null as string | null,
          city: null as string | null,
        }
      : null;

  return (
    <div className="idle-widget idle-weather idle-anim idle-anim-3">
      <p className="idle-widget-label">🌤️ Météo{shown?.city ? ` · ${shown.city}` : ''}</p>
      {shown ? (
        <>
          <div className="idle-weather-main">
            <span className="idle-weather-icon" aria-hidden>
              {shown.icon}
            </span>
            <div>
              <p className="idle-weather-temp">{shown.temperature}°</p>
              <p className="idle-weather-condition">{shown.condition}</p>
            </div>
          </div>
          <div className="idle-weather-meta">
            <span>💧 Humidité {shown.humidity} %</span>
            {shown.sunset && <span>🌅 Coucher {shown.sunset}</span>}
          </div>
        </>
      ) : (
        <p style={{ fontSize: 14, color: 'var(--idle-text-faint)' }}>Météo en cours…</p>
      )}
    </div>
  );
}
