'use client';

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39/v48) — APPEL + MODALE D'ENVOI

   Dans chaque QR Zone (Salon, Cuisine, Chambre…) :
     • CallFab (v48) — SIGLE TÉLÉPHONE DISCRET (coin bas-droit,
                       opposé à l'assistance) : remplace la grande
                       card « APPELER UN MEMBRE » jugée trop visible.
                       Un clic sur le sigle ouvre « Appeler un
                       membre » (picker → modale → confirmation).
                       Badge corail = appels en attente (24 h).
     • CallCard      — ANCIENNE version pleine (conservée pour
                       réutilisation éventuelle, plus montée).
     • CallModal     — sélection faite : messages rapides (5
                       catégories, défauts + personnalisés), texte
                       libre (200 car.), message vocal (30 s max),
                       création de messages personnalisés, envoi →
                       POST /api/calls (SSE + push côté serveur).

   Design system Maellis : Sora, violet #6B46C1, teal #22E3C0,
   corail #FF7A59 (urgent), cubic-bezier(0.22, 1, 0.36, 1).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Loader2, Mic, Phone, Plus, RefreshCw, Send, Square, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { playCallSent } from '@/lib/ding-dong';
import { CallConfirmationScreen, SentCallInfo } from '@/components/scan/call-confirmation';
import {
  CALL_CATEGORIES,
  DND_NIGHT_END,
  DND_NIGHT_START,
} from '@/lib/quick-messages';

/* ── Types locaux ── */
interface Member {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  avatarUrl: string | null;
  state: string;
  statusText: string;
  lastZoneName: string | null;
}

interface QuickMsg {
  id: string;
  text: string;
  icon: string;
  isDefault: boolean;
  isCustom?: boolean;
}

interface CategoryBlock {
  category: string;
  label: string;
  icon: string;
  color: string;
  messages: QuickMsg[];
}

interface PendingCall {
  id: string;
  fromName: string;
  fromRoomLabel: string;
  text: string;
  urgent: boolean;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function isOnline(m: Member): boolean {
  return m.state === 'present' || m.state === 'en_route' || m.state === 'recent';
}

/* ═══════════════════════════════════════════════════════════════
   CALL CARD — « 🔔 APPELER UN MEMBRE » (accueil de chaque zone)
   Auto-contenue : aperçu des membres → CTA « Sélectionner un
   membre » (picker avec pièce + statut) → modale d'envoi.
   ═══════════════════════════════════════════════════════════════ */
export function CallCard({
  accent,
  zoneSlug,
  zoneName,
  refreshKey = 0,
}: {
  accent: string;
  zoneSlug: string;
  zoneName: string;
  /** incrémenté par le parent aux événements SSE (appels en attente) */
  refreshKey?: number;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [pending, setPending] = useState<PendingCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selected, setSelected] = useState<Member | null>(null);
  const [confirmation, setConfirmation] = useState<SentCallInfo | null>(null);

  /* v40 — auto-fermeture de l'écran de confirmation après 5 s
     (setTimeout dans callback = autorisé ; l'enfant ne fait qu'afficher) */
  useEffect(() => {
    if (!confirmation) return;
    const t = setTimeout(() => setConfirmation(null), 5000);
    return () => clearTimeout(t);
  }, [confirmation]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/family/status?zoneSlug=${encodeURIComponent(zoneSlug)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data?.success && Array.isArray(data.members)) {
        setMembers(data.members as Member[]);
      }
      const res2 = await fetch(
        `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=pending`,
        { cache: 'no-store' }
      );
      const data2 = await res2.json();
      if (data2?.success && Array.isArray(data2.calls)) setPending(data2.calls as PendingCall[]);
    } catch {
      /* silencieux — la card reste sur les dernières données */
    } finally {
      setLoading(false);
    }
  }, [zoneSlug]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60000); // rafraîchit la présence chaque minute
    return () => clearInterval(t);
  }, [load, refreshKey]);

  const onlineCount = members.filter(isOnline).length;

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE }}
      className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
      style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3
          className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-white"
          style={{ fontFamily: 'Sora, sans-serif' }}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${accent}26` }}>
            <Bell className="h-4 w-4" style={{ color: accent }} />
          </span>
          APPELER UN MEMBRE
        </h3>
        <span className="rounded-full px-2.5 py-1 text-[10px] font-bold" style={{ background: `${accent}1f`, color: accent }}>
          {loading ? '…' : `${onlineCount}/${members.length} en ligne`}
        </span>
      </div>

      {pending.length > 0 && (
        <div className="mb-3 rounded-2xl border border-[#FF7A59]/40 bg-[#FF7A59]/10 p-3">
          <p className="text-xs font-bold text-[#ffb39d]">
            🔔 {pending.length} appel{pending.length > 1 ? 's' : ''} en attente
          </p>
          {pending.slice(0, 2).map((p) => (
            <p key={p.id} className="mt-1 truncate text-[11px] text-white/70">
              {p.fromName} ({p.fromRoomLabel}) : « {p.text} »
            </p>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex h-16 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-white/40" />
        </div>
      ) : members.length === 0 ? (
        <p className="py-2 text-xs text-white/50">
          Ajoutez des membres dans l&apos;onglet Famille du tableau de bord pour activer la sonnette.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <button
              key={m.id}
              onClick={() => setSelected(m)}
              className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-left transition-all duration-300 hover:scale-[1.03] hover:border-white/25 hover:bg-white/[0.12]"
              style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
                style={{ background: m.avatarColor || '#d4a853' }}
              >
                {m.avatarUrl ? (
                  <img src={m.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                ) : (
                  m.name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span>
                <span className="block text-xs font-bold text-white">{m.name}</span>
                <span className="block text-[10px] text-white/60">
                  {m.lastZoneName ? `${m.lastZoneName} · ` : ''}
                  {isOnline(m) ? '🟢 En ligne' : '⚫ Hors ligne'}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      <button
        onClick={() => setPickerOpen(true)}
        disabled={members.length === 0}
        className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold text-[#0a0712] transition-transform duration-300 hover:scale-[1.02] disabled:opacity-50"
        style={{ background: accent, transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      >
        <Bell className="h-4 w-4" />
        Sélectionner un membre →
      </button>
      <p className="mt-2 text-center text-[10px] text-white/40">
        Depuis {zoneName} · {DND_NIGHT_START} h – {DND_NIGHT_END} h seuls les messages URGENT réveillent
      </p>

      {/* Picker (ÉCRAN 1) puis modale d'envoi (ÉCRAN 2) — rendues via
          createPortal(document.body) : les ancêtres du portail portent
          des transforms framer-motion qui casseraient position:fixed */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {pickerOpen && (
            <MemberPicker
              accent={accent}
              members={members}
              onPick={(m) => {
                setPickerOpen(false);
                setSelected(m);
              }}
              onClose={() => setPickerOpen(false)}
            />
          )}
          {selected && (
            <CallModal
              accent={accent}
              zoneSlug={zoneSlug}
              member={selected}
              onSent={(info) => setConfirmation(info)}
              onClose={() => setSelected(null)}
            />
          )}
          {/* v40 — écran de confirmation après envoi (rappel 2 min, fermeture 5 s) */}
          <CallConfirmationScreen
            call={confirmation}
            zoneSlug={zoneSlug}
            onClose={() => setConfirmation(null)}
          />
        </AnimatePresence>,
        document.body
      )}
    </motion.section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MEMBER PICKER — liste des membres (avatar · pièce · statut)
   ═══════════════════════════════════════════════════════════════ */
function MemberPicker({
  accent,
  members,
  onPick,
  onClose,
}: {
  accent: string;
  members: Member[];
  onPick: (m: Member) => void;
  onClose: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 60, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.4, ease: EASE }}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#0e0b18] p-5 shadow-2xl sm:rounded-3xl"
        style={{ maxHeight: '92vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-extrabold text-white" style={{ fontFamily: 'Sora, sans-serif' }}>
            📞 Appeler un membre
          </h3>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-2">
          {members.map((m) => (
            <button
              key={m.id}
              onClick={() => onPick(m)}
              className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-3 text-left transition-all duration-300 hover:scale-[1.01] hover:border-white/25"
              style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white"
                style={{ background: m.avatarColor || '#d4a853' }}
              >
                {m.avatarUrl ? (
                  <img src={m.avatarUrl} alt="" className="h-10 w-10 rounded-full object-cover" />
                ) : (
                  m.name.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-white">{m.name}</span>
                <span className="block text-[11px] text-white/60">
                  {m.lastZoneName ? `📍 ${m.lastZoneName} · ` : ''}
                  {isOnline(m) ? '🟢 En ligne' : '⚫ Hors ligne'} · 📟 Tablette {m.lastZoneName ?? '—'}
                </span>
              </span>
              <span className="text-lg" style={{ color: accent }}>
                →
              </span>
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   CALL MODAL — membre choisi : messages + envoi
   ═══════════════════════════════════════════════════════════════ */
export function CallModal({
  accent,
  zoneSlug,
  member,
  onSent,
  onClose,
}: {
  accent: string;
  zoneSlug: string;
  member: Member;
  /** v40 — appelé après un envoi réussi : affiche l'écran de confirmation */
  onSent?: (info: SentCallInfo) => void;
  onClose: () => void;
}) {
  const [categories, setCategories] = useState<CategoryBlock[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(true);
  const [selected, setSelected] = useState<{ kind: 'quick' | 'custom' | 'voice'; categoryId: string | null; messageId: string | null; text: string } | null>(null);
  const [customText, setCustomText] = useState('');
  const [sending, setSending] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [newCat, setNewCat] = useState('repas');
  const [newIcon, setNewIcon] = useState('⭐');
  const [newText, setNewText] = useState('');
  const [adding, setAdding] = useState(false);
  /* enregistreur vocal */
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [voicePreview, setVoicePreview] = useState<string | null>(null);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const MAX_VOICE = 30;

  /* Charge les messages rapides (défauts + personnalisés du foyer) */
  useEffect(() => {
    let cancelled = false;
    setLoadingMsgs(true);
    (async () => {
      try {
        const res = await fetch(
          `/api/quick-messages?zoneSlug=${encodeURIComponent(zoneSlug)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.categories)) {
          setCategories(data.categories as CategoryBlock[]);
        }
      } catch {
        /* réseau — la liste reste vide avec un message */
      } finally {
        if (!cancelled) setLoadingMsgs(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [zoneSlug]);

  /* Enregistreur — pattern FamilyVoiceRecorder (≤ 30 s) */
  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        setVoiceBlob(blob);
        setVoicePreview(URL.createObjectURL(blob));
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      };
      rec.start();
      recorderRef.current = rec;
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= MAX_VOICE && rec.state === 'recording') rec.stop();
          return Math.min(s + 1, MAX_VOICE);
        });
      }, 1000);
    } catch {
      toast.error('Micro indisponible — autorisez le micro puis réessayez.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    setRecording(false);
    stopTimer();
  };

  const resetVoice = () => {
    setVoicePreview(null);
    setVoiceBlob(null);
    setSeconds(0);
  };

  const sendCall = async () => {
    if (!selected && !customText.trim() && !voiceBlob) {
      toast.error('Choisissez un message ou écrivez-en un.');
      return;
    }
    setSending(true);
    try {
      const body: Record<string, unknown> = { zoneSlug, action: 'send', toMemberId: member.id };
      if (voiceBlob) {
        // Message vocal → base64 (data:audio/…)
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('read fail'));
          reader.readAsDataURL(voiceBlob);
        });
        body.kind = 'voice';
        body.audioBase64 = dataUrl;
        body.audioDuration = Math.max(seconds, 1);
        body.text = customText.trim() || 'Message vocal';
      } else if (selected) {
        body.kind = selected.kind;
        body.categoryId = selected.categoryId;
        body.messageId = selected.messageId;
        body.text = selected.text;
      } else {
        body.kind = 'custom';
        body.text = customText.trim();
      }
      const sentText = typeof body.text === 'string' ? body.text : '';
      const res = await fetch('/api/calls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Envoi impossible — réessayez.');
        return;
      }
      if (data.blocked) {
        toast.warning(`🌙 ${data.message}`);
      } else {
        playCallSent();
        /* trace pour le portail expéditeur : notification « J'arrive » en direct */
        window.dispatchEvent(
          new CustomEvent('maellis-call-sent', { detail: { callId: data.callId } })
        );
        /* v40 — écran de confirmation (remplace le simple toast) */
        onSent?.({
          callId: String(data.callId),
          toName: member.name,
          toRoomLabel:
            typeof data.toRoomLabel === 'string' && data.toRoomLabel
              ? data.toRoomLabel
              : member.lastZoneName,
          text: sentText,
          silent: Boolean(data.silent),
          createdAt: new Date().toISOString(),
        });
      }
      /* remise à zéro + fermeture */
      setSelected(null);
      setCustomText('');
      resetVoice();
      onClose();
    } catch {
      toast.error('Réseau indisponible — appel non envoyé.');
    } finally {
      setSending(false);
    }
  };

  const addCustomMessage = async () => {
    if (!newText.trim()) {
      toast.error('Écrivez le texte du nouveau message.');
      return;
    }
    setAdding(true);
    try {
      const res = await fetch('/api/quick-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneSlug,
          action: 'create',
          category: newCat,
          text: newText.trim(),
          icon: newIcon.trim() || '⭐',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Création impossible');
        return;
      }
      toast.success('✅ Message ajouté aux messages rapides');
      setNewText('');
      setShowAdd(false);
      /* recharge la liste */
      const refreshed = await fetch(
        `/api/quick-messages?zoneSlug=${encodeURIComponent(zoneSlug)}`,
        { cache: 'no-store' }
      );
      const rdata = await refreshed.json();
      if (rdata?.success && Array.isArray(rdata.categories)) setCategories(rdata.categories as CategoryBlock[]);
    } catch {
      toast.error('Réseau indisponible');
    } finally {
      setAdding(false);
    }
  };

  const deleteCustom = async (id: string) => {
    try {
      const res = await fetch('/api/quick-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneSlug, action: 'delete', id }),
      });
      const data = await res.json();
      if (data?.success) {
        setCategories((prev) =>
          prev.map((c) => ({ ...c, messages: c.messages.filter((m) => m.id !== id) }))
        );
        if (selected?.messageId === id) setSelected(null);
        toast.success('Message supprimé');
      }
    } catch {
      toast.error('Suppression impossible');
    }
  };

  const room = member.lastZoneName ?? 'inconnue';
  const online = isOnline(member);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 60, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.4, ease: EASE }}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0e0b18] p-5 shadow-2xl sm:rounded-3xl"
        style={{ maxHeight: '92vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── En-tête ── */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-extrabold text-white"
              style={{ background: member.avatarColor || '#d4a853' }}
            >
              {member.avatarUrl ? (
                <img src={member.avatarUrl} alt="" className="h-11 w-11 rounded-full object-cover" />
              ) : (
                member.name.slice(0, 1).toUpperCase()
              )}
            </span>
            <div>
              <h3 className="text-base font-extrabold text-white" style={{ fontFamily: 'Sora, sans-serif' }}>
                🔔 APPELER {member.name.toUpperCase()}
              </h3>
              <p className="text-xs text-white/60">
                📍 Dernière pièce : {room} ·{' '}
                {online ? '🟢 En ligne' : '⚫ Hors ligne'} · 📟 Tablette {room}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white/70 hover:bg-white/[0.12]"
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* ── Messages rapides ── */}
        <p className="mb-2 text-xs font-extrabold tracking-wide text-white/80">📝 MESSAGES RAPIDES</p>
        {loadingMsgs ? (
          <div className="flex h-20 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-white/40" />
          </div>
        ) : (
          <div className="space-y-3">
            {categories.map((cat) => (
              <div key={cat.category}>
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider" style={{ color: cat.color }}>
                  {cat.icon} {cat.label}
                </p>
                <div className="space-y-1.5">
                  {cat.messages.map((m) => {
                    const active = selected?.messageId === m.id && selected?.categoryId === cat.category;
                    return (
                      <div key={m.id} className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setSelected({ kind: 'quick', categoryId: cat.category, messageId: m.id, text: m.text });
                            setCustomText('');
                            resetVoice();
                          }}
                          className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-2xl border px-3 py-2 text-left text-sm transition-all duration-300 hover:scale-[1.01]"
                          style={{
                            borderColor: active ? accent : 'rgba(255,255,255,0.12)',
                            background: active ? `${accent}26` : 'rgba(255,255,255,0.05)',
                            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                          }}
                        >
                          <span className="text-white">
                            {m.icon} {m.text}
                          </span>
                          {active && <span className="text-[10px] font-extrabold" style={{ color: accent }}>CHOISI</span>}
                        </button>
                        {m.isCustom && (
                          <button
                            onClick={() => void deleteCustom(m.id)}
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 text-white/40 hover:text-[#FF7A59]"
                            aria-label="Supprimer ce message personnalisé"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Ajouter un message personnalisé */}
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 text-xs font-bold text-white/70 hover:bg-white/[0.05]"
        >
          <Plus className="h-3.5 w-3.5" />
          {showAdd ? 'Annuler' : 'Créer un message rapide personnalisé'}
        </button>
        <AnimatePresence>
          {showAdd && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="mt-2 space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex gap-2">
                  <select
                    value={newCat}
                    onChange={(e) => setNewCat(e.target.value)}
                    className="h-10 flex-1 rounded-xl border border-white/15 bg-[#181325] px-2 text-xs text-white"
                  >
                    {CALL_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    value={newIcon}
                    onChange={(e) => setNewIcon(e.target.value)}
                    maxLength={4}
                    className="h-10 w-14 rounded-xl border border-white/15 bg-[#181325] px-2 text-center text-base"
                    aria-label="Icône"
                  />
                </div>
                <input
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  maxLength={120}
                  placeholder="Ex : Le thieboudienne est prêt !"
                  className="h-11 w-full rounded-xl border border-white/15 bg-[#181325] px-3 text-sm text-white placeholder:text-white/30"
                />
                <button
                  onClick={() => void addCustomMessage()}
                  disabled={adding}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold text-[#0a0712] disabled:opacity-50"
                  style={{ background: '#22E3C0' }}
                >
                  {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Ajouter au foyer
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Message personnalisé ── */}
        <p className="mb-2 mt-5 text-xs font-extrabold tracking-wide text-white/80">✏️ OU ÉCRIRE UN MESSAGE</p>
        <textarea
          value={customText}
          onChange={(e) => {
            setCustomText(e.target.value.slice(0, 200));
            setSelected(null);
            resetVoice();
          }}
          maxLength={200}
          rows={2}
          placeholder="✏️ Écrire un message personnalisé…"
          className="w-full resize-none rounded-2xl border border-white/15 bg-[#181325] px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
        />
        <div className="mt-1 flex items-center justify-between">
          <span className="text-[10px] text-white/40">{customText.length}/200</span>
          <span className="text-[10px] text-white/40">{selected ? 'Message rapide sélectionné' : ''}</span>
        </div>

        {/* ── Message vocal (30 s) ── */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          {!recording && !voicePreview && (
            <button
              onClick={() => void startRecording()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-white/15 text-sm font-bold text-white hover:bg-white/[0.06]"
            >
              <Mic className="h-4 w-4" style={{ color: accent }} />
              🎤 Message vocal (30 s max)
            </button>
          )}
          {recording && (
            <button
              onClick={stopRecording}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-extrabold text-white"
              style={{ background: '#FF7A59' }}
            >
              <Square className="h-4 w-4" />
              Arrêter ({seconds}/{MAX_VOICE}s) — enregistrement…
            </button>
          )}
          {voicePreview && !recording && (
            <div className="flex items-center gap-2">
              <audio controls src={voicePreview} className="h-10 min-w-0 flex-1" />
              <button
                onClick={resetVoice}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 text-white/60 hover:text-[#FF7A59]"
                aria-label="Supprimer l'enregistrement"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* ── ENVOYER ── */}
        <button
          onClick={() => void sendCall()}
          disabled={sending}
          className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-extrabold text-[#0a0712] shadow-lg transition-transform duration-300 hover:scale-[1.02] disabled:opacity-60"
          style={{ background: 'linear-gradient(135deg, #FF7A59 0%, #6B46C1 100%)', transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          🔔 ENVOYER L&apos;APPEL
        </button>
        <button
          onClick={onClose}
          className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-2xl text-xs font-bold text-white/60 hover:text-white"
        >
          <RefreshCw className="h-3 w-3" /> Fermer sans envoyer
        </button>
      </motion.div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   CALL FAB (v48) — SIGLE TÉLÉPHONE DISCRET (rangée bas-droite)
   Remplace la grande card « APPELER UN MEMBRE » jugée trop
   visible sur les QR Zones : une simple icône téléphone ronde
   (48 px, verre dépoli). Position calée À GAUCHE de l'orbe vocal
   Maellis (bottom-5/right-5 · 64 px) → même rangée du bas, les
   deux gestes côte à côte : [📞 Appeler un membre] [🎤 Maellis].
   Un clic sur le sigle ouvre « Appeler un membre » : picker des
   membres (ÉCRAN 1) → modale d'envoi (ÉCRAN 2) → écran de
   confirmation (v40).
   Badge corail + pulse doux = appels en attente (24 h) liés à
   cette pièce — l'information survive sans card permanente.
   ═══════════════════════════════════════════════════════════════ */
export function CallFab({
  accent,
  zoneSlug,
  zoneName,
  refreshKey = 0,
}: {
  accent: string;
  zoneSlug: string;
  zoneName: string;
  /** incrémenté par le parent aux événements SSE (appels en attente) */
  refreshKey?: number;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [pending, setPending] = useState<PendingCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selected, setSelected] = useState<Member | null>(null);
  const [confirmation, setConfirmation] = useState<SentCallInfo | null>(null);

  /* v40 — auto-fermeture de l'écran de confirmation après 5 s */
  useEffect(() => {
    if (!confirmation) return;
    const t = setTimeout(() => setConfirmation(null), 5000);
    return () => clearTimeout(t);
  }, [confirmation]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/family/status?zoneSlug=${encodeURIComponent(zoneSlug)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (data?.success && Array.isArray(data.members)) {
        setMembers(data.members as Member[]);
      }
      const res2 = await fetch(
        `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=pending`,
        { cache: 'no-store' }
      );
      const data2 = await res2.json();
      if (data2?.success && Array.isArray(data2.calls)) setPending(data2.calls as PendingCall[]);
    } catch {
      /* silencieux — garde les dernières données */
    } finally {
      setLoading(false);
    }
  }, [zoneSlug]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 60000); // rafraîchit présence + appels en attente
    return () => clearInterval(t);
  }, [load, refreshKey]);

  /* Aucun membre configuré : la sonnette n'a aucune cible — le
     sigle disparaît plutôt que d'ouvrir une liste vide. */
  if (!loading && members.length === 0) return null;

  const pendingCount = pending.length;

  return (
    <>
      {/* ── Sigle téléphone — rangée du bas, À GAUCHE de l'orbe vocal
          Maellis (right-5 · 64 px) : [📞 48 px] [🎤 64 px] ── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.2, duration: 0.45, ease: EASE }}
        className="fixed bottom-5 right-24 z-40 sm:bottom-6 sm:right-24"
      >
        <div className="relative">
          {pendingCount > 0 && (
            <span
              className="absolute -right-1 -top-1 z-10 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-extrabold text-white shadow-lg"
              style={{ background: '#FF7A59' }}
            >
              {pendingCount}
            </span>
          )}
          {pendingCount > 0 && (
            <span
              className="absolute inset-0 animate-ping rounded-full"
              style={{ background: `${accent}30` }}
              aria-hidden
            />
          )}
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label="Appeler un membre"
            title={`Appeler un membre — depuis ${zoneName}`}
            className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-[#12101c]/80 backdrop-blur-xl transition-all duration-300 hover:border-white/30 hover:bg-[#1a1528]/90 active:scale-95"
            style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
          >
            <Phone className="h-5 w-5" style={{ color: accent }} />
          </button>
        </div>
      </motion.div>

      {/* Picker « Appeler un membre » (ÉCRAN 1), modale d'envoi (ÉCRAN 2) et
          écran de confirmation — rendus via createPortal(document.body) :
          les ancêtres portent des transforms framer-motion qui casseraient
          position:fixed */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {pickerOpen && (
            <MemberPicker
              accent={accent}
              members={members}
              onPick={(m) => {
                setPickerOpen(false);
                setSelected(m);
              }}
              onClose={() => setPickerOpen(false)}
            />
          )}
          {selected && (
            <CallModal
              accent={accent}
              zoneSlug={zoneSlug}
              member={selected}
              onSent={(info) => setConfirmation(info)}
              onClose={() => setSelected(null)}
            />
          )}
          <CallConfirmationScreen
            call={confirmation}
            zoneSlug={zoneSlug}
            onClose={() => setConfirmation(null)}
          />
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
