'use client';

/* ═══════════════════════════════════════════════════════════════
   FOND — SLIDESHOW PHOTOS DE LA FAMILLE (v42 veille premium)

   L'arrière-plan de la veille = les PHOTOS RÉELLES du foyer
   (MediaItem — bibliothèque locale alimentée par le Google
   Photos Picker v41 ; l'affichage ne fait aucun appel Google et
   marche hors-ligne). Chaque photo 30 s, fondu croisé 2 s,
   overlay dégradé violet profond par-dessus pour la lisibilité.

   Sans photos configurées → photos d'ambiance par défaut
   (chambre/salon luxueux — URLs de la spec premium). Mode nuit :
   slideshow FIGÉ sur une seule photo (pas de transition).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export interface IdlePhoto {
  id: string;
  url: string;
  filename: string;
}

export const DEFAULT_IDLE_PHOTOS: IdlePhoto[] = [
  {
    id: 'default-night-bedroom',
    url: 'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1920&q=85',
    filename: 'Ambiance nuit — chambre',
  },
  {
    id: 'default-night-salon',
    url: 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?w=1920&q=85',
    filename: 'Ambiance nuit — salon',
  },
];

const PHOTO_INTERVAL_MS = 30_000;
const CROSSFADE_MS = 2_000;

export function PhotoSlideshow({ photos, night }: { photos: IdlePhoto[]; night: boolean }) {
  const list = photos.length > 0 ? photos : DEFAULT_IDLE_PHOTOS;
  const [index, setIndex] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);

  useEffect(() => {
    if (night || list.length <= 1) return;
    const t = setInterval(() => {
      setIndex((i) => {
        setPrev(i);
        return (i + 1) % list.length;
      });
    }, PHOTO_INTERVAL_MS);
    return () => clearInterval(t);
  }, [night, list.length]);

  // Retire l'ancienne couche une fois le fondu croisé terminé
  useEffect(() => {
    if (prev === null) return;
    const t = setTimeout(() => setPrev(null), CROSSFADE_MS + 600);
    return () => clearTimeout(t);
  }, [prev]);

  // Correction d'index si la liste a rétréci (photos supprimées)
  const safeIndex = list.length > 0 ? index % list.length : 0;

  return (
    <div className="idle-bg" aria-hidden>
      {prev !== null && prev !== safeIndex && (
        <div
          className="idle-bg-photo"
          style={{ backgroundImage: `url(${list[prev % list.length].url})`, opacity: 1 }}
        />
      )}
      <div
        key={list[safeIndex]?.id}
        className="idle-bg-photo"
        style={{
          backgroundImage: `url(${list[safeIndex]?.url ?? ''})`,
          animation: `idleBgFadeIn ${CROSSFADE_MS}ms ease forwards`,
        }}
      />
      <div className="idle-bg-overlay" />
      <div className="idle-bg-vignette" />
      <style>{`@keyframes idleBgFadeIn { from { opacity: 0; } to { opacity: 1; } }`}</style>
    </div>
  );
}
