'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — ÉCRAN DE RÉCEPTION PLEIN ÉCRAN

   Affiché sur la tablette de la pièce du destinataire quand un
   appel arrive (SSE « internal-call ») :
     • ding dong Web Audio (3 bips si URGENT) + vibration ;
     • annonce Amina : « {Prénom}, {Expéditeur} vous appelle depuis
       {Pièce}. Message : {texte}. » (Web Speech, voix de la maison)
       — ou lecture du message vocal reçu ;
     • modes silencieux (Réunion / Sieste DND) : AUCUN son ni voix,
       seule la carte s'affiche ;
     • « ✅ J'ARRIVE » → POST /api/calls answer + confirmation à
       l'expéditeur (SSE) ; « ⏰ PLUS TARD » → POST later.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, CheckCheck, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { playCallAnswered, playCallRing } from '@/lib/ding-dong';
import { InternalCallPayload } from '@/lib/quick-messages';
import { generateAnnouncement } from '@/lib/clean-text-tts';
import { speak } from '@/lib/maellis-voice';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function CallReceivedOverlay({
  call,
  zoneSlug,
  onClose,
}: {
  call: InternalCallPayload | null;
  /** slug de CE portail — utilisé pour l'accusé et la réponse */
  zoneSlug: string;
  /** ferme SANS répondre (utilisé quand l'expéditeur annule / répond) */
  onClose: () => void;
}) {
  const [answering, setAnswering] = useState<'answer' | 'later' | null>(null);
  const announcedRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  /* À l'affichage : ding dong + annonce Amina + accusé « delivered » */
  useEffect(() => {
    if (!call) return;
    // 1. Sonnerie (sauf mode silencieux DND)
    if (!call.silent) playCallRing(call.urgent);
    // 2. Annonce Amina — une seule fois par appel (id)
    if (announcedRef.current !== call.id) {
      announcedRef.current = call.id;
      if (!call.silent) {
        if (call.kind === 'voice' && call.audioBase64) {
          // Message vocal : on le JOUE (après le ding dong)
          const a = new Audio(call.audioBase64);
          audioRef.current = a;
          window.setTimeout(() => {
            void a.play().catch(() => {
              speak('Message vocal reçu.');
            });
          }, call.urgent ? 800 : 650);
        } else {
          window.setTimeout(() => {
            speak(generateAnnouncement(call));
          }, call.urgent ? 800 : 650);
        }
      }
    }
    // 3. Accusé de réception serveur (status → delivered)
    fetch('/api/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoneSlug, action: 'received', callId: call.id }),
    }).catch(() => {});
  }, [call?.id]);

  /* Nettoyage audio à la fermeture */
  useEffect(() => {
    if (!call && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
  }, [call]);

  /* Auto-fermeture après 60 s sans réponse (l'appel reste « delivered ») */
  useEffect(() => {
    if (!call) return;
    const t = setTimeout(() => onClose(), 60000);
    return () => clearTimeout(t);
  }, [call, onClose]);

  if (!call) return null;

  const respond = async (kind: 'answer' | 'later') => {
    setAnswering(kind);
    try {
      if (kind === 'answer') playCallAnswered();
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneSlug,
          action: kind === 'answer' ? 'answer' : 'later',
          callId: call.id,
          answerText: kind === 'answer' ? "J'arrive" : 'Plus tard',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Réponse impossible — réessayez');
        return;
      }
      toast.success(kind === 'answer' ? `✅ ${call.fromName} est prévenu : vous arrivez` : '⏰ Expéditeur prévenu');
      onClose();
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setAnswering(null);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center p-6 text-center"
      style={{
        background: call.urgent
          ? 'linear-gradient(160deg, #2b0f08 0%, #0a0a0f 60%)'
          : 'linear-gradient(160deg, #150f26 0%, #0a0a0f 60%)',
      }}
    >
      {/* Halo pulsant */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/3 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
        style={{ background: call.urgent ? '#FF7A5944' : '#8B5CF644' }}
        animate={{ scale: [1, 1.25, 1], opacity: [0.6, 1, 0.6] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Cloches pulsantes */}
      <motion.div
        animate={{ scale: [1, 1.12, 1] }}
        transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
        className="relative mb-6 flex h-24 w-24 items-center justify-center rounded-full shadow-2xl"
        style={{ background: call.urgent ? '#FF7A59' : '#6B46C1' }}
      >
        <Bell className="h-11 w-11 text-white" />
        {call.urgent && (
          <span className="absolute -right-2 -top-2 rounded-full bg-[#FF7A59] px-2.5 py-1 text-[10px] font-extrabold text-white shadow-lg">
            URGENT
          </span>
        )}
        {call.silent && (
          <span className="absolute -right-2 -top-2 rounded-full bg-[#3B82F6] px-2.5 py-1 text-[10px] font-extrabold text-white shadow-lg">
            SILENCIEUX
          </span>
        )}
      </motion.div>

      <p className="text-xs font-extrabold uppercase tracking-[0.3em] text-white/50">
        {call.urgent ? 'appel urgent' : 'sonnette interne'}
      </p>
      <h2
        className="mt-2 text-4xl font-extrabold text-white"
        style={{ fontFamily: 'Sora, sans-serif' }}
      >
        {call.toName.toUpperCase()}
      </h2>
      <p className="mt-1 text-sm text-white/70">
        {call.fromMemberId
          ? `${call.fromName} vous appelle depuis ${call.fromRoomLabel === 'la maison' ? 'la maison' : `le ${call.fromRoomLabel}`}`
          : `On vous appelle depuis ${call.fromRoomLabel === 'la maison' ? 'la maison' : `le ${call.fromRoomLabel}`}`}
      </p>

      {/* Message */}
      <div
        className="mt-6 w-full max-w-sm rounded-3xl border p-5"
        style={{
          borderColor: call.urgent ? '#FF7A5955' : '#8B5CF655',
          background: 'rgba(255,255,255,0.05)',
        }}
      >
        {call.kind === 'voice' && call.audioBase64 ? (
          <>
            <p className="mb-2 text-xs font-bold text-white/60">🎤 Message vocal</p>
            <audio controls autoPlay src={call.audioBase64} className="w-full" />
          </>
        ) : (
          <>
            <p className="text-xs font-bold text-white/60">💬 Message</p>
            <p className="mt-1 text-lg font-bold text-white">« {call.text} »</p>
          </>
        )}
      </div>

      {/* Boutons d'action */}
      <div className="mt-8 w-full max-w-sm space-y-3">
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => void respond('answer')}
          disabled={answering !== null}
          className="flex h-16 w-full items-center justify-center gap-2 rounded-3xl text-lg font-extrabold text-[#0a0712] shadow-xl disabled:opacity-60"
          style={{ background: '#22E3C0' }}
        >
          <CheckCheck className="h-6 w-6" />
          ✅ J&apos;ARRIVE
        </motion.button>
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => void respond('later')}
          disabled={answering !== null}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-3xl border-2 text-base font-extrabold text-white disabled:opacity-60"
          style={{ borderColor: '#F59E0B', color: '#FCD34D', background: 'rgba(245,158,11,0.08)' }}
        >
          <Clock className="h-5 w-5" />
          ⏰ PLUS TARD
        </motion.button>
      </div>
      <p className="mt-6 text-[10px] text-white/30">
        L&apos;expéditeur est prévenu dès que vous répondez · fermeture auto dans 60 s
      </p>
    </motion.div>
  );
}
