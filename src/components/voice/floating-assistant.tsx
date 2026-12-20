'use client';

/* ═══════════════════════════════════════════════════════
   ASSISTANT MAELLIS FLOTTANT — disponible partout dans le
   dashboard. Orb poussoir : on appuie, on parle, Maellis
   répond à voix haute (STT navigateur → /api/voice/process
   → TTS navigateur). Panneau repliable en bas à droite.
   ═══════════════════════════════════════════════════════ */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, X } from 'lucide-react';
import { HybridVoiceControl } from '@/components/voice/HybridVoiceControl';
import { useAuthStore } from '@/store/auth-store';

export function FloatingMaellisAssistant() {
  const [open, setOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const householdId = user?.householdId;

  // Pas de foyer rattaché (ex: superadmin sans foyer) → pas d'assistant
  if (!householdId) return null;

  return (
    <div
      className="fixed right-5 z-40 flex flex-col items-end gap-3"
      style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
    >
      <AnimatePresence>
        {open && (
          // Pas de `scale` : animer scale sur un élément glass-strong (backdrop-filter)
          // déforme le panneau dans Chrome/Safari. Opacité + y uniquement.
          // overflow-hidden + max-h bornent la hauteur, le contenu scrolle.
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="flex max-h-[85dvh] w-[min(92vw,380px)] origin-bottom-right flex-col overflow-hidden glass-strong rounded-3xl border border-white/[0.08] shadow-2xl p-5"
          >
            <div className="mb-3 flex shrink-0 items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15">
                  <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#e2e8f0] leading-tight">
                    Maellis, votre assistant
                  </p>
                  <p className="text-[11px] text-[#64748b]">
                    Appuyez sur l&apos;orbe et parlez — je réponds à voix haute
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Fermer l'assistant Maellis"
                className="rounded-lg p-2 text-[#64748b] transition-colors hover:bg-white/[0.06] hover:text-[#e2e8f0] min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* Contenu scrollable si le panneau atteint max-h (petits écrans) */}
            <div className="min-h-0 flex-1 overflow-y-auto">
              <HybridVoiceControl householdId={householdId} rate={1.0} volume={0.9} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Orb flottant */}
      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Fermer l\'assistant Maellis' : 'Ouvrir l\'assistant Maellis'}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-gold shadow-[0_0_24px_var(--accent-primary-glow)] transition-all"
      >
        <span className="absolute inset-0 rounded-full bg-[var(--accent-primary)]/25 animate-ping [animation-duration:2.4s]" />
        <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gradient-gold">
          {open ? (
            <X className="h-5 w-5 text-[#04201c]" />
          ) : (
            <Mic className="h-5 w-5 text-[#04201c]" />
          )}
        </span>
      </motion.button>
    </div>
  );
}
