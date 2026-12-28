'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — PANNEAU DU MEMBRE (QR personnel /m/<token>)

   Le membre ouvre son QR personnel et retrouve :
     1. SES appels en attente (24 h) — texte, vocal jouable, avec
        boutons « ✅ J'arrive » / « ⏰ Plus tard » → POST /api/calls
        (scope = SON token) ; à l'ouverture Amina lit le premier
        appel en attente (respecte le mute de la maison) ;
     2. SES réglages « NE PAS DÉRANGER » (Mode Nuit 22 h–7 h :
        seuls les URGENT sonnent · Réunion : silencieux · Sieste :
        visuel uniquement) → /api/calls/dnd.
   Palette paramétrable dark|light (thème du QR personnel).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Loader2, Moon, Users } from 'lucide-react';
import { toast } from 'sonner';
import { callStatusLabel } from '@/lib/quick-messages';
import { speak } from '@/lib/maellis-voice';

interface PendingCall {
  id: string;
  fromName: string;
  fromRoomLabel: string;
  kind: string;
  text: string;
  audioBase64: string | null;
  audioDuration: number;
  urgent: boolean;
  status: string;
  createdAt: string;
}

interface Dnd {
  night: boolean;
  meeting: boolean;
  nap: boolean;
}

export function MemberCallPanel({
  memberToken,
  dark,
}: {
  memberToken: string;
  dark: boolean;
}) {
  const [calls, setCalls] = useState<PendingCall[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  const [dnd, setDnd] = useState<Dnd>({ night: false, meeting: false, nap: false });
  const [dndLoading, setDndLoading] = useState(true);
  const announcedRef = useRef(false);

  const cardBg = dark ? 'rgba(255,255,255,0.05)' : '#FFFFFF';
  const cardBorder = dark ? 'rgba(255,255,255,0.10)' : 'rgba(31,41,55,0.10)';
  const txtMain = dark ? '#FFFFFF' : '#1F2937';
  const txtSoft = dark ? 'rgba(255,255,255,0.60)' : 'rgba(31,41,55,0.66)';

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/calls?memberToken=${encodeURIComponent(memberToken)}&action=pending`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data?.success && Array.isArray(data.calls)) {
        setCalls(data.calls as PendingCall[]);
        /* Amina lit le premier appel en attente — une seule fois par montage */
        if (!announcedRef.current && data.calls.length > 0) {
          announcedRef.current = true;
          const c = data.calls[0] as PendingCall;
          speak(
            `${c.fromName} vous a appelé depuis ${c.fromRoomLabel}. Message : ${c.kind === 'voice' ? 'message vocal' : c.text}.`
          );
        }
      }
    } catch {
      /* réseau — garde les dernières données */
    } finally {
      setLoading(false);
    }
  }, [memberToken]);

  const loadDnd = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/calls/dnd?memberToken=${encodeURIComponent(memberToken)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data?.success && data.dnd) setDnd(data.dnd as Dnd);
    } catch {
      /* réseau */
    } finally {
      setDndLoading(false);
    }
  }, [memberToken]);

  useEffect(() => {
    void load();
    void loadDnd();
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, [load, loadDnd]);

  const respond = async (callId: string, kind: 'answer' | 'later') => {
    setActing(callId + kind);
    try {
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberToken,
          action: kind === 'answer' ? 'answer' : 'later',
          callId,
          answerText: kind === 'answer' ? "J'arrive" : 'Plus tard',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Réponse impossible');
        return;
      }
      toast.success(kind === 'answer' ? '✅ Expéditeur prévenu : vous arrivez' : '⏰ Expéditeur prévenu');
      setCalls((prev) => (prev ?? []).filter((c) => c.id !== callId));
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setActing(null);
    }
  };

  const toggleDnd = async (key: keyof Dnd) => {
    const next: Dnd = { ...dnd, [key]: !dnd[key] };
    // Cohérence serveur : Nuit > Sieste > Réunion
    if (next.night) next.nap = false;
    if (next.nap) next.meeting = false;
    setDnd(next); // optimiste
    try {
      const res = await fetch('/api/calls/dnd', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberToken, dnd: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDnd(dnd); // revert
        toast.error(data?.error || 'Enregistrement impossible');
        return;
      }
      setDnd(data.dnd as Dnd);
      const labels: Record<keyof Dnd, string> = {
        night: 'Mode Nuit — seuls les messages URGENT sonnent (22 h – 7 h)',
        meeting: 'Mode Réunion — notifications silencieuses',
        nap: 'Mode Sieste — notification visuelle uniquement',
      };
      toast.success(next[key] ? labels[key] : 'Mode désactivé');
    } catch {
      setDnd(dnd);
      toast.error('Réseau indisponible');
    }
  };

  return (
    <div className="space-y-3">
      {/* ── Appels en attente ── */}
      <section
        className="rounded-3xl border p-5"
        style={{ borderColor: cardBorder, background: cardBg, boxShadow: dark ? 'none' : '0 4px 20px rgba(0,0,0,0.06)' }}
      >
        <h3 className="flex items-center gap-2 text-sm font-extrabold" style={{ fontFamily: 'Sora, sans-serif', color: txtMain }}>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#6B46C1]/15">
            <Bell className="h-4 w-4 text-[#8B5CF6]" />
          </span>
          SONNETTE — APPELS REÇUS
        </h3>
        {loading ? (
          <div className="flex h-16 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin opacity-40" style={{ color: txtSoft }} />
          </div>
        ) : !calls || calls.length === 0 ? (
          <p className="mt-2 text-xs" style={{ color: txtSoft }}>
            Aucun appel en attente — la famille peut vous appeler depuis n&apos;importe quelle pièce.
          </p>
        ) : (
          <div className="mt-3 space-y-2">
            {calls.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border p-3"
                style={{
                  borderColor: c.urgent ? '#FF7A5955' : cardBorder,
                  background: c.urgent ? 'rgba(255,122,89,0.10)' : 'rgba(139,92,246,0.08)',
                }}
              >
                <p className="text-xs font-bold" style={{ color: txtMain }}>
                  {c.urgent ? '🚨 ' : '🔔 '}
                  {c.fromName} · {c.fromRoomLabel}
                  <span className="ml-1 font-normal" style={{ color: txtSoft }}>
                    · {new Date(c.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} ·{' '}
                    {callStatusLabel(c.status)}
                  </span>
                </p>
                {c.kind === 'voice' && c.audioBase64 ? (
                  <audio controls src={c.audioBase64} className="mt-2 w-full" style={{ height: 36 }} />
                ) : (
                  <p className="mt-1 text-xs" style={{ color: txtSoft }}>
                    « {c.text} »
                  </p>
                )}
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={() => void respond(c.id, 'answer')}
                    disabled={acting !== null}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold text-[#0a0712] disabled:opacity-50"
                    style={{ background: '#22E3C0' }}
                  >
                    {acting === c.id + 'answer' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    ✅ J&apos;arrive
                  </button>
                  <button
                    onClick={() => void respond(c.id, 'later')}
                    disabled={acting !== null}
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border-2 text-xs font-extrabold disabled:opacity-50"
                    style={{ borderColor: '#F59E0B', color: dark ? '#FCD34D' : '#B45309' }}
                  >
                    {acting === c.id + 'later' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    ⏰ Plus tard
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Ne pas déranger ── */}
      <section
        className="rounded-3xl border p-5"
        style={{ borderColor: cardBorder, background: cardBg, boxShadow: dark ? 'none' : '0 4px 20px rgba(0,0,0,0.06)' }}
      >
        <h3 className="flex items-center gap-2 text-sm font-extrabold" style={{ fontFamily: 'Sora, sans-serif', color: txtMain }}>
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3B82F6]/15">
            <Moon className="h-4 w-4 text-[#3B82F6]" />
          </span>
          NE PAS DÉRANGER
        </h3>
        <p className="mt-1 text-[11px]" style={{ color: txtSoft }}>
          Un enfant peut toujours appeler ses parents — l&apos;exception reste active.
        </p>
        {dndLoading ? (
          <div className="flex h-14 items-center justify-center">
            <Loader2 className="h-4 w-4 animate-spin opacity-40" style={{ color: txtSoft }} />
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {(
              [
                { key: 'night' as const, icon: '🌙', title: 'Mode Nuit (22 h – 7 h)', desc: 'Seuls les messages URGENT sonnent' },
                { key: 'meeting' as const, icon: '🤝', title: 'Mode Réunion', desc: 'Notifications silencieuses' },
                { key: 'nap' as const, icon: '😴', title: 'Mode Sieste', desc: 'Notification visuelle uniquement' },
              ]
            ).map((row) => {
              const active = dnd[row.key];
              return (
                <button
                  key={row.key}
                  onClick={() => void toggleDnd(row.key)}
                  className="flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-all duration-300 hover:scale-[1.01]"
                  style={{
                    borderColor: active ? '#6B46C188' : cardBorder,
                    background: active ? 'rgba(107,70,193,0.14)' : 'transparent',
                    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  <span className="text-lg">{row.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold" style={{ color: txtMain }}>
                      {row.title}
                    </span>
                    <span className="block text-[10px]" style={{ color: txtSoft }}>
                      {row.desc}
                    </span>
                  </span>
                  <span
                    className="flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-300"
                    style={{ background: active ? '#6B46C1' : dark ? 'rgba(255,255,255,0.15)' : 'rgba(31,41,55,0.15)' }}
                  >
                    <span
                      className="h-5 w-5 rounded-full bg-white shadow transition-transform duration-300"
                      style={{ transform: active ? 'translateX(20px)' : 'translateX(0)' }}
                    />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Rappel : appeler la famille — depuis les portails de pièces */}
      <p className="flex items-center justify-center gap-1.5 text-center text-[10px]" style={{ color: txtSoft }}>
        <Users className="h-3 w-3" />
        Pour appeler un membre : scannez le QR d&apos;une pièce → « 🔔 Appeler un membre »
      </p>
    </div>
  );
}
