'use client';

/* ═══════════════════════════════════════════════════════════════
   REMINDERS MANAGER — Dashboard : rappels programmés (TTS)

   - Message + date/heure de diffusion précise
   - Ponctuel ou récurrent : à l'heure, chaque jour, chaque
     semaine, chaque mois (à la même heure)
   - Maellis annonce le message à voix haute à l'heure dite
     (dashboard + QR), et écrit une notification (toujours)
   - Consulter / modifier / désactiver / réactiver / supprimer
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlarmClock,
  CalendarClock,
  CheckCircle2,
  Hourglass,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
} from 'lucide-react';

interface Reminder {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  notified: boolean;
  lastFiredAt: string | null;
  nextFireAt: string | null;
  active: boolean;
}

const TYPES = [
  { value: 'general', label: 'Général', emoji: '📌' },
  { value: 'appointment', label: 'Rendez-vous', emoji: '🏥' },
  { value: 'medication', label: 'Médicament', emoji: '💊' },
  { value: 'birthday', label: 'Anniversaire', emoji: '🎂' },
];

const RECURRENCES = [
  { value: '', label: 'Ponctuel (une fois)' },
  { value: 'hourly', label: 'Toutes les heures' },
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekly', label: 'Chaque semaine' },
  { value: 'monthly', label: 'Chaque mois' },
];

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export function RemindersManager() {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editAt, setEditAt] = useState('');

  // Formulaire de création
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [type, setType] = useState('general');
  const [recurrence, setRecurrence] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/reminders');
      if (res.ok) {
        const data = await res.json();
        setReminders(data.reminders || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const createReminder = async () => {
    if (!text.trim() || !date || !time) {
      toast.error('Message, date et heure requis');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          triggerAt: new Date(`${date}T${time}:00`).toISOString(),
          type,
          recurrenceRule: recurrence || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Création impossible');
        return;
      }
      toast.success('Rappel programmé 🔔 — Maellis l\'annoncera à l\'heure dite');
      setText('');
      setDate('');
      setTime('');
      setRecurrence('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const patchReminder = async (id: string, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/reminders/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Modification impossible');
        return;
      }
      toast.success(msg);
      setEditingId(null);
      await load();
    } finally {
      setBusy(false);
    }
  };

  const deleteReminder = async (id: string) => {
    if (!confirm('Supprimer ce rappel ?')) return;
    const res = await fetch(`/api/reminders/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Rappel supprimé');
      await load();
    } else {
      toast.error('Suppression impossible');
    }
  };

  const startEdit = (r: Reminder) => {
    setEditingId(r.id);
    setEditText(r.text);
    const d = new Date(r.nextFireAt ?? r.triggerAt);
    setEditAt(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  };

  const activeCount = reminders.filter((r) => r.active).length;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-24 sm:p-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <AlarmClock className="h-6 w-6 text-[var(--accent-primary)]" />
            Rappels programmés
          </h1>
          <p className="mt-1 text-sm text-[#64748b]">
            Maellis annonce vos messages à voix haute à l&apos;heure choisie — sur le dashboard et
            les QR codes. Une notification écrite est toujours enregistrée.
          </p>
          <div className="mt-2 flex gap-2 text-xs">
            <span className="rounded-full bg-[var(--accent-primary)]/15 px-3 py-1 font-semibold text-[var(--accent-primary)]">
              {activeCount} actif{activeCount > 1 ? 's' : ''}
            </span>
          </div>
        </div>
        <button
          onClick={() => void load()}
          className="rounded-xl border border-white/10 p-2.5 transition-colors hover:bg-white/5"
          aria-label="Rafraîchir"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Formulaire */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="h-4 w-4 text-[var(--accent-primary)]" />
          Nouveau rappel
        </p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Message à diffuser vocalement… (ex: « Rappel : aujourd'hui, vous avez un rendez-vous. »)"
          rows={2}
          maxLength={300}
          className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm focus:border-[var(--accent-primary)]/50 focus:outline-none"
        />
        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-4">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
            aria-label="Date de diffusion"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
            aria-label="Heure de diffusion"
          />
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            aria-label="Type de rappel"
          >
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.emoji} {t.label}
              </option>
            ))}
          </select>
          <select
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value)}
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            aria-label="Récurrence"
          >
            {RECURRENCES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mt-3 flex justify-end">
          <button
            onClick={() => void createReminder()}
            disabled={busy || !text.trim() || !date || !time}
            className="flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)]/15 px-4 text-sm font-semibold text-[var(--accent-primary)] transition-opacity disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Programmer
          </button>
        </div>
      </div>

      {/* Liste */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : reminders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <AlarmClock className="mx-auto mb-3 h-8 w-8 text-white/30" />
          <p className="text-sm text-white/60">
            Aucun rappel. Programmez-en un ci-dessus — Maellis s&apos;occupera du reste.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {reminders.map((r, i) => {
            const typeInfo = TYPES.find((t) => t.value === r.type) ?? TYPES[0];
            const recLabel = RECURRENCES.find((x) => x.value === (r.recurrenceRule ?? ''))?.label;
            return (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.3) }}
                className={`rounded-2xl border p-4 ${
                  r.active
                    ? 'border-white/[0.08] bg-white/[0.04]'
                    : 'border-white/[0.05] bg-white/[0.02] opacity-70'
                }`}
              >
                {editingId === r.id ? (
                  <div className="space-y-2.5">
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      rows={2}
                      maxLength={300}
                      className="w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <input
                        type="datetime-local"
                        value={editAt}
                        onChange={(e) => setEditAt(e.target.value)}
                        className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
                      />
                      <button
                        onClick={() =>
                          void patchReminder(
                            r.id,
                            { text: editText, triggerAt: editAt ? new Date(editAt).toISOString() : undefined },
                            'Rappel modifié ✏️'
                          )
                        }
                        disabled={busy || !editText.trim()}
                        className="h-10 rounded-xl bg-[var(--accent-primary)]/15 px-4 text-sm font-semibold text-[var(--accent-primary)] disabled:opacity-40"
                      >
                        Enregistrer
                      </button>
                      <button
                        onClick={() => setEditingId(null)}
                        className="h-10 rounded-xl border border-white/10 px-4 text-sm"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 text-lg leading-none">{typeInfo.emoji}</span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#e2e8f0]">{r.text}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              r.active
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-white/[0.06] text-white/40'
                            }`}
                          >
                            {r.isRecurring
                              ? `${recLabel} · ${new Date(r.nextFireAt ?? r.triggerAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                              : r.active
                                ? fmtDateTime(r.nextFireAt ?? r.triggerAt)
                                : `Déclenché ${r.lastFiredAt ? fmtDateTime(r.lastFiredAt) : ''}`}
                          </span>
                          {r.isRecurring && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-white/55">
                              <Repeat className="h-3 w-3" /> récurrent
                            </span>
                          )}
                          {!r.isRecurring && r.active && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-white/55">
                              <Hourglass className="h-3 w-3" /> en attente
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {r.active ? (
                          <button
                            onClick={() => void patchReminder(r.id, { isActive: false }, 'Rappel désactivé ⏸')}
                            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs transition-colors hover:bg-white/5"
                            title="Désactiver (sans supprimer)"
                          >
                            <PauseCircle className="h-3.5 w-3.5" /> Désactiver
                          </button>
                        ) : (
                          <button
                            onClick={() => void patchReminder(r.id, { isActive: true }, 'Rappel réactivé ▶')}
                            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/25 px-2.5 py-1.5 text-xs text-emerald-400 transition-colors hover:bg-emerald-500/10"
                            title="Réactiver"
                          >
                            <PlayCircle className="h-3.5 w-3.5" /> Réactiver
                          </button>
                        )}
                        <button
                          onClick={() => startEdit(r)}
                          className="rounded-lg border border-white/10 p-2 transition-colors hover:bg-white/5"
                          aria-label={`Modifier ${r.text}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => void deleteReminder(r.id)}
                          className="rounded-lg border border-red-500/20 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                          aria-label={`Supprimer ${r.text}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {!r.active && !r.isRecurring && (
                      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/40">
                        <CheckCircle2 className="h-3 w-3" /> Terminé — réactivez-le pour le reprogrammer.
                      </p>
                    )}
                  </>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
