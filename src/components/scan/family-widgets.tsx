/* ================================================================
   FAMILY SCAN WIDGETS — Portail familial pour les pages de scan
   Widgets modulaires affichés selon la config de chaque zone :
   - MessagesCard    : Mur Familial + "Laisser un message" (+ messages vocaux)
   - PostItsCard     : Post-its épinglés à la zone (+ notes vocales)
   - CoursesCard     : Liste de courses (cocher, ajouter)
   - VaultCard       : Coffre-fort public — infos copiables sans mot de passe
   - MenuCard        : Menu du jour & de la semaine (module maison)
   - WifiCard        : WiFi de la maison (mot de passe masqué, copie 1 tap)
   - PhotosCard      : Photos de la maison (bibliothèque multimédia)
   - NewsCard        : Actualités (flux RSS du foyer)
   - MediaLibraryCard: Bibliothèque multimédia du foyer
   - RecipesCard     : Recettes du foyer (dépliables)
   - AmbianceCard    : Ambiances sonores jouables (YouTube + vocal)
   - MediaCard       : Multimédia (URL YouTube configurée dans le dashboard)
   - SosCard         : Contacts famille / services + appel direct
   - WeatherCard     : Météo temps réel + astuce
   - WellnessCard    : Bien-être (respiration 4-7-8, humeur, hydratation)
   - TimerCard       : Minuteurs maison
   - PlaylistsCard      : MES PLAYLISTS (Salon) — player + votes famille
   - FamilyPresenceCard : Qui est à la maison ? (anneaux de présence)
   - MenuTodayCard      : Menu du jour (déjeuner / dîner)
   - MemberScanBanner   : Message contextuel après identification
   ================================================================ */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useAssistantName } from '@/lib/assistant-name-context';
import {
  Check,
  CheckCircle2,
  Copy,
  Droplets,
  GlassWater,
  Heart,
  Images,
  KeyRound,
  ListChecks,
  MessageSquare,
  Mic,
  Music,
  Newspaper,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Smartphone,
  Square,
  Sparkles,
  StickyNote,
  Timer,
  Wind,
  ChefHat,
  Utensils,
  UtensilsCrossed,
  Wifi,
  Clapperboard,
  Phone,
  Siren,
  Clock,
  X,
  AlertTriangle,
  Loader2,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  Users,
} from 'lucide-react';
import { formatDuration } from '@/lib/youtube';

/* ── Types partagés avec l'API /api/scan ── */
export interface FamilyMessage {
  id: string;
  content: string;
  type: string;
  createdAt: string;
  sender?: { name?: string | null; avatar?: string | null } | null;
}

export interface ShoppingItem {
  id: string;
  productName: string;
  quantity: number;
  unit: string;
  isChecked: boolean;
  category?: string | null;
}

export interface ShoppingListData {
  id: string;
  name: string;
  storeName?: string | null;
  items: ShoppingItem[];
}

export interface PublicSecret {
  id: string;
  title: string;
  username?: string | null;
  password: string;
  type: string;
}

export interface RecipeData {
  id: string;
  title: string;
  description: string;
  prepTimeMin: number;
  imageUrl?: string | null;
  ingredients: string[];
  steps: string[];
}

export interface SoundscapeData {
  id: string;
  title: string;
  category: string;
  sourceType: string;
  url: string;
}

export interface ContactData {
  id: string;
  name: string;
  phone: string;
  type: string;
}

export interface WeatherData {
  temperature: number;
  condition: string;
  icon: string;
  humidity: number;
  windSpeed: number;
}

export interface MediaData {
  youtubeUrl: string | null;
  youtubeLabel: string | null;
}

export interface NewsItem {
  title: string;
  source: string;
  sourceId: string;
  publishedAt: string | null;
}

export interface MediaLibraryItem {
  id: string;
  name: string;
  mimeType: string;
  createdAt: string;
  /** URL inline PUBLIC (/api/media?id=…) — utilisée par le Mode TV */
  url?: string;
}

/* ── Menu de la semaine (module maison → QR Cuisine) ── */
export interface MenuDay {
  date: string;
  label: string;
  midi: string;
  soir: string;
  today: boolean;
}

export interface HouseholdMenu {
  today: { midi: string; soir: string } | null;
  week: MenuDay[];
}

/**
 * Carte Menu du jour — renseignée par l'admin dans le dashboard
 * (module maison). Grand format lisible depuis la cuisine (TV).
 * `showWeek=false` → seulement le menu du jour (accueil).
 */
export function MenuCard({
  accent,
  menu,
  delay = 0,
  showWeek = true,
}: {
  accent: string;
  menu: HouseholdMenu | null | undefined;
  delay?: number;
  showWeek?: boolean;
}) {
  if (!menu) return null;
  const hasToday = Boolean(menu.today?.midi || menu.today?.soir);
  const weekFilled = (menu.week ?? []).filter((d) => d.midi || d.soir);
  if (!hasToday && weekFilled.length === 0) return null;

  const block = (emoji: string, label: string, value: string) => (
    <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-white/45">
        {emoji} {label}
      </p>
      <p className="text-[17px] font-bold leading-snug text-white min-[1400px]:text-xl">
        {value || <span className="text-white/35">Non défini</span>}
      </p>
    </div>
  );

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45 }}
      className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
      style={{ borderColor: `${accent}3a`, background: `${accent}12` }}
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
          <UtensilsCrossed className="h-3.5 w-3.5" />
          Menu du jour
        </p>
        <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold" style={{ background: `${accent}22`, color: accent }}>
          {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
        </span>
      </div>

      {menu.today ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {block("☀️", "Midi", menu.today.midi)}
          {block("🌙", "Soir", menu.today.soir)}
        </div>
      ) : weekFilled.length > 0 ? (
        <p className="rounded-2xl border border-white/10 bg-black/25 p-4 text-sm text-white/60">
          Menu du jour non renseigné — consultez la semaine ci-dessous.
        </p>
      ) : null}

      {showWeek && weekFilled.length > 0 && (
        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-white/45">
            La semaine
          </p>
          <ul className="space-y-1.5">
            {(menu.week ?? []).map((d) => {
              const filled = d.midi || d.soir;
              if (!filled) return null;
              return (
                <li
                  key={d.date}
                  className="flex items-baseline gap-3 rounded-xl px-3 py-2 text-sm"
                  style={d.today ? { background: `${accent}18` } : undefined}
                >
                  <span
                    className="w-28 shrink-0 font-semibold"
                    style={{ color: d.today ? accent : "rgba(255,255,255,0.65)" }}
                  >
                    {d.today ? "Aujourd'hui" : d.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-white/85">
                    {d.midi ? `☀️ ${d.midi}` : "☀️ —"}
                    <span className="mx-1.5 text-white/25">·</span>
                    {d.soir ? `🌙 ${d.soir}` : "🌙 —"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </motion.section>
  );
}

/* ── WiFi de la maison (module Coffre-fort public, type « wifi ») ── */
export interface WifiSecret {
  id: string;
  ssid: string;
  note?: string | null;
  password: string;
}

/**
 * Carte WiFi — affichée sur le QR d'Entrée et le QR Maison.
 * Le mot de passe est MASQUÉ ; il faut cliquer pour l'afficher,
 * et un bouton le copie en un tap (demande du foyer).
 */
export function WifiCard({
  accent,
  wifi,
  delay = 0,
}: {
  accent: string;
  wifi: WifiSecret;
  delay?: number;
}) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard refusé — l'utilisateur peut sélectionner à la main
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45 }}
      className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
      style={{ borderColor: `${accent}3a`, background: `${accent}12` }}
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
          <Wifi className="h-3.5 w-3.5" />
          WiFi de la maison
        </p>
        {copied && (
          <span className="text-[10px] font-bold" style={{ color: accent }}>
            ✓ Copié
          </span>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-black/25 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-white/45">Réseau</p>
            <p className="truncate text-base font-bold text-white">{wifi.ssid}</p>
          </div>
          <Wifi className="h-6 w-6 shrink-0" style={{ color: accent }} />
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-white/45">
              {show ? 'Mot de passe' : 'Mot de passe (caché)'}
            </p>
            <p className="truncate text-base font-bold tracking-[0.14em] text-white">
              {show ? wifi.password : '••••••••••'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Le mot de passe ne s'affiche qu'au clic */}
            <button
              onClick={() => setShow((v) => !v)}
              className="flex h-9 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-semibold text-white/85 transition-colors hover:bg-white/10"
              aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            >
              {show ? 'Masquer' : 'Afficher'}
            </button>
            <button
              onClick={() => void copy(wifi.password)}
              className="flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold"
              style={{ background: `${accent}dd`, color: '#0a0712' }}
              aria-label="Copier le mot de passe"
            >
              <Copy className="h-3.5 w-3.5" />
              Copier
            </button>
          </div>
        </div>

        {wifi.note && (
          <p className="mt-2 text-[11px] text-white/45">{wifi.note}</p>
        )}
      </div>
      <p className="mt-2.5 text-[11px] leading-relaxed text-white/45">
        Connectez votre téléphone au réseau ci-dessus — le mot de passe ne
        s&apos;affiche qu&apos;à la demande, pour préserver l&apos;intimité du foyer.
      </p>
    </motion.section>
  );
}

/* ── Carte coquille commune ── */
function Shell({
  label,
  icon: Icon,
  accent,
  children,
  delay = 0,
}: {
  label: string;
  icon: React.ElementType;
  accent: string;
  children: React.ReactNode;
  delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45 }}
      className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
    >
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4" style={{ color: accent }} />
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
          {label}
        </p>
      </div>
      {children}
    </motion.section>
  );
}

/* ── Composer message / post-it ── */
function MessageComposer({
  zoneSlug,
  pinned,
  accent,
  placeholder,
  onPosted,
}: {
  zoneSlug: string;
  pinned: boolean;
  accent: string;
  placeholder: string;
  onPosted: (content: string) => void;
}) {
  const [value, setValue] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);

  const send = async () => {
    const content = value.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post-message',
          zoneSlug,
          content,
          pinned,
        }),
      });
      if (res.ok) {
        setValue('');
        setDone(true);
        onPosted(content);
        setTimeout(() => setDone(false), 2500);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-3">
      <div className="flex items-end gap-2">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          rows={2}
          maxLength={1000}
          className="flex-1 resize-none rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-white/25 focus:outline-none"
        />
        <button
          onClick={send}
          disabled={sending || !value.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform hover:scale-105 disabled:opacity-40"
          style={{ background: `${accent}26`, color: accent }}
          aria-label="Envoyer le message"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
      {done && (
        <p className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: accent }}>
          <CheckCircle2 className="h-3.5 w-3.5" /> Envoyé à la famille
        </p>
      )}
    </div>
  );
}

/* ── Message vocal : préfixe de contenu + lecteur ──
   Les messages vocaux (enregistreur du portail) sont stockés avec le
   préfixe MAELLIS_AUDIO:<dataURL> ; on les affiche avec un lecteur. */
const VOICE_PREFIX = 'MAELLIS_AUDIO:';

function isVoiceMessage(content: string): boolean {
  return content.startsWith(VOICE_PREFIX) && content.slice(VOICE_PREFIX.length).startsWith('data:audio/');
}

function VoiceBubble({ accent, dataUrl }: { accent: string; dataUrl: string }) {
  return (
    <div className="mt-1">
      <audio controls preload="none" src={dataUrl} className="h-10 w-full max-w-[280px]" />
      <p className="mt-1 flex items-center gap-1 text-[10px]" style={{ color: accent }}>
        <Mic className="h-3 w-3" /> Message vocal
      </p>
    </div>
  );
}

/* ── Enregistreur vocal SIMPLIFIÉ (max 60 s) → /api/scan/actions ──
   Flux demandé par le foyer (QR entrée, aussi utilisé par les post-its) :
   1. un appui → l'enregistrement démarre ;
   2. un appui → l'enregistrement s'arrête (jamais d'envoi automatique) ;
   3. on peut réécouter le message avant de l'envoyer ;
   4. un appui sur « Envoyer » envoie l'enregistrement ;
   5. message de succès.
   Compat iPhone : Safari enregistre en audio/mp4 (pas de webm) — le
   débit est limité et la taille est vérifiée avant l'envoi pour ne
   jamais dépasser la limite de l'API (700 000 caractères base64). */
export function VoiceRecordButton({
  zoneSlug,
  pinned,
  accent,
  onSent,
}: {
  zoneSlug: string;
  pinned: boolean;
  accent: string;
  onSent?: (dataUrl: string) => void;
}) {
  type Phase = 'idle' | 'recording' | 'recorded' | 'sending' | 'done';
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const MAX_SECONDS = 60;

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopTracks = () => {
    try {
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    recorderRef.current = null;
  };

  const reset = () => {
    clearTimer();
    stopTracks();
    setPhase('idle');
    setSeconds(0);
    setRecordedUrl(null);
    // Plus de micro ouvert → la musique de fond peut reprendre
    window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
  };

  /* ── 2. Second appui : arrêter — puis préparer la réécoute (étape 3) ── */
  const stopRecording = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    clearTimer();
    rec.onstop = () => {
      const type = rec.mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type });
      stopTracks();
      if (blob.size < 1000) {
        reset();
        setError("Enregistrement trop court — parlez quelques secondes avant d'arrêter.");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = String(reader.result);
        // Garde-fou : l'API refuse au-delà de 700 000 caractères base64
        if (dataUrl.length > 690_000) {
          reset();
          setError('Message trop long pour être envoyé — réenregistrez en parlant moins longtemps.');
          return;
        }
        setRecordedUrl(dataUrl);
        setPhase('recorded');
        window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      };
      reader.onerror = () => {
        reset();
        setError("Impossible de préparer l'enregistrement — réessayez.");
      };
      reader.readAsDataURL(blob);
    };
    try {
      rec.stop();
    } catch {
      reset();
    }
  };

  /* ── 1. Premier appui : ouvrir le micro et enregistrer ── */
  const start = async () => {
    setError(null);
    if (typeof MediaRecorder === 'undefined') {
      setError("Votre navigateur ne permet pas l'enregistrement vocal — utilisez Chrome ou un Safari récent.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      // webm/opus partout où c'est supporté (fichier léger) ; Safari → mp4
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : undefined;
      const rec = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 48000,
      });
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onerror = () => {
        reset();
        setError('Enregistrement interrompu — réessayez.');
      };
      rec.start();
      recorderRef.current = rec;
      setPhase('recording');
      setSeconds(0);
      // Micro ouvert → la musique de fond se coupe pendant l'enregistrement
      window.dispatchEvent(new CustomEvent('maellis-audio-pause'));
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s >= MAX_SECONDS - 1) {
            void stopRecording(); // auto-STOP uniquement — jamais d'envoi auto
            return MAX_SECONDS;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      setError('Micro indisponible ou autorisation refusée — autorisez le micro puis réessayez.');
    }
  };

  /* ── 4. Envoi (après réécoute) puis 5. succès ── */
  const send = async () => {
    if (!recordedUrl) return;
    setPhase('sending');
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post-voice-message',
          zoneSlug,
          audio: recordedUrl,
          pinned,
        }),
      });
      if (res.ok) {
        setPhase('done');
        onSent?.(recordedUrl);
        setRecordedUrl(null);
        setTimeout(() => setPhase('idle'), 4000);
      } else {
        setPhase('recorded');
        setError('Envoi impossible — vérifiez la connexion puis réessayez.');
      }
    } catch {
      setPhase('recorded');
      setError('Connexion impossible — réessayez.');
    }
  };

  const mm = Math.floor(seconds / 60);
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div className="mt-2.5">
      {/* ÉTAPES 1-2 : un seul gros bouton — un appui = une action */}
      {(phase === 'idle' || phase === 'recording') && (
        <button
          onClick={() => (phase === 'recording' ? stopRecording() : void start())}
          className={`flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl px-4 text-sm font-bold transition-transform active:scale-[0.98] ${
            phase === 'recording' ? 'animate-pulse' : ''
          }`}
          style={{
            background: phase === 'recording' ? 'rgba(255,107,74,0.22)' : `${accent}26`,
            color: phase === 'recording' ? '#ff8a6b' : accent,
            border: `1px solid ${phase === 'recording' ? 'rgba(255,107,74,0.45)' : `${accent}44`}`,
          }}
          aria-label={phase === 'recording' ? 'Arrêter l\u2019enregistrement' : 'Commencer l\u2019enregistrement'}
        >
          {phase === 'recording' ? (
            <>
              <Square className="h-4 w-4 fill-current" />
              Appuyez pour arrêter — {mm}:{ss}
            </>
          ) : (
            <>
              <Mic className="h-5 w-5" />
              Appuyez pour enregistrer votre message
            </>
          )}
        </button>
      )}
      {phase === 'recording' && (
        <p className="mt-1.5 text-center text-[11px] text-white/45">
          Parlez après le premier appui — vous pourrez réécouter avant d&apos;envoyer.
        </p>
      )}

      {/* ÉTAPE 3 : réécoute avant envoi */}
      {(phase === 'recorded' || phase === 'sending') && recordedUrl && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/60">
            <Play className="h-3.5 w-3.5" style={{ color: accent }} />
            Étape 3 — Réécoutez votre message
          </p>
          <audio controls preload="metadata" src={recordedUrl} className="h-10 w-full" />
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={reset}
              disabled={phase === 'sending'}
              className="flex h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-white/75 transition-colors hover:bg-white/5 disabled:opacity-40"
              aria-label="Annuler et réenregistrer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Refaire
            </button>
            <button
              onClick={() => void send()}
              disabled={phase === 'sending'}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold transition-transform active:scale-[0.98] disabled:opacity-50"
              style={{ background: `${accent}dd`, color: '#0a0712' }}
              aria-label="Envoyer le message vocal"
            >
              <Send className="h-4 w-4" />
              {phase === 'sending' ? 'Envoi en cours…' : 'Envoyer le message'}
            </button>
          </div>
        </div>
      )}

      {/* ÉTAPE 5 : message de succès */}
      {phase === 'done' && (
        <div
          className="flex items-center justify-center gap-2 rounded-2xl border p-4"
          style={{ borderColor: `${accent}55`, background: `${accent}14` }}
        >
          <CheckCircle2 className="h-5 w-5" style={{ color: accent }} />
          <p className="text-sm font-bold" style={{ color: accent }}>
            Message vocal envoyé — merci !
          </p>
        </div>
      )}

      {error && <p className="mt-1.5 text-xs leading-relaxed text-[#ff8a6b]">{error}</p>}
    </div>
  );
}

/* ── Mur Familial ── */
export function MessagesCard({
  accent,
  zoneSlug,
  messages,
  delay,
}: {
  accent: string;
  zoneSlug: string;
  messages: FamilyMessage[];
  delay?: number;
}) {
  const [local, setLocal] = useState(messages);

  const timeAgo = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime();
    const min = Math.floor(diff / 60000);
    if (min < 1) return "à l'instant";
    if (min < 60) return `il y a ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `il y a ${h} h`;
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  };

  return (
    <Shell label="Mur Familial" icon={MessageSquare} accent={accent} delay={delay}>
      <div className="space-y-2">
        {local.length > 0 ? (
          local.map((m) => (
            <div
              key={m.id}
              className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5"
            >
              <div className="mb-0.5 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold" style={{ color: accent }}>
                  {m.sender?.name || 'Un membre de la famille'}
                </p>
                <p className="shrink-0 text-[10px] text-white/35">{timeAgo(m.createdAt)}</p>
              </div>
              {isVoiceMessage(m.content) ? (
                <VoiceBubble accent={accent} dataUrl={m.content.slice(VOICE_PREFIX.length)} />
              ) : (
                <p className="text-sm leading-relaxed text-white/85">{m.content}</p>
              )}
            </div>
          ))
        ) : (
          <p className="py-2 text-sm text-white/40">Aucun message pour le moment.</p>
        )}
      </div>
      <MessageComposer
        zoneSlug={zoneSlug}
        pinned={false}
        accent={accent}
        placeholder="Laisser un message à la famille… (ex: Je rentre dans 30 min)"
        onPosted={(content) =>
          setLocal((prev) => [
            {
              id: `local-${Date.now()}`,
              content,
              type: 'note',
              createdAt: new Date().toISOString(),
              sender: { name: 'Vous', avatar: null },
            },
            ...prev,
          ])
        }
      />
    </Shell>
  );
}

/* ── Post-its de la zone ── */
export function PostItsCard({
  accent,
  zoneSlug,
  postIts,
  delay,
}: {
  accent: string;
  zoneSlug: string;
  postIts: FamilyMessage[];
  delay?: number;
}) {
  const [local, setLocal] = useState(postIts);

  const noteColors = ['#fde68a', '#fca5a5', '#a7f3d0', '#bfdbfe'];

  return (
    <Shell label="Post-its de la pièce" icon={StickyNote} accent={accent} delay={delay}>
      {local.length > 0 ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {local.map((p, i) => (
            <div
              key={p.id}
              className="rounded-lg px-3.5 py-3 shadow-lg"
              style={{
                background: isVoiceMessage(p.content) ? 'rgba(20,16,32,0.85)' : noteColors[i % noteColors.length],
                border: isVoiceMessage(p.content) ? `1px solid ${accent}44` : undefined,
                transform: `rotate(${i % 2 === 0 ? -0.6 : 0.8}deg)`,
              }}
            >
              {isVoiceMessage(p.content) ? (
                <VoiceBubble accent={accent} dataUrl={p.content.slice(VOICE_PREFIX.length)} />
              ) : (
                <>
                  <p className="text-[13px] font-medium leading-snug text-slate-800">
                    {p.content}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {new Date(p.createdAt).toLocaleDateString('fr-FR', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="py-2 text-sm text-white/40">Aucun post-it épinglé ici.</p>
      )}
      <MessageComposer
        zoneSlug={zoneSlug}
        pinned={true}
        accent={accent}
        placeholder="Épingler un post-it dans cette pièce…"
        onPosted={(content) =>
          setLocal((prev) => [
            {
              id: `local-${Date.now()}`,
              content,
              type: 'note',
              createdAt: new Date().toISOString(),
              sender: { name: 'Vous', avatar: null },
            },
            ...prev,
          ])
        }
      />
      {/* Enregistreur vocal : laisser une note parlée DANS cette pièce */}
      <VoiceRecordButton
        zoneSlug={zoneSlug}
        pinned={true}
        accent={accent}
        onSent={(dataUrl) =>
          setLocal((prev) => [
            {
              id: `local-voice-${Date.now()}`,
              content: `${VOICE_PREFIX}${dataUrl}`,
              type: 'voice',
              createdAt: new Date().toISOString(),
              sender: { name: 'Vous', avatar: null },
            },
            ...prev,
          ])
        }
      />
    </Shell>
  );
}

/* ── Liste de courses ── */
export function CoursesCard({
  accent,
  zoneSlug,
  list,
  delay,
}: {
  accent: string;
  zoneSlug: string;
  list: ShoppingListData | null;
  delay?: number;
}) {
  const [items, setItems] = useState<ShoppingItem[]>(list?.items || []);
  const [newValue, setNewValue] = useState('');
  const [adding, setAdding] = useState(false);

  const toggle = async (id: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, isChecked: !it.isChecked } : it))
    );
    try {
      await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle-list-item', itemId: id }),
      });
    } catch {
      // revert silencieux — l'état se resynchronise au prochain scan
    }
  };

  const addItem = async () => {
    const productName = newValue.trim();
    if (!productName || adding) return;
    setAdding(true);
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add-list-item', zoneSlug, productName }),
      });
      const data = await res.json();
      if (data.success && data.item) {
        setItems((prev) => [...prev, data.item]);
        setNewValue('');
      }
    } finally {
      setAdding(false);
    }
  };

  const remaining = items.filter((i) => !i.isChecked).length;

  return (
    <Shell label="Liste de Courses" icon={ListChecks} accent={accent} delay={delay}>
      {list && (
        <p className="mb-2.5 text-xs text-white/45">
          {list.name}
          {list.storeName ? ` · ${list.storeName}` : ''} · {remaining} article
          {remaining > 1 ? 's' : ''} à acheter
        </p>
      )}
      <div className="space-y-1.5">
        {items.length > 0 ? (
          items.map((item) => (
            <button
              key={item.id}
              onClick={() => toggle(item.id)}
              className="flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
            >
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors"
                style={{
                  borderColor: item.isChecked ? accent : 'rgba(255,255,255,0.25)',
                  background: item.isChecked ? `${accent}30` : 'transparent',
                }}
              >
                {item.isChecked && <Check className="h-3.5 w-3.5" style={{ color: accent }} />}
              </span>
              <span
                className={`flex-1 text-sm ${item.isChecked ? 'text-white/35 line-through' : 'text-white/85'}`}
              >
                {item.productName}
              </span>
              <span className="shrink-0 text-xs text-white/40">
                {item.quantity} {item.unit}
              </span>
            </button>
          ))
        ) : (
          <p className="py-2 text-sm text-white/40">Liste vide — ajoutez ce qu'il manque.</p>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          value={newValue}
          onChange={(e) => setNewValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addItem();
          }}
          placeholder="Ajouter un article…"
          maxLength={120}
          className="flex-1 rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-white/25 focus:outline-none"
        />
        <button
          onClick={addItem}
          disabled={adding || !newValue.trim()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform hover:scale-105 disabled:opacity-40"
          style={{ background: `${accent}26`, color: accent }}
          aria-label="Ajouter l'article"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </Shell>
  );
}

/* ── Coffre-fort public — infos copiables sans mot de passe ── */
export function VaultCard({
  accent,
  secrets,
  delay,
}: {
  accent: string;
  secrets: PublicSecret[];
  delay?: number;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copy = async (secret: PublicSecret, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(secret.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const iconFor = (type: string) =>
    type === 'wifi' ? Wifi : type === 'streaming' ? Clapperboard : KeyRound;

  // Wi-Fi d'abord (usage principal des visiteurs du QR)
  const ordered = [...secrets].sort(
    (a, b) => (b.type === 'wifi' ? 1 : 0) - (a.type === 'wifi' ? 1 : 0),
  );

  return (
    <Shell label="Coffre-fort — infos utiles" icon={KeyRound} accent={accent} delay={delay}>
      <div className="space-y-2">
        {ordered.length > 0 ? (
          ordered.map((s) => {
            const Icon = iconFor(s.type);
            return (
              <div
                key={s.id}
                className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: `${accent}1f` }}
                  >
                    <Icon className="h-4 w-4" style={{ color: accent }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-sm font-semibold text-white">
                      {s.title}
                      {s.type === 'wifi' && (
                        <span className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide" style={{ background: `${accent}26`, color: accent }}>
                          Wi-Fi
                        </span>
                      )}
                    </p>
                    <p className="truncate font-mono text-xs text-white/60">
                      {s.username ? `${s.username} · ` : ''}
                      {s.password}
                    </p>
                  </div>
                  <button
                    onClick={() => copy(s, s.password)}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-transform hover:scale-105"
                    style={{ background: `${accent}26`, color: accent }}
                    aria-label={`Copier ${s.title}`}
                  >
                    {copiedId === s.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" /> Copié !
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copier
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="py-2 text-sm text-white/40">
            Aucune info partagée. Ajoutez des infos dans le Coffre-fort et marquez-les « publiques ».
          </p>
        )}
      </div>
    </Shell>
  );
}

/* ── Recettes du foyer ── */
export function RecipesCard({
  accent,
  recipes,
  delay,
}: {
  accent: string;
  recipes: RecipeData[];
  delay?: number;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <Shell label="Recettes du foyer" icon={ChefHat} accent={accent} delay={delay}>
      <div className="space-y-2">
        {recipes.length > 0 ? (
          recipes.map((r) => {
            const open = openId === r.id;
            return (
              <div
                key={r.id}
                className="overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.03]"
              >
                <button
                  onClick={() => setOpenId(open ? null : r.id)}
                  className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-white/[0.04]"
                >
                  {r.imageUrl ? (
                    <img
                      src={r.imageUrl}
                      alt={r.title}
                      className="h-11 w-11 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg"
                      style={{ background: `${accent}1f` }}
                    >
                      <Utensils className="h-5 w-5" style={{ color: accent }} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{r.title}</p>
                    <p className="flex items-center gap-1 text-xs text-white/45">
                      <Clock className="h-3 w-3" />
                      {r.prepTimeMin ? `${r.prepTimeMin} min` : 'Recette maison'}
                    </p>
                  </div>
                  {open ? (
                    <X className="h-4 w-4 shrink-0 text-white/40" />
                  ) : (
                    <Plus className="h-4 w-4 shrink-0 text-white/40" />
                  )}
                </button>
                {open && (
                  <div className="border-t border-white/[0.06] px-3.5 py-3">
                    {r.description && (
                      <p className="mb-3 text-xs leading-relaxed text-white/60">{r.description}</p>
                    )}
                    {r.ingredients.length > 0 && (
                      <div className="mb-3">
                        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40">
                          Ingrédients
                        </p>
                        <ul className="space-y-1">
                          {r.ingredients.map((ing, i) => (
                            <li key={i} className="text-xs text-white/75">
                              • {ing}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {r.steps.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40">
                          Préparation
                        </p>
                        <ol className="space-y-1.5">
                          {r.steps.map((st, i) => (
                            <li key={i} className="flex gap-2 text-xs leading-relaxed text-white/75">
                              <span
                                className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold"
                                style={{ background: `${accent}30`, color: accent }}
                              >
                                {i + 1}
                              </span>
                              {st}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <p className="py-2 text-sm text-white/40">
            Aucune recette — ajoutez-en dans le dashboard.
          </p>
        )}
      </div>
    </Shell>
  );
}

/* ── Ambiances sonores ── */
export function AmbianceCard({
  accent,
  soundscapes,
  delay,
}: {
  accent: string;
  soundscapes: SoundscapeData[];
  delay?: number;
}) {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const isYouTubeUrl = (url: string | null | undefined) =>
    Boolean(url && /youtube\.com|youtu\.be/.test(url));

  const getAudio = (): HTMLAudioElement | null => {
    if (typeof Audio === 'undefined') return null;
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.loop = true;
      audioRef.current.volume = 0.7;
    }
    return audioRef.current;
  };

  const play = (s: SoundscapeData) => {
    // Ambiance YouTube → lecteur iframe (autoplay), sinon lecture audio locale
    if (isYouTubeUrl(s.url)) {
      if (playingId === s.id) {
        setPlayingId(null);
        // Ambiance stoppée → la musique de fond reprend
        window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      } else {
        setPlayingId(s.id);
        // Ambiance lancée → la musique de fond s'arrête
        window.dispatchEvent(new CustomEvent('maellis-audio-pause'));
      }
      return;
    }
    const audio = getAudio();
    if (!audio) return;
    if (playingId === s.id) {
      audio.pause();
      setPlayingId(null);
      // Ambiance stoppée → la musique de fond reprend
      window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      return;
    }
    audio.pause();
    audio.src = s.url;
    audio.play()
      .then(() => {
        setPlayingId(s.id);
        // Ambiance lancée → la musique de fond s'arrête
        window.dispatchEvent(new CustomEvent('maellis-audio-pause'));
      })
      .catch(() => setPlayingId(null));
  };

  /* ── Contrôle vocal : "Maellis, ambiance pluie" / "stop" ── */
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { action?: string; soundscapeId?: string }
        | undefined;
      if (!detail?.action) return;
      if (detail.action === 'play_soundscape' && detail.soundscapeId) {
        const s = soundscapes.find((x) => x.id === detail.soundscapeId);
        if (s && s.url && playingId !== s.id) play(s);
      } else if ((detail.action === 'stop' || detail.action === 'pause') && playingId) {
        audioRef.current?.pause();
        setPlayingId(null);
        // Ambiance stoppée (voix) → la musique de fond reprend
        window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      }
    };
    window.addEventListener('maellis-media-control', handler);
    return () => window.removeEventListener('maellis-media-control', handler);
  }, [soundscapes, playingId]);

  return (
    <Shell label="Ambiance sonore" icon={Music} accent={accent} delay={delay}>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {soundscapes.length > 0 ? (
          soundscapes.map((s) => {
            const playing = playingId === s.id;
            const hasUrl = s.url && s.url !== '';
            return (
              <button
                key={s.id}
                onClick={() => hasUrl && play(s)}
                disabled={!hasUrl}
                className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:opacity-40"
                style={{
                  borderColor: playing ? `${accent}55` : 'rgba(255,255,255,0.06)',
                  background: playing ? `${accent}14` : 'rgba(255,255,255,0.03)',
                }}
              >
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: `${accent}1f` }}
                >
                  {playing ? (
                    <span className="flex h-3 items-end gap-[2px]">
                      <span className="h-[60%] w-[3px] animate-pulse bg-current" style={{ color: accent }} />
                      <span className="h-full w-[3px] animate-pulse bg-current" style={{ color: accent, animationDelay: '0.2s' }} />
                      <span className="h-[40%] w-[3px] animate-pulse bg-current" style={{ color: accent, animationDelay: '0.4s' }} />
                    </span>
                  ) : (
                    <Play className="h-3.5 w-3.5" style={{ color: accent }} />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{s.title}</p>
                  <p className="text-[10px] capitalize text-white/40">{s.category}</p>
                </div>
              </button>
            );
          })
        ) : (
          <p className="py-2 text-sm text-white/40 sm:col-span-2">
            Aucune ambiance — ajoutez-en dans le dashboard.
          </p>
        )}
      </div>

      {/* ── Lecteur YouTube pour les ambiances vidéo (contrôlables à la voix) ── */}
      {playingId &&
        (() => {
          const s = soundscapes.find((x) => x.id === playingId);
          const embed = s && isYouTubeUrl(s.url) ? toEmbedUrl(s.url as string) : null;
          if (!embed) return null;
          return (
            <div className="mt-2 overflow-hidden rounded-2xl border border-white/[0.12]">
              <iframe
                src={`${embed}&autoplay=1&enablejsapi=1`}
                title={`Ambiance ${s?.title ?? ''}`}
                allow="autoplay; encrypted-media"
                className="aspect-video w-full"
              />
            </div>
          );
        })()}
    </Shell>
  );
}

/* ── Multimédia (YouTube configuré dans le dashboard) ── */
function toEmbedUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${v}?rel=0`;
      if (url.pathname.startsWith('/shorts/'))
        return `https://www.youtube-nocookie.com/embed${url.pathname.replace('/shorts', '')}?rel=0`;
      return null;
    }
    if (url.hostname === 'youtu.be') {
      return `https://www.youtube-nocookie.com/embed${url.pathname}?rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

export function MediaCard({
  accent,
  media,
  delay,
}: {
  accent: string;
  media: MediaData;
  delay?: number;
}) {
  const embed = media.youtubeUrl ? toEmbedUrl(media.youtubeUrl) : null;

  return (
    <Shell label="Multimédia" icon={Clapperboard} accent={accent} delay={delay}>
      {embed ? (
        <>
          <div className="overflow-hidden rounded-2xl border border-white/[0.08]">
            <iframe
              src={embed}
              title={media.youtubeLabel || 'Vidéo de la maison'}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="aspect-video w-full"
            />
          </div>
          {media.youtubeLabel && (
            <p className="mt-2 text-sm font-medium text-white/85">{media.youtubeLabel}</p>
          )}
        </>
      ) : (
        <p className="py-2 text-sm text-white/40">
          Configurez une URL YouTube dans le dashboard pour l'afficher ici.
        </p>
      )}
    </Shell>
  );
}

/* ── Onglet PHOTOS — bibliothèque de la famille (upload via dashboard) ── */
export function PhotosCard({
  accent,
  items,
  delay,
}: {
  accent: string;
  items?: MediaLibraryItem[];
  delay?: number;
}) {
  const [preview, setPreview] = useState<MediaLibraryItem | null>(null);
  const photos = (items || []).filter((m) => m?.mimeType?.startsWith('image/'));

  return (
    <Shell label={`Photos de la maison (${photos.length})`} icon={Images} accent={accent} delay={delay}>
      {photos.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {photos.slice(0, 24).map((m) => (
              <motion.button
                key={m.id}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay, duration: 0.35 }}
                onClick={() => setPreview(m)}
                className="group relative aspect-square overflow-hidden rounded-2xl border border-white/[0.08]"
                aria-label={`Agrandir ${m.name}`}
              >
                { }
                <img
                  src={`/api/media?id=${m.id}`}
                  alt={m.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </motion.button>
            ))}
          </div>
          <p className="mt-3 text-center text-[11px] text-white/40">
            Ajoutez des photos depuis le dashboard — rubrique Multimédia.
          </p>
        </>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <Images className="mx-auto mb-3 h-8 w-8 text-white/30" />
          <p className="text-sm font-semibold text-white">Aucune photo pour le moment</p>
          <p className="mt-1.5 text-xs leading-relaxed text-white/50">
            Les photos ajoutées dans le dashboard (rubrique Multimédia) apparaissent
            ici pour toute la famille et les invités.
          </p>
        </div>
      )}

      {/* Aperçu plein écran */}
      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreview(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
          >
            <motion.img
              key={preview.id}
              initial={{ scale: 0.92 }}
              animate={{ scale: 1 }}
              src={`/api/media?id=${preview.id}`}
              alt={preview.name}
              className="max-h-[85vh] max-w-full rounded-2xl object-contain"
            />
            <button
              onClick={() => setPreview(null)}
              className="absolute right-4 top-4 rounded-full bg-white/10 p-3 text-white"
              aria-label="Fermer"
            >
              <X className="h-5 w-5" />
            </button>
            <p className="absolute bottom-5 left-0 right-0 truncate px-8 text-center text-xs text-white/50">
              {preview.name}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </Shell>
  );
}


/* ── Actualités (flux RSS du foyer — Bug 6) ── */
export function NewsCard({
  accent,
  news,
  delay,
}: {
  accent: string;
  news?: NewsItem[];
  delay?: number;
}) {
  const [items, setItems] = useState<NewsItem[]>(news || []);

  // Rafraîchissement client toutes les 10 min via l'API publique
  useEffect(() => {
    const fetchNews = async () => {
      try {
        const res = await fetch('/api/news/headlines?limit=6');
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.headlines) && data.headlines.length > 0) {
            setItems(data.headlines);
          }
        }
      } catch {
        // garde les titres initiaux du serveur
      }
    };
    const timer = setInterval(fetchNews, 600_000);
    return () => clearInterval(timer);
  }, []);

  const fmtTime = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <Shell label="Actualités" icon={Newspaper} accent={accent} delay={delay}>
      {items.length > 0 ? (
        <ul className="space-y-2.5">
          {items.slice(0, 6).map((item, i) => (
            <motion.li
              key={`${item.sourceId}-${i}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 + i * 0.05 }}
              className="flex gap-2.5 items-start rounded-xl bg-white/[0.04] px-3 py-2.5"
            >
              <span
                className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: accent }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug text-white/85 break-words">{item.title}</p>
                <p className="mt-1 text-[10px] text-white/45">
                  {item.source}
                  {fmtTime(item.publishedAt) && ` · ${fmtTime(item.publishedAt)}`}
                </p>
              </div>
            </motion.li>
          ))}
        </ul>
      ) : (
        <p className="py-2 text-sm text-white/40">
          Aucune actualité disponible pour le moment.
        </p>
      )}
    </Shell>
  );
}

/* ── Bibliothèque multimédia du foyer (Phase 2) ── */
export function MediaLibraryCard({
  accent,
  items,
  delay,
}: {
  accent: string;
  items?: MediaLibraryItem[];
  delay?: number;
}) {
  const gallery = (items || []).filter((m) => m?.mimeType?.startsWith('image/'));

  return (
    <Shell label="Photos de la maison" icon={Clapperboard} accent={accent} delay={delay}>
      {gallery.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {gallery.slice(0, 9).map((m) => (
            <motion.a
              key={m.id}
              href={`/api/media?id=${m.id}`}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.25 }}
              className="block aspect-square rounded-xl overflow-hidden border border-white/[0.08] bg-black/30"
              title={m.name}
            >
              { }
              <img
                src={`/api/media?id=${m.id}`}
                alt={m.name}
                loading="lazy"
                className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
              />
            </motion.a>
          ))}
        </div>
      ) : (
        <p className="py-2 text-sm text-white/40">
          Ajoutez des photos depuis le dashboard (Multimédia) pour les afficher ici.
        </p>
      )}
    </Shell>
  );
}

/* ── SOS / Contacts ── */
export function SosCard({
  accent,
  contacts,
  delay,
}: {
  accent: string;
  contacts: ContactData[];
  delay?: number;
}) {
  return (
    <Shell label="Urgence & Famille" icon={Siren} accent={accent} delay={delay}>
      <div className="space-y-2">
        {contacts.length > 0 ? (
          contacts.map((c) => (
            <a
              key={c.id}
              href={`tel:${c.phone.replace(/\s/g, '')}`}
              className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-3 transition-colors hover:bg-white/[0.06]"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: c.type === 'family' ? `${accent}1f` : 'rgba(255,107,74,0.15)',
                }}
              >
                {c.type === 'family' ? (
                  <Smartphone className="h-4 w-4" style={{ color: accent }} />
                ) : (
                  <Phone className="h-4 w-4 text-[#ff6b4a]" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{c.name}</p>
                <p className="text-xs text-white/45">{c.phone}</p>
              </div>
              <Phone className="h-4 w-4 shrink-0 text-white/30" />
            </a>
          ))
        ) : (
          <p className="py-2 text-sm text-white/40">
            Aucun contact — ajoutez-en dans le dashboard.
          </p>
        )}
        <a
          href="tel:112"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff6b4a]/20 text-sm font-bold text-[#ff8a6b] transition-transform hover:scale-[1.01]"
        >
          <Siren className="h-4 w-4" />
          Urgences — 112
        </a>
      </div>
    </Shell>
  );
}

/* ── Météo ── */
export function WeatherCard({
  accent,
  weather,
  delay,
}: {
  accent: string;
  weather?: WeatherData | null;
  delay?: number;
}) {
  if (!weather || weather.condition === 'N/A') {
    // Widget activé mais météo indisponible : état vide gracieux
    // (la carte reste visible plutôt que de disparaître).
    return (
      <Shell label="Météo" icon={Droplets} accent={accent} delay={delay}>
        <p className="text-sm text-white/60">
          Météo indisponible pour le moment — réessayez dans quelques minutes.
        </p>
      </Shell>
    );
  }

  const tip =
    weather.temperature <= 6
      ? 'Bien vous couvrir en sortant 🧣'
      : weather.temperature >= 28
        ? 'Pensez à bien vous hydrater 💧'
        : weather.windSpeed >= 35
          ? 'Vent fort dehors — prudence 🌬️'
          : null;

  return (
    <Shell label="Météo" icon={Droplets} accent={accent} delay={delay}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-3xl">{weather.icon}</span>
          <div>
            <p className="text-xl font-bold text-white">
              {Math.round(weather.temperature)}°C
            </p>
            <p className="text-xs text-white/55">{weather.condition}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 text-xs text-white/50">
          <span className="inline-flex items-center gap-1.5">
            <Droplets className="h-3.5 w-3.5" />
            {weather.humidity}%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Wind className="h-3.5 w-3.5" />
            {Math.round(weather.windSpeed)} km/h
          </span>
        </div>
      </div>
      {tip && (
        <p className="mt-3 border-t border-white/[0.06] pt-3 text-center text-xs text-white/55">
          {tip}
        </p>
      )}
    </Shell>
  );
}

/* ═══════════════════════════════════════════════════════════════
   BIEN-ÊTRE — Respiration guidée 4-7-8 · Humeur du jour partagée
   · Hydratation · Pensée positive du jour
   ═══════════════════════════════════════════════════════════════ */

const POSITIVE_THOUGHTS = [
  'Une journée douce commence par un grand sourire.',
  "Petits pas aujourd'hui, grands progrès demain.",
  "La gratitude transforme ce qu'on a en assez.",
  'Respire. Tu es exactement où il faut.',
  "Un foyer heureux se construit dans les petits moments.",
  "Aujourd'hui, choisis le calme.",
  "Le meilleur moment pour commencer, c'est maintenant.",
  'Sois doux avec toi-même, tu fais de ton mieux.',
  "Rire ensemble, c'est la plus belle des maisons.",
  'Chaque jour est une nouvelle page à écrire.',
  'Le repos aussi est productif.',
  'Ce qui compte, c\'est la personne qui partage ta table.',
];

const MOODS = [
  { emoji: '😄', label: 'Joyeux' },
  { emoji: '🙂', label: 'Bien' },
  { emoji: '😐', label: 'Neutre' },
  { emoji: '😢', label: 'Triste' },
  { emoji: '😫', label: 'Fatigué' },
];

const BREATH_PHASES = [
  { name: 'Inspirez', seconds: 4 },
  { name: 'Retenez', seconds: 7 },
  { name: 'Expirez', seconds: 8 },
];

export function WellnessCard({
  accent,
  zoneSlug,
  delay,
}: {
  accent: string;
  zoneSlug: string;
  delay?: number;
}) {
  const assistantName = useAssistantName();
  /* Respiration guidée */
  const [breathing, setBreathing] = useState(false);
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [count, setCount] = useState(BREATH_PHASES[0].seconds);
  const [cycles, setCycles] = useState(0);

  useEffect(() => {
    if (!breathing) return;
    const id = setInterval(() => setCount((c) => c - 1), 1000);
    return () => clearInterval(id);
  }, [breathing, phaseIdx]);

  useEffect(() => {
    if (!breathing || count > 0) return;
    const next = (phaseIdx + 1) % BREATH_PHASES.length;
    if (next === 0) {
      if (cycles + 1 >= 4) {
        setCycles(0);
        setBreathing(false);
        setCount(BREATH_PHASES[0].seconds);
        return;
      }
      setCycles((c) => c + 1);
    }
    setPhaseIdx(next);
    setCount(BREATH_PHASES[next].seconds);
  }, [count, breathing]);

  /* Hydratation (localStorage, réinitialisé chaque jour) */
  const dayKey = `maellis-hydration-${new Date().toISOString().slice(0, 10)}`;
  const [glasses, setGlasses] = useState(0);
  useEffect(() => {
    try {
      setGlasses(parseInt(localStorage.getItem(dayKey) || '0', 10) || 0);
    } catch {
      /* SSR / private mode */
    }
  }, [dayKey]);
  const addGlass = () => {
    const next = Math.min(glasses + 1, 12);
    setGlasses(next);
    try {
      localStorage.setItem(dayKey, String(next));
    } catch {
      /* ignore */
    }
  };
  const resetGlasses = () => {
    setGlasses(0);
    try {
      localStorage.setItem(dayKey, '0');
    } catch {
      /* ignore */
    }
  };

  /* Humeur partagée à la famille */
  const [moodSent, setMoodSent] = useState<string | null>(null);
  const shareMood = async (m: (typeof MOODS)[number]) => {
    setMoodSent(m.emoji);
    try {
      await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post-message',
          zoneSlug,
          content: `Humeur du jour : ${m.emoji} ${m.label}`,
          pinned: false,
        }),
      });
    } catch {
      /* hors-ligne — confirmation locale quand même */
    }
  };

  /* Pensée du jour (change chaque jour) */
  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );
  const thought = POSITIVE_THOUGHTS[dayOfYear % POSITIVE_THOUGHTS.length];

  const phase = BREATH_PHASES[phaseIdx];
  const scaleTarget = breathing
    ? phase.name === 'Expirez'
      ? 0.72
      : 1.35
    : 1;

  return (
    <Shell label="Bien-être" icon={Heart} accent={accent} delay={delay}>
      {/* Pensée du jour */}
      <p className="mb-4 rounded-xl bg-white/[0.04] px-3.5 py-3 text-center text-[13px] italic leading-relaxed text-white/70">
        « {thought} »
      </p>

      {/* Respiration 4-7-8 */}
      <div className="mb-4 flex flex-col items-center rounded-2xl border border-white/[0.06] bg-white/[0.03] py-5">
        <div className="relative mb-3 flex h-24 w-24 items-center justify-center">
          <motion.div
            className="absolute inset-0 rounded-full"
            style={{ background: `${accent}1a`, border: `1px solid ${accent}44` }}
            animate={{ scale: scaleTarget }}
            transition={{
              duration: breathing ? phase.seconds : 0.6,
              ease: 'easeInOut',
            }}
          />
          <span className="relative text-2xl" aria-hidden>
            {breathing ? (phase.name === 'Retenez' ? '🌿' : '🫁') : '🧘'}
          </span>
        </div>
        <p className="mb-0.5 text-sm font-semibold text-white">
          {breathing ? `${phase.name}… ${Math.max(count, 0)}s` : 'Respiration 4-7-8'}
        </p>
        <p className="mb-3 text-[11px] text-white/45">
          {breathing
            ? `Cycle ${cycles + 1} / 4 — laissez-vous guider`
            : '4s inspire · 7s retenue · 8s expire — 4 cycles'}
        </p>
        <button
          onClick={() => {
            if (breathing) {
              setBreathing(false);
              setPhaseIdx(0);
              setCount(BREATH_PHASES[0].seconds);
              setCycles(0);
            } else {
              setPhaseIdx(0);
              setCount(BREATH_PHASES[0].seconds);
              setCycles(0);
              setBreathing(true);
            }
          }}
          className="flex h-10 items-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform hover:scale-105"
          style={{ background: `${accent}26`, color: accent }}
        >
          {breathing ? (
            <>
              <Pause className="h-4 w-4" /> Arrêter
            </>
          ) : (
            <>
              <Play className="h-4 w-4" /> Respirer avec {assistantName}
            </>
          )}
        </button>
      </div>

      {/* Humeur + Hydratation */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5">
          <p className="mb-2.5 text-xs font-semibold text-white/70">Humeur du jour</p>
          <div className="flex items-center justify-between gap-1">
            {MOODS.map((m) => (
              <button
                key={m.label}
                onClick={() => shareMood(m)}
                title={m.label}
                aria-label={`Partager l'humeur : ${m.label}`}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-transform hover:scale-110"
                style={{
                  background: moodSent === m.emoji ? `${accent}26` : 'transparent',
                  outline: moodSent === m.emoji ? `1px solid ${accent}66` : 'none',
                }}
              >
                {m.emoji}
              </button>
            ))}
          </div>
          {moodSent && (
            <p className="mt-2 flex items-center gap-1.5 text-[11px]" style={{ color: accent }}>
              <CheckCircle2 className="h-3 w-3" /> Partagée au Mur Familial
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/70">
              <GlassWater className="h-3.5 w-3.5" style={{ color: accent }} />
              Hydratation
            </p>
            <button
              onClick={resetGlasses}
              className="text-white/35 transition-colors hover:text-white/70"
              aria-label="Réinitialiser les verres d'eau"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={addGlass}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold transition-transform hover:scale-[1.02]"
              style={{ background: `${accent}26`, color: accent }}
            >
              <Plus className="h-4 w-4" /> 1 verre
            </button>
            <span className="text-sm font-semibold text-white/80">
              {glasses}/{8}
            </span>
          </div>
          <div className="mt-2 flex gap-1">
            {Array.from({ length: 8 }).map((_, i) => (
              <span
                key={i}
                className="h-1.5 flex-1 rounded-full transition-colors"
                style={{ background: i < glasses ? accent : 'rgba(255,255,255,0.12)' }}
              />
            ))}
          </div>
        </div>
      </div>
    </Shell>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MINUTEURS — Presets maison : brossage dents, œuf à la coque,
   pâtes, sieste, focus… avec anneau de progression + sonnerie
   ═══════════════════════════════════════════════════════════════ */

const TIMER_PRESETS = [
  { emoji: '🦷', label: 'Brossage dents', seconds: 120 },
  { emoji: '🥚', label: 'Œuf à la coque', seconds: 180 },
  { emoji: '🍝', label: 'Pâtes', seconds: 600 },
  { emoji: '😴', label: 'Sieste', seconds: 1200 },
  { emoji: '🎯', label: 'Focus', seconds: 1500 },
  { emoji: '🍰', label: 'Gâteau', seconds: 2100 },
];

function fmtTime(total: number): string {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function TimerCard({
  accent,
  delay,
}: {
  accent: string;
  delay?: number;
}) {
  const [presetIdx, setPresetIdx] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const remainingRef = useRef(0);

  const preset = presetIdx !== null ? TIMER_PRESETS[presetIdx] : null;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const next = Math.max(remainingRef.current - 1, 0);
      remainingRef.current = next;
      setRemaining(next);
      if (next === 0) {
        clearInterval(id);
        setRunning(false);
        setFinished(true);
        try {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext })
              .webkitAudioContext;
          if (Ctx) {
            const ctx = new Ctx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.frequency.value = 880;
            gain.gain.setValueAtTime(0.25, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
            osc.start();
            osc.stop(ctx.currentTime + 1.5);
          }
        } catch {
          /* audio non disponible */
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const start = (i: number) => {
    setPresetIdx(i);
    remainingRef.current = TIMER_PRESETS[i].seconds;
    setRemaining(TIMER_PRESETS[i].seconds);
    setFinished(false);
    setRunning(true);
  };

  const togglePause = () => {
    if (!preset) return;
    if (running) {
      setRunning(false);
    } else if (!finished && remaining > 0) {
      setRunning(true);
    }
  };

  const RADIUS = 30;
  const CIRC = 2 * Math.PI * RADIUS;
  const progress = preset ? remaining / preset.seconds : 0;

  return (
    <Shell label="Minuteurs maison" icon={Timer} accent={accent} delay={delay}>
      {preset ? (
        <div className="mb-4 flex flex-col items-center rounded-2xl border border-white/[0.06] bg-white/[0.03] py-5">
          <div className="relative mb-2 h-20 w-20">
            <svg className="h-20 w-20 -rotate-90" viewBox="0 0 72 72">
              <circle
                cx="36"
                cy="36"
                r={RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="6"
              />
              <circle
                cx="36"
                cy="36"
                r={RADIUS}
                fill="none"
                stroke={finished ? '#34d399' : accent}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - progress)}
                style={{ transition: 'stroke-dashoffset 0.9s linear' }}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-2xl" aria-hidden>
              {preset.emoji}
            </span>
          </div>
          <p
            className={`text-3xl font-bold tabular-nums ${finished ? 'text-[#34d399]' : 'text-white'}`}
          >
            {finished ? 'Terminé !' : fmtTime(remaining)}
          </p>
          <p className="mb-3 text-xs text-white/50">{preset.label}</p>
          <div className="flex items-center gap-2">
            <button
              onClick={togglePause}
              disabled={finished}
              className="flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-transform hover:scale-105 disabled:opacity-40"
              style={{ background: `${accent}26`, color: accent }}
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {running ? 'Pause' : 'Reprendre'}
            </button>
            <button
              onClick={() => {
                setPresetIdx(null);
                setRunning(false);
                setFinished(false);
                setRemaining(0);
              }}
              className="flex h-10 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
            >
              <RotateCcw className="h-4 w-4" /> Fermer
            </button>
          </div>
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {TIMER_PRESETS.map((t, i) => (
          <button
            key={t.label}
            onClick={() => start(i)}
            className="flex flex-col items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-3 transition-colors hover:bg-white/[0.07]"
          >
            <span className="text-xl" aria-hidden>
              {t.emoji}
            </span>
            <span className="text-center text-[11px] font-medium leading-tight text-white/75">
              {t.label}
            </span>
            <span className="text-[10px]" style={{ color: accent }}>
              {fmtTime(t.seconds)}
            </span>
          </button>
        ))}
      </div>
    </Shell>
  );
}

/* ═══════════════════════════════════════════════════════════════
   PLAYLISTS CARD — Section "MES PLAYLISTS" du Salon
   CRUD lecture : lancer (player YouTube), votes famille 👍/👎,
   reprise de lecture (continue watching), recommandations IA
   "Maellis, quel film ce soir ?" + ajout aux playlists communes.
   La gestion complète (CRUD, bibliothèque, programmation) vit
   dans le dashboard.
   ═══════════════════════════════════════════════════════════════ */

export interface PlaylistMedia {
  id: string;
  title: string;
  type: string;
  youtubeId: string | null;
  posterUrl: string | null;
  durationSec: number;
  genre: string;
  year: number | null;
}

export interface PlaylistItemData {
  id: string;
  addedByName: string;
  media: PlaylistMedia;
}

export interface PlaylistData {
  id: string;
  name: string;
  type: string;
  scheduleEnabled: boolean;
  scheduleDay: string | null;
  scheduleTime: string | null;
  recurring: string;
  plays: number;
  lastPlayedAt: string | null;
  items: PlaylistItemData[];
  votes: Array<{ mediaId: string; memberName: string; value: number }>;
}

export interface FamilyMemberData {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
}

export interface RecommendationData {
  mediaId: string;
  title: string;
  posterUrl: string | null;
  genre: string;
  year: number | null;
  durationSec: number;
  reason: string;
}

const TYPE_BADGES: Record<string, { label: string; color: string }> = {
  movie: { label: 'Film', color: '#ff7a59' },
  serie: { label: 'Série', color: '#8b5cf6' },
  youtube: { label: 'YouTube', color: '#fb7185' },
  music: { label: 'Musique', color: '#00e5d0' },
};

const DAY_LABELS: Record<string, string> = {
  monday: 'Lun.',
  tuesday: 'Mar.',
  wednesday: 'Mer.',
  thursday: 'Jeu.',
  friday: 'Ven.',
  saturday: 'Sam.',
  sunday: 'Dim.',
};

const MEMBER_KEY = 'maellis-member-name';

/* ── La playlist est-elle programmée maintenant (±30 min) ? ── */
function isDueNow(pl: PlaylistData): boolean {
  if (!pl.scheduleEnabled || !pl.scheduleDay || !pl.scheduleTime) return false;
  const now = new Date();
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  if (days[now.getDay()] !== pl.scheduleDay) return false;
  const [h, m] = pl.scheduleTime.split(':').map((v) => parseInt(v, 10));
  if (!Number.isFinite(h)) return false;
  const sched = new Date();
  sched.setHours(h, Number.isFinite(m) ? m : 0, 0, 0);
  return Math.abs(now.getTime() - sched.getTime()) <= 30 * 60 * 1000;
}

function fmtClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}:${String(m % 60).padStart(2, '0')}`;
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function deviceLabelFor(): string {
  if (typeof window === 'undefined') return 'Famille';
  const w = window.innerWidth;
  return w < 640 ? 'Mobile' : w < 1024 ? 'Tablette' : 'TV / Salon';
}

/* ── Player plein écran (overlay) avec reprise + sauvegarde position ── */
function PlaylistPlayer({
  accent,
  media,
  startSec,
  memberName,
  onClose,
}: {
  accent: string;
  media: PlaylistMedia;
  startSec: number;
  memberName: string;
  onClose: () => void;
}) {
  const openedAtRef = useRef(Date.now());
  const baseSecRef = useRef(startSec);
  const savedRef = useRef(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const currentPosition = () =>
    baseSecRef.current + Math.floor((Date.now() - openedAtRef.current) / 1000);

  /* ── Contrôle vocal du lecteur (pause, reprise, seek, volume) via postMessage YouTube ── */
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { func?: string; args?: unknown[] } | undefined;
      const win = iframeRef.current?.contentWindow;
      if (!detail?.func || !win) return;
      const post = (func: string, args: unknown[] = []) =>
        win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');

      if (detail.func === 'seekBy') {
        const delta = Number(detail.args?.[0] ?? 0);
        post('seekTo', [Math.max(0, currentPosition() + delta), true]);
      } else if (detail.func === 'restart') {
        baseSecRef.current = 0;
        openedAtRef.current = Date.now();
        post('seekTo', [0, true]);
      } else {
        post(detail.func, detail.args ?? []);
      }
    };
    window.addEventListener('maellis-player-command', handler);
    return () => window.removeEventListener('maellis-player-command', handler);
  }, []);

  const saveProgress = async (final = false) => {
    if (savedRef.current && final) return;
    const pos = currentPosition();
    if (pos < 5) return;
    try {
      await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'watch-progress',
          mediaId: media.id,
          positionSec: pos,
          durationSec: media.durationSec,
          deviceLabel: deviceLabelFor(),
          memberName: memberName || 'Famille',
        }),
      });
      if (final) savedRef.current = true;
    } catch {
      // sauvegarde best-effort
    }
  };

  useEffect(() => {
    const interval = setInterval(() => saveProgress(false), 20000);
    return () => clearInterval(interval);
     
  }, []);

  const embed = media.youtubeId
    ? `https://www.youtube-nocookie.com/embed/${media.youtubeId}?rel=0&autoplay=1&enablejsapi=1${
        startSec > 5 ? `&start=${Math.floor(startSec)}` : ''
      }${typeof window !== 'undefined' ? `&origin=${window.location.origin}` : ''}`
    : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm"
      role="dialog"
      aria-label={`Lecture de ${media.title}`}
      onClick={() => {
        saveProgress(true);
        onClose();
      }}
    >
      <motion.div
        initial={{ scale: 0.94, y: 12 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className="w-full max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-white sm:text-lg">{media.title}</p>
            <p className="text-xs text-white/50">
              {media.genre || 'Vidéo'}
              {media.year ? ` • ${media.year}` : ''}
              {startSec > 5 ? ` • reprise à ${fmtClock(startSec)}` : ''}
            </p>
          </div>
          <button
            onClick={() => {
              saveProgress(true);
              onClose();
            }}
            aria-label="Fermer le lecteur"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition-colors hover:bg-white/[0.12]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-hidden rounded-2xl border border-white/[0.12] shadow-2xl">
          {embed ? (
            <iframe
              ref={iframeRef}
              src={embed}
              title={media.title}
              allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              className="aspect-video w-full"
            />
          ) : (
            <div className="flex aspect-video items-center justify-center text-sm text-white/50">
              Lecture indisponible
            </div>
          )}
        </div>
        <p className="mt-3 text-center text-[11px] text-white/40">
          La position est sauvegardée automatiquement — toute la famille reprendra ici.
        </p>
        <div
          className="mx-auto mt-2 h-1 w-24 rounded-full"
          style={{ background: accent, opacity: 0.6 }}
        />
      </motion.div>
    </motion.div>
  );
}

export function PlaylistsCard({
  accent,
  zoneSlug,
  playlists,
  members,
  delay = 0,
}: {
  accent: string;
  zoneSlug: string;
  playlists: PlaylistData[];
  members: FamilyMemberData[];
  delay?: number;
}) {
  const assistantName = useAssistantName();
  const [member, setMember] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [player, setPlayer] = useState<{ media: PlaylistMedia; startSec: number } | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [recs, setRecs] = useState<RecommendationData[] | null>(null);
  const [recsMode, setRecsMode] = useState<'tonight' | 'similar'>('tonight');
  const [recsLoading, setRecsLoading] = useState(false);
  const [addTarget, setAddTarget] = useState<string>(playlists[0]?.id ?? '');
  const [toast, setToast] = useState<string | null>(null);
  const [localVotes, setLocalVotes] = useState<PlaylistData['votes']>([]);
  const [localPlays, setLocalPlays] = useState<Record<string, number>>({});

  /* ── Identité du membre (localStorage) ── */
  useEffect(() => {
    try {
      setMember(localStorage.getItem(MEMBER_KEY) || '');
    } catch {
      // localStorage indisponible
    }
  }, []);

  const chooseMember = (name: string) => {
    setMember(name);
    try {
      localStorage.setItem(MEMBER_KEY, name);
    } catch {
      // localStorage indisponible
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const votes = [...playlists.flatMap((p) => p.votes), ...localVotes];

  /* ── Reprise : charger les positions quand une playlist s'ouvre ── */
  const loadProgress = async (pl: PlaylistData) => {
    try {
      const results = await Promise.all(
        pl.items.map(async (it) => {
          const res = await fetch(`/api/media/progress?mediaId=${it.media.id}`);
          const json = await res.json();
          return [it.media.id, json?.progress?.positionSec ?? 0] as const;
        })
      );
      setProgressMap((prev) => ({ ...prev, ...Object.fromEntries(results) }));
    } catch {
      // positions indisponibles — lecture depuis le début
    }
  };

  const openPlaylist = (pl: PlaylistData) => {
    const next = openId === pl.id ? null : pl.id;
    setOpenId(next);
    if (next) loadProgress(pl);
  };

  const launchMedia = async (pl: PlaylistData, media: PlaylistMedia) => {
    // Stats de lecture (best-effort)
    fetch('/api/scan/actions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'playlist-play', playlistId: pl.id }),
    })
      .then((r) => (r.ok ? setLocalPlays((p) => ({ ...p, [pl.id]: (p[pl.id] ?? pl.plays) + 1 })) : null))
      .catch(() => null);

    const startSec = progressMap[media.id] ?? 0;
    // Ne pas reprendre si le média est presque terminé
    const resume = media.durationSec > 0 && startSec >= media.durationSec - 30 ? 0 : startSec;
    setPlayer({ media, startSec: resume });
  };

  /* ── Contrôle vocal : "Maellis, pause / stop / suivant / volume 50% / avance de 10 minutes" ── */
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | {
            action?: string;
            playlistId?: string;
            playlistName?: string;
            level?: number;
            direction?: string;
            seconds?: number;
          }
        | undefined;
      if (!detail?.action) return;

      switch (detail.action) {
        case 'play_playlist': {
          const pl =
            playlists.find((p) => p.id === detail.playlistId) ??
            playlists.find(
              (p) => detail.playlistName && p.name.toLowerCase().includes(detail.playlistName!.toLowerCase())
            );
          const first = pl?.items[0];
          if (pl && first) {
            setOpenId(pl.id);
            launchMedia(pl, first.media);
          }
          break;
        }
        case 'pause':
          window.dispatchEvent(new CustomEvent('maellis-player-command', { detail: { func: 'pauseVideo' } }));
          break;
        case 'resume':
          window.dispatchEvent(new CustomEvent('maellis-player-command', { detail: { func: 'playVideo' } }));
          break;
        case 'volume':
          window.dispatchEvent(
            new CustomEvent('maellis-player-command', { detail: { func: 'setVolume', args: [detail.level ?? 50] } })
          );
          break;
        case 'seek': {
          if (detail.direction === 'restart') {
            window.dispatchEvent(new CustomEvent('maellis-player-command', { detail: { func: 'restart' } }));
          } else {
            const delta = detail.direction === 'back' ? -(detail.seconds ?? 600) : detail.seconds ?? 600;
            window.dispatchEvent(new CustomEvent('maellis-player-command', { detail: { func: 'seekBy', args: [delta] } }));
          }
          break;
        }
        case 'stop':
          window.dispatchEvent(new CustomEvent('maellis-player-command', { detail: { func: 'pauseVideo' } }));
          setPlayer(null);
          break;
        case 'next':
        case 'prev': {
          if (!player) break;
          const pl = playlists.find((p) => p.items.some((it) => it.media.id === player.media.id));
          if (!pl) break;
          const idx = pl.items.findIndex((it) => it.media.id === player.media.id);
          const nextIdx = detail.action === 'next' ? idx + 1 : idx - 1;
          if (nextIdx >= 0 && nextIdx < pl.items.length) {
            launchMedia(pl, pl.items[nextIdx].media);
          } else if (detail.action === 'next') {
            setPlayer(null); // fin de playlist
          }
          break;
        }
        case 'shuffle': {
          const pool = player
            ? (playlists.find((p) => p.items.some((it) => it.media.id === player.media.id))?.items ?? [])
            : (playlists[0]?.items ?? []);
          if (pool.length > 1) {
            const pick = pool[Math.floor(Math.random() * pool.length)];
            const pl = playlists.find((p) => p.items.some((it) => it.media.id === pick.media.id));
            if (pl) launchMedia(pl, pick.media);
          }
          break;
        }
      }
    };
    window.addEventListener('maellis-media-control', handler);
    return () => window.removeEventListener('maellis-media-control', handler);
  }, [playlists, player]);

  const vote = async (playlistId: string, mediaId: string, value: number) => {
    if (!member) {
      showToast('Choisissez votre nom pour voter');
      return;
    }
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'playlist-vote',
          playlistId,
          mediaId,
          memberName: member,
          voteValue: value,
        }),
      });
      const json = await res.json();
      if (json.success) {
        // Retirer mon vote local précédent sur ce média puis appliquer la réponse
        const filtered = localVotes.filter(
          (v) => !(v.mediaId === mediaId && v.memberName === member)
        );
        setLocalVotes(json.vote ? [...filtered, json.vote] : filtered);
      }
    } catch {
      showToast('Vote impossible — réessayez');
    }
  };

  const fetchRecs = async (mode: 'tonight' | 'similar', similarTo?: string) => {
    setRecsLoading(true);
    setRecsMode(mode);
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'playlist-recommend',
          zoneSlug,
          mode,
          similarTo,
        }),
      });
      const json = await res.json();
      setRecs(json.success ? json.recommendations : []);
    } catch {
      setRecs([]);
    } finally {
      setRecsLoading(false);
    }
  };

  const addToPlaylist = async (media: { id?: string; mediaId?: string; title: string }) => {
    if (!addTarget) return;
    if (!member) {
      showToast('Choisissez votre nom pour ajouter');
      return;
    }
    try {
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'playlist-add-item',
          zoneSlug,
          playlistId: addTarget,
          mediaId: media.mediaId || media.id || '',
          memberName: member,
        }),
      });
      const json = await res.json();
      if (json.success) {
        const pl = playlists.find((p) => p.id === addTarget);
        showToast(`${media.title} ajouté à « ${pl?.name || 'playlist'} » — famille notifiée`);
      } else {
        showToast(json.error || 'Ajout impossible');
      }
    } catch {
      showToast('Ajout impossible');
    }
  };

  if (playlists.length === 0) {
    return (
      <Shell label="Mes Playlists" icon={Clapperboard} accent={accent} delay={delay}>
        <p className="py-2 text-sm text-white/50">
          Aucune playlist pour l'instant — créez-en une depuis le dashboard {assistantName}.
        </p>
      </Shell>
    );
  }

  return (
    <Shell label="Mes Playlists" icon={Clapperboard} accent={accent} delay={delay}>
      {/* ── Qui es-tu ? (pour les votes famille) ── */}
      {members.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10px] uppercase tracking-wider text-white/40">Qui ?</span>
          {members.map((m) => (
            <button
              key={m.id}
              onClick={() => chooseMember(m.name)}
              className="rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all"
              style={
                member === m.name
                  ? { borderColor: m.avatarColor, background: `${m.avatarColor}22`, color: m.avatarColor }
                  : { borderColor: 'rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.55)' }
              }
              aria-pressed={member === m.name}
            >
              {m.name}
            </button>
          ))}
        </div>
      )}

      {/* ── Liste des playlists ── */}
      <div className="space-y-2">
        {playlists.map((pl) => {
          const badge = TYPE_BADGES[pl.type] || TYPE_BADGES.movie;
          const total = pl.items.reduce((sum, it) => sum + (it.media.durationSec || 0), 0);
          const isOpen = openId === pl.id;
          const plays = localPlays[pl.id] ?? pl.plays;

          return (
            <div
              key={pl.id}
              className="rounded-2xl border border-white/[0.07] bg-white/[0.03] transition-colors"
            >
              {/* ── Ligne playlist ── */}
              <div className="flex items-center gap-3 p-3">
                {/* Bouton play corail avec glow */}
                <button
                  onClick={() => launchMedia(pl, pl.items[0]?.media)}
                  disabled={pl.items.length === 0}
                  aria-label={`Lancer ${pl.name}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 disabled:opacity-40"
                  style={{
                    background: 'rgba(255,122,89,0.18)',
                    boxShadow: '0 0 18px rgba(255,122,89,0.35)',
                    color: '#ff9a80',
                  }}
                >
                  <Play className="h-5 w-5 fill-current" />
                </button>

                <button
                  onClick={() => openPlaylist(pl)}
                  className="min-w-0 flex-1 text-left"
                  aria-expanded={isOpen}
                >
                  <p className="truncate text-[16px] font-bold leading-tight text-white">{pl.name}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ background: `${badge.color}22`, color: badge.color }}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[11px] text-white/45">
                      {pl.items.length} élément{pl.items.length > 1 ? 's' : ''} •{' '}
                      {formatDuration(total)}
                    </span>
                    {plays > 0 && (
                      <span className="text-[11px] text-white/35">
                        • {plays} lecture{plays > 1 ? 's' : ''}
                      </span>
                    )}
                    {pl.scheduleEnabled && pl.scheduleDay && pl.scheduleTime && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ background: `${accent}1a`, color: accent }}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {DAY_LABELS[pl.scheduleDay] || pl.scheduleDay} {pl.scheduleTime}
                      </span>
                    )}
                  </div>
                </button>
              </div>

              {/* ── Bannière programmée maintenant ── */}
              {isDueNow(pl) && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-xl px-3 py-2"
                  style={{
                    background: `${accent}1f`,
                    border: `1px solid ${accent}55`,
                    boxShadow: `0 0 16px ${accent}44`,
                  }}
                >
                  <p className="text-[11px] font-bold" style={{ color: accent }}>
                    Programmée maintenant — c'est l'heure !
                  </p>
                  <button
                    onClick={() => launchMedia(pl, pl.items[0]?.media)}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold"
                    style={{ background: accent, color: '#07050f' }}
                  >
                    <Play className="h-3 w-3 fill-current" /> Lancer
                  </button>
                </motion.div>
              )}

              {/* ── Détail : éléments + votes ── */}
              {isOpen && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="border-t border-white/[0.06] px-3 pb-3 pt-2"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                      Au programme
                    </span>
                    <button
                      onClick={() => launchMedia(pl, pl.items[0]?.media)}
                      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-opacity hover:opacity-85"
                      style={{ background: `${accent}22`, color: accent }}
                    >
                      <Play className="h-3 w-3 fill-current" /> Lancer maintenant
                    </button>
                  </div>
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {pl.items.map((it, idx) => {
                      const pos = progressMap[it.media.id] ?? 0;
                      const pct =
                        it.media.durationSec > 0 && pos > 5
                          ? Math.min(100, Math.round((pos / it.media.durationSec) * 100))
                          : 0;
                      const ups = votes.filter((v) => v.mediaId === it.media.id && v.value === 1).length;
                      const downs = votes.filter((v) => v.mediaId === it.media.id && v.value === -1).length;
                      const mine = votes.find(
                        (v) => v.mediaId === it.media.id && v.memberName === member
                      );
                      return (
                        <div
                          key={it.id}
                          className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] p-2"
                        >
                          <span className="w-4 text-center text-[10px] text-white/35">{idx + 1}</span>
                          { }
                          <img
                            src={
                              it.media.posterUrl ||
                              (it.media.youtubeId
                                ? `https://i.ytimg.com/vi/${it.media.youtubeId}/hqdefault.jpg`
                                : '')
                            }
                            alt={`Miniature ${it.media.title}`}
                            loading="lazy"
                            className="h-11 w-[72px] shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0 flex-1">
                            <button
                              onClick={() => launchMedia(pl, it.media)}
                              className="block w-full truncate text-left text-[13px] font-semibold text-white/90 hover:text-white"
                              title={`Lire ${it.media.title}`}
                            >
                              {it.media.title}
                            </button>
                            <p className="text-[10px] text-white/40">
                              {formatDuration(it.media.durationSec)}
                              {it.media.year ? ` • ${it.media.year}` : ''}
                              {it.addedByName ? ` • ajouté par ${it.addedByName}` : ''}
                            </p>
                            {pct > 0 && pct < 95 && (
                              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${pct}%`, background: accent }}
                                />
                              </div>
                            )}
                            {pct >= 95 && (
                              <p className="mt-0.5 text-[10px]" style={{ color: accent }}>
                                Vu en famille
                              </p>
                            )}
                          </div>
                          {/* Votes 👍 / 👎 */}
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              onClick={() => vote(pl.id, it.media.id, 1)}
                              aria-label={`Voter pour ${it.media.title}`}
                              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] font-bold transition-colors"
                              style={
                                mine?.value === 1
                                  ? { background: 'rgba(52,211,153,0.18)', color: '#34d399' }
                                  : { color: 'rgba(255,255,255,0.45)' }
                              }
                            >
                              👍{ups > 0 ? ` ${ups}` : ''}
                            </button>
                            <button
                              onClick={() => vote(pl.id, it.media.id, -1)}
                              aria-label={`Ne pas voter pour ${it.media.title}`}
                              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[11px] font-bold transition-colors"
                              style={
                                mine?.value === -1
                                  ? { background: 'rgba(251,113,133,0.18)', color: '#fb7185' }
                                  : { color: 'rgba(255,255,255,0.45)' }
                              }
                            >
                              👎{downs > 0 ? ` ${downs}` : ''}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => fetchRecs('tonight')}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 py-2 text-[12px] font-semibold text-white/70 transition-colors hover:bg-white/[0.05]"
                  >
                    <Sparkles className="h-3.5 w-3.5" style={{ color: accent }} />
                    {assistantName}, quel film ce soir ?
                  </button>
                </motion.div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Recommandations IA ── */}
      {(recs !== null || recsLoading) && (
        <div className="mt-3 rounded-2xl border border-white/[0.08] p-3" style={{ background: `${accent}0a` }}>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em]" style={{ color: accent }}>
              {recsMode === 'similar' ? 'Sur le même style' : `Suggestions ${assistantName}`}
            </p>
            <button onClick={() => setRecs(null)} aria-label="Fermer les suggestions">
              <X className="h-3.5 w-3.5 text-white/40" />
            </button>
          </div>
          {recsLoading ? (
            <p className="py-3 text-center text-xs text-white/50">{assistantName} réfléchit…</p>
          ) : recs && recs.length > 0 ? (
            <div className="space-y-2">
              {recs.map((r) => (
                <div key={r.mediaId} className="flex items-center gap-2.5 rounded-xl bg-white/[0.04] p-2">
                  { }
                  <img
                    src={r.posterUrl || ''}
                    alt={`Miniature ${r.title}`}
                    loading="lazy"
                    className="h-12 w-[80px] shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold text-white">{r.title}</p>
                    <p className="line-clamp-2 text-[10px] leading-snug text-white/55">{r.reason}</p>
                    <p className="mt-0.5 text-[10px] text-white/35">
                      {r.genre}
                      {r.year ? ` • ${r.year}` : ''} • {formatDuration(r.durationSec)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    <select
                      value={addTarget}
                      onChange={(e) => setAddTarget(e.target.value)}
                      aria-label="Playlist cible"
                      className="max-w-[110px] rounded-lg border border-white/10 bg-black/40 px-1.5 py-1 text-[10px] text-white/80 outline-none"
                    >
                      {playlists.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#14101f]">
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      onClick={() => addToPlaylist(r)}
                      className="flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold"
                      style={{ background: `${accent}22`, color: accent }}
                    >
                      <Plus className="h-3 w-3" /> Ajouter
                    </button>
                  </div>
                </div>
              ))}
              <p className="text-center text-[10px] text-white/35">
                Ajouter notifie toute la famille sur le Mur Familial
              </p>
            </div>
          ) : (
            <p className="py-3 text-center text-xs text-white/50">
              Aucune suggestion — ajoutez des films à la bibliothèque
            </p>
          )}
        </div>
      )}

      {/* ── Toast ── */}
      {toast && (
        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 text-center text-[11px] font-medium text-white/85"
        >
          {toast}
        </motion.p>
      )}

      {/* ── Player plein écran ── */}
      {player && (
        <PlaylistPlayer
          accent={accent}
          media={player.media}
          startSec={player.startSec}
          memberName={member}
          onClose={() => setPlayer(null)}
        />
      )}
    </Shell>
  );
}

/* ═══════════════════════════════════════════════════════════════
   DÉTECTION FAMILLE PAR QR — Présence temps réel + Menu du jour
   - FamilyPresenceCard : qui est à la maison ? Anneaux de présence
     (teal = présent · gris = récent/absent · orange = en route) et
     identification « C'est moi ! » → POST /api/family/scan
   - MenuTodayCard      : déjeuner & dîner du jour + badge « Prêt »
   - MemberScanBanner   : bannière de message contextuelle affichée
     après identification (slide + fade, framer-motion)
   ═══════════════════════════════════════════════════════════════ */

export interface FamilyStatusMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  /** Photo réelle du membre (/api/family-members/<id>/avatar) — repli : initiale. */
  avatarUrl?: string;
  state: 'present' | 'recent' | 'absent' | 'en_route';
  statusText: string;
  minutesSinceLastScan: number | null;
  lastZoneName: string | null;
  lastScanAt: string | null;
}

export interface MenuSlotData {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}

export interface MenuTodayData {
  dayOfWeek: number;
  lunch: MenuSlotData | null;
  dinner: MenuSlotData | null;
}

export interface MemberScanResultData {
  success: boolean;
  message: string;
  kind: 'morning' | 'lunch' | 'evening' | 'night' | 'anomaly' | 'personal';
  member: { id: string; name: string; avatarColor: string; role: string };
  zoneName: string;
  status: string;
  deduped?: boolean;
}

const SCAN_KINDS = ['morning', 'lunch', 'evening', 'night', 'anomaly', 'personal'] as const;

/* ── Garde de type pour la réponse de POST /api/family/scan ── */
function isMemberScanResult(value: unknown): value is MemberScanResultData {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  const member = r.member;
  return (
    r.success === true &&
    typeof r.message === 'string' &&
    typeof r.kind === 'string' &&
    (SCAN_KINDS as readonly string[]).includes(r.kind) &&
    typeof member === 'object' &&
    member !== null &&
    typeof (member as Record<string, unknown>).name === 'string' &&
    typeof (member as Record<string, unknown>).avatarColor === 'string' &&
    typeof r.zoneName === 'string' &&
    typeof r.status === 'string'
  );
}

/* ── Badge temps : "Il y a 15 min" / "Il y a 3h" / "—" ── */
function presenceTimeLabel(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${Math.floor(minutes)} min`;
  return `Il y a ${Math.floor(minutes / 60)}h`;
}

/* ── Initiale du prénom pour l'avatar ── */
function memberInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : '?';
}

/* ── Avatar membre partagé : photo réelle (MediaItem « membre-avatar-<id> »,
      servie par /api/family-members/<id>/avatar) avec repli sur l'initiale
      colorée en cas d'absence de photo ou d'erreur de chargement.
      Réutilisé par le hub maison (MemberAvatar est exporté). ── */
export function MemberAvatar({
  name,
  avatarColor,
  avatarUrl,
  loading,
  className = 'h-12 w-12 text-base',
  style,
}: {
  name: string;
  avatarColor: string;
  avatarUrl?: string | null;
  /** true → spinner (identification « C'est moi ! » en cours) */
  loading?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [failed, setFailed] = useState(false);
  const showPhoto = !!avatarUrl && !failed && !loading;
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold text-[#07050f] ${className}`}
      style={{ background: avatarColor, ...style }}
    >
      {showPhoto ? (
        <img
          src={avatarUrl as string}
          alt={`Photo de ${name}`}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : loading ? (
        <Loader2 className="h-5 w-5 animate-spin" />
      ) : (
        memberInitial(name)
      )}
    </span>
  );
}

/* ── Icône + teinte selon le type de message contextuel ── */
const KIND_META: Record<
  MemberScanResultData['kind'],
  { icon: React.ElementType; color: string; label: string }
> = {
  morning: { icon: Sunrise, color: '#ffb454', label: 'Bonjour' },
  lunch: { icon: Sun, color: '#ffb454', label: 'À table' },
  evening: { icon: Sunset, color: '#ff9f43', label: 'Bonsoir' },
  night: { icon: Moon, color: '#a78bfa', label: 'Bonne nuit' },
  anomaly: { icon: AlertTriangle, color: '#ff9f43', label: 'À vérifier' },
  personal: { icon: Sparkles, color: '#00e5d0', label: 'Message pour toi' },
};

/* ── Bannière de message contextuel après identification ── */
export function MemberScanBanner({
  result,
  accent,
  avatarUrl,
  onClose,
}: {
  result: MemberScanResultData | null;
  accent: string;
  /** Photo du membre identifié (URL publique) — repli : initiale. */
  avatarUrl?: string | null;
  onClose?: () => void;
}) {
  const meta = result ? KIND_META[result.kind] : null;
  const tone =
    result && result.kind === 'personal' ? accent : (meta?.color ?? accent);
  const KindIcon = meta?.icon ?? Sparkles;

  return (
    <AnimatePresence initial={false}>
      {result && meta && (
        <motion.div
          key="member-scan-banner"
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          role="status"
          aria-live="polite"
          className="mb-3 rounded-2xl border p-4 backdrop-blur-xl"
          style={{
            borderColor: `${tone}44`,
            background: `${tone}12`,
            boxShadow: `0 0 26px ${tone}26`,
          }}
        >
          <div className="flex items-start gap-3">
            {/* Avatar avec anneau de la couleur du membre (photo réelle si disponible) */}
            <MemberAvatar
              name={result.member.name}
              avatarColor={result.member.avatarColor}
              avatarUrl={avatarUrl}
              className="h-12 w-12 text-base"
              style={{
                border: `2px solid ${result.member.avatarColor}`,
                boxShadow: `0 0 16px ${result.member.avatarColor}66`,
              }}
            />
            <div className="min-w-0 flex-1">
              <p
                className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em]"
                style={{ color: tone }}
              >
                <KindIcon className="h-3 w-3 shrink-0" />
                {meta.label} · {result.zoneName}
              </p>
              <p className="mt-1 text-sm font-bold" style={{ color: tone }}>
                {result.member.name}
                <span className="ml-2 text-xs font-medium text-white/40">
                  {result.member.role}
                </span>
              </p>
              <p className="mt-0.5 text-base font-semibold leading-snug text-white lg:text-lg">
                {result.message}
              </p>
              {result.deduped && (
                <p className="mt-1.5 text-xs italic text-white/45">
                  Scan déjà enregistré il y a peu — bon retour quand même !
                </p>
              )}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer le message"
                className="-mr-1 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white/50 transition-colors hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00e5d0]/60"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ── Carte présence famille : qui est à la maison ? ── */
export function FamilyPresenceCard({
  accent,
  members,
  presentCount,
  absentCount,
  zoneSlug,
  delay,
  onIdentified,
}: {
  accent: string;
  members: FamilyStatusMember[];
  presentCount: number;
  absentCount: number;
  zoneSlug: string;
  delay?: number;
  onIdentified?: (result: MemberScanResultData) => void;
}) {
  const [identifyingId, setIdentifyingId] = useState<string | null>(null);
  const [internalResult, setInternalResult] = useState<MemberScanResultData | null>(null);
  const [error, setError] = useState<string | null>(null);

  /* Identification « C'est moi ! » — re-scan permis même si déjà présent */
  const identify = async (member: FamilyStatusMember) => {
    if (identifyingId !== null) return;
    setIdentifyingId(member.id);
    setError(null);
    try {
      const res = await fetch('/api/family/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneSlug, memberId: member.id }),
      });
      const json: unknown = await res.json();
      if (res.ok && isMemberScanResult(json)) {
        // Bannière de confirmation locale + hook live (rafraîchissement
        // présence côté portail via /api/family/status).
        setInternalResult(json);
        onIdentified?.(json);
        return;
      }
      setError(
        typeof json === 'object' &&
          json !== null &&
          typeof (json as { error?: unknown }).error === 'string'
          ? (json as { error: string }).error
          : 'Impossible de vous identifier pour le moment.'
      );
    } catch {
      setError('Connexion impossible. Vérifiez votre réseau.');
    } finally {
      setIdentifyingId(null);
    }
  };

  /* Anneau de présence : accent/teal (présent) · gris (récent/absent) · orange (en route) */
  const presenceStyle = (m: FamilyStatusMember) => {
    switch (m.state) {
      case 'present':
        return { ring: accent, glow: `0 0 16px ${accent}66`, opacity: 1, statusColor: accent };
      case 'en_route':
        return {
          ring: '#ff9f43',
          glow: '0 0 16px rgba(255,159,67,0.45)',
          opacity: 1,
          statusColor: '#ffb27c',
        };
      case 'recent':
        return {
          ring: 'rgba(255,255,255,0.25)',
          glow: 'none',
          opacity: 0.7,
          statusColor: 'rgba(255,255,255,0.55)',
        };
      default:
        return {
          ring: 'rgba(255,255,255,0.18)',
          glow: 'none',
          opacity: 0.5,
          statusColor: 'rgba(255,255,255,0.35)',
        };
    }
  };

  return (
    <Shell label="Famille à la maison" icon={Users} accent={accent} delay={delay}>
      {/* Compteur résumé */}
      <p className="mb-2.5 text-xs text-white/55">
        <span className="font-semibold" style={{ color: accent }}>
          {presentCount} à la maison
        </span>
        {' · '}
        {absentCount} absent{absentCount > 1 ? 's' : ''}
      </p>

      {/* Bandeau de confirmation « C'est moi ! » (toujours affiché après identification) */}
      <MemberScanBanner
        result={internalResult}
        accent={accent}
        avatarUrl={
          internalResult
            ? (members.find((m) => m.id === internalResult.member.id)?.avatarUrl ?? null)
            : null
        }
        onClose={() => setInternalResult(null)}
      />

      {members.length > 0 ? (
        <>
          <p className="mb-2 text-[11px] text-white/40">
            Touchez votre avatar pour dire « C'est moi ! »
          </p>
          <ul className="max-h-96 space-y-2 overflow-y-auto pr-1 custom-scrollbar">
            {members.map((m) => {
              const st = presenceStyle(m);
              const busy = identifyingId === m.id;
              return (
                <li
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5"
                  style={{ opacity: st.opacity }}
                >
                  {/* Avatar-bouton « C'est moi ! » (touch target ≥ 44px) */}
                  <button
                    type="button"
                    onClick={() => identify(m)}
                    disabled={identifyingId !== null}
                    aria-label={`C'est moi ! M'identifier comme ${m.name} dans cette pièce`}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00e5d0]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#161020]"
                  >
                    <MemberAvatar
                      name={m.name}
                      avatarColor={m.avatarColor}
                      avatarUrl={m.avatarUrl}
                      loading={busy}
                      className="h-12 w-12 text-base"
                      style={{
                        border: `2px solid ${st.ring}`,
                        boxShadow: st.glow,
                      }}
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{m.name}</p>
                    <p className="truncate text-xs" style={{ color: st.statusColor }}>
                      {m.state === 'en_route' ? 'En route' : m.statusText}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-medium text-white/50">
                    {presenceTimeLabel(m.minutesSinceLastScan)}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="py-2 text-sm text-white/40">Aucun membre enregistré.</p>
      )}

      {error && (
        <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs text-[#ff8a6b]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </Shell>
  );
}

/* ── Menu du jour : déjeuner & dîner ── */
export function MenuTodayCard({
  accent,
  menu,
  delay,
}: {
  accent: string;
  menu: MenuTodayData | null;
  delay?: number;
}) {
  const slots: Array<{ label: string; icon: React.ElementType; slot: MenuSlotData | null }> = [
    { label: 'Déjeuner', icon: Utensils, slot: menu?.lunch ?? null },
    { label: 'Dîner', icon: ChefHat, slot: menu?.dinner ?? null },
  ];

  return (
    <Shell label="Menu du jour" icon={Utensils} accent={accent} delay={delay}>
      {menu ? (
        <div className="space-y-2">
          {slots.map(({ label, icon: Icon, slot }) => (
            <div
              key={label}
              className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: `${accent}1f` }}
                >
                  <Icon className="h-4 w-4" style={{ color: accent }} />
                </span>
                {slot ? (
                  <>
                    <p className="min-w-0 flex-1 truncate text-sm text-white/85">
                      <span className="font-semibold text-white">{label}</span>
                      <span className="text-white/40"> — </span>
                      {slot.dishName}
                      <span className="text-white/45"> ({slot.mealTime})</span>
                    </p>
                    {slot.isReady && (
                      <span
                        className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold"
                        style={{ background: 'rgba(52,211,153,0.18)', color: '#34d399' }}
                      >
                        Prêt
                      </span>
                    )}
                  </>
                ) : (
                  <p className="min-w-0 flex-1 text-sm text-white/35">{label} — non renseigné</p>
                )}
              </div>
              {slot?.notes && (
                <p className="mt-2 border-t border-white/[0.06] pt-2 text-xs italic text-white/45">
                  {slot.notes}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="py-2 text-sm text-white/40">Menu non renseigné pour aujourd'hui.</p>
      )}
    </Shell>
  );
}

/* ═════════ Onglet Messages du portail salon (Feature 3) ═════════
   Agrège tous les messages texte + vocaux laissés par les invités
   sur le QR de l'entrée (zones « entrée » du foyer). Le badge visuel
   (nombre de non-lus) est géré par portal-view via /api/scan + SSE. */
export interface EntryMessageData {
  id: string;
  type: 'voice' | 'note';
  text: string | null;
  audio: string | null;
  isRead: boolean;
  createdAt: string;
}

function formatMsgDate(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `Aujourd'hui à ${time}`;
  const yesterday = new Date(today.getTime() - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return `Hier à ${time}`;
  return `${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })} à ${time}`;
}

export function PortalMessagesCard({
  accent,
  messages,
  loading,
}: {
  accent: string;
  messages: EntryMessageData[];
  loading?: boolean;
}) {
  return (
    <Shell label="Messages de l'entrée" icon={MessageSquare} accent={accent} delay={0.1}>
      <p className="mb-4 text-xs text-white/50">
        Tous les messages écrits ou vocaux laissés par les invités sur le QR de l&apos;entrée.
      </p>
      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: accent }} />
        </div>
      ) : messages.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center">
          <Mic className="mx-auto mb-3 h-8 w-8 text-white/20" />
          <p className="text-sm text-white/60">Aucun message pour le moment</p>
          <p className="mt-1 text-xs text-white/35">
            Les messages laissés sur le QR de l&apos;entrée apparaîtront ici.
          </p>
        </div>
      ) : (
        <div className="flex max-h-[420px] flex-col gap-3 overflow-y-auto pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border p-3.5"
              style={{
                borderColor: m.isRead ? 'rgba(255,255,255,0.08)' : `${accent}55`,
                background: m.isRead ? 'rgba(255,255,255,0.03)' : `${accent}0f`,
              }}
            >
              <div className="mb-2 flex items-center gap-2">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                  style={{ background: `${accent}1f` }}
                >
                  {m.type === 'voice' ? (
                    <Mic className="h-3.5 w-3.5" style={{ color: accent }} />
                  ) : (
                    <MessageSquare className="h-3.5 w-3.5" style={{ color: accent }} />
                  )}
                </span>
                <p className="min-w-0 flex-1 truncate text-[11px] text-white/45">
                  {formatMsgDate(m.createdAt)}
                </p>
                {!m.isRead && (
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={{ background: accent, color: '#0a0712' }}
                  >
                    Nouveau
                  </span>
                )}
              </div>
              {m.type === 'voice' && m.audio ? (
                <div>
                  <audio controls preload="none" src={m.audio} className="h-10 w-full max-w-[320px]" />
                  <p className="mt-1 flex items-center gap-1 text-[10px]" style={{ color: accent }}>
                    <Mic className="h-3 w-3" /> Message vocal
                  </p>
                </div>
              ) : (
                <p className="whitespace-pre-line text-sm leading-relaxed text-white/85">{m.text}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
}
