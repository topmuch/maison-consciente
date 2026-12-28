'use client';

/* ═══════════════════════════════════════════════════════════════
   ÉCRAN DE VEILLE PREMIUM (v42) — COMPOSITION

   Remplace le « cadre photo » v40 : design glassmorphism premium
   avec photo de famille en fond, 9 zones, mode nuit veilleuse.

   Intégration Sonnette Interne : quand un appel arrive (SSE v39),
   `enabled` passe à false → la veille disparaît en 0.3 s et
   l'écran d'appel plein écran prend le relais ; après réponse,
   la veille revient dès la prochaine seconde d'inactivité.
   Wake Lock + audio keep-alive restent gérés par tablet-mode.ts.

   Toutes les données sont RÉELLES :
     • présences + menu + zones → /api/family/status (60 s)
     • météo lieu du foyer      → /api/weather/dakar (10 min, cache disque)
     • prochain RDV             → /api/events/<house>/next (5 min)
     • photos de famille        → /api/photos/<house>/slideshow (30 min)
     • alertes frigo            → /api/fridge/<house>/alerts (5 min)
     • nom de l'assistant       → /api/assistant-name (10 min)
     • appels en attente        → /api/calls?action=pending (30 s)
   Montée via createPortal(document.body) — jamais piégée par les
   transforms framer-motion des ancêtres (leçon v39).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import './idle-screen.css';
import { useNightMode } from '@/hooks/use-night-mode';
import { useIdleScreen } from '@/hooks/use-idle-screen';
import type { WeatherData } from '@/components/scan/family-widgets';
import type { MediaLibraryItem } from '@/components/scan/family-widgets';
import { SidebarNav, type IdleZone } from './sidebar-nav';
import { ClockBlock } from './clock-block';
import { WeatherBlock, type IdleWeather } from './weather-block';
import { PresenceBlock, type IdlePresenceMember } from './presence-block';
import { MenuBlock, type IdleMenuToday } from './menu-block';
import { EventBlock, type IdleNextEvent } from './event-block';
import { FridgeBlock, type IdleFridgeData } from './fridge-block';
import { VoiceOrb } from './voice-orb';
import { PhotoSlideshow, type IdlePhoto } from './photo-slideshow';
import { PendingCallsBar } from './pending-calls-bar';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function mediaToIdlePhoto(m: MediaLibraryItem): IdlePhoto {
  return { id: m.id, url: m.url || `/api/media?id=${m.id}`, filename: m.name };
}

export function IdleScreen({
  zoneSlug,
  zoneName,
  accent,
  enabled,
  fallbackWeather,
  fallbackPhotos,
}: {
  zoneSlug: string;
  zoneName: string;
  accent: string;
  /** false pendant un appel entrant → veille dissoute en 0.3 s */
  enabled: boolean;
  /** météo du payload scan — repli immédiat avant la 1ʳᵉ réponse API */
  fallbackWeather: WeatherData | null;
  /** bibliothèque du payload scan — repli avant le 1ᵉʳ slideshow */
  fallbackPhotos: MediaLibraryItem[];
}) {
  const night = useNightMode();
  const { idle, resetIdle } = useIdleScreen(enabled);

  const [mounted, setMounted] = useState(false);
  const [portrait, setPortrait] = useState(false);

  const [zones, setZones] = useState<IdleZone[]>([]);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [members, setMembers] = useState<IdlePresenceMember[]>([]);
  const [menu, setMenu] = useState<IdleMenuToday | null>(null);
  const [menuFromStatus, setMenuFromStatus] = useState<IdleMenuToday | null>(null);
  const [weather, setWeather] = useState<IdleWeather | null>(null);
  const [nextEvent, setNextEvent] = useState<IdleNextEvent | null>(null);
  const [photos, setPhotos] = useState<IdlePhoto[]>([]);
  const [fridge, setFridge] = useState<IdleFridgeData | null>(null);
  const [assistantName, setAssistantName] = useState('Amina');
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    // Hors rendu (comme le hook night-mode) : portail DOM + format paysage
    const raf = requestAnimationFrame(() => {
      setMounted(true);
      setPortrait(window.innerWidth < 1024);
    });
    const onResize = () => setPortrait(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  /* ── Bootstrap : présences + zones + menu (fallback) — 60 s ── */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/family/status?zoneSlug=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (!data?.success) return;
        if (Array.isArray(data.members)) setMembers(data.members);
        if (Array.isArray(data.zones)) setZones(data.zones);
        if (typeof data.householdId === 'string') setHouseholdId(data.householdId);
        if (data.menuToday) {
          setMenuFromStatus({
            date: new Date().toISOString().slice(0, 10),
            lunch: data.menuToday.lunch ?? null,
            dinner: data.menuToday.dinner ?? null,
            hasMenu: Boolean(data.menuToday.lunch || data.menuToday.dinner),
          });
        }
      } catch {
        /* réseau — garde les dernières données */
      }
    };
    void load();
    const t = setInterval(() => void load(), 60000);
    return () => clearInterval(t);
  }, [enabled, zoneSlug]);

  /* ── Météo du lieu du foyer — 10 min (cache disque serveur) ── */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/weather/dakar?zone=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success) {
          setWeather({
            city: data.city,
            temperature: data.temperature,
            humidity: data.humidity,
            windSpeed: data.windSpeed,
            condition: data.condition,
            icon: data.icon,
            sunset: data.sunset,
            sunrise: data.sunrise,
            isDay: Boolean(data.isDay),
          });
        }
      } catch {
        /* réseau — garde la dernière météo */
      }
    };
    void load();
    const t = setInterval(() => void load(), 600000);
    return () => clearInterval(t);
  }, [enabled, zoneSlug]);

  /* ── Nom de l'assistant — 10 min ── */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/assistant-name?zoneSlug=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success && typeof data.name === 'string' && data.name.trim()) {
          setAssistantName(data.name.trim());
        }
      } catch {
        /* défaut « Amina » */
      }
    };
    void load();
    const t = setInterval(() => void load(), 600000);
    return () => clearInterval(t);
  }, [enabled, zoneSlug]);

  /* ── Prochain RDV — 5 min ── */
  useEffect(() => {
    if (!enabled || !householdId) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/events/${householdId}/next?zone=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success) setNextEvent(data.event ?? null);
      } catch {
        /* réseau */
      }
    };
    void load();
    const t = setInterval(() => void load(), 300000);
    return () => clearInterval(t);
  }, [enabled, householdId, zoneSlug]);

  /* ── Photos de la famille — 30 min ── */
  useEffect(() => {
    if (!enabled || !householdId) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/photos/${householdId}/slideshow?zone=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success && Array.isArray(data.photos)) setPhotos(data.photos);
      } catch {
        /* réseau — garde les photos courantes */
      }
    };
    void load();
    const t = setInterval(() => void load(), 1800000);
    return () => clearInterval(t);
  }, [enabled, householdId, zoneSlug]);

  /* ── Alertes frigo — 5 min ── */
  useEffect(() => {
    if (!enabled || !householdId) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/fridge/${householdId}/alerts?zone=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success) {
          setFridge({ urgent: data.urgent ?? [], freshCount: data.freshCount ?? 0, totalActive: data.totalActive ?? 0 });
        }
      } catch {
        /* réseau */
      }
    };
    void load();
    const t = setInterval(() => void load(), 300000);
    return () => clearInterval(t);
  }, [enabled, householdId, zoneSlug]);

  /* ── Appels en attente (badge corail) — 30 s ── */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=pending`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success && Array.isArray(data.calls)) setPendingCount(data.calls.length);
      } catch {
        /* réseau */
      }
    };
    void load();
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, [enabled, zoneSlug]);

  /* ── Menu du jour V42 (fuseau foyer) dès que le foyer est connu ── */
  useEffect(() => {
    if (!enabled || !householdId) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/menu/${householdId}/today?zone=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success) {
          setMenu({
            date: data.date,
            lunch: data.lunch ?? null,
            dinner: data.dinner ?? null,
            hasMenu: Boolean(data.hasMenu),
          });
        }
      } catch {
        /* réseau — fallback menuFromStatus */
      }
    };
    void load();
    const t = setInterval(() => void load(), 300000);
    return () => clearInterval(t);
  }, [enabled, householdId, zoneSlug]);

  const fallbackPhotosFiltered = fallbackPhotos.filter((p) =>
    p?.mimeType?.startsWith('image/'),
  );
  const shownPhotos = photos.length > 0 ? photos : fallbackPhotosFiltered.map(mediaToIdlePhoto);

  const onPendingOpen = useCallback(() => resetIdle(), [resetIdle]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {enabled && idle && (
        <motion.div
          key="idle-screen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.6, ease: EASE } }}
          exit={{ opacity: 0, transition: { duration: 0.3, ease: 'easeOut' } }}
          className={`idle-screen ${night ? 'idle-night' : 'idle-day'}${portrait ? ' idle-portrait' : ''}`}
          data-zone={zoneName}
          data-accent={accent}
        >
          {/* Fond : photos de la famille */}
          <PhotoSlideshow photos={shownPhotos} night={night} />

          {/* Zone 9 : appels en attente (haut centre) */}
          <PendingCallsBar count={pendingCount} onOpen={onPendingOpen} />

          {/* Zone 1 : sidebar pièces */}
          <SidebarNav zones={zones} activeZoneSlug={zoneSlug} />

          {/* Zone 2 : horloge */}
          <ClockBlock />

          {/* Widgets du centre : grille portrait OU zones absolues paysage.
              La météo vit DANS la grille : cellule en portrait, position
              absolue top-right en paysage (la grille est un div statique
              hors flux — les widgets s'y positionnent contre .idle-screen). */}
          <div className="idle-portrait-grid">
            {/* Zone 3 : météo */}
            <WeatherBlock weather={weather} fallback={fallbackWeather} />
            {/* Zone 4 : présences */}
            <PresenceBlock members={members} />
            {/* Zone 5 : menu */}
            <MenuBlock menu={menu ?? menuFromStatus} />
            {/* Zone 6 : prochain RDV */}
            <EventBlock event={nextEvent} />
            {/* Zone 7 : frigo */}
            <FridgeBlock fridge={fridge} />
          </div>

          {/* Zone 8 : orbe vocal */}
          <VoiceOrb assistantName={assistantName} onWake={resetIdle} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
