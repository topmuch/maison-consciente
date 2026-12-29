'use client';

/* ═══════════════════════════════════════════════════════════════
   V49 — ÉCRAN DE CONFIRMATION APRÈS ENVOI D'UN MESSAGE VOCAL

   Même école que l'écran « Appel envoyé » (v40, call-confirmation
   .tsx) : le simple toast « Message vocal envoyé à X 🎙️ » devient
   un PLEIN ÉCRAN élégant — ✅ pulse teal, destinataire (avatar ou
   👨‍👩‍👧 famille), nature du message (personnel / famille), durée
   🎙️, heure d'envoi, « ✖️ Fermer », auto-fermeture 5 s.
   Rendu via createPortal (transforms framer-motion du portail).
   Aucun rappel ici : un message vocal se relit dans l'onglet
   Messages — contrairement à l'appel, il n'a pas besoin de « renvoyer ».
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Users, X } from 'lucide-react';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface SentVoiceInfo {
  /** « Amina Diallo » ou « toute la famille » */
  toName: string;
  /** true = message personnel visible uniquement par le destinataire */
  personal: boolean;
  durationSec: number;
  sentAt: string;
}

/* Carte intérieure : montée avec key={sentAt} → useState(5) repart
   de zéro à CHAQUE envoi sans setState synchrone dans l'effet. */
function ConfirmationCard({ info, onClose }: { info: SentVoiceInfo; onClose: () => void }) {
  const [countdown, setCountdown] = useState(5);

  /* Auto-fermeture 5 s — le parent garde juste l'état info */
  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onClose();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [onClose]);

  const time = new Date(info.sentAt).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
          <motion.div
            key="voice-confirmation-card"
            initial={{ scale: 0.92, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.94, y: 12, opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0e0b18] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* ✅ pulse teal — même signature visuelle que « Appel envoyé » */}
            <motion.div
              animate={{ scale: [1, 1.2, 1] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              className="mx-auto flex h-20 w-20 items-center justify-center rounded-full shadow-[0_0_40px_rgba(34,227,192,0.45)]"
              style={{ background: 'rgba(34,227,192,0.16)', border: '2px solid #22E3C0' }}
            >
              <Check className="h-10 w-10" style={{ color: '#22E3C0' }} />
            </motion.div>

            <h2
              className="mt-4 text-2xl font-extrabold text-white"
              style={{ fontFamily: 'Sora, sans-serif' }}
            >
              Message vocal envoyé
            </h2>

            {/* Destinataire */}
            <div className="mt-5 flex items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
              {info.personal ? (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#6B46C1] text-sm font-extrabold text-white">
                  {info.toName.slice(0, 1).toUpperCase()}
                </span>
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#6B46C1] text-white">
                  <Users className="h-5 w-5" />
                </span>
              )}
              <span className="text-left">
                <span className="block text-sm font-bold text-white">
                  {info.personal ? `👤 ${info.toName}` : '👨‍👩‍👧 Toute la famille'}
                </span>
                <span className="block text-[11px] text-white/60">
                  {info.personal
                    ? '🔒 Message personnel — visible uniquement par ce membre'
                    : '🏠 Message famille — visible par tous'}
                </span>
              </span>
            </div>

            {/* Aperçu du vocal */}
            <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">
                🎙️ Message vocal
              </p>
              <p className="mt-1 text-sm font-bold text-white">
                Durée {info.durationSec}s · prêt à écouter
              </p>
            </div>

            <p className="mt-3 text-[11px] text-white/50">⏱️ Envoyé à {time}</p>

            <button
              onClick={onClose}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold text-[#0a0712] transition-transform duration-300 hover:scale-[1.02]"
              style={{ background: '#FFFFFF', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            >
              <X className="h-4 w-4" />
              ✖️ Fermer
            </button>
            <p className="mt-3 text-[10px] text-white/35">
              Fermeture auto dans {countdown}s
            </p>
  </motion.div>
  );
}

export function VoiceMessageConfirmationScreen({
  info,
  onClose,
}: {
  info: SentVoiceInfo | null;
  onClose: () => void;
}) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {info && (
        <motion.div
          key="voice-confirmation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm"
          onClick={onClose}
        >
          <ConfirmationCard key={info.sentAt} info={info} onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
