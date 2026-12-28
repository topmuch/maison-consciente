'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v40) — ÉCRAN DE VEILLE TABLETTE « CADRE PHOTO »

   Affiché après 90 s sans interaction (dissout au toucher, laisse
   passer les appels). 6 BLOCS :
     1. 🕐 HORLOGE         — HH:mm géant + date complète (1 s)
     2. 🌤️ MÉTÉO           — température/condition/humidité (payload scan)
     3. 👨‍👩‍👧 QUI EST À LA MAISON — présences réelles /api/family/status (60 s)
     4. 🍽️ MENU DU JOUR    — midi/soir + « Prêt ! » (menuToday, 60 s)
     5. 📅 PROCHAIN RDV    — rappels santé du foyer (payload scan)
     6. 🖼️ SLIDESHOW PHOTOS — bibliothèque du foyer en fondu (30 s/photo,
        bibliothèque réelle du dashboard — pas de service externe)
   + 🔔 badge appels en attente (30 s)
   + 🌙 MODE NUIT (22 h–7 h, hook use-night-mode) : luminosité
     réduite, horloge « veilleuse » ambre plus petite, blocs
     adoucis, slideshow figé sans transition.
   Wake Lock + boucle audio gérés par src/lib/tablet-mode.ts (portail).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Hand } from 'lucide-react';
import { bindIdleReset, getIdleSeconds, IDLE_AFTER_SEC } from '@/lib/tablet-mode';
import { useNightMode } from '@/hooks/use-night-mode';
import type { MediaLibraryItem, WeatherData } from '@/components/scan/family-widgets';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface PresenceMember {
  id: string;
  name: string;
  state: string;
  statusText: string;
  lastZoneName: string | null;
  avatarColor: string;
}

interface MenuSlot {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}

interface HealthItem {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
}

function photoUrl(item: MediaLibraryItem): string {
  return item.url || `/api/media?id=${item.id}`;
}

/* ── Bloc 1 : HORLOGE ── */
function ClockBlock({ night }: { night: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const time = now
    ? now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '--:--';
  const date = now
    ? now.toLocaleDateString('fr-FR', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';
  return (
    <div className="text-center">
      <div
        className="font-extrabold leading-none transition-colors duration-700"
        style={{
          fontFamily: 'Sora, sans-serif',
          fontSize: night ? 'clamp(48px,9vw,80px)' : 'clamp(72px,14vw,140px)',
          color: night ? '#FFB347' : '#FFFFFF',
          textShadow: night ? 'none' : '0 4px 30px rgba(0,0,0,0.5)',
        }}
      >
        {time}
      </div>
      <div className="mt-1 text-sm capitalize text-white/60 sm:text-base">{date}</div>
    </div>
  );
}

/* ── Bloc 2 : MÉTÉO ── */
function WeatherBlock({ weather, night }: { weather: WeatherData | null; night: boolean }) {
  if (!weather) return null;
  return (
    <div
      className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur"
      style={{ opacity: night ? 0.7 : 1 }}
    >
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-white/45">
        🌤️ Météo
      </p>
      <p className="mt-1 text-2xl font-extrabold text-white" style={{ fontFamily: 'Sora, sans-serif' }}>
        {Math.round(weather.temperature)}°C · {weather.condition}
      </p>
      <p className="mt-0.5 text-xs text-white/55">
        💧 {Math.round(weather.humidity)} % · 💨 {Math.round(weather.windSpeed)} km/h
      </p>
    </div>
  );
}

/* ── Bloc 3 : QUI EST À LA MAISON ── */
function FamilyPresenceBlock({
  zoneSlug,
  members,
  night,
}: {
  zoneSlug: string;
  members: PresenceMember[] | null;
  night: boolean;
}) {
  return (
    <div
      className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur"
      style={{ opacity: night ? 0.7 : 1 }}
    >
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-white/45">
        👨‍👩‍👧 Qui est à la maison
      </p>
      {!members ? (
        <p className="mt-2 text-xs text-white/40">Chargement des présences…</p>
      ) : members.length === 0 ? (
        <p className="mt-2 text-xs text-white/40">Aucun membre enregistré.</p>
      ) : (
        <div className="mt-2 space-y-1.5">
          {members.map((m) => {
            const present = m.state === 'present' || m.state === 'en_route';
            const recent = m.state === 'recent';
            const dot = present ? '🟢' : recent ? '🟡' : '⚫';
            return (
              <div key={m.id} className="flex items-center gap-2 text-sm">
                <span>{dot}</span>
                <span className="font-bold text-white">{m.name}</span>
                <span className="truncate text-xs text-white/55">· {m.statusText}</span>
              </div>
            );
          })}
        </div>
      )}
      <p className="sr-only">Source : /api/family/status?zoneSlug={zoneSlug}</p>
    </div>
  );
}

/* ── Bloc 4 : MENU DU JOUR ── */
function MenuBlock({
  menuToday,
  night,
}: {
  menuToday: { lunch: MenuSlot | null; dinner: MenuSlot | null } | null;
  night: boolean;
}) {
  if (!menuToday || (!menuToday.lunch && !menuToday.dinner)) return null;
  const slot = menuToday.dinner ?? menuToday.lunch; // le soir on veut le dîner
  const other = menuToday.dinner ? menuToday.lunch : null;
  return (
    <div
      className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur"
      style={{ opacity: night ? 0.7 : 1 }}
    >
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-white/45">
        🍽️ Menu du jour
      </p>
      <p className="mt-1 text-lg font-extrabold text-white" style={{ fontFamily: 'Sora, sans-serif' }}>
        {slot?.dishName}
      </p>
      <p className="mt-0.5 text-xs text-white/60">
        {slot?.isReady
          ? '✅ Prêt !'
          : slot?.mealTime
            ? `Service prévu à ${slot.mealTime}`
            : ''}
        {other?.dishName ? ` · midi : ${other.dishName}` : ''}
      </p>
      {slot?.notes && <p className="mt-0.5 truncate text-[11px] text-white/40">{slot.notes}</p>}
    </div>
  );
}

/* ── Bloc 5 : PROCHAIN RDV ── */
function NextEventBlock({ health, night }: { health: HealthItem[]; night: boolean }) {
  const next = health
    .map((h) => ({ ...h, at: new Date(h.triggerAt) }))
    .filter((h) => h.at.getTime() > Date.now() - 30 * 60 * 1000)
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  if (!next) return null;
  const isToday = next.at.toDateString() === new Date().toDateString();
  const isTomorrow = next.at.toDateString() === new Date(Date.now() + 86400000).toDateString();
  const dateLabel = isToday
    ? "Aujourd'hui"
    : isTomorrow
      ? 'Demain'
      : next.at.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' });
  return (
    <div
      className="rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur"
      style={{ opacity: night ? 0.7 : 1 }}
    >
      <p className="text-[10px] font-extrabold uppercase tracking-widest text-white/45">
        📅 Prochain RDV
      </p>
      <p className="mt-1 text-lg font-extrabold text-white" style={{ fontFamily: 'Sora, sans-serif' }}>
        {next.text}
      </p>
      <p className="mt-0.5 text-xs capitalize text-white/60">
        {dateLabel} · {next.at.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
      </p>
    </div>
  );
}

/* ── Bloc 6 : SLIDESHOW PHOTOS (fond décoratif) ── */
function PhotoSlideshowBlock({
  photos,
  night,
}: {
  photos: MediaLibraryItem[];
  night: boolean;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (photos.length <= 1 || night) return; // mode nuit : slideshow FIGÉ
    const t = setInterval(() => setIndex((i) => (i + 1) % photos.length), 30000);
    return () => clearInterval(t);
  }, [photos.length, night]);
  if (photos.length === 0) return null;
  const current = photos[index % photos.length];
  return (
    <div className="absolute inset-0 overflow-hidden">
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: night ? 0.12 : 0.3 }}
          exit={{ opacity: 0 }}
          transition={{ duration: night ? 0 : 1.6, ease: EASE }}
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${photoUrl(current)})` }}
        />
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-b from-[#07050c]/60 via-[#07050c]/85 to-[#07050c]" />
    </div>
  );
}

/* ═══ ÉCRAN DE VEILLE COMPLET ═══ */
export function CallIdleOverlay({
  zoneSlug,
  zoneName,
  accent,
  weather,
  photos,
  health,
  enabled,
}: {
  zoneSlug: string;
  zoneName: string;
  accent: string;
  /** météo du payload scan (rafraîchie à chaque re-scan de la pièce) */
  weather: WeatherData | null;
  /** bibliothèque photos du foyer (payload scan) */
  photos: MediaLibraryItem[];
  /** rappels santé du foyer (payload scan) → prochain RDV */
  health: HealthItem[];
  /** désactivé quand un appel est affiché */
  enabled: boolean;
}) {
  const night = useNightMode();
  const [idle, setIdle] = useState(false);
  const [members, setMembers] = useState<PresenceMember[] | null>(null);
  const [menuToday, setMenuToday] = useState<{ lunch: MenuSlot | null; dinner: MenuSlot | null } | null>(null);
  const [pendingCount, setPendingCount] = useState(0);

  /* Compteur d'inactivité — tick chaque seconde (aucun setState synchrone) */
  useEffect(() => {
    if (!enabled) return;
    const unbind = bindIdleReset(() => setIdle(false));
    const tick = setInterval(() => {
      setIdle(getIdleSeconds() >= IDLE_AFTER_SEC);
    }, 1000);
    return () => {
      unbind();
      clearInterval(tick);
    };
  }, [enabled]);

  /* Présences + menu du jour — rafraîchis toutes les 60 s */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/family/status?zoneSlug=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (data?.success && Array.isArray(data.members)) setMembers(data.members);
        if (data?.success && data.menuToday) {
          setMenuToday({ lunch: data.menuToday.lunch ?? null, dinner: data.menuToday.dinner ?? null });
        }
      } catch {
        /* réseau — garde les dernières données */
      }
    };
    void load();
    const t = setInterval(() => void load(), 60000);
    return () => clearInterval(t);
  }, [enabled, zoneSlug]);

  /* Appels en attente (badge) — toutes les 30 s */
  useEffect(() => {
    if (!enabled) return;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=pending`,
          { cache: 'no-store' }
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

  const imagePhotos = photos.filter((p) => p?.mimeType?.startsWith('image/'));

  return (
    <AnimatePresence>
      {enabled && idle && (
        <motion.div
          key="idle"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: EASE }}
          className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-[#07050c] p-5 sm:p-8"
          style={night ? { filter: 'brightness(0.85)' } : undefined}
        >
          {/* Bloc 6 : photos en fond */}
          <PhotoSlideshowBlock photos={imagePhotos} night={night} />

          {/* Contenu au-dessus du slideshow */}
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            {/* Bloc 1 : horloge */}
            <div className={night ? 'mt-4' : 'mt-8'}>
              <ClockBlock night={night} />
            </div>

            {/* Grille des blocs 2-5 */}
            <div
              className="mx-auto mt-6 grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2"
              style={night ? { opacity: 0.7 } : undefined}
            >
              <WeatherBlock weather={weather} night={night} />
              <FamilyPresenceBlock zoneSlug={zoneSlug} members={members} night={night} />
              <MenuBlock menuToday={menuToday} night={night} />
              <NextEventBlock health={health} night={night} />
            </div>

            <div className="flex-1" />

            {/* 🔔 appels en attente + aide tactile */}
            <div className="relative z-10 mb-4 flex flex-col items-center gap-2">
              {pendingCount > 0 && (
                <div
                  className="flex items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-bold"
                  style={{
                    borderColor: '#FF7A5955',
                    color: '#ffb39d',
                    background: 'rgba(255,122,89,0.10)',
                  }}
                >
                  <Bell className="h-4 w-4" />
                  {pendingCount} appel{pendingCount > 1 ? 's' : ''} en attente de réponse
                </div>
              )}
              <div
                className="flex items-center gap-2 text-white/35"
                style={{ opacity: night ? 0.5 : 1 }}
              >
                <Hand className="h-4 w-4" />
                <p className="text-[11px]">Touchez l&apos;écran pour ouvrir la pièce</p>
              </div>
              <p
                className="text-[10px] font-bold uppercase tracking-[0.3em]"
                style={{ color: accent, opacity: night ? 0.5 : 0.75 }}
              >
                {zoneName}
                {night ? ' · veilleuse' : ''}
              </p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
