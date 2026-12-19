'use client';

/* ═══════════════════════════════════════════════════════════════
   BOUTON MUTE / UNMUTE — accessible et visible sur toutes les
   interfaces (QR + dashboard). Coupe la voix de l'assistant,
   garde les notifications écrites (toasts + cloche).
   ═══════════════════════════════════════════════════════════════ */

import { useVoiceMutedState, setVoiceMuted } from '@/lib/maellis-voice';
import { Volume2, VolumeX } from 'lucide-react';
import { motion } from 'framer-motion';

export function VoiceMuteButton({
  position = 'fixed',
  size = 'md',
}: {
  position?: 'fixed' | 'inline';
  size?: 'md' | 'lg';
}) {
  const muted = useVoiceMutedState();
  const dims = size === 'lg' ? 'h-12 w-12' : 'h-11 w-11';

  const btn = (
    <motion.button
      whileTap={{ scale: 0.92 }}
      onClick={() => setVoiceMuted(!muted)}
      aria-label={muted ? 'Réactiver la voix de Maellis' : 'Couper la voix de Maellis'}
      title={muted ? 'Voix coupée — appuyez pour réactiver' : 'Couper la voix de Maellis'}
      className={`${dims} flex items-center justify-center rounded-full border shadow-lg backdrop-blur-xl transition-colors ${
        position === 'fixed' ? 'fixed right-4 top-4 z-40' : ''
      } ${
        muted
          ? 'border-red-400/40 bg-red-500/20 text-red-300'
          : 'border-white/[0.12] bg-[#181226]/85 text-white/85'
      }`}
    >
      {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
      {muted && (
        <span className="absolute -bottom-1 -right-1 rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
          MUTE
        </span>
      )}
    </motion.button>
  );

  return btn;
}
