'use client';

/* ═══════════════════════════════════════════════════════════════
   ÉCRAN DE VEILLE PREMIUM (v42) — détection d'inactivité

   La tablette murale est always-on 24/7 : sans interaction
   pendant 60 s (par défaut), l'écran bascule vers la veille
   premium. Le moindre toucher la dissout instantanément et
   laisse passer les appels internes.

   Override par URL `?idle=<secondes>` (borné 5–600) : réglage
   fin des kiosques + tests E2E (sinon attendre 60 s à chaque
   capture). L'absence du paramètre = comportement standard.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { bindIdleReset, getIdleSeconds } from '@/lib/tablet-mode';

export const DEFAULT_IDLE_AFTER_SEC = 60;

export function getIdleAfterSecOverride(): number {
  if (typeof window === 'undefined') return DEFAULT_IDLE_AFTER_SEC;
  try {
    const raw = new URLSearchParams(window.location.search).get('idle');
    const n = raw ? Number(raw) : NaN;
    if (Number.isFinite(n)) {
      return Math.min(Math.max(Math.trunc(n), 5), 600);
    }
  } catch {
    /* URLSearchParams indisponible */
  }
  return DEFAULT_IDLE_AFTER_SEC;
}

export function useIdleScreen(enabled: boolean): { idle: boolean; resetIdle: () => void } {
  const [idle, setIdle] = useState(false);
  const afterSecRef = useRef(DEFAULT_IDLE_AFTER_SEC);

  useEffect(() => {
    if (!enabled) return;
    afterSecRef.current = getIdleAfterSecOverride();
    // Premier calcul immédiat (sans setState synchrone dans l'effet)
    const raf = requestAnimationFrame(() => {
      setIdle(getIdleSeconds() >= afterSecRef.current);
    });
    const unbind = bindIdleReset(() => setIdle(false));
    const tick = setInterval(() => {
      setIdle(getIdleSeconds() >= afterSecRef.current);
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      unbind();
      clearInterval(tick);
    };
  }, [enabled]);

  const resetIdle = useCallback(() => setIdle(false), []);
  return { idle, resetIdle };
}
