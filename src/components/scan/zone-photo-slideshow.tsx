'use client';

/* ═══════════════════════════════════════════════════════════════
   FOND DU PORTAIL QR — SLIDESHOW LENT DES PHOTOS GOOGLE (v47)

   Les pages QR (salon, chambre, cuisine…) affichaient une photo
   de pièce FIXE (/maellis/salon.jpg…). Désormais : les VRAIES
   photos du foyer (MediaItem — bibliothèque alimentée par le
   Google Photos Picker v41+, servies hors-ligne via /api/media?id=
   — AUCUN appel Google à l'affichage) défilent en fondu croisé
   lent — 20 s par photo, réglable via ?slide=<secondes> borné
   5–600 (kiosques / tests).

   Repli zéro régression : tant qu'aucune photo du foyer n'est
   disponible → l'ancienne photo de pièce fixe reste peinte en
   couche de base (jamais d'écran vide, même photo qu'avant la v47).
   Voiles haut/bas allégés : le cœur de l'écran laisse VOIR la
   photo pendant que le bandeau d'accueil et la barre d'onglets
   restent parfaitement lisibles.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export interface ZonePhotoItem {
  id: string;
  url: string;
  filename: string;
}

const CROSSFADE_MS = 1_800;
const REFRESH_MS = 10 * 60_000;

export function ZonePhotoSlideshow({
  zoneSlug,
  householdId,
  fallbackPhoto,
  initialPhotos,
  accent = '#00e5d0',
}: {
  zoneSlug: string;
  householdId: string | null;
  fallbackPhoto: string | null;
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
    const load = async () => {
      try {
        const res = await fetch(
          `/api/photos/${householdId}/slideshow?zone=${encodeURIComponent(zoneSlug)}&limit=30`,
          { cache: 'no-store' },
        );
        const data = await res.json();
        if (data?.success && Array.isArray(data.photos) && data.photos.length > 0) {
          setPhotos(data.photos);
        }
      } catch {
        /* réseau — garde les photos courantes / initiales */
      }
    };
    void load();
    const t = setInterval(load, REFRESH_MS);
    return () => clearInterval(t);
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

  if (!fallbackPhoto && photos.length === 0) return null;

  const safeIndex = photos.length > 0 ? index % photos.length : 0;

  return (
    <div className="fixed inset-0 z-0" data-zone-slideshow aria-hidden>
      {/* Couche de base : photo de pièce fixe (repli) — reste peinte sous
          le slideshow pour qu'aucun fondu ne montre jamais d'écran vide */}
      {fallbackPhoto && (
        <img src={fallbackPhoto} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {photos.length > 0 && (
        <>
          {prev !== null && prev !== safeIndex && (
            <div
              key={`zone-prev-${photos[prev % photos.length].id}`}
              className="zone-slideshow-photo absolute inset-0 bg-cover bg-center"
              style={{
                backgroundImage: `url(${photos[prev % photos.length].url})`,
                opacity: 1,
              }}
            />
          )}
          <div
            key={`zone-photo-${photos[safeIndex].id}`}
            className="zone-slideshow-photo absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url(${photos[safeIndex].url})`,
              animation: `zoneBgFadeIn ${CROSSFADE_MS}ms ease forwards`,
            }}
          />
          <style>{`@keyframes zoneBgFadeIn { from { opacity: 0; } to { opacity: 1; } }`}</style>
        </>
      )}
      {/* Voiles pour la lisibilité : haut (bandeau d'accueil) + bas (onglets),
          cœur de l'écran dégagé pour laisser apparaître les photos (v47) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(10,7,18,0.82) 0%, rgba(10,7,18,0.42) 26%, rgba(10,7,18,0.34) 55%, rgba(10,7,18,0.92) 100%)',
        }}
      />
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(900px 500px at 85% 110%, ${accent}1f, transparent 60%)` }}
      />
    </div>
  );
}
