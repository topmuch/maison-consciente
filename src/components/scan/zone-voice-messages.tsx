'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE VOICE MESSAGES (v32.0) — enregistrements vocaux laissés sur
   CE QR (Salon, Entrée…) : liste repliable avec lecture + BOUTON DE
   SUPPRESSION (demande foyer). Le QR scanné est l'autorisation
   (GET/DELETE validés côté serveur par zoneSlug).
   Utilisé par le portail zone (/scan/<slug>), onglet Messages.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Loader2, Mic, Play, RefreshCw, Trash2, Volume2 } from 'lucide-react';
import { toast } from 'sonner';

interface ZoneVoiceItem {
  id: string;
  senderName: string;
  senderKind: string;
  recipientMemberId: string | null;
  durationSec: number;
  isListened: boolean;
  createdAt: string;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function ZoneVoiceMessages({ accent, zoneSlug }: { accent: string; zoneSlug: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ZoneVoiceItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [openAudioId, setOpenAudioId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/voice-messages?zoneSlug=${encodeURIComponent(zoneSlug)}`);
      const json = (await res.json()) as { success?: boolean; zoneItems?: ZoneVoiceItem[] };
      if (json.success) setItems(json.zoneItems ?? []);
    } catch {
      /* réseau — on garde l'état courant */
    }
    setLoading(false);
  }, [zoneSlug]);

  /* Chargement au 1er dépliage (geste utilisateur — pas d'effet synchrone) */
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && items === null) void load();
  };

  const remove = async (id: string) => {
    if (!window.confirm('Supprimer définitivement cet enregistrement vocal ?')) return;
    setDeletingId(id);
    try {
      const res = await fetch(`/api/voice-messages/${id}?zone=${encodeURIComponent(zoneSlug)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        toast.success('Enregistrement supprimé');
        setItems((prev) => prev?.filter((x) => x.id !== id) ?? null);
        if (openAudioId === id) setOpenAudioId(null);
      } else {
        toast.error('Suppression impossible — réessayez');
      }
    } catch {
      toast.error('Connexion impossible');
    }
    setDeletingId(null);
  };

  return (
    <div className="mb-4">
      {/* Carte d'ouverture */}
      <button
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-3xl border p-4 text-left backdrop-blur-xl transition-colors hover:bg-white/[0.06]"
        style={{ borderColor: `${accent}3a`, background: open ? `${accent}14` : 'rgba(14,11,24,0.72)' }}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${accent}26` }}>
          <Mic className="h-5 w-5" style={{ color: accent }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">Enregistrements de cette pièce</span>
          <span className="block text-[11px] leading-tight text-white/50">
            Écouter ou supprimer les messages vocaux laissés sur ce QR
          </span>
        </span>
        {items && items.length > 0 && (
          <span
            className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold"
            style={{ background: accent, color: '#0a0712' }}
          >
            {items.length}
          </span>
        )}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4 text-white/50" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="zone-voice-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28 }}
            className="overflow-hidden"
          >
            <div className="space-y-2 pt-3">
              {loading && (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-sm text-white/55">
                  <Loader2 className="h-4 w-4 animate-spin" /> Chargement des enregistrements…
                </div>
              )}

              {!loading && items !== null && items.length === 0 && (
                <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-center">
                  <Mic className="h-6 w-6 text-white/30" />
                  <p className="text-xs leading-relaxed text-white/50">
                    Aucun enregistrement sur ce QR — les messages vocaux laissés ici apparaîtront dans cette liste.
                  </p>
                </div>
              )}

              {!loading &&
                items?.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl border p-3 ${m.isListened ? 'border-white/10 bg-white/[0.03]' : 'border-white/25 bg-white/[0.07]'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                          style={{ background: `${accent}2e` }}
                        >
                          <Mic className="h-4 w-4" style={{ color: accent }} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white">
                            {m.senderName}
                            {m.recipientMemberId && (
                              <span className="ml-1.5 rounded-full border border-white/15 px-1.5 py-0.5 text-[9px] font-bold text-white/50">
                                privé
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-white/45">
                            {fmtDate(m.createdAt)} · {m.durationSec}s
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          onClick={() => setOpenAudioId((o) => (o === m.id ? null : m.id))}
                          className="rounded-lg border px-2.5 py-1.5 text-[11px] font-bold"
                          style={openAudioId === m.id ? { borderColor: 'rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.6)' } : { borderColor: `${accent}66`, color: accent }}
                          aria-label={openAudioId === m.id ? 'Fermer la lecture' : `Écouter le message de ${m.senderName}`}
                        >
                          <span className="flex items-center gap-1">
                            {openAudioId === m.id ? <Volume2 className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                            {openAudioId === m.id ? 'Fermer' : 'Écouter'}
                          </span>
                        </button>
                        {/* BOUTON DE SUPPRESSION — enregistrement vocal de ce QR */}
                        <button
                          onClick={() => void remove(m.id)}
                          disabled={deletingId !== null}
                          className="rounded-lg border border-white/15 p-1.5 text-white/50 transition-colors hover:border-rose-400/50 hover:text-rose-300 disabled:opacity-40"
                          aria-label={`Supprimer le message de ${m.senderName}`}
                        >
                          {deletingId === m.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    {openAudioId === m.id && (
                      <audio
                        controls
                        autoPlay
                        src={`/api/voice-messages/${m.id}/audio?zone=${encodeURIComponent(zoneSlug)}`}
                        className="mt-2 h-10 w-full"
                        onError={() => toast.error('Lecture impossible')}
                      />
                    )}
                  </div>
                ))}

              {items !== null && items.length > 0 && (
                <button
                  onClick={() => void load()}
                  className="mx-auto mt-1 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-white/45 transition-colors hover:text-white/70"
                >
                  <RefreshCw className="h-3 w-3" /> Rafraîchir la liste
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
