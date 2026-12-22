'use client';

/* ═══════════════════════════════════════════════════════════════
   PASS INVITÉ TEMPORAIRE — page publique /g/<token>

   Scannée depuis le QR invité (valable 4/24/48/72 h), cette page
   publique, mobile-first :
   1. affiche la carte de bienvenue (foyer, invité, type, compte à
      rebours d'expiration) — le token EST l'autorisation ;
   2. gros boutons « J'entre » / « Je sors » → POST
      /api/guest-passes/portal (arrival idempotent par jour, sorties
      horodatées) avec confirmation horodatée ;
   3. liste des zones autorisées (cartes cliquables → /scan/<qrCode>) ;
   4. champ note optionnel transmis à la famille.
   Teinte distincte du portail membre : accent teal.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, use, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Bath,
  Bed,
  DoorOpen,
  Gamepad2,
  Lamp,
  Loader2,
  Send,
  Sofa,
  Sun,
  Utensils,
  Warehouse,
  WashingMachine,
  XCircle,
} from 'lucide-react';

/* ── Types de l'API portal ── */
interface PortalZone {
  qrCode: string;
  name: string;
  icon: string;
}

interface PortalData {
  householdName: string;
  guest: { name: string; type: string; company: string | null };
  expiresAt: string;
  zones: PortalZone[];
  today: { arrivalAt: string | null; departureAt: string | null; notes: Array<{ note: string; at: string }> };
}

interface PortalResponse {
  success: boolean;
  valid?: boolean;
  reason?: 'unknown' | 'revoked' | 'expired';
  error?: string;
  householdName?: string;
  guest?: { name: string; type: string; company: string | null };
  expiresAt?: string;
  zones?: PortalZone[];
  today?: { arrivalAt: string | null; departureAt: string | null; notes: Array<{ note: string; at: string }> };
}

type Phase = 'loading' | 'invalid' | 'valid';
type GuestAction = 'arrival' | 'departure' | 'note';

/* ── Badges de type (teinte distincte : teal / ambre / violet) ── */
const TYPE_BADGES: Record<string, { label: string; className: string }> = {
  invite: { label: 'INVITÉ', className: 'border-[#22e3c0]/40 bg-[#22e3c0]/10 text-[#22e3c0]' },
  artisan: { label: 'ARTISAN', className: 'border-amber-400/40 bg-amber-400/10 text-amber-300' },
  livreur: { label: 'LIVREUR', className: 'border-violet-400/40 bg-violet-400/10 text-violet-300' },
};

/* ── Icônes de zones (noms lucide utilisés dans le dashboard) ── */
const ZONE_ICON_MAP: Record<string, React.ElementType> = {
  home: DoorOpen,
  Home: DoorOpen,
  Utensils,
  Bed,
  Bath,
  Sofa,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
};

/* ── Compte à rebours « encore 23 h 12 min » ── */
function formatRemaining(msLeft: number): string {
  if (msLeft <= 0) return 'expiré';
  const totalMin = Math.floor(msLeft / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

function hhmm(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function GuestPassClient({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<GuestAction | null>(null);
  const [confirmed, setConfirmed] = useState<{ kind: 'arrival' | 'departure'; at: string; already: boolean } | null>(null);
  const [actionError, setActionError] = useState('');
  const [note, setNote] = useState('');
  const [noteState, setNoteState] = useState<'idle' | 'sending' | 'sent'>('idle');

  /* ── Chargement du pass ── */
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/guest-passes/portal?token=${encodeURIComponent(token)}`);
      const json = (await res.json()) as PortalResponse;
      if (!res.ok || !json.success || !json.valid || !json.guest || !json.expiresAt) {
        setError(json.error || 'Ce pass n\'est plus valable');
        setPhase('invalid');
        return;
      }
      setData({
        householdName: json.householdName || 'Famille',
        guest: json.guest,
        expiresAt: json.expiresAt,
        zones: json.zones ?? [],
        today: json.today ?? { arrivalAt: null, departureAt: null, notes: [] },
      });
      setNow(Date.now());
      setPhase('valid');
    } catch {
      setError('Connexion impossible — réessayez');
      setPhase('invalid');
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── Compte à rebours (tick 30 s) — à zéro, on revérifie le pass ── */
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      if (data && new Date(data.expiresAt).getTime() <= Date.now()) {
        void load();
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [data, load]);

  /* ── Actions arrivée / sortie ── */
  const doAction = useCallback(
    async (kind: 'arrival' | 'departure') => {
      setBusy(kind);
      setActionError('');
      try {
        const res = await fetch('/api/guest-passes/portal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, action: kind }),
        });
        const json = (await res.json()) as { success?: boolean; at?: string; already?: boolean; error?: string };
        if (!res.ok || !json.success) {
          setActionError(json.error || 'Action impossible');
          return;
        }
        setConfirmed({ kind, at: json.at || new Date().toISOString(), already: json.already === true });
        // Recharge silencieux pour rafraîchir le journal du jour
        void load();
      } catch {
        setActionError('Connexion impossible — réessayez');
      } finally {
        setBusy(null);
      }
    },
    [token, load],
  );

  /* ── Envoi d'une note ── */
  const sendNote = useCallback(async () => {
    const trimmed = note.trim();
    if (!trimmed || noteState === 'sending') return;
    setNoteState('sending');
    try {
      const res = await fetch('/api/guest-passes/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action: 'note', note: trimmed }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        setActionError(json.error || 'Envoi impossible');
        setNoteState('idle');
        return;
      }
      setNote('');
      setNoteState('sent');
      setTimeout(() => setNoteState('idle'), 4000);
      void load();
    } catch {
      setActionError('Connexion impossible — réessayez');
      setNoteState('idle');
    }
  }, [note, noteState, token, load]);

  /* ── Chargement ── */
  if (phase === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#22e3c0]" aria-label="Chargement" />
      </div>
    );
  }

  /* ── Pass invalide (inconnu / révoqué / expiré) ── */
  if (phase === 'invalid') {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
          <XCircle className="mx-auto mb-3 h-10 w-10 text-[#ff7a59]" />
          <h1 className="mb-2 text-lg font-bold text-white">Ce pass n&apos;est plus valable</h1>
          <p className="mb-5 text-sm leading-relaxed text-white/60">{error}</p>
          <button
            onClick={() => {
              setPhase('loading');
              window.location.reload();
            }}
            className="h-11 w-full rounded-xl bg-[#22e3c0]/15 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#22e3c0]/25"
          >
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const msLeft = new Date(data.expiresAt).getTime() - now;
  const badge = TYPE_BADGES[data.guest.type] ?? TYPE_BADGES.invite;
  const arrivalTime = hhmm(data.today.arrivalAt);
  const departureTime = hhmm(data.today.departureAt);

  /* ── Carte de bienvenue ── */
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md"
      >
        {/* En-tête : foyer + invité */}
        <div className="mb-6 rounded-3xl border border-[#22e3c0]/25 bg-[#22e3c0]/[0.06] p-5 text-center backdrop-blur-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#22e3c0]/80">
            Pass {data.householdName}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-white">Bienvenue {data.guest.name}</h1>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className={`rounded-full border px-3 py-1 text-[11px] font-bold tracking-wide ${badge.className}`}>
              {badge.label}
            </span>
            {data.guest.company && (
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-white/70">
                {data.guest.company}
              </span>
            )}
          </div>
          <p className="mt-4 text-xs text-white/55">
            {msLeft > 0 ? (
              <>
                Pass valable encore <span className="font-bold text-[#22e3c0]">{formatRemaining(msLeft)}</span>
              </>
            ) : (
              <span className="font-semibold text-[#ff7a59]">Pass expiré</span>
            )}
          </p>
        </div>

        {/* Journal du jour (arrivée / sortie déjà enregistrées) */}
        {(arrivalTime || departureTime) && (
          <div className="mb-4 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs leading-relaxed text-white/65">
            {arrivalTime && !confirmed && (
              <p>
                <span className="font-semibold text-[#22e3c0]">Entrée enregistrée à {arrivalTime}</span>
              </p>
            )}
            {confirmed && confirmed.kind === 'arrival' && (
              <p>
                <span className="font-semibold text-[#22e3c0]">
                  {confirmed.already ? 'Entrée déjà enregistrée à ' : 'Entrée enregistrée à '}
                  {hhmm(confirmed.at)}
                </span>
              </p>
            )}
            {departureTime && confirmed?.kind !== 'departure' && (
              <p>Sortie enregistrée à {departureTime}</p>
            )}
            {confirmed?.kind === 'departure' && (
              <p>
                <span className="font-semibold text-[#22e3c0]">Sortie enregistrée à {hhmm(confirmed.at)}</span>
              </p>
            )}
            {data.today.notes.map((n, i) => (
              <p key={i} className="mt-1 text-white/50">Note transmise à {hhmm(n.at)}</p>
            ))}
          </div>
        )}

        {/* Erreur d'action éventuelle */}
        {actionError && (
          <p className="mb-4 rounded-xl border border-[#ff7a59]/30 bg-[#ff7a59]/10 px-4 py-2.5 text-xs text-[#ff9d85]">
            {actionError}
          </p>
        )}

        {/* Gros boutons J'entre / Je sors */}
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => void doAction('arrival')}
            disabled={busy !== null || msLeft <= 0}
            className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-[#22e3c0]/40 bg-[#22e3c0]/15 text-[#22e3c0] transition-all hover:bg-[#22e3c0]/25 disabled:opacity-40"
            aria-label="Enregistrer mon entrée"
          >
            {busy === 'arrival' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <DoorOpen className="h-6 w-6" />
            )}
            <span className="text-base font-bold">J&apos;entre</span>
          </button>
          <button
            onClick={() => void doAction('departure')}
            disabled={busy !== null || msLeft <= 0}
            className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] text-white/80 transition-all hover:bg-white/[0.09] disabled:opacity-40"
            aria-label="Enregistrer ma sortie"
          >
            {busy === 'departure' ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <DoorOpen className="h-6 w-6 rotate-180" />
            )}
            <span className="text-base font-bold">Je sors</span>
          </button>
        </div>

        {/* Zones autorisées */}
        <div className="mt-6">
          <p className="mb-2.5 text-sm font-semibold text-white/85">
            Zones où vous êtes attendu
            <span className="ml-2 text-xs font-normal text-white/45">{data.zones.length}</span>
          </p>
          {data.zones.length === 0 ? (
            <p className="rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs text-white/50">
              Aucune zone précisée — demandez à la famille si besoin.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {data.zones.map((zone) => {
                const Icon = ZONE_ICON_MAP[zone.icon] ?? DoorOpen;
                return (
                  <Link
                    key={zone.qrCode}
                    href={`/scan/${zone.qrCode}`}
                    className="flex min-h-[52px] items-center gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3 transition-all hover:border-[#22e3c0]/30 hover:bg-white/[0.07]"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#22e3c0]/12">
                      <Icon className="h-4 w-4 text-[#22e3c0]" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white/85">
                      {zone.name}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Note optionnelle */}
        <div className="mt-6 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-4">
          <p className="mb-2 text-sm font-semibold text-white/85">Laisser une note à la famille</p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Ex : Je reviens vers 18 h, livraison à déposer dans le hall…"
            className="w-full resize-none rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm text-[#e2e8f0] placeholder-white/35 focus:border-[#22e3c0]/50 focus:outline-none"
          />
          <button
            onClick={() => void sendNote()}
            disabled={!note.trim() || noteState === 'sending'}
            className="mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#22e3c0]/15 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#22e3c0]/25 disabled:opacity-40"
          >
            {noteState === 'sending' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            {noteState === 'sent' ? 'Note transmise' : 'Envoyer la note'}
          </button>
        </div>

        <p className="mt-6 text-center text-[11px] leading-relaxed text-white/35">
          Votre entrée et votre sortie sont horodatées — la famille est prévenue en temps réel.
        </p>
      </motion.div>
    </div>
  );
}

export default function GuestPassPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);

  return (
    <main className="min-h-screen bg-[#07050f] text-white antialiased">
      <GuestPassClient token={token} />
    </main>
  );
}
