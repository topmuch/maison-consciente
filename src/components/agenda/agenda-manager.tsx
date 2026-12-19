'use client';

/* ═══════════════════════════════════════════════════════════════
   AGENDA MANAGER — Dashboard : événements + anniversaires

   - Événements (rendez-vous, fêtes, rappels) → QR onglet Agenda
   - Anniversaires : date de naissance de chaque membre du foyer
     → compte à rebours automatique sur le QR (rappel à J-7)
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  CalendarDays,
  Cake,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';

interface AgendaEvent {
  id: string;
  title: string;
  date: string;
  type: string;
  isRecurring: boolean;
  inDays?: number;
}

interface Birthday {
  id: string;
  name: string;
  birthDate?: string | null;
  avatarColor?: string | null;
  inDays?: number;
  turningAge?: number;
}

const TYPES = [
  { value: 'reminder', label: 'Rappel' },
  { value: 'birthday', label: 'Anniversaire' },
  { value: 'holiday', label: 'Fête' },
  { value: 'checkout', label: 'Départ / échéance' },
];

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

export function AgendaManager() {
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [members, setMembers] = useState<Birthday[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [type, setType] = useState('reminder');
  const [recurring, setRecurring] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [agendaRes, famRes] = await Promise.all([
        fetch('/api/agenda'),
        fetch('/api/family-members'),
      ]);
      if (agendaRes.ok) {
        const data = await agendaRes.json();
        setEvents(data.events || []);
        // Les anniversaires calculés (inDays) viennent de /api/agenda
      }
      if (famRes.ok) {
        const data = await famRes.json();
        setMembers(data.members || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addEvent = async () => {
    if (!title.trim() || !date) {
      toast.error('Titre et date requis');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/agenda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), date, type, isRecurring: recurring }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Ajout impossible');
        return;
      }
      toast.success('Événement ajouté 📅');
      setTitle('');
      setDate('');
      setRecurring(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const deleteEvent = async (id: string, eventTitle: string) => {
    if (!confirm(`Supprimer « ${eventTitle} » ?`)) return;
    const res = await fetch(`/api/agenda/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await load();
    } else {
      toast.error('Suppression impossible');
    }
  };

  const setBirthday = async (memberId: string, value: string) => {
    const res = await fetch(`/api/family-members/${memberId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ birthDate: value || null }),
    });
    if (res.ok) {
      toast.success(value ? 'Anniversaire enregistré 🎂' : 'Anniversaire effacé');
      await load();
    } else {
      toast.error('Enregistrement impossible');
    }
  };

  // Fusion : anniversaires calculés (api/agenda) + dates saisies (api/family-members)
  const birthdayByApi = new Map(
    (events.filter((e) => e.type === 'birthday')).map((e) => [e.title.toLowerCase(), e])
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-24 sm:p-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <CalendarDays className="h-6 w-6 text-[var(--accent-primary)]" />
            Agenda de la maison
          </h1>
          <p className="mt-1 text-sm text-[#64748b]">
            Événements et anniversaires affichés sur l&apos;onglet Agenda des QR codes, avec
            rappel automatique à J-7.
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="rounded-xl border border-white/10 p-2.5 transition-colors hover:bg-white/5"
          aria-label="Rafraîchir"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Anniversaires des membres */}
      {members.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
          <p className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <Cake className="h-4 w-4 text-[var(--accent-primary)]" />
            Anniversaires de la famille
          </p>
          <p className="mb-3 text-xs text-[#64748b]">
            Saisissez la date de naissance une fois — le QR affiche le compte à rebours chaque
            année, automatiquement.
          </p>
          <div className="space-y-2">
            {members.map((m) => {
              const apiHit = birthdayByApi.get(m.name.toLowerCase());
              return (
                <div
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                    style={{ background: m.avatarColor || '#8b5cf6' }}
                  >
                    {m.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{m.name}</span>
                  {apiHit?.inDays !== undefined && (
                    <span className="shrink-0 rounded-full bg-[var(--accent-primary)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--accent-primary)]">
                      {apiHit.inDays === 0 ? "Aujourd'hui !" : `J-${apiHit.inDays}`}
                    </span>
                  )}
                  <input
                    type="date"
                    value={
                      m.birthDate ? new Date(m.birthDate).toISOString().slice(0, 10) : ''
                    }
                    onChange={(e) => void setBirthday(m.id, e.target.value)}
                    className="h-9 shrink-0 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Formulaire événement */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
        <p className="mb-3 text-sm font-semibold">Ajouter un événement</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre (ex: Visite chez le dentiste)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
            />
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            >
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-2.5 flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-white/60">
            <input
              type="checkbox"
              checked={recurring}
              onChange={(e) => setRecurring(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-black/30"
            />
            Se répète chaque année
          </label>
          <button
            onClick={() => void addEvent()}
            disabled={saving || !title.trim() || !date}
            className="flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)]/15 px-4 text-sm font-semibold text-[var(--accent-primary)] transition-opacity disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Ajouter
          </button>
        </div>
      </div>

      {/* Liste des événements */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <CalendarDays className="mx-auto mb-3 h-8 w-8 text-white/30" />
          <p className="text-sm text-white/60">Aucun événement à venir. Ajoutez-en un ci-dessus.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {events.map((e, i) => (
            <motion.div
              key={e.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4"
            >
              <div
                className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl"
                style={{ background: 'var(--accent-primary, #8b5cf6)1a' }}
              >
                <span className="text-[10px] font-bold uppercase text-[var(--accent-primary)]">
                  {new Date(e.date).toLocaleDateString('fr-FR', { month: 'short' })}
                </span>
                <span className="text-sm font-bold leading-none">
                  {new Date(e.date).getDate()}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{e.title}</p>
                <p className="text-[11px] text-[#64748b]">
                  {fmtDate(e.date)}
                  {e.isRecurring && ' · chaque année'}
                </p>
              </div>
              <button
                onClick={() => void deleteEvent(e.id, e.title)}
                className="shrink-0 rounded-lg border border-red-500/20 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                aria-label={`Supprimer ${e.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
