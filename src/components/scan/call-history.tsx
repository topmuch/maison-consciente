'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — HISTORIQUE « 📢 MESSAGES RÉCENTS »

   Les 10 derniers appels du foyer (toutes pièces) dans chaque QR
   Zone : expéditeur → destinataire, heure, message, badge de
   statut (✅ Répondu · ⏳ Non lu · 📬 Affiché · 📤 Envoyé) et
   bouton « 🔄 Renvoyer » (ré-émission réelle du même message via
   POST /api/calls action=resend — nouvelle notification).
   Rafraîchi à chaque événement SSE (refreshKey du parent).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Megaphone, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { callStatusLabel } from '@/lib/quick-messages';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface HistoryCall {
  id: string;
  fromName: string;
  fromRoomLabel: string;
  toName: string;
  toRoomLabel: string | null;
  kind: string;
  categoryId: string | null;
  text: string;
  audioDuration: number;
  urgent: boolean;
  status: string;
  answerText: string | null;
  createdAt: string;
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function CallHistory({
  accent,
  zoneSlug,
  refreshKey,
}: {
  accent: string;
  zoneSlug: string;
  /** incrémenté par le parent à chaque événement SSE lié aux appels */
  refreshKey: number;
}) {
  const [calls, setCalls] = useState<HistoryCall[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [resending, setResending] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=history&limit=10`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data?.success && Array.isArray(data.calls)) {
        setCalls(data.calls as HistoryCall[]);
      }
    } catch {
      /* silencieux — garde les dernières données */
    } finally {
      setLoading(false);
    }
  }, [zoneSlug]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const resend = async (callId: string) => {
    setResending(callId);
    try {
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneSlug, action: 'resend', callId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Renvoi impossible');
        return;
      }
      if (data.blocked) {
        toast.warning(`🌙 ${data.message}`);
      } else {
        toast.success(`✅ ${data.message}`);
      }
      void load();
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setResending(null);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05, duration: 0.45, ease: EASE }}
      className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
      style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3
          className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-white"
          style={{ fontFamily: 'Sora, sans-serif' }}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${accent}26` }}>
            <Megaphone className="h-4 w-4" style={{ color: accent }} />
          </span>
          MESSAGES RÉCENTS
        </h3>
        <button
          onClick={() => void load()}
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-white/50 hover:text-white"
          aria-label="Rafraîchir l'historique"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {!calls ? (
        <div className="flex h-20 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-white/40" />
        </div>
      ) : calls.length === 0 ? (
        <p className="py-2 text-xs text-white/50">
          Aucun appel pour le moment — les sonnettes de la maison apparaîtront ici.
        </p>
      ) : (
        <div className="space-y-2">
          {calls.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border p-3"
              style={{
                borderColor: c.urgent ? '#FF7A5944' : 'rgba(255,255,255,0.1)',
                background: c.urgent ? 'rgba(255,122,89,0.08)' : 'rgba(255,255,255,0.04)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold text-white">
                  {c.urgent ? '🚨 ' : '🔔 '}
                  {c.fromName} → {c.toName}
                  <span className="ml-1 font-normal text-white/50">
                    ({timeLabel(c.createdAt)} · {c.fromRoomLabel}
                    {c.toRoomLabel ? ` → ${c.toRoomLabel}` : ''})
                  </span>
                </p>
                <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-white/80" style={{ background: 'rgba(255,255,255,0.08)' }}>
                  {callStatusLabel(c.status)}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-white/80">
                {c.kind === 'voice' ? `🎤 Message vocal (${c.audioDuration}s)` : `« ${c.text} »`}
              </p>
              {c.status === 'answered' && c.answerText && (
                <p className="mt-0.5 text-[11px] font-bold text-[#22E3C0]">↩︎ {c.toName} : « {c.answerText} »</p>
              )}
              <div className="mt-2 flex justify-end">
                <button
                  onClick={() => void resend(c.id)}
                  disabled={resending !== null}
                  className="flex h-8 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-[11px] font-bold text-white/80 hover:bg-white/[0.08] disabled:opacity-50"
                >
                  {resending === c.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  🔄 Renvoyer
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </motion.section>
  );
}
