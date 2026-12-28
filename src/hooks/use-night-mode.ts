'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v40) — MODE NUIT (22 h – 7 h)

   Détermine si la tablette est en « veilleuse » : luminosité
   réduite, horloge ambre plus petite, blocs adoucis, slideshow
   figé. Vérification chaque minute ; classe CSS `night-mode`
   posée sur <html> pour les styles globaux éventuels.

   Override manuel (aperçu + tests) : localStorage
   `mc-night-mode-override` = 'night' | 'day' | 'auto' (défaut).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export const NIGHT_MODE_KEY = 'mc-night-mode-override';
export const NIGHT_START_HOUR = 22;
export const NIGHT_END_HOUR = 7;

function computeNight(): boolean {
  try {
    const override = localStorage.getItem(NIGHT_MODE_KEY);
    if (override === 'night') return true;
    if (override === 'day') return false;
  } catch {
    /* navigation privée — heure réelle */
  }
  const hour = new Date().getHours();
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
}

export function useNightMode(): boolean {
  const [night, setNight] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      const isNight = computeNight();
      setNight(isNight);
      try {
        document.documentElement.classList.toggle('night-mode', isNight);
      } catch {
        /* pas de DOM (iframe sandbox) */
      }
    };
    // Premier calcul hors rendu (évite setState synchrone dans l'effet)
    const raf = requestAnimationFrame(apply);
    const interval = setInterval(apply, 60000);
    const onToggle = () => apply();
    window.addEventListener('mc-night-mode-changed', onToggle);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      clearInterval(interval);
      window.removeEventListener('mc-night-mode-changed', onToggle);
      try {
        document.documentElement.classList.remove('night-mode');
      } catch {
        /* ignore */
      }
    };
  }, []);

  return night;
}

/** Change l'override et notifie les écrans ouverts (aperçu / réglages) */
export function setNightModeOverride(mode: 'auto' | 'night' | 'day'): void {
  try {
    if (mode === 'auto') localStorage.removeItem(NIGHT_MODE_KEY);
    else localStorage.setItem(NIGHT_MODE_KEY, mode);
  } catch {
    /* navigation privée */
  }
  window.dispatchEvent(new CustomEvent('mc-night-mode-changed'));
}
