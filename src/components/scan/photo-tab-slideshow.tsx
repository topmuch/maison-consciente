'use client';

/* ═══════════════════════════════════════════════════════════════
   ONGLET PHOTOS — DIAPORAMA LENT DES PHOTOS DU FOYER (v50)

   Ticket utilisateur (29/12, après la v47) : « maintenant enlève le
   slide en fond d'écran dans les QR codes — je voulais le slide sur
   l'onglet photo de la maison, pas en fond d'écran ; restaure l'image
   du fond d'écran ».

   → La v47 avait mis le diaporama Google Photos EN FOND du portail
     QR ; la v50 le DÉMÉNAGE dans l'onglet Photos (carte en haut de
     l'onglet) et le fond d'écran REDEVIENT la photo de pièce fixe
     d'origine (restaurée dans portal-view).

   Ici : les VRAIES photos du foyer (MediaItem — bibliothèque
   alimentée par le Google Photos Picker v41+, servies hors-ligne
   via /api/media?id= — AUCUN appel Google à l'affichage) défilent
   en fondu croisé lent — 20 s par photo, réglable via ?slide=
   <secondes> borné 5–600 (kiosques / tests). Endpoint inchangé
   /api/photos/<householdId>/slideshow (partagé avec la veille).
   Aucune photo du foyer → la carte ne se montre pas (l'onglet
   Photos garde sa bibliothèque habituelle).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export interface ZonePhotoItem {
  id: string;
  url: string;
  filename: string;
}

const CROSSFADE_MS = 1_800;
const REFRESH_MS = 10 * 60_000;

export function PhotoTabSlideshow({
  zoneSlug,
  householdId,
  initialPhotos,
  accent = '#00e5d0',
}: {
  zoneSlug: string;
  householdId: string | null;
  /** Photos déjà connues du scan (mediaLibrary) — premier affichage instantané */
  initialPhotos?: ZonePhotoItem[];
  accent?: string;
}) {
  const [photos, setPhotos] = useState<ZonePhotoItem[]>(() =>
    (initialPhotos ?? []).slice(0, 30),
  );
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  /* ?slide=<sec> — override kiosque / test (borné 5–600), lu une seule fois
     au premier rendu client (lazy init, pas d'effet) */
  const [intervalSec, setIntervalSec] = useState(() => {
    if (typeof window === 'undefined') return 20;
    const raw = new URLSearchParams(window.location.search).get('slide');
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.min(Math.max(Math.trunc(n), 5), 600) : 20;
  });

  /* Photos réelles du foyer — endpoint dédié veille/portail (30 max) */
  useEffect(() => {
    if (!householdId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(
          `/api/photos/${householdId}/slideshow?zone=${encodeURIComponent(zoneSlug)}&limit=30`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (
          !cancelled &&
          data?.success &&
          Array.isArray(data.photos) &&
          data.photos.length > 0
        ) {
          setPhotos(data.photos);
        }
      } catch {
        /* réseau — garde les photos courantes / initiales */
      }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [householdId, zoneSlug]);

  /* Avance d'une photo — fondu croisé lent */
  useEffect(() => {
    if (photos.length <= 1) return;
    const t = setInterval(() => {
      setIndex((i) => {
        setPrev(i);
        return (i + 1) % photos.length;
      });
    }, intervalSec * 1000);
    return () => clearInterval(t);
  }, [photos.length, intervalSec]);

  /* Retire l'ancienne couche une fois le fondu terminé */
  useEffect(() => {
    if (prev === null) return;
    const t = setTimeout(() => setPrev(null), CROSSFADE_MS + 600);
    return () => clearTimeout(t);
  }, [prev]);

  /* Aucune photo du foyer : pas de carte — l'onglet garde sa bibliothèque */
  if (photos.length === 0) return null;

  const safeIndex = index % photos.length;

  return (
    <section
      data-photo-tab-slideshow
      className="mb-4 overflow-hidden rounded-3xl border border-white/10 bg-[#0e0b18]/72 shadow-2xl backdrop-blur-xl"
      aria-label="Diaporama des photos de la maison"
    >
      {/* En-tête de la carte */}
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
        <p
          className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]"
          style={{ color: accent }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            aria-hidden
          >
            <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
            <circle cx="9" cy="9" r="2" />
            <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
          </svg>
          Diaporama de la maison
        </p>
        <p className="text-[10px] font-semibold text-white/45">
          {photos.length} photo{photos.length > 1 ? 's' : ''} · 1 toutes les {intervalSec}s
        </p>
      </div>

      {/* Cadre du diaporama — fondu croisé lent (2 couches superposées) */}
      <div className="relative aspect-[16/9] w-full overflow-hidden">
        {prev !== null && prev !== safeIndex && (
          <img
            key={`tab-prev-${photos[prev % photos.length].id}`}
            src={photos[prev % photos.length].url}
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: 1 }}
          />
        )}
        <img
          key={`tab-photo-${photos[safeIndex].id}`}
          src={photos[safeIndex].url}
          alt={photos[safeIndex].filename || 'Photo de la maison'}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ animation: `photoTabFadeIn ${CROSSFADE_MS}ms ease forwards` }}
        />
        <style>{`@keyframes photoTabFadeIn { from { opacity: 0; } to { opacity: 1; } }`}</style>
        {/* Légère patine pour la lisibilité de la légende */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />
        <div
          className="absolute inset-0"
          style={{ background: `radial-gradient(700px 300px at 85% 110%, ${accent}1a, transparent 60%)` }}
        />
        {/* Légende : nom du fichier + avancement */}
        <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
          <p className="min-w-0 truncate text-xs font-bold text-white/85" style={{ textShadow: '0 1px 8px rgba(0,0,0,0.7)' }}>
            {photos[safeIndex].filename || 'Photo de la maison'}
          </p>
          <p className="shrink-0 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-bold text-white/75 backdrop-blur-md">
            {safeIndex + 1} / {photos.length}
          </p>
        </div>
      </div>
    </section>
  );
}
