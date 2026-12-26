'use client';

/* ═══════════════════════════════════════════════════════════════
   VOICE MESSAGES INBOX (v25.0) — boîte de réception des messages
   vocaux personnalisés : « Mes messages » (uniquement le
   destinataire) + « Messages famille » (tous). Badge des non-écoutés,
   lecteur audio (le 1er chargement marque écouté), conservés jusqu'à
   consultation et suppression manuelle.
   Utilisé par le portail personnel du membre (/m/<token>) et le
   dashboard (/dashboard/voice-messages).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { Mic, RefreshCw, Trash2, MessageSquareText, Volume2 } from 'lucide-react';
import { toast } from 'sonner';

interface VoiceItem {
  id: string;
  zoneSlug: string | null;
  senderName: string;
  senderKind: string;
  recipientMemberId: string | null;
  durationSec: number;
  isListened: boolean;
  createdAt: string;
}

interface InboxData { personal: VoiceItem[]; family: VoiceItem[]; unread: number; memberId: string | null }

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function VoiceMessagesInbox({
  accent = '#22d3ee',
  token,
  memberId,
  compact = false,
  theme = 'dark',
}: {
  accent?: string;
  /** Token du membre (portail personnel /m/<token>) */
  token?: string;
  /** Membre choisi (dashboard) */
  memberId?: string;
  compact?: boolean;
  /** Thème visuel — 'dark' (fond sombre, dashboard) ou 'light'
      (fond clair, QR personnel en mode clair v37). Par défaut : dark. */
  theme?: 'dark' | 'light';
}) {
  const [data, setData] = useState<InboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  /* Palette dépendante du thème (v37) — dark par défaut, inchangé pour
     le dashboard ; light pour le QR personnel en mode clair */
  const T = theme === 'light'
    ? {
        cardListened: 'border-black/10 bg-black/[0.03]',
        cardUnlistened: 'border-black/25 bg-black/[0.05]',
        name: 'text-[#1F2937]',
        familyBadge: 'border-black/15 text-black/55',
        meta: 'text-black/50',
        deleteBtn: 'border-black/15 text-black/50 hover:text-rose-500',
        closeBtn: { borderColor: 'rgba(31,41,55,0.25)', color: 'rgba(31,41,55,0.65)' },
        loading: 'text-black/50',
        emptyCard: 'border-black/10 bg-black/[0.03]',
        emptyIcon: 'text-black/35',
        emptyText: 'text-black/60',
        section: 'text-black/55',
      }
    : {
        cardListened: 'border-white/10 bg-white/[0.03]',
        cardUnlistened: 'border-white/25 bg-white/[0.07]',
        name: 'text-white',
        familyBadge: 'border-white/15 text-white/50',
        meta: 'text-white/45',
        deleteBtn: 'border-white/15 text-white/50 hover:text-rose-300',
        closeBtn: { borderColor: 'rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.6)' },
        loading: 'text-white/50',
        emptyCard: 'border-white/10 bg-white/[0.04]',
        emptyIcon: 'text-white/30',
        emptyText: 'text-white/55',
        section: 'text-white/50',
      };

  /* Rechargement silencieux (après suppression) — sans spinner */
  const load = useCallback(async () => {
    try {
      const qs = token ? `token=${encodeURIComponent(token)}` : memberId ? `memberId=${encodeURIComponent(memberId)}` : '';
      const res = await fetch(`/api/voice-messages${qs ? `?${qs}` : ''}`);
      const json = await res.json();
      if (json.success) setData(json);
    } catch { /* réseau */ }
  }, [token, memberId]);

  /* 1er chargement (IIFE async — setState après await, jamais synchrone) */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = token ? `token=${encodeURIComponent(token)}` : memberId ? `memberId=${encodeURIComponent(memberId)}` : '';
        const res = await fetch(`/api/voice-messages${qs ? `?${qs}` : ''}`);
        const json = await res.json();
        if (!cancelled && json.success) setData(json);
      } catch { /* réseau */ }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [token, memberId]);

  const remove = async (id: string) => {
    // QR personnel (/m/<token>) : suppression par token (visite sans session) ;
    // dashboard : suppression par session du foyer.
    if (!window.confirm('Supprimer définitivement ce message vocal ?')) return;
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    try {
      const res = await fetch(`/api/voice-messages/${id}${qs}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Message supprimé');
        setData((d) => {
          if (!d) return d;
          const wasUnread = (list: VoiceItem[]) => {
            const item = list.find((x) => x.id === id);
            return item && !item.isListened ? 1 : 0;
          };
          return {
            ...d,
            unread: Math.max(0, d.unread - wasUnread(d.personal) - wasUnread(d.family)),
            personal: d.personal.filter((x) => x.id !== id),
            family: d.family.filter((x) => x.id !== id),
          };
        });
        load();
      } else {
        toast.error('Suppression impossible — réessayez');
      }
    } catch {
      toast.error('Connexion impossible');
    }
  };

  const Item = ({ m, personal }: { m: VoiceItem; personal: boolean }) => (
    <div className={`rounded-2xl border p-3 ${m.isListened ? T.cardListened : T.cardUnlistened}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${accent}2e` }}>
            <Mic className="h-4 w-4" style={{ color: accent }} />
          </span>
          <div className="min-w-0">
            <p className={`truncate text-sm font-bold ${T.name}`}>
              {m.senderName}
              {!personal && <span className={`ml-1.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${T.familyBadge}`}>famille</span>}
            </p>
            <p className={`text-[10px] ${T.meta}`}>{fmtDate(m.createdAt)} · {m.durationSec}s {m.zoneSlug ? `· ${m.zoneSlug}` : ''}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!m.isListened && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: accent, color: '#0a0712' }}>NOUVEAU</span>}
          <button onClick={() => remove(m.id)} className={`rounded-lg border p-1.5 ${T.deleteBtn}`} aria-label="Supprimer">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {/* Le 1er chargement de l'audio marque le message comme écouté */}
      {openId === m.id && (
        <audio controls autoPlay src={`/api/voice-messages/${m.id}/audio${token ? `?token=${encodeURIComponent(token)}` : ''}`} className="mt-2 h-10 w-full"
          onEnded={() => setData((d) => d ? { ...d, unread: Math.max(0, d.unread - 1), personal: d.personal.map((x) => x.id === m.id ? { ...x, isListened: true } : x), family: d.family.map((x) => x.id === m.id ? { ...x, isListened: true } : x) } : d)}
          onError={() => toast.error('Lecture impossible')} />
      )}
      <button
        onClick={() => setOpenId((o) => (o === m.id ? null : m.id))}
        className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
        style={openId === m.id ? T.closeBtn : { borderColor: `${accent}66`, color: accent }}
      >
        <Volume2 className="h-3.5 w-3.5" /> {openId === m.id ? 'Fermer' : 'Écouter'}
      </button>
    </div>
  );

  if (loading) {
    return <div className={`flex items-center justify-center gap-2 p-6 text-sm ${T.loading}`}><RefreshCw className="h-4 w-4 animate-spin" /> Chargement des messages vocaux…</div>;
  }

  if (!data || (data.personal.length === 0 && data.family.length === 0)) {
    return (
      <div className={`flex flex-col items-center gap-2 rounded-2xl border p-6 text-center ${T.emptyCard}`}>
        <MessageSquareText className={`h-8 w-8 ${T.emptyIcon}`} />
        <p className={`text-sm ${T.emptyText}`}>Aucun message vocal — les messages laissés depuis les QR apparaîtront ici.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {data.unread > 0 && (
        <p className="rounded-xl px-3 py-2 text-sm font-bold" style={{ background: `${accent}22`, color: accent }}>
          🔔 {data.unread} nouveau(x) message(s) vocal(aux)
        </p>
      )}
      {data.personal.length > 0 && (
        <div>
          <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${T.section}`}>Mes messages personnels ({data.personal.length})</p>
          <div className="space-y-2">{data.personal.map((m) => <Item key={m.id} m={m} personal />)}</div>
        </div>
      )}
      {data.family.length > 0 && (
        <div>
          <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${T.section}`}>Messages famille ({data.family.length})</p>
          <div className="space-y-2">{data.family.map((m) => <Item key={m.id} m={m} personal={false} />)}</div>
        </div>
      )}
      {!compact && null}
    </div>
  );
}
