'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — ÉCRAN D'INACTIVITÉ TABLETTE

   La tablette d'une pièce reste « cadre photo » après 90 s sans
   interaction : grande horloge, date, nom de la pièce, météo déjà
   affichée par le portail, rappel des appels en attente. Toute
   interaction (toucher) la dissout instantanément ; un appel
   entrant la ferme aussi (le parent coupe le rendu).
   Le Wake Lock + la boucle audio silencieuse sont gérés par
   src/lib/tablet-mode.ts (montés par le portail).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Hand } from 'lucide-react';
import { bindIdleReset, getIdleSeconds, IDLE_AFTER_SEC } from '@/lib/tablet-mode';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function clockNow(): { time: string; date: string } {
  const d = new Date();
  return {
    time: d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    date: d.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
  };
}

export function CallIdleOverlay({
  zoneName,
  accent,
  pendingCount,
  enabled,
}: {
  zoneName: string;
  accent: string;
  /** appels non traités (24 h) — rappel discret sur le cadre */
  pendingCount: number;
  /** activer/désactiver (désactivé quand un appel est affiché) */
  enabled: boolean;
}) {
  const [idle, setIdle] = useState(false);
  const [now, setNow] = useState<{ time: string; date: string }>({ time: '--:--', date: '' });

  /* Compteur d'inactivité — tick chaque seconde (aucun setState synchrone) */
  useEffect(() => {
    if (!enabled) return;
    const unbind = bindIdleReset(() => setIdle(false));
    const tick = setInterval(() => {
      setIdle(getIdleSeconds() >= IDLE_AFTER_SEC);
      setNow(clockNow());
    }, 1000);
    return () => {
      unbind();
      clearInterval(tick);
    };
  }, [enabled]);

  return (
    <AnimatePresence>
      {enabled && idle && (
        <motion.div
          key="idle"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8, ease: EASE }}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-between bg-[#07050c] p-10 text-center"
        >
          <div className="mt-16">
            <motion.p
              animate={{ opacity: [1, 0.8, 1] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              className="text-[clamp(64px,16vw,150px)] font-extrabold leading-none text-white"
              style={{ fontFamily: 'Sora, sans-serif' }}
            >
              {now.time}
            </motion.p>
            <p className="mt-2 text-sm capitalize text-white/50">{now.date}</p>
            <p className="mt-1 text-xs font-bold uppercase tracking-[0.35em]" style={{ color: accent }}>
              {zoneName}
            </p>
          </div>

          <div className="mb-16 space-y-3">
            {pendingCount > 0 && (
              <div
                className="flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold"
                style={{ borderColor: '#FF7A5955', color: '#ffb39d', background: 'rgba(255,122,89,0.08)' }}
              >
                <Bell className="h-4 w-4" />
                {pendingCount} appel{pendingCount > 1 ? 's' : ''} en attente de réponse
              </div>
            )}
            <div className="flex items-center justify-center gap-2 text-white/30">
              <Hand className="h-4 w-4" />
              <p className="text-[11px]">Touchez l&apos;écran pour ouvrir la pièce</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
