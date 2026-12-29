'use client';

/* ═══════════════════════════════════════════════════════════════
   MAELLIS VOICE OVERLAY — Orbe vocal + overlay plein écran
   (Portail scan / pages de pièces — Prompt 3, Task B-1)

   - Orbe flottant bas-droit : pulse lent (idle) → rapide + teal
     (écoute) → rotation lente + violet (traitement) → flash vert
     (réponse). Clic → ouvre l'overlay : warm-up permission micro puis
     écoute STT. Sans SpeechRecognition (Firefox, Safari, webviews) ou
     en cas d'échec STT : fallback enregistreur MediaRecorder → base64
     → POST /api/scan-voice (transcription ASR serveur). La saisie
     clavier reste toujours disponible.
   - Overlay : transcription temps réel (interim en italique),
     carte de réponse glassmorphism + badge moteur (regex / IA /
     local), chips de suggestions, historique (5 dernières),
     correction "Réessayer / Reformuler" (POST /api/voice/feedback),
     fermeture X + Escape (focus visible teal).
   - Événements lecteur : si la réponse est media_control, dispatch
     window 'maellis-media-control' { detail: data } — consommé par
     PlaylistsCard / AmbianceCard du portail.

   Hook : useMaellisVoice (Web Speech API STT + TTS, barge-in, onError).
   ═══════════════════════════════════════════════════════════════ */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type KeyboardEvent,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ChefHat,
  CloudSun,
  HelpCircle,
  History,
  Keyboard,
  ListChecks,
  Loader2,
  Mic,
  MicOff,
  Music,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  StickyNote,
  Timer,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useMaellisVoice } from '@/hooks/useMaellisVoice';
import { speak, speakOnReady } from '@/lib/maellis-voice';

/* ── Types ── */

type VoiceData = Record<string, unknown>;

interface VoiceCommandResponse {
  success: boolean;
  message?: string;
  actionType?: string;
  data?: VoiceData | null;
  intent?: string;
  engine?: string;
  transcript?: string;
  error?: string;
}

interface VoiceHistoryEntry {
  id: string;
  intent: string;
  originalText: string;
  success: boolean;
  createdAt: string;
}

interface AppliedResponse extends VoiceCommandResponse {
  originalText: string;
  nonce: number;
}

/** Machine à états visuelle : idle → listening → processing → response/speaking */
type Phase = 'idle' | 'listening' | 'processing' | 'response' | 'speaking';

/* ── Constantes de design (palette Maellis : teal / corail / violet / vert) ── */

const PHASE_THEME: Record<Phase, { from: string; to: string; glow: string; ring: string }> = {
  idle: { from: '#ff6b4a', to: '#00e5d0', glow: 'rgba(255,107,74,0.38)', ring: 'rgba(255,107,74,0.5)' },
  listening: { from: '#00e5d0', to: '#34d399', glow: 'rgba(0,229,208,0.5)', ring: 'rgba(0,229,208,0.6)' },
  processing: { from: '#8b5cf6', to: '#7c3aed', glow: 'rgba(139,92,246,0.5)', ring: 'rgba(139,92,246,0.6)' },
  response: { from: '#34d399', to: '#00e5d0', glow: 'rgba(52,211,153,0.5)', ring: 'rgba(52,211,153,0.6)' },
  speaking: { from: '#34d399', to: '#00e5d0', glow: 'rgba(52,211,153,0.5)', ring: 'rgba(52,211,153,0.6)' },
};

/** Durée de pulsation de l'orbe selon la phase (idle 2s lent, écoute 0.6s rapide) */
const PHASE_PULSE: Record<Phase, number> = {
  idle: 2,
  listening: 0.6,
  processing: 2,
  response: 0.9,
  speaking: 0.8,
};

const ACTION_ICONS: Record<string, ElementType> = {
  media_control: Play,
  music: Music,
  recipe: ChefHat,
  recipe_suggestion: ChefHat,
  note: StickyNote,
  post_it: StickyNote,
  timer: Timer,
  weather: CloudSun,
  shopping: ListChecks,
  presence: Users,
  help: HelpCircle,
  unknown: Sparkles,
};

const SUGGESTIONS = [
  'Quel film ce soir ?',
  'Mets du jazz',
  'Lance la playlist Soirée Famille',
  'Qui est à la maison ?',
  "Qu'est-ce qu'on mange ce soir ?",
  'Où est Léa ?',
  'Ambiance pluie',
  'Volume 50%',
  'Pause',
];

/* Badge moteur discret : regex (regex) · openrouter/interne (IA) · fallback (local) */
function engineBadge(engine?: string): string {
  if (!engine) return 'IA';
  if (engine === 'regex') return 'regex';
  if (engine === 'fallback') return 'local';
  return 'IA';
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/* ── Codes d'erreur STT fatals → bascule immédiate en enregistrement
   serveur (MediaRecorder). Les autres erreurs (silence « no-speech »
   inclus) tolèrent 2 occurrences avant bascule. ── */
const STT_FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'network', 'audio-capture']);

/** Taille max du data URL audio avant envoi (garde-fou payload API). */
const MAX_AUDIO_DATA_URL_LENGTH = 700_000;

/** Durée max d'un enregistrement serveur (identique au portail QR). */
const MAX_RECORDING_SECONDS = 15;

/* ── Annonce d'accueil : une seule fois par chargement de page (garde
   module — évite le double appel au montage en React StrictMode) ── */
let welcomeAnnounced = false;

/* ── Warm-up permission micro : déclenche la demande navigateur et
   débloque les enregistrements ultérieurs (pattern ScanVoiceAssistant).
   Retourne le flux obtenu (l'appelant stoppe les pistes). ── */
async function ensureMicPermission(): Promise<MediaStream | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return stream;
  } catch {
    return null;
  }
}

/* ── mimeType MediaRecorder supporté : webm/opus → webm → mp4 → défaut. ── */
function pickRecorderMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

/* Barres égaliseur animées (écoute en cours) */
function VoiceBars({ color }: { color: string }) {
  return (
    <div className="flex h-6 items-end justify-center gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <motion.span
          key={i}
          className="w-1 rounded-full"
          style={{ background: color, height: '40%' }}
          animate={{ height: ['35%', '95%', '50%', '85%', '35%'] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.13, ease: 'easeInOut' }}
        />
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
   ═══════════════════════════════════════════════════════════════ */

export function MaellisVoiceOverlay({
  zoneSlug,
  accent = '#00e5d0',
}: {
  zoneSlug: string;
  accent?: string;
}) {
  /* ── Ponts vers les derniers callbacks STT (définis plus bas dans le
     corps du composant ; le hook est instancié avant eux) ── */
  const onTranscriptRef = useRef<(text: string, isFinal: boolean) => void>(() => {});
  const onSttErrorRef = useRef<(code: string) => void>(() => {});
  const bridgeTranscript = useCallback((text: string, isFinal: boolean) => {
    onTranscriptRef.current(text, isFinal);
  }, []);
  const bridgeSttError = useCallback((code: string) => {
    onSttErrorRef.current(code);
  }, []);

  /* ── Hook vocal réel (STT Web Speech + TTS speechSynthesis) ── */
  const {
    transcript,
    interimTranscript,
    capabilities,
    error: voiceError,
    isListening,
    isSpeaking,
    startListening,
    stopListening,
    stop,
    clearTranscript,
    clearError,
  } = useMaellisVoice({
    lang: 'fr-FR',
    voiceProfile: 'particulier',
    onTranscript: bridgeTranscript,
    onError: bridgeSttError,
  });

  /* ── État UI ── */
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<AppliedResponse | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<string>('');
  const [lastCommand, setLastCommand] = useState<string>('');
  const [correction, setCorrection] = useState('');
  const [draft, setDraft] = useState('');
  const [history, setHistory] = useState<VoiceHistoryEntry[]>([]);

  /* ── Nom de l'assistant du foyer (ex. « Amina ») : l'orbe annonce et
     s'affiche avec le VRAI nom, pas la marque par défaut. Chargé depuis
     l'API publique /api/assistant-name (résolution par zoneSlug). ── */
  const [assistantName, setAssistantName] = useState<string>('Maellis');
  const [nameReady, setNameReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timeout = new Promise((resolve) => setTimeout(resolve, 2500));
    Promise.race([
      fetch(`/api/assistant-name?zoneSlug=${encodeURIComponent(zoneSlug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      timeout,
    ])
      .then((d) => {
        if (cancelled) return;
        const name = (d as { name?: string } | null)?.name;
        if (typeof name === 'string' && name.trim()) setAssistantName(name.trim());
      })
      .finally(() => {
        if (!cancelled) setNameReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [zoneSlug]);

  /* ── Refs (garde-fous contre les double-envois STT / StrictMode) ── */
  const busyRef = useRef(false);
  const nonceRef = useRef(0);
  const lastAutoRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const sendRef = useRef<(text: string) => void>(() => {});
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const openRef = useRef(false);

  /* ── Enregistreur serveur — fallback universel quand SpeechRecognition
     est absent (Firefox, Safari, webviews) ou défaillant :
     MediaRecorder → audio base64 → POST /api/scan-voice ── */
  const [fallbackRecording, setFallbackRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recorderSupported, setRecorderSupported] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recSecondsRef = useRef(0);
  /* STT défaillant pour la session → prochaines captures en enregistreur */
  const sttBrokenRef = useRef(false);
  const sttFailCountRef = useRef(0);

  /* ── Machine à états visuelle ── */
  const phase: Phase = useMemo(() => {
    if (busy) return 'processing';
    if (isSpeaking) return 'speaking';
    if (isListening || fallbackRecording) return 'listening';
    if (response) return 'response';
    return 'idle';
  }, [busy, isSpeaking, isListening, fallbackRecording, response]);

  const theme = PHASE_THEME[phase];
  const sttSupported = capabilities.sttSupported;
  const micAvailable = sttSupported || recorderSupported;
  const capturing = isListening || fallbackRecording;

  /* ── Historique : GET /api/voice/history?zoneSlug=…&take=5 ── */
  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/voice/history?zoneSlug=${encodeURIComponent(zoneSlug)}&take=5`,
      );
      const json = (await res.json()) as { success?: boolean; history?: VoiceHistoryEntry[] };
      if (res.ok && json?.success && Array.isArray(json.history)) {
        setHistory(json.history);
      }
    } catch {
      /* historique indisponible : silencieux */
    }
  }, [zoneSlug]);

  /* ── Traitement d'une réponse API (commande OU feedback) ── */
  const applyResponse = useCallback(
    (res: VoiceCommandResponse, originalText: string) => {
      nonceRef.current += 1;
      setResponse({ ...res, originalText, nonce: nonceRef.current });
      setCorrection('');
      setLastCommand(originalText);

      /* Événements lecteur → PlaylistsCard / AmbianceCard écoutent
         'maellis-media-control' et gèrent action + paramètres tels quels. */
      const data = (res.data ?? null) as
        | { action?: string; playlistId?: string; playlistName?: string; [k: string]: unknown }
        | null;
      if (data && res.actionType === 'media_control') {
        window.dispatchEvent(new CustomEvent('maellis-media-control', { detail: data }));
      }
      /* "Lance la playlist X" → actionType 'playlist_launched' : normalise
         en événement play_playlist pour ouvrir le lecteur du portail. */
      if (data && res.actionType === 'playlist_launched' && data.playlistId) {
        window.dispatchEvent(
          new CustomEvent('maellis-media-control', {
            detail: { ...data, action: 'play_playlist', playlistId: data.playlistId },
          })
        );
        /* Le portail ouvre automatiquement la modale « Diffuser sur la TV »
           avec le mode d'emploi pas à pas (QR + étapes). */
        window.dispatchEvent(
          new CustomEvent('maellis-tv-cast', {
            detail: { playlistId: data.playlistId, playlistName: data.playlistName },
          })
        );
      }

      /* Maellis parle la réponse (TTS robuste de la lib partagée : voix
         chargées, dédoublonnage, MUTE, watchdog — no-op sans synthèse) */
      if (res.message) void speak(res.message);

      void loadHistory();
    },
    [speak, loadHistory],
  );

  /* Transcription finale STT → envoi automatique (hors cycle de rendu) */
  const handleTranscript = useCallback((text: string, isFinal: boolean) => {
    if (!isFinal) return;
    const clean = text.trim();
    if (!clean) return;
    /* Transcription reçue = STT opérationnel : remet le compteur d'échecs à zéro */
    sttFailCountRef.current = 0;
    const now = Date.now();
    if (lastAutoRef.current.text === clean && now - lastAutoRef.current.at < 2000) return;
    lastAutoRef.current = { text: clean, at: now };
    setTimeout(() => sendRef.current(clean), 0);
  }, []);

  /* ── Enregistreur serveur — FALLBACK UNIVERSEL (navigateurs sans
     SpeechRecognition : Firefox, Safari, webviews). Même contrat que
     ScanVoiceAssistant : MediaRecorder → audio base64 → POST
     /api/scan-voice (transcription ASR serveur + intentions invité). ── */

  /* Libère piste audio / timers / état de l'enregistreur (sans envoi) */
  const cleanupRecorder = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    try { recStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    recStreamRef.current = null;
    recorderRef.current = null;
    recChunksRef.current = [];
    setFallbackRecording(false);
    setRecSeconds(0);
  }, []);

  /* Envoi de l'audio : même pipeline de réponse que les résultats STT */
  const sendAudioToMaellis = useCallback(
    async (blob: Blob) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setSendError(null);
      setLastSent('');
      clearTranscript();
      try {
        const rawUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
        /* Normalisation mime : Chrome émet "audio/webm;codecs=opus" — on
           ne garde que le type de base (ceinture et bretelles : l'API
           tolère aussi les paramètres codecs côté serveur) */
        const cleanMime = (blob.type || 'audio/webm').split(';')[0];
        const dataUrl = `data:${cleanMime};base64,${rawUrl.slice(rawUrl.indexOf(',') + 1)}`;
        /* Garde-fou taille du payload : on aborte sans envoyer */
        if (dataUrl.length > MAX_AUDIO_DATA_URL_LENGTH) {
          setSendError('Message trop long — réenregistrez une commande plus courte.');
          return;
        }
        const res = await fetch('/api/scan-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: zoneSlug, audio: dataUrl }),
        });
        const json = (await res.json()) as VoiceCommandResponse;
        if (!res.ok || !json.success) {
          setSendError(json?.error || "La maison n'a pas pu traiter cette commande.");
          return;
        }
        /* Réponse routée comme un résultat STT : carte + TTS + lecteur */
        applyResponse(json, json.transcript?.trim() || 'Commande vocale');
      } catch {
        setSendError('Connexion impossible. Vérifiez votre réseau.');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [zoneSlug, applyResponse, clearTranscript],
  );

  /* Arrête l'enregistreur (send=true → construit le blob et l'envoie) */
  const stopFallbackRecording = useCallback(
    (send: boolean) => {
      const rec = recorderRef.current;
      if (!rec) return;
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      if (rec.state === 'inactive') {
        cleanupRecorder();
        return;
      }
      rec.onstop = () => {
        const chunks = recChunksRef.current;
        const mimeType = rec.mimeType || 'audio/webm';
        cleanupRecorder();
        if (!send) return;
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size <= 2000) {
          setSendError("L'enregistrement était vide — réessayez.");
          return;
        }
        void sendAudioToMaellis(blob);
      };
      try { rec.stop(); } catch { cleanupRecorder(); }
    },
    [cleanupRecorder, sendAudioToMaellis],
  );

  /* Démarre l'enregistrement micro (max 15 s puis envoi automatique) */
  const startFallbackRecording = useCallback(async () => {
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
      setSendError("L'enregistrement audio n'est pas disponible sur ce navigateur — écrivez votre commande.");
      return;
    }
    if (recorderRef.current) return;
    /* Arrête une écoute STT éventuelle (bascule vers l'enregistreur) */
    stopListening();
    const stream = await ensureMicPermission();
    if (!stream) {
      setSendError('Micro non autorisé — autorisez l’accès au micro ou écrivez votre commande.');
      return;
    }
    recStreamRef.current = stream;
    recChunksRef.current = [];
    try {
      const mimeType = pickRecorderMimeType();
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) recChunksRef.current.push(e.data);
      };
      rec.start();
      recorderRef.current = rec;
      recSecondsRef.current = 0;
      setRecSeconds(0);
      setFallbackRecording(true);
      recTimerRef.current = setInterval(() => {
        recSecondsRef.current += 1;
        setRecSeconds(recSecondsRef.current);
        if (recSecondsRef.current >= MAX_RECORDING_SECONDS) stopFallbackRecording(true);
      }, 1000);
    } catch {
      cleanupRecorder();
      setSendError("L'enregistrement audio a échoué sur ce navigateur — écrivez votre commande.");
    }
  }, [stopListening, stopFallbackRecording, cleanupRecorder]);

  /* ── Échec STT (micro refusé, réseau, capture audio, silence ou échecs
     répétés) → bascule automatique en enregistrement serveur pour la
     session ── */
  const handleSttError = useCallback(
    (code: string) => {
      if (!open || code === 'aborted') return;
      if (!STT_FATAL_ERRORS.has(code)) {
        /* « no-speech » inclus : le silence répété (≥ 2 fois) trahit un
           STT défaillant et doit aussi compter vers la bascule
           enregistreur, sinon l'écoute boucle sans jamais changer */
        sttFailCountRef.current += 1;
        if (sttFailCountRef.current < 2) return;
      }
      sttBrokenRef.current = true;
      sttFailCountRef.current = 0;
      clearError();
      void startFallbackRecording();
    },
    [open, startFallbackRecording, clearError],
  );

  /* ── Démarrage unifié : warm-up permission micro (déclenche la demande
     navigateur, pattern ScanVoiceAssistant) puis écoute STT si
     disponible — sinon enregistrement serveur MediaRecorder ── */
  const startVoiceCapture = useCallback(async () => {
    if (busyRef.current) return;
    const stream = await ensureMicPermission();
    if (!stream) {
      setSendError('Micro non autorisé — autorisez l’accès au micro ou écrivez votre commande.');
      return;
    }
    /* Warm-up terminé : la piste est rendue immédiatement */
    stream.getTracks().forEach((t) => t.stop());
    if (!openRef.current) return;
    const SpeechRecognitionAPI =
      typeof window !== 'undefined'
        ? window.SpeechRecognition || window.webkitSpeechRecognition
        : undefined;
    if (SpeechRecognitionAPI && !sttBrokenRef.current) {
      sttFailCountRef.current = 0;
      startListening();
      return;
    }
    await startFallbackRecording();
  }, [startListening, startFallbackRecording]);

  /* Ponts vers les derniers callbacks STT (hook instancié plus haut) */
  useEffect(() => {
    onTranscriptRef.current = handleTranscript;
    onSttErrorRef.current = handleSttError;
  }, [handleTranscript, handleSttError]);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  /* ── Envoi d'une commande : POST /api/voice/command ── */
  const sendCommand = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setSendError(null);
      setLastSent(text);
      stopListening();
      stopFallbackRecording(false);
      clearTranscript();
      try {
        const res = await fetch('/api/voice/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, zoneSlug }),
        });
        const json = (await res.json()) as VoiceCommandResponse;
        if (!res.ok || !json.success) {
          setSendError(json?.error || "La maison n'a pas pu traiter cette commande.");
          return;
        }
        applyResponse(json, text);
      } catch {
        setSendError('Connexion impossible. Vérifiez votre réseau.');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [zoneSlug, stopListening, stopFallbackRecording, clearTranscript, applyResponse],
  );

  useEffect(() => {
    sendRef.current = (text: string) => {
      void sendCommand(text);
    };
  }, [sendCommand]);

  /* ── Correction : POST /api/voice/feedback ── */
  const submitCorrection = useCallback(async () => {
    const correctedText = correction.trim();
    if (!correctedText || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setSendError(null);
    stopFallbackRecording(false);
    try {
      const res = await fetch('/api/voice/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originalText: lastCommand, correctedText, zoneSlug }),
      });
      const json = (await res.json()) as VoiceCommandResponse;
      if (!res.ok || !json.success) {
        setSendError(json?.error || "La maison n'a pas pu traiter cette correction.");
        return;
      }
      applyResponse(json, correctedText);
    } catch {
      setSendError('Connexion impossible. Vérifiez votre réseau.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [correction, lastCommand, zoneSlug, stopFallbackRecording, applyResponse]);

  /* ── Ouverture / fermeture ── */
  const closeOverlay = useCallback(() => {
    stopListening();
    stopFallbackRecording(false);
    stop();
    openRef.current = false;
    setOpen(false);
  }, [stopListening, stopFallbackRecording, stop]);

  const handleOrbClick = useCallback(() => {
    if (busyRef.current) return;
    if (open) {
      /* Toggle écoute / enregistrement si l'overlay est déjà actif */
      if (fallbackRecording) {
        stopFallbackRecording(true);
        return;
      }
      if (isListening) {
        stopListening();
        return;
      }
      void startVoiceCapture();
      return;
    }
    openRef.current = true;
    setOpen(true);
    clearError();
    setSendError(null);
    /* Warm-up micro puis écoute STT — ou enregistrement serveur sans STT */
    void startVoiceCapture();
  }, [
    open,
    isListening,
    fallbackRecording,
    startVoiceCapture,
    stopListening,
    stopFallbackRecording,
    clearError,
  ]);

  /* ── Nettoyage complet au démontage : pistes audio + timers ── */
  useEffect(() => {
    return () => {
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      try { recorderRef.current?.stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      try { recStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      recorderRef.current = null;
      recStreamRef.current = null;
      recChunksRef.current = [];
    };
  }, []);

  /* Escape → fermer ; focus initial sur le bouton fermer ; MAJ historique */
  useEffect(() => {
    if (!open) return;
    void loadHistory();
    closeBtnRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeOverlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loadHistory, closeOverlay]);

  /* Chef d'orchestre audio : assistant ouvert (écoute, voix,
     enregistrement) → la musique de fond s'arrête ; fermé → reprise. */
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(open ? 'maellis-audio-pause' : 'maellis-audio-resume'));
  }, [open]);

  /* Verrouille le scroll de page quand l'overlay est ouvert */
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  /* Support MediaRecorder (déterminé côté client — évite un mismatch SSR) */
  useEffect(() => {
    setRecorderSupported(
      typeof window !== 'undefined' && typeof window.MediaRecorder === 'function',
    );
  }, []);

  /* ── Annonce de bienvenue au montage : « Bonjour / Bonsoir ! » selon
     l'heure, même logique que ScanVoiceIntegration (les portails QR
     n'avaient aucune annonce vocale à l'arrivée). speakOnReady gère
     déjà le MUTE et le rejeu au premier geste — pas de duplication. */
  useEffect(() => {
    if (!nameReady || welcomeAnnounced) return;
    welcomeAnnounced = true;
    const salut = new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour';
    speakOnReady(
      `${salut} ! Je suis ${assistantName}, votre assistant à la maison. Appuyez sur l'orbe ou écrivez-moi.`,
    );
    /* Pas de cleanup volontaire : speakOnReady se nettoie seul (60 s max,
       tentatives bornées) — un cleanup StrictMode tuerait la relance. */
  }, [nameReady, assistantName]);

  /* ── Titres de la barre supérieure ── */
  const title =
    phase === 'listening'
      ? fallbackRecording
        ? `${assistantName} enregistre…`
        : `${assistantName} écoute…`
      : phase === 'processing'
        ? `${assistantName} réfléchit…`
        : phase === 'speaking' || phase === 'response'
          ? `${assistantName} répond`
          : `${assistantName}, à votre écoute`;

  const rootStyle = { '--mvx-accent': accent } as CSSProperties;
  const ActionIcon = ACTION_ICONS[response?.actionType ?? ''] ?? Sparkles;
  const OrbIcon = micAvailable ? Mic : Keyboard;

  return (
    <div style={rootStyle}>
      {/* Focus visible teal (accessibilité clavier) */}
      <style>{`.mvx-focus:focus-visible{outline:2px solid var(--mvx-accent);outline-offset:2px}`}</style>

      {/* ═══ ORBE FLOTTANT (coin bas-droit, z-40) ═══ */}
      <div className="fixed bottom-5 right-5 z-40 sm:bottom-6 sm:right-6">
        <div className="relative h-16 w-16">
          {/* Anneau de pulsation */}
          {phase !== 'processing' && (
            <motion.span
              key={`ring-${phase}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{ border: `2px solid ${theme.ring}` }}
              animate={{ scale: [1, 1.6], opacity: [0.7, 0] }}
              transition={{ duration: PHASE_PULSE[phase], repeat: Infinity, ease: 'easeOut' }}
            />
          )}
          {/* Rotation lente pendant le traitement */}
          {phase === 'processing' && (
            <motion.span
              aria-hidden="true"
              className="absolute inset-[-5px] rounded-full"
              style={{
                background: `conic-gradient(from 0deg, transparent 0%, rgba(139,92,246,0.65) 35%, transparent 70%)`,
              }}
              animate={{ rotate: 360 }}
              transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
            />
          )}
          <motion.button
            type="button"
            onClick={handleOrbClick}
            aria-label={`${assistantName}, assistant vocal`}
            aria-pressed={capturing}
            className="mvx-focus absolute inset-0 flex h-16 w-16 items-center justify-center rounded-full text-white"
            animate={{
              scale:
                phase === 'processing' ? 1 : [1, phase === 'listening' ? 1.14 : 1.08, 1],
            }}
            transition={{
              duration: PHASE_PULSE[phase],
              repeat: phase === 'processing' ? 0 : Infinity,
              ease: 'easeInOut',
            }}
            style={{
              background: `linear-gradient(135deg, ${theme.from}, ${theme.to})`,
              boxShadow: `0 4px 24px ${theme.glow}, 0 0 44px ${theme.glow}`,
            }}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.94 }}
          >
            {phase === 'processing' ? (
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
            ) : phase === 'speaking' ? (
              <Volume2 className="h-6 w-6" aria-hidden="true" />
            ) : (
              <OrbIcon className="h-6 w-6" aria-hidden="true" />
            )}
          </motion.button>
        </div>
      </div>

      {/* ═══ OVERLAY PLEIN ÉCRAN (z-50) ═══ */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="voice-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`${assistantName}, assistant vocal`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-md"
          >
            <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 py-5 sm:py-7">
              {/* ── Barre supérieure ── */}
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
                    {phase === 'listening' && (
                      <motion.span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-2xl"
                        style={{ border: `2px solid ${theme.ring}` }}
                        animate={{ scale: [1, 1.25], opacity: [0.8, 0] }}
                        transition={{ duration: 0.6, repeat: Infinity, ease: 'easeOut' }}
                      />
                    )}
                    <div
                      className="flex h-11 w-11 items-center justify-center rounded-2xl"
                      style={{ background: `${accent}1a`, boxShadow: `0 0 20px ${accent}30` }}
                    >
                      {phase === 'processing' ? (
                        <Loader2 className="h-5 w-5 animate-spin" style={{ color: accent }} aria-hidden="true" />
                      ) : phase === 'speaking' ? (
                        <Volume2 className="h-5 w-5" style={{ color: accent }} aria-hidden="true" />
                      ) : (
                        <Mic className="h-5 w-5" style={{ color: accent }} aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">
                      Assistant vocal
                    </p>
                    <AnimatePresence mode="wait">
                      <motion.h2
                        key={title}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18 }}
                        className="truncate text-base font-semibold text-white"
                      >
                        {title}
                      </motion.h2>
                    </AnimatePresence>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {micAvailable && (
                    <button
                      type="button"
                      onClick={() => {
                        if (capturing) {
                          if (fallbackRecording) stopFallbackRecording(true);
                          else stopListening();
                          return;
                        }
                        void startVoiceCapture();
                      }}
                      aria-label={
                        fallbackRecording
                          ? 'Terminer et envoyer l’enregistrement'
                          : isListening
                            ? 'Arrêter l’écoute'
                            : 'Démarrer l’écoute'
                      }
                      className="mvx-focus flex h-10 w-10 items-center justify-center rounded-full transition-colors"
                      style={{
                        background: capturing ? `${accent}26` : 'rgba(255,255,255,0.06)',
                        color: capturing ? accent : 'rgba(255,255,255,0.7)',
                      }}
                    >
                      {capturing ? (
                        <MicOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mic className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    ref={closeBtnRef}
                    type="button"
                    onClick={closeOverlay}
                    aria-label="Fermer l’assistant vocal"
                    className="mvx-focus flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/70 transition-colors hover:bg-white/10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* ── Toast erreur réseau / API (inline rouge) ── */}
              <AnimatePresence>
                {sendError && (
                  <motion.div
                    key="send-error"
                    role="alert"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="mb-3 flex items-center gap-3 rounded-2xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 px-4 py-3"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-[#ff6b4a]" aria-hidden="true" />
                    <p className="flex-1 text-xs leading-relaxed text-[#ff8a6b]">{sendError}</p>
                    {lastSent && (
                      <button
                        type="button"
                        onClick={() => void sendCommand(lastSent)}
                        className="mvx-focus flex shrink-0 items-center gap-1.5 rounded-lg bg-[#ff6b4a]/15 px-2.5 py-1.5 text-xs font-semibold text-[#ff8a6b] transition-colors hover:bg-[#ff6b4a]/25"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Réessayer
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ── Erreur du hook (micro refusé, réseau STT…) ── */}
              {sttSupported && voiceError && (
                <div className="mb-3 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <AlertCircle className="h-4 w-4 shrink-0" style={{ color: accent }} aria-hidden="true" />
                  <p className="flex-1 text-xs leading-relaxed text-white/60">{voiceError}</p>
                  <button
                    type="button"
                    onClick={clearError}
                    aria-label="Effacer le message d’erreur"
                    className="mvx-focus shrink-0 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-xs text-white/70 transition-colors hover:bg-white/10"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* ── Zone centrale : transcription temps réel ── */}
              <div className="flex min-h-[150px] flex-1 flex-col items-center justify-center gap-3 py-5 text-center">
                {phase === 'listening' && (
                  <>
                    <VoiceBars color={accent} />
                    {interimTranscript ? (
                      <p className="max-w-full text-lg italic text-white/60">{interimTranscript}</p>
                    ) : transcript ? (
                      <p className="max-w-full text-xl font-medium leading-snug text-white">{transcript}</p>
                    ) : (
                      <p className="text-sm text-white/50">
                        {fallbackRecording
                          ? `Enregistrement… ${recSeconds} s — appuyez sur l’orbe pour envoyer`
                          : 'Parlez… je vous écoute'}
                      </p>
                    )}
                  </>
                )}

                {phase === 'processing' && (
                  <>
                    <VoiceBars color="#8b5cf6" />
                    <p className="max-w-full text-lg text-white/80">{lastSent || '…'}</p>
                    <p className="text-xs text-white/40">La maison traite votre demande</p>
                  </>
                )}

                {(phase === 'response' || phase === 'speaking' || phase === 'idle') && !transcript && !response && (
                  <div className="flex flex-col items-center gap-3">
                    <VoiceBars color={`${accent}88`} />
                    <p className="text-sm text-white/50">
                      {micAvailable
                        ? 'Appuyez sur le micro et parlez, ou choisissez une suggestion'
                        : 'Écrivez votre commande ou choisissez une suggestion'}
                    </p>
                  </div>
                )}

                {/* Fallback clavier : champ texte + Envoyer (Enter aussi) */}
                {!sttSupported && (
                  <div className="w-full">
                    <p className="mb-2.5 flex items-center justify-center gap-1.5 text-xs text-white/45">
                      <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
                      {recorderSupported
                        ? 'Ou écrivez votre commande ci-dessous'
                        : 'Micro non disponible — utilisez la saisie texte'}
                    </p>
                    <div className="flex items-end gap-2">
                      <input
                        type="text"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                          if (e.key === 'Enter' && draft.trim() && !busy) {
                            const text = draft.trim();
                            setDraft('');
                            void sendCommand(text);
                          }
                        }}
                        placeholder="Ex : mets du jazz, ambiance pluie…"
                        maxLength={300}
                        aria-label="Saisir une commande vocale"
                        className="mvx-focus flex-1 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-white/25 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (draft.trim() && !busy) {
                            const text = draft.trim();
                            setDraft('');
                            void sendCommand(text);
                          }
                        }}
                        disabled={busy || !draft.trim()}
                        aria-label="Envoyer la commande"
                        className="mvx-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform hover:scale-105 disabled:opacity-40"
                        style={{ background: `${accent}26`, color: accent }}
                      >
                        <Send className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* ── Carte de réponse glassmorphism + correction ── */}
              <AnimatePresence>
                {response && (
                  <motion.div
                    key={`response-${response.nonce}`}
                    aria-live="polite"
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
                    style={{
                      borderColor: `${accent}33`,
                      background: 'rgba(255,255,255,0.05)',
                      boxShadow: `0 0 36px ${accent}18, inset 0 0 20px rgba(255,255,255,0.03)`,
                    }}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl"
                        style={{ background: `${accent}1f`, color: accent }}
                      >
                        <ActionIcon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <p className="text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
                            Maellis répond
                          </p>
                          <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/50">
                            {engineBadge(response.engine)}
                          </span>
                        </div>
                        <p className="text-base leading-relaxed text-white/90">{response.message}</p>
                        {response.originalText && (
                          <p className="mt-2 truncate text-xs text-white/40">
                            « {response.originalText} »
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Réessayer / Reformuler */}
                    <div className="mt-4 border-t border-white/[0.06] pt-3.5">
                      <label
                        htmlFor="mvx-correction"
                        className="mb-2 block text-[10px] font-bold uppercase tracking-[0.22em] text-white/40"
                      >
                        Réessayer / Reformuler
                      </label>
                      <div className="flex items-end gap-2">
                        <input
                          id="mvx-correction"
                          type="text"
                          value={correction}
                          onChange={(e) => setCorrection(e.target.value)}
                          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                            if (e.key === 'Enter' && correction.trim() && !busy) void submitCorrection();
                          }}
                          placeholder="Non, je voulais du rock…"
                          maxLength={300}
                          aria-label="Corriger la commande"
                          className="mvx-focus flex-1 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-white/25 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void submitCorrection()}
                          disabled={busy || !correction.trim()}
                          aria-label="Envoyer la correction"
                          className="mvx-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform hover:scale-105 disabled:opacity-40"
                          style={{ background: `${accent}26`, color: accent }}
                        >
                          <Send className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ── Suggestions cliquables (chips horizontales scrollables) ── */}
              <section className="mt-1">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">
                  Suggestions
                </p>
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void sendCommand(s)}
                      disabled={busy}
                      className="mvx-focus shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-1.5 text-xs text-white/70 transition-colors hover:bg-white/10 disabled:opacity-40"
                      style={{ borderColor: 'rgba(255,255,255,0.1)' }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>

              {/* ── Historique : 5 dernières commandes ── */}
              <section className="mt-5 pb-2">
                <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-white/40">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  Dernières commandes
                </p>
                {history.length > 0 ? (
                  <div className="space-y-1.5">
                    {history.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2"
                      >
                        <span className="truncate text-xs text-white/70">« {h.originalText} »</span>
                        <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-white/35">
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: h.success ? '#34d399' : '#ff6b4a' }}
                          />
                          {timeAgo(h.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5 text-xs text-white/40">
                    Aucune commande pour le moment — parlez à Maellis !
                  </p>
                )}
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
