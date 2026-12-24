'use client';

/* ═══════════════════════════════════════════════════════════════
   PORTAL SCAN WIDGETS — Blocs « portail » de la page QR
   - RadioCard           : radios en direct (rubrique repliable)
   - HoroscopeCard       : horoscope quotidien automatique
   - EphemeridesCard     : « Un jour dans l'histoire » (Wikipédia FR)
   - AgendaCard          : événements + rappels programmés (avec heure)
                           + anniversaires (J-7)
   - SmartShopPortalCard : liste commune + produits manquants +
                           alertes stock + budget + historique
                           (visiteur : lecture + ajout)
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { smartShopToFrigoCategory, FRIGO_EXPIRY_DAYS } from '@/lib/frigo';
import {
  AlarmClock,
  AlertTriangle,
  Cake,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Coins,
  History,
  ListChecks,
  Loader2,
  Minus,
  PackageX,
  Pause,
  Pencil,
  Play,
  Plus,
  Radio as RadioIcon,
  Send,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';

/* ── Shell local (même style que family-widgets) ── */
export function Shell({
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
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">{label}</p>
      </div>
      {children}
    </motion.section>
  );
}

/* ── Types partagés avec le payload /api/scan ── */
export interface RadioStationData {
  id: string;
  name: string;
  streamUrl: string;
  logoUrl?: string | null;
  genre?: string | null;
}

export interface HoroscopeData {
  sign: string;
  mood: string;
  love: string;
  work: string;
  advice: string;
  luckyNumber: number;
  luckyColor: string;
}

export interface EphemerisEventData {
  year: number;
  text: string;
}

export interface AgendaEventData {
  id: string;
  title: string;
  date: string;
  type: string;
  isRecurring: boolean;
  kind?: 'event' | 'reminder'; // reminder = rappel programmé annoncé par Maellis
}

export interface BirthdayData {
  id: string;
  name: string;
  avatarColor?: string | null;
  date: string;
  turningAge: number;
  inDays: number;
}

export interface PantryItem {
  id: string;
  name: string;
  quantity: number;
  minQuantity: number;
  unit: string;
  category?: string | null;
  status: 'ok' | 'low' | 'missing';
}

export interface PortalBudget {
  monthlySpentCents: number;
  listBudgetCents: number;
  listSpentCents: number;
}

export interface PurchaseHistoryItem {
  id: string;
  itemName: string;
  boughtAt: string;
  category?: string | null;
}

export interface PortalData {
  horoscope: HoroscopeData | null;
  cityName: string | null;
  ephemerides: EphemerisEventData[];
  agenda: AgendaEventData[];
  birthdays: BirthdayData[];
  pantry: PantryItem[];
  /** FRIGO INTELLIGENT — produits qui expirent sous 7 jours (carte cuisine) */
  frigo?: FrigoMiniItemData[];
  budget: PortalBudget;
  purchaseHistory: PurchaseHistoryItem[];
  pinnedNewsLinks: Array<{ id: string; title: string; url: string; source?: string | null }>;
}

export interface FrigoMiniItemData {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  expirationDate: string;
  daysLeft: number;
}

const fmtMoney = (cents: number) => `${Math.round(cents / 100).toLocaleString('fr-FR')} F CFA`;

/* ═════════ RADIO — grille de stations (lecteur partagé) ═════════
   Réutilisée par RadioCard (rubrique repliable du portail) et par
   l'onglet Radio du module Divertissement (youtube-showcase). */
export function RadioStationGrid({
  stations,
  accent,
}: {
  stations: RadioStationData[];
  accent: string;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      // Démontage pendant une lecture → la musique de fond peut revenir
      if (playingId) window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      audioRef.current?.pause();
      audioRef.current = null;
    };
     
  }, []);

  const toggle = (station: RadioStationData) => {
    setErrorId(null);
    if (playingId === station.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      // Radio stoppée → la musique de fond reprend
      window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
      return;
    }
    try {
      if (!audioRef.current) {
        audioRef.current = new Audio();
        audioRef.current.addEventListener("error", () => {
          setErrorId(playingId);
          setPlayingId(null);
          window.dispatchEvent(new CustomEvent('maellis-audio-resume'));
        });
      }
      audioRef.current.pause();
      audioRef.current.src = station.streamUrl;
      audioRef.current.load();
      void audioRef.current
        .play()
        .then(() => {
          setPlayingId(station.id);
          // Radio lancée → la musique de fond s'arrête
          window.dispatchEvent(new CustomEvent('maellis-audio-pause'));
        })
        .catch(() => {
          setErrorId(station.id);
          setPlayingId(null);
        });
    } catch {
      setErrorId(station.id);
      setPlayingId(null);
    }
  };

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {stations.map((s) => {
        const playing = playingId === s.id;
        return (
          <button
            key={s.id}
            onClick={() => toggle(s)}
            className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition-colors ${
              playing
                ? "border-transparent"
                : "border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08]"
            }`}
            style={playing ? { background: `${accent}1f`, borderColor: `${accent}66` } : undefined}
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ background: playing ? `${accent}2e` : "rgba(255,255,255,0.06)" }}
            >
              {playing ? (
                <Pause className="h-4 w-4" style={{ color: accent }} />
              ) : (
                <Play className="h-4 w-4 text-white/80" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{s.name}</span>
              <span className="block truncate text-[11px] text-white/45">
                {errorId === s.id ? "Flux indisponible" : playing ? "En lecture…" : s.genre || "Direct"}
              </span>
            </span>
            {playing && <Volume2 className="h-4 w-4 animate-pulse" style={{ color: accent }} />}
          </button>
        );
      })}
    </div>
  );
}

/* ═════════ RADIO — rubrique repliable + lecteur intégré ═════════ */
export function RadioCard({
  accent,
  stations,
  delay,
}: {
  accent: string;
  stations: RadioStationData[];
  delay?: number;
}) {
  // Rubrique repliée par défaut : la radio n'occupe pas tout l'écran d'accueil
  const [expanded, setExpanded] = useState(false);

  if (!stations.length) return null;

  return (
    <Shell label="Radio en direct" icon={RadioIcon} accent={accent} delay={delay}>
      {/* Bandeau repliable — la radio est rangée dans sa rubrique */}
      <button
        onClick={() => setExpanded((v) => !v)}
        className="mb-3 flex w-full items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-3 text-left transition-colors hover:bg-white/[0.07]"
        aria-expanded={expanded}
      >
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{ background: `${accent}1f` }}
        >
          <RadioIcon className="h-4 w-4" style={{ color: accent }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-white">Radios de la maison</span>
          <span className="block text-[11px] text-white/45">
            {stations.length} station{stations.length > 1 ? 's' : ''} —{' '}
            {expanded ? 'tout replier' : 'touchez pour écouter'}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${expanded ? 'rotate-180' : ''}`}
        />
      </button>
      {expanded && <RadioStationGrid stations={stations} accent={accent} />}
    </Shell>
  );
}

/* ═════════ HOROSCOPE — tirage quotidien ═════════ */
export function HoroscopeCard({
  accent,
  horoscope,
  delay,
}: {
  accent: string;
  horoscope: HoroscopeData;
  delay?: number;
}) {
  return (
    <Shell label="Horoscope du jour" icon={Sparkles} accent={accent} delay={delay}>
      <div className="mb-3 flex items-center justify-between">
        <span
          className="rounded-full px-3 py-1 text-xs font-bold"
          style={{ background: `${accent}1f`, color: accent }}
        >
          {horoscope.sign}
        </span>
        <span className="text-xs font-medium text-white/60">{horoscope.mood}</span>
      </div>
      <div className="space-y-2 text-sm leading-relaxed text-white/75">
        <p>
          <span className="text-white/45">Cœur : </span>
          {horoscope.love}
        </p>
        <p>
          <span className="text-white/45">Travaux : </span>
          {horoscope.work}
        </p>
        <p className="border-t border-white/[0.06] pt-2 text-xs text-white/55">
          💡 {horoscope.advice}
        </p>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-white/50">
        <span>Chance : n° {horoscope.luckyNumber}</span>
        <span>Couleur : {horoscope.luckyColor}</span>
      </div>
    </Shell>
  );
}

/* ═════════ ÉPHÉMÉRIDES — Wikipédia FR ═════════ */
export function EphemeridesCard({
  accent,
  events,
  delay,
}: {
  accent: string;
  events: EphemerisEventData[];
  delay?: number;
}) {
  if (!events.length) return null;
  return (
    <Shell label="Un jour dans l'histoire" icon={History} accent={accent} delay={delay}>
      <ul className="space-y-2.5">
        {events.map((e, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed text-white/70">
            <span
              className="shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold"
              style={{ background: `${accent}1a`, color: accent }}
            >
              {e.year}
            </span>
            <span>{e.text}</span>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

/* ═════════ AGENDA — événements + rappels programmés + anniversaires ═════════ */
export function AgendaCard({
  accent,
  agenda,
  birthdays,
  delay,
}: {
  accent: string;
  agenda: AgendaEventData[];
  birthdays: BirthdayData[];
  delay?: number;
}) {
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  // Heure affichée sauf si l'événement est toute la journée (00:00)
  const withTime = (iso: string) => {
    const d = new Date(iso);
    if (d.getHours() === 0 && d.getMinutes() === 0) return fmtDate(iso);
    return `${fmtDate(iso)} · ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  };

  return (
    <Shell label="Calendrier & événements" icon={CalendarDays} accent={accent} delay={delay}>
      {birthdays.length > 0 && (
        <div className="mb-4 space-y-2">
          {birthdays.slice(0, 4).map((b) => (
            <div
              key={b.id}
              className="flex items-center gap-3 rounded-2xl border p-3"
              style={
                b.inDays <= 7
                  ? { borderColor: `${b.avatarColor || accent}55`, background: `${b.avatarColor || accent}12` }
                  : { borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }
              }
            >
              <Cake className="h-4 w-4 shrink-0" style={{ color: b.avatarColor || accent }} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">
                  {b.name}
                  <span className="ml-2 text-xs font-normal text-white/50">
                    {b.turningAge} ans
                  </span>
                </p>
                <p className="text-[11px] text-white/45">{fmtDate(b.date)}</p>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold"
                style={
                  b.inDays <= 7
                    ? { background: `${accent}26`, color: accent }
                    : { background: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.5)' }
                }
              >
                {b.inDays === 0 ? "C'est aujourd'hui !" : `J-${b.inDays}`}
              </span>
            </div>
          ))}
        </div>
      )}

      {agenda.length === 0 && birthdays.length === 0 && (
        <p className="rounded-2xl bg-white/[0.04] p-4 text-center text-sm text-white/45">
          Aucun événement prévu — la famille peut en ajouter depuis le tableau de bord.
        </p>
      )}
      {agenda.length > 0 && (
        <ul className="space-y-2">
          {agenda.map((e) => (
            <li
              key={e.id}
              className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3"
            >
              {e.kind === 'reminder' ? (
                <AlarmClock className="h-4 w-4 shrink-0" style={{ color: accent }} />
              ) : (
                <CalendarDays className="h-4 w-4 shrink-0" style={{ color: accent }} />
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-sm font-medium text-white">
                  {e.title}
                  {e.kind === 'reminder' && (
                    <span
                      className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide"
                      style={{ background: `${accent}26`, color: accent }}
                    >
                      Rappel
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-white/45">{withTime(e.date)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

/* ═════════ SMART SHOP — v27 centralisé : lecture + mutations ═════════

   Carte interactive utilisée par les 3 espaces QR (Salon, Cuisine,
   Personnel) : les articles sont cochables, modifiables (quantité,
   nom) et supprimables ; l'ajout cible la liste SÉLECTIONNÉE (fini
   le « toujours la première liste »). Mutations via l'API unifiée
   /api/smart-shop/portal — autorisée par zoneSlug OU memberToken. */

export interface CompletedListData {
  id: string;
  name: string;
  status: string;
  spentCents: number;
  completedAt: string | null;
  itemCount: number;
}

interface PortalShopItem {
  id: string;
  productName: string;
  quantity: number;
  unit: string;
  isChecked: boolean;
  category?: string | null;
}

export function SmartShopPortalCard({
  accent,
  list,
  pantry,
  budget,
  history,
  zoneSlug,
  memberToken,
  delay,
  onListChanged,
}: {
  accent: string;
  list: { id: string; name: string; items: PortalShopItem[] } | null;
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
  /** QR de zone (Salon, Cuisine…) — autorisation des mutations */
  zoneSlug?: string | null;
  /** QR personnel du membre (/m/<token>) — autorisation des mutations */
  memberToken?: string;
  delay?: number;
  /** Appelé après chaque mutation réussie → rafraîchir les données parentes */
  onListChanged?: () => void;
}) {
  const [itemName, setItemName] = useState('');
  const [sending, setSending] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /* FRIGO v29 — produit alimentaire coché (acheté) → proposer l'ajout au frigo */
  const [frigoCandidate, setFrigoCandidate] = useState<PortalShopItem | null>(null);
  const [frigoSaving, setFrigoSaving] = useState(false);
  const [online, setOnline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true)
  );

  // Garde-fou hors-ligne : aucune mutation quand le réseau est coupé
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const canEdit = Boolean(memberToken || zoneSlug);
  const offlineBlocked = canEdit && !online;
  const missing = pantry.filter((p) => p.status === 'missing');
  const low = pantry.filter((p) => p.status === 'low');
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  /* Mutation unifiée v27 — le scope (zone OU membre) EST l'autorisation */
  const shopPost = async (payload: Record<string, unknown>): Promise<boolean> => {
    if (!canEdit) return false;
    try {
      const res = await fetch('/api/smart-shop/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          memberToken ? { memberToken, ...payload } : { zoneSlug, ...payload }
        ),
      });
      const data = (await res.json().catch(() => null)) as { success?: boolean; error?: string } | null;
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Impossible pour le moment.');
        return false;
      }
      setError(null);
      return true;
    } catch {
      setError('Connexion impossible.');
      return false;
    }
  };

  /* Ajouter un produit à la liste SÉLECTIONNÉE (correction du bug
     « toujours la première liste » de /api/scan-actions) */
  const addToList = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed || sending || !online) return;
    if (!list) {
      setError('Aucune liste active — créez-en une d’abord.');
      return;
    }
    setSending(true);
    setFeedback(null);
    const ok = await shopPost({ action: 'add-item', listId: list.id, name: trimmed });
    if (ok) {
      setFeedback(`${trimmed} ajouté à « ${list.name} »`);
      setItemName('');
      toast.success(`${trimmed} ajouté`);
      onListChanged?.();
    }
    setSending(false);
  };

  const toggleItem = async (item: PortalShopItem) => {
    if (!list || busyItemId || !online) return;
    setBusyItemId(item.id);
    setFeedback(null);
    const ok = await shopPost({ action: 'toggle-item', listId: list.id, itemId: item.id });
    if (ok) {
      setFeedback(
        item.isChecked
          ? `${item.productName} remis dans la liste`
          : `${item.productName} coché — dans le panier`
      );
      /* FRIGO v29 : article acheté alimentaire → proposer l'ajout au frigo
         (péremption pré-remplie selon la catégorie) */
      if (!item.isChecked && smartShopToFrigoCategory(item.category)) {
        setFrigoCandidate(item);
      }
      onListChanged?.();
    }
    setBusyItemId(null);
  };

  /* FRIGO v29 — ajout au frigo depuis le QR (autorisation zone OU membre) */
  const frigoPost = async (payload: Record<string, unknown>): Promise<boolean> => {
    try {
      const res = await fetch('/api/frigo-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(memberToken ? { memberToken } : { zoneSlug }), ...payload }),
      });
      const data = await res.json();
      if (!data?.success) {
        toast.error(data?.error ?? 'Ajout au frigo impossible');
        return false;
      }
      return true;
    } catch {
      toast.error('Erreur réseau');
      return false;
    }
  };

  const addToFrigo = async (item: PortalShopItem) => {
    if (frigoSaving) return;
    setFrigoSaving(true);
    const category = smartShopToFrigoCategory(item.category) ?? 'autre';
    const d = new Date();
    d.setDate(d.getDate() + (FRIGO_EXPIRY_DAYS[category] ?? 7));
    const ok = await frigoPost({
      action: 'add',
      name: item.productName,
      category,
      quantity: Math.max(1, item.quantity),
      unit: item.unit,
      expirationDate: d.toISOString(),
    });
    if (ok) {
      toast.success(`🧊 ${item.productName} ajouté au frigo`);
      setFrigoCandidate(null);
    }
    setFrigoSaving(false);
  };

  /* Quantité ± : mutation immédiate (pas de bouton enregistrer) */
  const changeQty = async (item: PortalShopItem, delta: number) => {
    if (!list || busyItemId || !online) return;
    const next = Math.min(Math.max(item.quantity + delta, 1), 99);
    if (next === item.quantity) return;
    setBusyItemId(item.id);
    const ok = await shopPost({
      action: 'update-item',
      listId: list.id,
      itemId: item.id,
      quantity: next,
    });
    if (ok) onListChanged?.();
    setBusyItemId(null);
  };

  const renameItem = async (item: PortalShopItem) => {
    if (!list || !online) return;
    const name = editName.trim();
    if (!name || name === item.productName) {
      setEditingId(null);
      return;
    }
    setBusyItemId(item.id);
    const ok = await shopPost({
      action: 'update-item',
      listId: list.id,
      itemId: item.id,
      productName: name,
    });
    if (ok) {
      toast.success('Article renommé');
      onListChanged?.();
    }
    setBusyItemId(null);
    setEditingId(null);
  };

  const deleteItem = async (item: PortalShopItem) => {
    if (!list || busyItemId || !online) return;
    if (!window.confirm(`Supprimer « ${item.productName} » de la liste ?`)) return;
    setBusyItemId(item.id);
    const ok = await shopPost({ action: 'delete-item', listId: list.id, itemId: item.id });
    if (ok) {
      toast.success('Article supprimé');
      setEditingId(null);
      onListChanged?.();
    }
    setBusyItemId(null);
  };

  const openEdit = (item: PortalShopItem) => {
    if (!canEdit) return;
    setEditingId(item.id);
    setEditName(item.productName);
  };

  const budgetPct =
    budget.listBudgetCents > 0
      ? Math.min(100, Math.round((budget.listSpentCents / budget.listBudgetCents) * 100))
      : null;

  return (
    <div className="mb-4">
      {/* FRIGO v29 — proposition d'ajout après coche (alimentaire uniquement) */}
      {frigoCandidate && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#8B5CF6]/35 bg-[#8B5CF6]/10 p-3"
        >
          <span className="text-lg" aria-hidden>🧊</span>
          <p className="min-w-0 flex-1 text-xs text-white/85">
            Ajouter <span className="font-bold text-white">« {frigoCandidate.productName} »</span> au frigo ?
            <span className="block text-[10px] text-white/50">
              Péremption pré-remplie : +{FRIGO_EXPIRY_DAYS[smartShopToFrigoCategory(frigoCandidate.category) ?? 'autre']} jours
            </span>
          </p>
          <button
            onClick={() => void addToFrigo(frigoCandidate)}
            disabled={frigoSaving}
            className="min-h-[44px] shrink-0 rounded-xl bg-[#8B5CF6] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
          >
            {frigoSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Oui, ajouter'}
          </button>
          <button
            onClick={() => setFrigoCandidate(null)}
            className="min-h-[44px] shrink-0 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-white/60"
          >
            Non
          </button>
        </motion.div>
      )}
      {/* Alerte produits manquants */}
      {missing.length > 0 && (
        <Shell label={`Produits manquants (${missing.length})`} icon={PackageX} accent={accent} delay={delay}>
          <ul className="mb-3 space-y-2">
            {missing.slice(0, 5).map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.07] p-3">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff8a6b]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{p.name}</p>
                  <p className="text-[11px] text-white/50">Épuisé — seuil {p.minQuantity} {p.unit}</p>
                </div>
                <button
                  onClick={() => void addToList(p.name)}
                  disabled={sending || offlineBlocked}
                  className="min-h-[44px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-opacity disabled:opacity-40"
                  style={{ background: `${accent}26`, color: accent }}
                >
                  + Liste
                </button>
              </li>
            ))}
          </ul>
        </Shell>
      )}

      {/* Bientôt épuisés */}
      {low.length > 0 && (
        <Shell label={`Bientôt épuisés (${low.length})`} icon={AlertTriangle} accent={accent} delay={(delay ?? 0) + 0.04}>
          <div className="flex flex-wrap gap-2">
            {low.slice(0, 8).map((p) => (
              <span
                key={p.id}
                className="rounded-full border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs text-white/70"
              >
                {p.name} · {p.quantity} {p.unit}
              </span>
            ))}
          </div>
        </Shell>
      )}

      {/* Liste de courses commune — INTERACTIVE (v27) */}
      <Shell label={`Liste « ${list?.name ?? 'de courses'} »`} icon={ListChecks} accent={accent} delay={(delay ?? 0) + 0.08}>
        {/* Bandeau hors-ligne */}
        {offlineBlocked && (
          <p className="mb-3 flex items-center gap-2 rounded-xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 px-3 py-2 text-xs text-[#ff8a6b]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Hors-ligne — cochez/modifiez au retour du réseau (données conservées).
          </p>
        )}

        {list && list.items.length > 0 ? (
          <ul className="mb-4 space-y-1">
            {list.items.slice(0, 15).map((it) => (
              <li
                key={it.id}
                className="rounded-xl px-1 py-1 transition-colors"
                style={editingId === it.id ? { background: 'rgba(255,255,255,0.05)' } : undefined}
              >
                <div className="flex min-h-[44px] items-center gap-2.5">
                  {/* Coche — TAP pour cocher/décocher (v27) */}
                  <button
                    type="button"
                    onClick={() => void toggleItem(it)}
                    disabled={!canEdit || offlineBlocked || busyItemId === it.id}
                    aria-label={it.isChecked ? `Décocher ${it.productName}` : `Cocher ${it.productName}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-opacity disabled:opacity-30"
                  >
                    {busyItemId === it.id && editingId !== it.id ? (
                      <Loader2 className="h-4.5 w-4.5 animate-spin" style={{ color: accent }} />
                    ) : it.isChecked ? (
                      <CheckCircle2 className="h-5 w-5" style={{ color: accent }} />
                    ) : (
                      <span className="h-5 w-5 rounded-md border-2 border-white/25" />
                    )}
                  </button>
                  {/* Nom + quantité — TAP pour ouvrir l'édition */}
                  <button
                    type="button"
                    onClick={() => openEdit(it)}
                    disabled={!canEdit || busyItemId === it.id}
                    className={`min-w-0 flex-1 text-left text-sm transition-opacity disabled:opacity-40 ${
                      it.isChecked ? 'text-white/40 line-through' : 'text-white/85'
                    }`}
                  >
                    {it.productName}
                    {it.quantity > 1 && (
                      <span className="ml-1.5 text-xs text-white/40">×{it.quantity} {it.unit}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(it)}
                    disabled={!canEdit || offlineBlocked || busyItemId === it.id}
                    aria-label={`Modifier ${it.productName}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white/40 transition-colors hover:text-white/80 disabled:opacity-20"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Édition inline : quantité ±, renommage, suppression */}
                {editingId === it.id && (
                  <div className="mb-1 ml-[44px] flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void changeQty(it, -1)}
                        disabled={busyItemId === it.id || offlineBlocked}
                        aria-label="Diminuer la quantité"
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 text-white/70 disabled:opacity-30"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="w-8 text-center text-sm font-bold text-white">{it.quantity}</span>
                      <button
                        type="button"
                        onClick={() => void changeQty(it, 1)}
                        disabled={busyItemId === it.id || offlineBlocked}
                        aria-label="Augmenter la quantité"
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 text-white/70 disabled:opacity-30"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void renameItem(it);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      maxLength={80}
                      aria-label="Nom de l'article"
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-white focus:outline-none"
                      style={{ borderColor: `${accent}44` }}
                    />
                    <button
                      type="button"
                      onClick={() => void renameItem(it)}
                      disabled={busyItemId === it.id || offlineBlocked}
                      className="flex h-11 min-w-[44px] items-center justify-center rounded-lg px-3 text-xs font-bold disabled:opacity-30"
                      style={{ background: `${accent}30`, color: accent }}
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteItem(it)}
                      disabled={busyItemId === it.id || offlineBlocked}
                      aria-label={`Supprimer ${it.productName}`}
                      className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#ff6b4a]/40 text-[#ff8a6b] disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
            {list.items.length > 15 && (
              <li className="px-2 py-1.5 text-xs text-white/40">
                + {list.items.length - 15} autres articles…
              </li>
            )}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-white/45">
            {list ? 'La liste est vide — ajoutez un produit ci-dessous.' : 'Aucune liste active pour le moment.'}
          </p>
        )}

        {/* Formulaire : ajouter un produit à la liste sélectionnée */}
        {list && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addToList(itemName);
            }}
            className="flex gap-2"
          >
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Produit à ajouter… (ex: sucre, riz)"
              maxLength={80}
              disabled={offlineBlocked}
              className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/30 focus:border-[color:var(--accent)]/50 focus:outline-none disabled:opacity-40"
              style={{ ['--accent' as string]: accent }}
            />
            <button
              type="submit"
              disabled={!itemName.trim() || sending || offlineBlocked}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-bold transition-opacity disabled:opacity-40"
              style={{ background: `${accent}26`, color: accent }}
              aria-label="Ajouter à la liste"
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </button>
          </form>
        )}
        {feedback && (
          <p className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: accent }}>
            <Check className="h-3.5 w-3.5" /> {feedback}
          </p>
        )}
        {error && <p className="mt-2 text-xs text-[#ff8a6b]">{error}</p>}
        {!canEdit && (
          <p className="mt-2 text-[11px] text-white/35">
            Lecture seule — scannez le QR personnel du foyer pour cocher et modifier.
          </p>
        )}
      </Shell>

      {/* Budget du mois */}
      <Shell label="Budget des courses" icon={Coins} accent={accent} delay={(delay ?? 0) + 0.12}>
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="text-white/70">Dépensé ce mois</span>
          <span className="font-bold text-white">{fmtMoney(budget.monthlySpentCents)}</span>
        </div>
        {budget.listBudgetCents > 0 && (
          <>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${budgetPct}%`,
                  background: `linear-gradient(90deg, ${accent}, ${accent}99)`,
                }}
              />
            </div>
            <p className="mt-2 text-xs text-white/50">
              Liste en cours : {fmtMoney(budget.listSpentCents)} / {fmtMoney(budget.listBudgetCents)}
              {budgetPct !== null && ` (${budgetPct}%)`}
            </p>
          </>
        )}
      </Shell>

      {/* Historique des achats */}
      {history.length > 0 && (
        <Shell label="Historique des achats" icon={History} accent={accent} delay={(delay ?? 0) + 0.16}>
          <ul className="space-y-1.5">
            {history.slice(0, 6).map((h) => (
              <li key={h.id} className="flex items-center gap-2.5 text-sm">
                <Check className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} />
                <span className="flex-1 truncate text-white/75">{h.itemName}</span>
                <span className="shrink-0 text-xs text-white/40">{fmtDate(h.boughtAt)}</span>
              </li>
            ))}
          </ul>
        </Shell>
      )}
    </div>
  );
}
