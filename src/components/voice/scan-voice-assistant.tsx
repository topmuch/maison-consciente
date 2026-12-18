'use client';

/* ═══════════════════════════════════════════════════════════════
   SCAN VOICE ASSISTANT — Maellis sur la page QR (PUBLIC)

   Orb flottant + panneau : le visiteur appuie et parle
   (STT navigateur → /api/scan-voice slug-autorisé → réponse
   à voix haute + écrite). Intentions invité : météo, actualités,
   horoscope, blague, recette… Les annonces de rappels du foyer
   sont aussi écoutées via le flux SSE du QR.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, X, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useMaellisVoice } from '@/hooks/useMaellisVoice';
import { isVoiceMuted, speak, speakOnReady } from '@/lib/maellis-voice';
import { VoiceMuteButton } from '@/components/voice/voice-mute-button';

export function ScanVoiceAssistant({ slug, householdName }: { slug: string; householdName?: string | null }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [typedInput, setTypedInput] = useState('');
  const welcomedRef = useRef(false);
  const speechStartedRef = useRef(false);

  const voice = useMaellisVoice({
    lang: 'fr-FR',
    onTranscript: (text, isFinal) => {
      if (isFinal && text.trim()) void sendToMaellis(text.trim());
    },
  });

  /* ── Accueil ÉCRIT à l'ouverture du panneau ──
     (la bienvenue VOCALE est déjà jouée par ScanVoiceIntegration —
     la répéter ici empilait deux annonces et donnait une boucle) */
  useEffect(() => {
    if (!open || welcomedRef.current) return;
    welcomedRef.current = true;
    setReply('Bonjour ! Appuyez sur l’orbe et parlez, ou écrivez votre question 👇');
  }, [open]);

  const sendToMaellis = async (text: string) => {
    if (sending) return;
    setSending(true);
    speechStartedRef.current = false;
    setReply(null);
    try {
      const res = await fetch('/api/scan-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, text }),
      });
      const data = await res.json();
      const message: string = data.message || data.error || 'Je n’ai pas compris, pouvez-vous reformuler ?';
      setReply(message);
      // Réponse à voix haute (sauf MUTE) — la réponse est aussi écrite
      if (!isVoiceMuted()) {
        void voice.speak(message);
      }
    } catch {
      setReply('Connexion impossible pour le moment.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-[min(92vw,380px)] rounded-3xl border border-white/[0.1] bg-[#181226]/95 shadow-2xl backdrop-blur-xl p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15">
                  <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white leading-tight">Maellis, votre assistant</p>
                  <p className="text-[11px] text-white/50">Appuyez sur l&apos;orbe et parlez — je réponds à voix haute</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="Fermer l'assistant"
                className="rounded-lg p-2 text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Réponse écrite */}
            {(reply || sending || voice.interimTranscript) && (
              <div className="mb-3 min-h-[54px] rounded-2xl bg-white/[0.05] p-3 text-sm leading-relaxed text-white/85">
                {sending ? (
                  <span className="flex items-center gap-2 text-white/60">
                    <Loader2 className="h-4 w-4 animate-spin" /> Maellis réfléchit…
                  </span>
                ) : voice.interimTranscript ? (
                  <span className="italic text-white/60">« {voice.interimTranscript} »</span>
                ) : (
                  reply
                )}
              </div>
            )}

            {/* Saisie clavier (fallback si STT indisponible) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const t = typedInput.trim();
                if (t) {
                  setTypedInput('');
                  void sendToMaellis(t);
                }
              }}
              className="flex gap-2"
            >
              <input
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder={voice.capabilities.sttSupported ? 'Ou écrivez ici…' : 'Micro indisponible — écrivez ici'}
                className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/35 focus:border-[var(--accent-primary)]/50 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!typedInput.trim() || sending}
                className="h-10 rounded-xl bg-[var(--accent-primary)]/15 px-3 text-sm font-semibold text-[var(--accent-primary)] disabled:opacity-40"
              >
                Envoyer
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Orb flottant */}
      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => {
          setOpen((v) => !v);
          if (!open && voice.capabilities.sttSupported && !isVoiceMuted()) {
            // Ouvre le panneau et lance l'écoute au 2e tap sur l'orbe (déjà ouvert)
            setTimeout(() => {
              try {
                voice.toggleListening();
              } catch {
                toast.info('Touchez l’orbe pour parler');
              }
            }, 600);
          }
        }}
        aria-label={open ? 'Fermer Maellis' : 'Ouvrir Maellis, assistant vocal'}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-gold shadow-[0_0_24px_var(--accent-primary-glow)] transition-all"
      >
        <span className="absolute inset-0 rounded-full bg-[var(--accent-primary)]/25 animate-ping [animation-duration:2.4s]" />
        <Mic className="relative h-6 w-6 text-[#0b0817]" />
      </motion.button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   SCAN VOICE INTEGRATION — point de montage unique sur la page QR :
   assistant vocal + bouton MUTE + écoute des rappels (SSE public)
   + bienvenue vocale de bienvenue à l'arrivée.
   ═══════════════════════════════════════════════════════════════ */
export function ScanVoiceIntegration({
  slug,
  householdName,
}: {
  slug: string;
  householdName?: string | null;
}) {
  useEffect(() => {
    // Bienvenue vocale (nom du foyer) — rejouée au 1er geste si autoplay bloqué
    const where = householdName ? `de ${householdName}` : 'de la maison';
    const cleanup = speakOnReady(
      `Bienvenue ! Je suis Maellis, l'assistant vocal ${where}. Les annonces de la maison vous accompagnent pendant votre visite.`,
    );
    // Permission notification navigateur (annonces même en arrière-plan de l'onglet)
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => { /* refusé */ });
    }
    return cleanup;
  }, [householdName]);

  useEffect(() => {
    // Écoute SSE publique du foyer : rappels programmés annoncés à voix haute
    const es = new EventSource(`/api/scan-sse?slug=${encodeURIComponent(slug)}`);
    const onReminderFire = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as { text?: string };
        const text = data.text ?? 'Rappel';
        toast(`⏰ ${text}`, { description: 'Rappel de la maison — annonce vocale' });
        if (!isVoiceMuted()) {
          void speak(`Rappel : ${text}`, { interrupt: true });
        }
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('⏰ Maellis — Rappel', { body: text });
        }
      } catch {
        // payload invalide
      }
    };
    es.addEventListener('reminder:fire', onReminderFire as EventListener);

    // RDV & événements de l'agenda à l'heure (scheduler serveur)
    const onAppointmentFire = (event: MessageEvent) => {
      try {
        const data = JSON.parse(event.data) as {
          title?: string;
          location?: string | null;
          date?: string;
          kind?: string;
        };
        const title = data.title ?? 'Rendez-vous';
        const at = data.date
          ? ` prévu à ${new Date(data.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
          : '';
        const where = data.location ? `, à ${data.location}` : '';
        const isBirthday = data.kind === 'birthday';
        toast(`📅 ${title}${at}${where}`, {
          description: isBirthday ? 'Anniversaire du foyer' : 'Rendez-vous — annonce vocale',
        });
        if (!isVoiceMuted()) {
          const spoken = isBirthday
            ? `Aujourd'hui : ${title} !`
            : `Rendez-vous : ${title}${at}${where}.`;
          void speak(spoken, { interrupt: true });
        }
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('📅 Maellis — Rendez-vous', { body: `${title}${at}${where}` });
        }
      } catch {
        // payload invalide
      }
    };
    es.addEventListener('appointment:fire', onAppointmentFire as EventListener);
    return () => es.close();
  }, [slug]);

  return (
    <>
      <VoiceMuteButton position="fixed" />
      <ScanVoiceAssistant slug={slug} householdName={householdName} />
    </>
  );
}
