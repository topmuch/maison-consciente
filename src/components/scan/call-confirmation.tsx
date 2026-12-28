'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v40) — ÉCRAN DE CONFIRMATION APRÈS ENVOI

   Remplace l'ancien retour « historique » après l'envoi d'un appel :
   plein écran élégant — ✅ pulse vert, destinataire + pièce,
   aperçu du message, heure d'envoi, « ⏰ Rappeler dans 2 min »
   (ré-émission RÉELLE du même message via POST /api/calls
   action=resend après 120 s, programmée côté client et armée même
   si l'écran est fermé), « ✖️ Fermer », auto-fermeture 5 s.
   Rendu via createPortal (transforms framer-motion du portail).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface SentCallInfo {
  callId: string;
  toName: string;
  toRoomLabel: string | null;
  text: string;
  /** expéditeur pièce (QR zone) vs membre — adapte la formulation */
  silent?: boolean;
  createdAt: string;
}

/** Rappels armés (callId → true) : jamais deux fois le même rappel */
const armedReminders = new Set<string>();

export function CallConfirmationScreen({
  call,
  zoneSlug,
  onClose,
}: {
  call: SentCallInfo | null;
  zoneSlug: string;
  onClose: () => void;
}) {
  const [countdown, setCountdown] = useState(5);
  const [scheduling, setScheduling] = useState(false);
  const reminderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Compte à rebours d'affichage — la fermeture effective est pilotée
     par le parent (setTimeout 5 s) ; ici on ne fait que décrémenter. */
  useEffect(() => {
    if (!call) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [call]);

  /* Libère le timer de rappel à la fermeture définitive du composant
     (le setTimeout lui-même survit — armé module-level) */
  useEffect(() => {
    return () => {
      if (reminderTimer.current) {
        clearTimeout(reminderTimer.current);
        reminderTimer.current = null;
      }
    };
  }, []);

  const scheduleReminder = useCallback(() => {
    if (!call) return;
    if (armedReminders.has(call.callId)) {
      toast.warning('Rappel déjà programmé pour cet appel.');
      return;
    }
    armedReminders.add(call.callId);
    toast.success(`⏰ Rappel programmé dans 2 min pour ${call.toName}`);
    onClose();
    reminderTimer.current = setTimeout(() => {
      armedReminders.delete(call.callId);
      (async () => {
        try {
          const res = await fetch('/api/calls', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ zoneSlug, action: 'resend', callId: call.callId }),
          });
          const data = await res.json();
          if (!res.ok || !data.success) {
            toast.error(data?.error || 'Rappel impossible — réessayez depuis l\u2019historique');
            return;
          }
          if (data.blocked) {
            toast.warning(`🌙 ${data.message}`);
          } else {
            toast.success(`🔔 Rappel envoyé à ${call.toName}`);
          }
        } catch {
          toast.error('Réseau indisponible — rappel non envoyé');
        }
      })();
    }, 120000); // 2 minutes
  }, [call, onClose, zoneSlug]);

  if (typeof document === 'undefined') return null;

  const time = call
    ? new Date(call.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : '';

  return createPortal(
    <AnimatePresence>
      {call && (
        <motion.div
          key="call-confirmation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.92, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.94, y: 12, opacity: 0 }}
            transition={{ duration: 0.35, ease: EASE }}
            className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0e0b18] p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* ✅ pulse vert */}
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
              Appel envoyé
            </h2>
            {call.silent && (
              <p className="mt-1 text-[11px] font-bold text-[#93C5FD]">
                🤝 Mode silencieux — notification visuelle uniquement
              </p>
            )}

            {/* Destinataire */}
            <div className="mt-5 flex items-center justify-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#6B46C1] text-sm font-extrabold text-white">
                {call.toName.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-left">
                <span className="block text-sm font-bold text-white">👤 {call.toName}</span>
                <span className="block text-[11px] text-white/60">
                  📍 {call.toRoomLabel ?? 'pièce inconnue'} · 📟 Tablette
                </span>
              </span>
            </div>

            {/* Message */}
            <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/40">💬 Message</p>
              <p className="mt-1 truncate text-sm font-bold text-white">« {call.text} »</p>
            </div>

            <p className="mt-3 text-[11px] text-white/50">⏱️ Envoyé à {time}</p>

            {/* Actions */}
            <button
              onClick={scheduleReminder}
              disabled={scheduling}
              className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 text-sm font-extrabold text-white transition-transform duration-300 hover:scale-[1.02] disabled:opacity-60"
              style={{ borderColor: '#F59E0B', background: 'rgba(245,158,11,0.10)', color: '#FCD34D', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            >
              {scheduling ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              ⏰ Rappeler dans 2 min
            </button>
            <button
              onClick={onClose}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold text-[#0a0712] transition-transform duration-300 hover:scale-[1.02]"
              style={{ background: '#FFFFFF', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            >
              <X className="h-4 w-4" />
              ✖️ Fermer
            </button>
            <p className="mt-3 text-[10px] text-white/35">
              Fermeture auto dans {countdown}s
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
