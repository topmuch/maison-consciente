"use client";

/* ═══════════════════════════════════════════════════════════════
   AMINA — CENTRE DES HABITUDES (Phase 3, v23.0)
   Ce que Amina a appris du foyer : heure de retour habituelle de
   chaque membre par jour de semaine, confiance, échantillons.
   Ces habitudes enrichissent le briefing matin, le point du soir
   et deviennent l'horaire attendu pour l'alerte de retard.
   ═══════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Brain, RefreshCw, Clock, TrendingUp, Bell, ArrowLeft, Sparkles, Info } from "lucide-react";

interface HabitDay { weekday: number; label: string; time: string | null; confidence: number; samples: number }
interface MemberPattern { memberId: string; name: string; days: HabitDay[]; totalSamples: number }

export default function AminaHabitsPage() {
  const [patterns, setPatterns] = useState<MemberPattern[]>([]);
  const [learned, setLearned] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [learning, setLearning] = useState(false);

  const load = useCallback(async (learn = false) => {
    if (learn) setLearning(true);
    try {
      const res = await fetch(`/api/amina/habits${learn ? "?learn=1" : ""}`);
      const data = await res.json();
      if (data.success) {
        setPatterns(data.patterns ?? []);
        setLearned(learn ? (data.learned ?? 0) : null);
      }
    } catch { /* réseau */ }
    setLoading(false);
    setLearning(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const confidenceStyle = (c: number): string =>
    c >= 80 ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
    : c >= 40 ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
    : "bg-muted/50 text-muted-foreground border-border";

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* En-tête */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
              <Brain className="w-6 h-6 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-serif text-foreground">Habitudes apprises</h1>
              <p className="text-sm text-foreground/75 mt-1">Ce que Amina a retenu des routines du foyer</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href="/dashboard/amina/notifications" className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <ArrowLeft className="w-4 h-4" /> Notifications
            </Link>
            <button onClick={() => load(true)} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white min-h-[48px]">
              {learning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Apprendre maintenant
            </button>
          </div>
        </div>

        {learned !== null && (
          <div className="flex items-center gap-2 p-3 rounded-xl text-sm bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" role="status">
            <TrendingUp className="w-4 h-4" /> Apprentissage terminé — {learned} nouveau(x) pattern(s) mis à jour
          </div>
        )}

        <div className="flex items-start gap-2 p-4 rounded-xl bg-card/60 border border-border text-sm text-foreground/80">
          <Info className="w-4 h-4 mt-0.5 shrink-0 text-cyan-400" />
          <p>
            Amina observe l&apos;historique des 60 derniers jours : confirmations d&apos;arrivée et passages de position du suivi familial.
            Dès <strong>2 arrivées</strong> le même jour de semaine, une habitude apparaît (confiance 40 %) ; à 5 arrivées, elle est fiable (100 %).
            Ces horaires sont annoncés dans le briefing du matin, rappelés au point du soir quand un retour approche, et servent d&apos;horaire
            attendu pour l&apos;alerte de retard des membres sans horaire prévu.
          </p>
        </div>

        {/* Habitudes par membre */}
        {loading ? (
          <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
        ) : patterns.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Brain className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Pas encore d&apos;habitude apprise — Amina a besoin de quelques arrivées observées (suivi familial ou confirmations d&apos;arrivée). Revenez après quelques jours d&apos;utilisation.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {patterns.map((m) => (
              <div key={m.memberId} className="bg-card/60 border border-border rounded-xl p-5">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20">
                      <Clock className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">{m.name}</p>
                      <p className="text-xs text-muted-foreground">{m.totalSamples} arrivée(s) observée(s) sur 60 jours</p>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                  {m.days.map((d) => (
                    <div key={d.weekday} className={`rounded-lg border p-2.5 text-center ${d.time ? "border-cyan-500/30 bg-cyan-500/5" : "border-border opacity-50"}`}>
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{d.label.slice(0, 3)}</p>
                      {d.time ? (
                        <>
                          <p className="text-sm font-semibold text-foreground mt-1">{d.time}</p>
                          <span className={`inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded border ${confidenceStyle(d.confidence)}`}>
                            {d.confidence}% · {d.samples}j
                          </span>
                        </>
                      ) : (
                        <p className="text-xs text-muted-foreground mt-2">—</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="text-xs text-muted-foreground flex items-center gap-2">
          <Bell className="w-3 h-3" /> Les habitudes sont recalculées automatiquement toutes les 30 minutes et nourrissent les notifications vocales.
        </p>
      </div>
    </div>
  );
}
