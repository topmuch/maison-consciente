'use client';

/* ═══════════════════════════════════════════════════════════════
   TASKS PANEL — Module maison → « Tâches familiales »

   Le foyer crée les tâches distribuables (sortir les poubelles,
   acheter le pain, arroser les plantes…) avec leur récurrence.
   Les membres les prennent et les marquent faites depuis le QR
   cuisine (onglet Tâches) — « Je prends / Fait » en un tap.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, ListTodo, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { fadeUp } from '@/components/maison/maison-modules';

interface FamilyTaskRow {
  id: string;
  title: string;
  emoji: string | null;
  frequency: string;
  dueDate: string | null;
  claimedByName: string | null;
  doneByName: string | null;
  doneAt: string | null;
}

const FREQUENCIES: Array<{ value: string; label: string }> = [
  { value: 'once', label: 'Ponctuelle' },
  { value: 'daily', label: 'Chaque jour' },
  { value: 'weekly', label: 'Chaque semaine' },
];

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
}

export function TasksPanel() {
  const [tasks, setTasks] = useState<FamilyTaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('');
  const [frequency, setFrequency] = useState('once');
  const [dueDate, setDueDate] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/family-tasks');
      if (res.ok) {
        const data = await res.json();
        setTasks(Array.isArray(data.tasks) ? data.tasks : []);
      }
    } catch {
      /* silencieux */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async () => {
    if (!title.trim()) {
      toast.error('Donnez un titre à la tâche');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/family-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          emoji: emoji.trim() || null,
          frequency,
          dueDate:
            frequency === 'once' && dueDate ? new Date(`${dueDate}T09:00:00`).toISOString() : null,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        toast.success('Tâche créée — visible dans le QR Cuisine, onglet Tâches ✅');
        setTitle('');
        setEmoji('');
        setDueDate('');
        await load();
      } else {
        toast.error(data?.error || 'Création impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const res = await fetch(`/api/family-tasks?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setTasks((prev) => prev.filter((t) => t.id !== id));
        toast.success('Tâche supprimée');
      } else {
        toast.error('Suppression impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    }
  };

  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.5}>
      <Card className="rounded-2xl border-border bg-card">
        <CardContent className="p-5">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 flex items-center justify-center">
              <ListTodo className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Tâches familiales</p>
              <p className="text-[11px] text-muted-foreground">
                Répartition « Je prends / Fait » — affichée dans le QR Cuisine
              </p>
            </div>
          </div>

          {/* ── Création ── */}
          <div className="space-y-2.5 rounded-xl border border-border bg-black/10 p-3">
            <div className="flex gap-2">
              <input
                value={emoji}
                onChange={(e) => setEmoji(e.target.value)}
                placeholder="🚮"
                maxLength={4}
                className="w-14 shrink-0 rounded-xl border border-border bg-black/20 px-2.5 py-2.5 text-center text-sm focus:outline-none focus:border-emerald-500/40"
              />
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tâche (ex: Sortir les poubelles)"
                className="min-w-0 flex-1 rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-emerald-500/40"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void create();
                }}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {FREQUENCIES.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFrequency(f.value)}
                  className="rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors"
                  style={{
                    borderColor: frequency === f.value ? 'rgba(52,211,153,0.5)' : 'rgba(255,255,255,0.12)',
                    background: frequency === f.value ? 'rgba(52,211,153,0.12)' : 'transparent',
                    color: frequency === f.value ? '#34d399' : 'rgba(255,255,255,0.55)',
                  }}
                >
                  {f.label}
                </button>
              ))}
              {frequency === 'once' && (
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="rounded-xl border border-border bg-black/20 px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:border-emerald-500/40"
                />
              )}
              <button
                onClick={create}
                disabled={saving || !title.trim()}
                className="ml-auto flex h-9 items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/25 disabled:opacity-40"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-4 h-4" />}
                Créer
              </button>
            </div>
          </div>

          {/* ── Liste ── */}
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : tasks.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Aucune tâche — créez la première ci-dessus (poubelles, pain, plantes…)
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {tasks.map((t) => {
                const done = !!t.doneAt;
                return (
                  <div
                    key={t.id}
                    className="flex items-center gap-3 rounded-xl border border-border bg-black/10 p-3"
                  >
                    <span className="text-lg leading-none">{t.emoji || '🧹'}</span>
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-sm font-medium text-foreground"
                        style={done ? { textDecoration: 'line-through', opacity: 0.7 } : undefined}
                      >
                        {t.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {FREQUENCIES.find((f) => f.value === t.frequency)?.label ?? t.frequency}
                        {t.frequency === 'once' && t.dueDate ? ` · pour le ${fmtDate(t.dueDate)}` : ''}
                        {done
                          ? ` · fait par ${t.doneByName}`
                          : t.claimedByName
                            ? ` · prise par ${t.claimedByName}`
                            : ' · libre'}
                      </p>
                    </div>
                    {done && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                    <button
                      onClick={() => remove(t.id)}
                      aria-label={`Supprimer ${t.title}`}
                      className="shrink-0 rounded-lg p-2 text-red-400/80 transition-colors hover:bg-red-500/10 hover:text-red-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
