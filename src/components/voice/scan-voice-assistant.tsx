'use client';

/* ═══════════════════════════════════════════════════════════════
   SCAN VOICE ASSISTANT — Maellis sur la page QR (PUBLIC)

   Orb flottant + panneau : le visiteur appuie et parle.
   Deux moteurs de reconnaissance :
   1. STT navigateur (SpeechRecognition) — instantané, transcript live
   2. FALLBACK MICRO ROBUSTE : MediaRecorder → audio base64 →
      /api/scan-voice → transcription serveur (SDK ASR). Fonne dans
      les webviews/navigateurs où SpeechRecognition est absent —
      c'était la cause du « micro ne marche pas » sur les QR.
   UX corrigée : 1er tap = ouvrir + écouter ; tap suivant = parler
   (arrêter/réécouter) ; fermeture uniquement via ✕. Les erreurs
   micro (permission refusée, STT absent) sont AFFICHÉES dans le
   panneau avec la marche à suivre — plus de silence incompréhensible.
   Intentions invité : météo, actualités, horoscope, blague,
   recette… Réponse à voix haute + écrite.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MicOff, Square, X, Loader2, Radio } from 'lucide-react';
import { toast } from 'sonner';
import { useMaellisVoice } from '@/hooks/useMaellisVoice';
import { isVoiceMuted, speak, speakOnReady } from '@/lib/maellis-voice';
import { VoiceMuteButton } from '@/components/voice/voice-mute-button';

/* ── Salutation selon l'heure (le foyer a demandé bonjour/bonsoir
   au lieu d'un texte générique) ── */
function hourGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Bonjour';
  if (h < 18) return 'Bon après-midi';
  return 'Bonsoir';
}

export function ScanVoiceAssistant({
  slug,
  householdName,
  align = 'right',
}: {
  slug: string;
  householdName?: string | null;
  align?: 'right' | 'center';
}) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [typedInput, setTypedInput] = useState('');
  const welcomedRef = useRef(false);

  /* ── Enregistreur serveur (fallback si STT navigateur indisponible) ── */
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
    setReply(`${hourGreeting()} ! Appuyez sur l’orbe et parlez, ou écrivez votre question 👇`);
  }, [open]);

  /* Nettoyage enregistreur à la fermeture */
  useEffect(() => {
    if (!open && recording) stopRecording(false);
     
  }, [open]);

  /* Chef d'orchestre audio : assistant ouvert (écoute, voix,
     enregistrement) → la musique de fond s'arrête ; fermé → reprise. */
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(open ? 'maellis-audio-pause' : 'maellis-audio-resume'));
  }, [open]);

  const stopRecorderOnly = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    try { recorderRef.current?.stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
    setRecSeconds(0);
  };

  const stopRecording = (send = true) => {
    const rec = recorderRef.current;
    if (!rec) return;
    rec.onstop = send
      ? () => {
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          stopRecorderOnly();
          if (blob.size > 2000) void sendAudioToMaellis(blob);
          else setReply('L’enregistrement était vide — réessayez.');
        }
      : () => stopRecorderOnly();
    try { rec.stop(); } catch { stopRecorderOnly(); }
  };

  /* ── Autorisation micro explicite (déclenche la demande navigateur) ── */
  const ensureMicPermission = async (): Promise<MediaStream | null> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return stream;
    } catch {
      return null;
    }
  };

  /* ── Orbe : 1er tap ouvre + écoute ; taps suivants = parler/arrêter ── */
  const handleOrbTap = async () => {
    if (!open) {
      setOpen(true);
      if (!reply) setReply(`${hourGreeting()} ! Appuyez sur l’orbe et parlez, ou écrivez votre question 👇`);
      // Ne pas lancer l'écoute automatiquement : le 1er tap OUvre,
      // le visiteur décide ensuite (évite le blocage autoplay/permission).
      return;
    }
    if (sending) return;
    if (recording) {
      // 2e tap pendant l'enregistrement serveur → arrêter et envoyer
      stopRecording(true);
      return;
    }
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    // Écoute STT navigateur si disponible, sinon enregistrement serveur
    const stream = await ensureMicPermission();
    if (!stream) {
      setReply('Micro non autorisé. Autorisez le micro (icône 🔒 de la barre d’adresse) ou écrivez ci-dessous.');
      return;
    }
    stream.getTracks().forEach((t) => t.stop());
    if (voice.capabilities.sttSupported) {
      voice.startListening();
    } else {
      void startRecording();
    }
  };

  /* ── Enregistrement serveur (fallback universel) ── */
  const startRecording = async () => {
    const stream = await ensureMicPermission();
    if (!stream) {
      setReply('Micro non autorisé. Autorisez le micro (icône 🔒) ou écrivez ci-dessous.');
      return;
    }
    streamRef.current = stream;
    chunksRef.current = [];
    try {
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setRecSeconds(0);
      recTimerRef.current = setInterval(() => {
        setRecSeconds((s) => {
          if (s >= 14) {
            // max 15 s : arrêter et envoyer automatiquement
            stopRecording(true);
            return s;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setReply('Enregistrement impossible sur ce navigateur — écrivez ci-dessous.');
      stopRecorderOnly();
    }
  };

  const sendToMaellis = async (text: string) => {
    if (sending) return;
    setSending(true);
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

  const sendAudioToMaellis = async (blob: Blob) => {
    if (sending) return;
    setSending(true);
    setReply(null);
    try {
      const rawUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      /* Normalisation mime : Chrome émet "audio/webm;codecs=opus" — on
         ne garde que le type de base (l'API tolère aussi les codecs
         côté serveur, ceinture et bretelles) */
      const cleanMime = (blob.type || 'audio/webm').split(';')[0];
      const dataUrl = `data:${cleanMime};base64,${rawUrl.slice(rawUrl.indexOf(',') + 1)}`;
      const res = await fetch('/api/scan-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, audio: dataUrl }),
      });
      const data = await res.json();
      const message: string =
        data.message || data.error || 'Je n’ai pas compris, pouvez-vous reformuler ?';
      setReply(data.transcript ? `« ${data.transcript} » — ${message}` : message);
      if (!isVoiceMuted()) {
        void voice.speak(message);
      }
    } catch {
      setReply('Connexion impossible pour le moment.');
    } finally {
      setSending(false);
    }
  };

  const orbPosition =
    align === 'center'
      ? 'bottom-5 left-1/2 -translate-x-1/2'
      : 'bottom-5 right-5';

  const micStatus = recording
    ? `Enregistrement… ${recSeconds}s — appuyez pour envoyer`
    : voice.isListening
      ? 'Je vous écoute…'
      : null;

  return (
    <div
      className={`fixed ${orbPosition} z-40 flex flex-col items-center gap-3`}
      style={align === 'center' ? { transform: 'translateX(-50%)' } : { alignItems: 'flex-end' }}
    >
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-[min(92vw,380px)] rounded-3xl border border-white/[0.1] bg-[#181226]/95 shadow-2xl backdrop-blur-xl p-5"
            style={align === 'center' ? { marginBottom: 0 } : undefined}
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15">
                  <Mic className="h-4 w-4 text-[var(--accent-primary)]" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white leading-tight">Maellis, votre assistant</p>
                  <p className="text-[11px] text-white/50">
                    {voice.capabilities.sttSupported
                      ? 'Appuyez sur l’orbe et parlez — je réponds à voix haute'
                      : 'Micro web indisponible — appuyez sur l’orbe, je vous enregistre'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  voice.stopListening();
                  stopRecorderOnly();
                  setOpen(false);
                }}
                aria-label="Fermer l'assistant"
                className="rounded-lg p-2 text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Statut micro en direct */}
            {micStatus && !sending && (
              <div className="mb-3 flex items-center gap-2 rounded-2xl px-3 py-2 text-xs font-semibold" style={{ background: 'rgba(34,227,192,0.12)', color: '#22e3c0' }}>
                <Radio className="h-3.5 w-3.5 animate-pulse" />
                {micStatus}
              </div>
            )}

            {/* Erreur micro — AFFICHÉE (plus de silence) */}
            {voice.error && !micStatus && (
              <div className="mb-3 rounded-2xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 px-3 py-2 text-xs leading-relaxed text-[#ff8a6b]">
                <MicOff className="mr-1.5 inline h-3.5 w-3.5" />
                {voice.error}
                <button
                  onClick={() => void startRecording()}
                  className="ml-1 font-bold underline decoration-dotted"
                >
                  Essayer l’enregistrement serveur
                </button>
              </div>
            )}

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

            {/* Saisie clavier (toujours disponible) */}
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
                placeholder="Ou écrivez ici…"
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

      {/* Orb flottant — ouvrir/écouter, JAMAIS fermer au tap (fermeture via ✕) */}
      <motion.button
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => void handleOrbTap()}
        aria-label={open ? 'Parler à Maellis' : 'Ouvrir Maellis, assistant vocal'}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-gold shadow-[0_0_24px_var(--accent-primary-glow)] transition-all"
      >
        <span
          className={`absolute inset-0 rounded-full bg-[var(--accent-primary)]/25 ${
            voice.isListening || recording ? 'animate-ping [animation-duration:1.2s]' : 'animate-ping [animation-duration:2.4s]'
          }`}
        />
        {recording ? (
          <Square className="relative h-5 w-5 fill-current text-[#0b0817]" />
        ) : (
          <Mic className="relative h-6 w-6 text-[#0b0817]" />
        )}
        {/* Libellé sous l'orbe (mode centré du portail — maquette « Appuyez pour parler ») */}
        {align === 'center' && !open && (
          <span className="pointer-events-none absolute -bottom-6 whitespace-nowrap text-[11px] font-semibold text-white/75">
            {recording ? 'Enregistrement…' : 'Appuyez pour parler'}
          </span>
        )}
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
  align = 'right',
}: {
  slug: string;
  householdName?: string | null;
  align?: 'right' | 'center';
}) {
  useEffect(() => {
    // Bienvenue vocale : BONJOUR / BONSOIR selon l'heure (demande du foyer)
    const where = householdName ? `chez ${householdName}` : 'de la maison';
    const cleanup = speakOnReady(
      `${hourGreeting()} ! Je suis Maellis, l'assistant vocal ${where}. Les annonces de la maison vous accompagnent pendant votre visite.`,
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
      <ScanVoiceAssistant slug={slug} householdName={householdName} align={align} />
    </>
  );
}
