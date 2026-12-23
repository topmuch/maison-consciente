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
  PackageX,
  Pause,
  Play,
  Plus,
  Radio as RadioIcon,
  Send,
  Sparkles,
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

/* ═════════ SMART SHOP — QR public : lecture + ajout ═════════ */
export function SmartShopPortalCard({
  accent,
  list,
  pantry,
  budget,
  history,
  zoneSlug,
  delay,
}: {
  accent: string;
  list: { id: string; name: string; items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }> } | null;
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
  zoneSlug: string;
  delay?: number;
}) {
  const [itemName, setItemName] = useState('');
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const missing = pantry.filter((p) => p.status === 'missing');
  const low = pantry.filter((p) => p.status === 'low');
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  const sendAction = async (action: 'add-list-item' | 'report-missing', name: string) => {
    if (!name.trim() || sending) return;
    setSending(true);
    setDone(null);
    setError(null);
    try {
      const res = await fetch('/api/scan-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: zoneSlug, action, name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data?.error || 'Impossible pour le moment.');
      } else {
        setDone(action === 'report-missing' ? `${name} signalé manquant ✅` : `${name} ajouté à la liste ✅`);
        if (action === 'add-list-item') setItemName('');
      }
    } catch {
      setError('Connexion impossible.');
    } finally {
      setSending(false);
    }
  };

  const budgetPct =
    budget.listBudgetCents > 0
      ? Math.min(100, Math.round((budget.listSpentCents / budget.listBudgetCents) * 100))
      : null;

  return (
    <div className="mb-4">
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
                  onClick={() => sendAction('add-list-item', p.name)}
                  disabled={sending}
                  className="shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition-opacity disabled:opacity-40"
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

      {/* Liste de courses commune */}
      <Shell label="Liste de courses commune" icon={ListChecks} accent={accent} delay={(delay ?? 0) + 0.08}>
        {list && list.items.length > 0 ? (
          <ul className="mb-4 space-y-1.5">
            {list.items.slice(0, 12).map((it) => (
              <li key={it.id} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
                {it.isChecked ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: accent }} />
                ) : (
                  <span className="h-4 w-4 shrink-0 rounded-md border border-white/25" />
                )}
                <span
                  className={`flex-1 text-sm ${it.isChecked ? 'text-white/40 line-through' : 'text-white/80'}`}
                >
                  {it.productName}
                  {it.quantity > 1 && (
                    <span className="ml-1.5 text-xs text-white/40">×{it.quantity}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-white/45">La liste est vide — ajoutez un produit ci-dessous.</p>
        )}

        {/* Formulaire visiteur : ajouter un produit */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendAction('add-list-item', itemName);
          }}
          className="flex gap-2"
        >
          <input
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Produit à ajouter… (ex: sucre, riz)"
            maxLength={80}
            className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/30 focus:border-[color:var(--accent)]/50 focus:outline-none"
            style={{ ['--accent' as string]: accent }}
          />
          <button
            type="submit"
            disabled={!itemName.trim() || sending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-bold transition-opacity disabled:opacity-40"
            style={{ background: `${accent}26`, color: accent }}
            aria-label="Ajouter à la liste"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
        {done && (
          <p className="mt-2 flex items-center gap-1.5 text-xs" style={{ color: accent }}>
            <Check className="h-3.5 w-3.5" /> {done}
          </p>
        )}
        {error && <p className="mt-2 text-xs text-[#ff8a6b]">{error}</p>}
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
