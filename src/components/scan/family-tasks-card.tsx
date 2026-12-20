'use client';

/* ═══════════════════════════════════════════════════════════════
   FAMILY TASKS CARD — onglet « Tâches » du QR cuisine

   Répartition transparente demandée par le foyer : chaque membre
   peut PRENDRE une tâche (sortir les poubelles, acheter le pain,
   arroser les plantes) et la marquer FAITE en un tap — pour éviter
   les « qui devait le faire ? ».

   • Tâche libre        → bouton « Je prends » (identité membre)
   • Tâche prise        → badge du membre + « Fait » si c'est moi
   • Tâche faite        → vert, « Fait par … », bouton refaire
   • Tâches récurrentes → dispo à nouveau chaque jour / semaine
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Hand, Loader2, RefreshCw, UsersRound } from 'lucide-react';
import { toast } from 'sonner';

export interface FamilyTaskItem {
  id: string;
  title: string;
  emoji: string | null;
  frequency: string; // once | daily | weekly
  dueDate: string | null;
  claimedById: string | null;
  claimedByName: string | null;
  claimedAt: string | null;
  doneByName: string | null;
  doneAt: string | null;
}

interface FamilyMemberLite {
  id: string;
  name: string;
  avatarColor?: string;
}

const MEMBER_KEY = 'mc-portal-member';

/** Une tâche récurrente « faite » redevient dispo après sa période. */
function isEffectivelyDone(t: FamilyTaskItem, now: Date): boolean {
  if (!t.doneAt) return false;
  const done = new Date(t.doneAt);
  if (t.frequency === 'daily') {
    return done.getFullYear() === now.getFullYear() && done.getMonth() === now.getMonth() && done.getDate() === now.getDate();
  }
  if (t.frequency === 'weekly') {
    return now.getTime() - done.getTime() < 7 * 86400000;
  }
  return true; // once
}

export function FamilyTasksCard({
  accent,
  zoneSlug,
  members,
  delay = 0,
}: {
  accent: string;
  zoneSlug: string;
  members: FamilyMemberLite[];
  delay?: number;
}) {
  const [tasks, setTasks] = useState<FamilyTaskItem[] | null>(null);
  const [myName, setMyName] = useState<string>('');
  const [myId, setMyId] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  /* Identité du membre (même stockage que les votes playlists) */
  useEffect(() => {
    try {
      setMyName(localStorage.getItem(MEMBER_KEY) || '');
      setMyId(localStorage.getItem(`${MEMBER_KEY}-id`) || '');
    } catch {
      /* localStorage indisponible */
    }
    const id = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  const pickMember = (name: string) => {
    const m = members.find((x) => x.name === name);
    setMyName(name);
    setMyId(m?.id || name);
    try {
      localStorage.setItem(MEMBER_KEY, name);
      localStorage.setItem(`${MEMBER_KEY}-id`, m?.id || name);
    } catch {
      /* ignore */
    }
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/family-tasks/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list', zoneSlug }),
      });
      const data = await res.json();
      if (data.success) setTasks(data.tasks as FamilyTaskItem[]);
      else setTasks([]);
    } catch {
      setTasks([]);
    }
  }, [zoneSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (action: 'claim' | 'unclaim' | 'done' | 'reset', taskId: string) => {
    if (action === 'claim' && !myName) {
      toast.error('Choisissez d\u2019abord votre nom pour prendre une tâche');
      return;
    }
    setBusyId(taskId);
    try {
      const res = await fetch('/api/family-tasks/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          zoneSlug,
          taskId,
          memberId: myId || undefined,
          memberName: myName || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        if (action === 'claim') toast.success(`Tâche prise — merci ${myName} ! 💪`);
        if (action === 'done') toast.success('Fait, bravo ! ✅');
        await load();
      } else {
        toast.error(data.error || 'Action impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setBusyId(null);
    }
  };

  const sorted = useMemo(() => {
    if (!tasks) return [];
    const open = tasks.filter((t) => !isEffectivelyDone(t, now));
    const done = tasks.filter((t) => isEffectivelyDone(t, now));
    return [...open, ...done];
  }, [tasks, now]);

  if (tasks === null) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="h-5 w-5 animate-spin text-white/40" />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
      className="space-y-3"
    >
      {/* ── Identité : qui suis-je ? ── */}
      <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-4">
        <div className="mb-2 flex items-center gap-2">
          <UsersRound className="h-4 w-4" style={{ color: accent }} />
          <p className="text-sm font-bold text-white">Qui êtes-vous ?</p>
        </div>
        {members.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {members.map((m) => {
              const active = myName === m.name;
              return (
                <button
                  key={m.id}
                  onClick={() => pickMember(m.name)}
                  className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-all"
                  style={{
                    borderColor: active ? accent : 'rgba(255,255,255,0.15)',
                    background: active ? `${accent}26` : 'rgba(255,255,255,0.05)',
                    color: active ? accent : 'rgba(255,255,255,0.75)',
                  }}
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-white"
                    style={{ background: m.avatarColor || accent }}
                  >
                    {m.name.charAt(0).toUpperCase()}
                  </span>
                  {m.name}
                </button>
              );
            })}
          </div>
        ) : (
          <input
            value={myName}
            onChange={(e) => pickMember(e.target.value)}
            placeholder="Votre prénom (ex: Ousmane)"
            className="w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-sm text-white placeholder-white/40 focus:outline-none"
          />
        )}
      </div>

      {/* ── Liste des tâches ── */}
      {sorted.length === 0 ? (
        <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-6 text-center">
          <p className="text-sm text-white/60">Aucune tâche pour l'instant.</p>
          <p className="mt-1 text-xs text-white/40">
            Créez-en depuis le dashboard — Module maison, onglet Tâches.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <AnimatePresence initial={false}>
            {sorted.map((t) => {
              const done = isEffectivelyDone(t, now);
              const claimedByMe = !done && !!t.claimedById && (t.claimedById === myId || t.claimedById === myName);
              const claimedByOther = !done && !!t.claimedById && !claimedByMe;
              const busy = busyId === t.id;
              return (
                <motion.div
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  className="rounded-3xl border p-4"
                  style={{
                    borderColor: done ? 'rgba(52,211,153,0.35)' : 'rgba(255,255,255,0.1)',
                    background: done ? 'rgba(52,211,153,0.08)' : 'rgba(255,255,255,0.05)',
                  }}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl leading-none">{t.emoji || '🧹'}</span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-sm font-bold ${done ? 'text-emerald-200' : 'text-white'}`}
                        style={done ? { textDecoration: 'line-through', opacity: 0.75 } : undefined}
                      >
                        {t.title}
                      </p>
                      <p className="text-[11px] text-white/50">
                        {done
                          ? `Fait par ${t.doneByName ?? '—'}${t.frequency === 'daily' ? ' — à refaire demain' : ''}`
                          : t.claimedByName
                            ? `Pris par ${t.claimedByName}${t.frequency !== 'once' ? ` · ${t.frequency === 'daily' ? 'chaque jour' : 'chaque semaine'}` : ''}`
                            : t.frequency === 'daily'
                              ? 'Chaque jour — personne l\u2019a prise'
                              : t.frequency === 'weekly'
                                ? 'Chaque semaine — libre'
                                : 'Libre — qui s\u2019en occupe ?'}
                      </p>
                    </div>

                    {busy ? (
                      <Loader2 className="h-5 w-5 animate-spin text-white/50" />
                    ) : done ? (
                      <button
                        onClick={() => act('reset', t.id)}
                        aria-label="Remettre à disposition"
                        className="flex items-center gap-1.5 rounded-full border border-emerald-400/40 px-3 py-1.5 text-[12px] font-semibold text-emerald-300"
                      >
                        <RefreshCw className="h-3.5 w-3.5" /> Refaire
                      </button>
                    ) : claimedByMe ? (
                      <button
                        onClick={() => act('done', t.id)}
                        className="flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-black text-[#0a0712]"
                        style={{ background: accent, boxShadow: `0 0 16px ${accent}55` }}
                      >
                        <Check className="h-4 w-4" /> Fait
                      </button>
                    ) : claimedByOther ? (
                      <button
                        onClick={() => act('unclaim', t.id)}
                        aria-label="Libérer la tâche"
                        className="rounded-full border border-white/15 px-3 py-1.5 text-[11px] text-white/50"
                      >
                        Libérer
                      </button>
                    ) : (
                      <button
                        onClick={() => act('claim', t.id)}
                        className="flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-bold transition-colors"
                        style={{ borderColor: `${accent}66`, color: accent, background: `${accent}14` }}
                      >
                        <Hand className="h-3.5 w-3.5" /> Je prends
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <p className="px-2 text-center text-[11px] leading-relaxed text-white/40">
        Prenez une tâche, marquez-la faite — chacun voit qui fait quoi.
        Création depuis le dashboard (Module maison → Tâches).
      </p>
    </motion.div>
  );
}
