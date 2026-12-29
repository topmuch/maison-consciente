'use client';

/* ═══════════════════════════════════════════════════════════════
   FAMILY VOICE RECORDER — messages vocaux personnalisés (v25.0)
   Depuis un QR (Salon, Entrée…) : enregistrer ≤ 60 s, choisir le
   destinataire par avatar (un membre) ou « Toute la famille »,
   prévisualiser puis envoyer. Message personnel visible UNIQUEMENT
   par le destinataire, message famille par tous.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Mic, ChevronDown, Play, Send, Square, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  VoiceMessageConfirmationScreen,
  type SentVoiceInfo,
} from '@/components/scan/voice-confirmation';

interface PortalMember { id: string; name: string; avatarColor: string }

const MAX_SEC = 60;

export function FamilyVoiceRecorder({
  accent,
  zoneSlug,
  /** v49 — rendu SANS la card dépliable (intégré dans la modale du
      sigle ✉️ MessageFab) : le corps est affiché directement. */
  embedded = false,
}: {
  accent: string;
  zoneSlug: string;
  embedded?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<SentVoiceInfo | null>(null);
  const [members, setMembers] = useState<PortalMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [recipientId, setRecipientId] = useState<string | null>(null); // null = famille
  const [senderName, setSenderName] = useState('');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  /* Charger les membres à l'ouverture (avatars cliquables) —
     v49 : aussi chargés en mode embedded (la modale du sigle n'a
     pas d'état « open » local). */
  useEffect(() => {
    if ((!open && !embedded) || members.length > 0) return;
    let cancelled = false;
    (async () => {
      setLoadingMembers(true);
      try {
        const res = await fetch('/api/portal-life', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ zoneSlug, action: 'get-members' }),
        });
        const data = await res.json();
        if (data.success) setMembers(data.members ?? []);
      } catch { /* réseau */ }
      if (!cancelled) setLoadingMembers(false);
    })();
    return () => { cancelled = true; };
  }, [open, embedded, members.length, zoneSlug]);

  const stopTimer = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const startRecording = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        setPreviewBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_SEC) rec.state === 'recording' && rec.stop();
          return Math.min(s + 1, MAX_SEC);
        });
      }, 1000);
    } catch {
      setError('Micro indisponible — autorisez le micro puis réessayez.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    setRecording(false);
    stopTimer();
  };

  const reset = () => {
    stopRecording();
    setPreviewUrl(null);
    setPreviewBlob(null);
    setSeconds(0);
  };

  const send = async () => {
    if (!previewBlob || sending) return;
    setSending(true);
    try {
      const buf = await previewBlob.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buf);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const audioBase64 = `data:${previewBlob.type || 'audio/webm'};base64,${btoa(binary)}`;
      const res = await fetch('/api/voice-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneSlug,
          senderName: senderName.trim() || undefined,
          recipientId: recipientId,
          audioBase64,
          durationSec: seconds,
        }),
      });
      const data = await res.json();
      if (data.success) {
        const who = recipientId ? members.find((m) => m.id === recipientId)?.name ?? 'un membre' : 'toute la famille';
        /* v49 — l'écran « Message vocal envoyé » (plein écran, destinataire,
           durée, heure) REMPLACE le simple toast ; le module se referme
           (embedded : la modale parente reste ouverte derrière l'écran). */
        setConfirmation({
          toName: who,
          personal: Boolean(recipientId),
          durationSec: seconds,
          sentAt: new Date().toISOString(),
        });
        reset();
        setOpen(false);
      } else {
        toast.error(data.error || 'Envoi impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    }
    setSending(false);
  };

  const recipientLabel = recipientId
    ? members.find((m) => m.id === recipientId)?.name ?? 'un membre'
    : 'toute la famille';

  /* ── Corps du module (destinataire · nom · enregistrement · envoi) —
     IDENTIQUE dans les deux modes ; la card dépliable n'existe qu'en
     mode autonome (embedded = intégré à la modale du sigle ✉️ v49). ── */
  const body = (
    <>
              {/* Destinataire : avatars cliquables */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/50">Destinataire</p>
                {loadingMembers ? (
                  <div className="flex items-center gap-2 text-sm text-white/50"><Loader2 className="h-4 w-4 animate-spin" /> Chargement de la famille…</div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <button
                        onClick={() => setRecipientId(null)}
                        className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-bold transition-colors ${recipientId === null ? 'border-white/60 bg-white/15 text-white' : 'border-white/10 bg-white/[0.04] text-white/55'}`}
                      >
                        <Users className="h-4 w-4" /> Toute la famille
                      </button>
                      {members.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setRecipientId(m.id)}
                          className={`flex items-center gap-2 rounded-2xl border px-3 py-2 text-xs font-bold transition-colors ${recipientId === m.id ? 'border-white/60 bg-white/15 text-white' : 'border-white/10 bg-white/[0.04] text-white/55'}`}
                        >
                          <span className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black text-black/80" style={{ background: m.avatarColor }}>
                            {m.name.slice(0, 1).toUpperCase()}
                          </span>
                          {m.name}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] text-white/40">
                      {recipientId
                        ? `Message personnel — visible uniquement par ${recipientLabel}.`
                        : 'Message famille — visible par tous les membres.'}
                    </p>
                  </>
                )}
              </div>

              {/* Nom de l'expéditeur (optionnel) */}
              <input
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="Votre prénom (optionnel)"
                maxLength={40}
                className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none"
              />

              {/* Enregistrement */}
              <div className="flex items-center gap-3">
                {!recording && !previewUrl && (
                  <button
                    onClick={() => void startRecording()}
                    className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-bold"
                    style={{ background: `${accent}dd`, color: '#0a0712' }}
                  >
                    <Mic className="h-5 w-5" /> Appuyer pour enregistrer
                  </button>
                )}
                {recording && (
                  <button
                    onClick={stopRecording}
                    className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl border border-rose-500/50 bg-rose-500/15 text-sm font-bold text-rose-300"
                  >
                    <Square className="h-5 w-5" /> Stop — {seconds}s / {MAX_SEC}s
                    <span className="ml-1 h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400" />
                  </button>
                )}
                {previewUrl && (
                  <div className="flex min-h-[52px] flex-1 items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.06] px-3">
                    <Play className="h-4 w-4 shrink-0" style={{ color: accent }} />
                    {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                    <audio controls src={previewUrl} className="h-10 w-full max-w-[240px]" />
                    <button onClick={reset} className="shrink-0 rounded-lg border border-white/15 p-2 text-white/60" aria-label="Réenregistrer">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {error && <p className="text-xs text-rose-400">{error}</p>}

              {/* Envoi */}
              {previewUrl && (
                <button
                  onClick={() => void send()}
                  disabled={sending}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold disabled:opacity-40"
                  style={{ background: `${accent}dd`, color: '#0a0712' }}
                >
                  {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
                  Envoyer à {recipientLabel}
                </button>
              )}
    </>
  );

  /* ── v49 — mode EMBEDDED : le corps est affiché DIRECTEMENT dans la
     modale du sigle ✉️ (pas de card dépliable, pas de chevron) ── */
  if (embedded) {
    return (
      <>
        <div className="space-y-4">{body}</div>
        <VoiceMessageConfirmationScreen
          info={confirmation}
          onClose={() => setConfirmation(null)}
        />
      </>
    );
  }

  return (
    <div className="mb-4">
      {/* Carte d'ouverture */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-3xl border p-4 text-left backdrop-blur-xl transition-colors hover:bg-white/[0.06]"
        style={{ borderColor: `${accent}3a`, background: open ? `${accent}14` : 'rgba(14,11,24,0.72)' }}
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: `${accent}26` }}>
          <Mic className="h-5 w-5" style={{ color: accent }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">Message vocal personnalisé</span>
          <span className="block text-[11px] leading-tight text-white/50">Laisser une voix à un membre ou à toute la famille</span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4 text-white/50" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="voice-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28 }}
            className="overflow-hidden"
          >
            <div className="space-y-4 pt-3">{body}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* v49 — écran « Message vocal envoyé » (remplace le toast) */}
      <VoiceMessageConfirmationScreen
        info={confirmation}
        onClose={() => setConfirmation(null)}
      />
    </div>
  );
}
