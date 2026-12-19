'use client';

/* ═══════════════════════════════════════════════════════════════
   FAMILY SCAN WIDGETS — Portail familial pour les pages de scan
   Widgets modulaires affichés selon la config de chaque zone :
   - MessagesCard    : Mur Familial + "Laisser un message"
   - PostItsCard     : Post-its épinglés à la zone
   - CoursesCard     : Liste de courses (cocher, ajouter)
   - VaultCard       : Coffre-fort public — infos copiables sans mot de passe
   - RecipesCard     : Recettes du foyer (dépliables)
   - AmbianceCard    : Ambiances sonores jouables
   - MediaCard       : Multimédia (URL YouTube configurée dans le dashboard)
   - SosCard         : Contacts famille / services + appel direct
   - WeatherCard     : Météo temps réel + astuce
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Copy,
  Droplets,
  GlassWater,
  Heart,
  KeyRound,
  ListChecks,
  MessageSquare,
  Mic,
  Square,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Smartphone,
  StickyNote,
  Timer,
  Wind,
  ChefHat,
  Utensils,
  Wifi,
  Clapperboard,
  Newspaper,
  Phone,
  Siren,
  Clock,
  X,
  Images,
  UtensilsCrossed,
} from 'lucide-react';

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

/* ── Bouton enregistreur vocal (max 60 s) → /api/scan/actions ── */
function VoiceRecordButton({
  zoneSlug,
  pinned,
  accent,
  onSent,
}: {
  zoneSlug: string;
  pinned: boolean;
  accent: string;
  onSent: (dataUrl: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanup = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    recorderRef.current = null;
    setRecording(false);
    setSeconds(0);
  };

  const stop = (doSend: boolean) => {
    const rec = recorderRef.current;
    if (!rec) return;
    rec.onstop = doSend
      ? () => {
          const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
          cleanup();
          if (blob.size < 2000) {
            setError('Enregistrement vide — réessayez.');
            return;
          }
          void send(blob);
        }
      : () => cleanup();
    try {
      rec.stop();
    } catch {
      cleanup();
    }
  };

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunksRef.current = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s >= 59) {
            stop(true);
            return s;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setError('Micro indisponible ou non autorisé.');
    }
  };

  const send = async (blob: Blob) => {
    setSending(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const res = await fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post-voice-message',
          zoneSlug,
          audio: dataUrl,
          pinned,
        }),
      });
      if (res.ok) {
        setDone(true);
        onSent(dataUrl);
        setTimeout(() => setDone(false), 2500);
      } else {
        setError('Envoi impossible — réessayez.');
      }
    } catch {
      setError('Connexion impossible.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-2.5">
      <div className="flex items-center gap-2">
        <button
          onClick={() => (recording ? stop(true) : void start())}
          disabled={sending}
          className="flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-transform hover:scale-105 disabled:opacity-40"
          style={{
            background: recording ? 'rgba(255,107,74,0.2)' : `${accent}26`,
            color: recording ? '#ff8a6b' : accent,
          }}
          aria-label={recording ? 'Arrêter et envoyer le message vocal' : 'Laisser un message vocal'}
        >
          {recording ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" />
              {seconds}s — arrêter &amp; envoyer
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              Message vocal
            </>
          )}
        </button>
        {sending && <span className="text-xs text-white/50">Envoi…</span>}
        {done && (
          <p className="flex items-center gap-1 text-xs" style={{ color: accent }}>
            <CheckCircle2 className="h-3.5 w-3.5" /> Message vocal envoyé
          </p>
        )}
      </div>
      {error && <p className="mt-1.5 text-xs text-[#ff8a6b]">{error}</p>}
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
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
    const audio = getAudio();
    if (!audio) return;
    if (playingId === s.id) {
      audio.pause();
      setPlayingId(null);
      return;
    }
    audio.pause();
    audio.src = s.url;
    audio.play()
      .then(() => setPlayingId(s.id))
      .catch(() => setPlayingId(null));
  };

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
              {/* eslint-disable-next-line @next/next/no-img-element */}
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
              <Play className="h-4 w-4" /> Respirer avec Maellis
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
