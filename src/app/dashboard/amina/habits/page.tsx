"use client";

/* ═══════════════════════════════════════════════════════════════
   AMINA — CENTRE DES HABITUDES + SUGGESTIONS (Phase 3, v23→v30)

   Ce que Amina a appris du foyer : heure de retour, réveil et
   coucher habituels de chaque membre par jour de semaine,
   confiance, échantillons. Ces habitudes enrichissent le briefing
   matin, le point du soir et l'alerte de retard adaptative.

   NOUVEAU v30 — SUGGESTIONS : les habitudes fiables (≥ 5 échantillons,
   confiance ≥ 80 %) deviennent des suggestions de règles que le
   propriétaire (QR Maître) accepte, refuse ou ajuste avant création.
   Une suggestion acceptée crée une vraie règle programmée, active
   immédiatement dans le moteur Amina (centre de notifications).
   ═══════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Brain, RefreshCw, Clock, TrendingUp, Bell, ArrowLeft, Sparkles, Info, Lightbulb, Check, X, Pencil, Moon, Sunrise, LogIn } from "lucide-react";
import { toast } from "sonner";

interface HabitDay { weekday: number; label: string; time: string | null; confidence: number; samples: number }
interface MemberPattern { memberId: string; name: string; category: string; categoryLabel: string; days: HabitDay[]; totalSamples: number }

interface SuggestionRule { title: string; triggerTime: string; daysOfWeek: number[]; recipients: string[]; message: string }
interface AminaSuggestion {
  id: string;
  type: string;
  title: string;
  description: string;
  payload: string;
  status: string;
  createdAt: string;
  reviewedAt: string | null;
}
interface SuggestionStats { total: number; accepted: number; rejected: number; pending: number; expired: number }
interface SuggestionMember { id: string; name: string; avatarColor: string }

const DAY_LABELS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const CATEGORY_ICON: Record<string, typeof LogIn> = {
  return_time: LogIn,
  wake_up: Sunrise,
  bed_time: Moon,
};

function parsePayload(raw: string): { category?: string; memberName?: string; days?: number[]; confidence?: number; totalSamples?: number; suggestedRule?: SuggestionRule; productName?: string } {
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    return p as never;
  } catch {
    return {};
  }
}

export default function AminaHabitsPage() {
  const [patterns, setPatterns] = useState<MemberPattern[]>([]);
  const [learned, setLearned] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [learning, setLearning] = useState(false);

  /* Suggestions (v30) */
  const [pending, setPending] = useState<AminaSuggestion[]>([]);
  const [history, setHistory] = useState<AminaSuggestion[]>([]);
  const [stats, setStats] = useState<SuggestionStats | null>(null);
  const [members, setMembers] = useState<SuggestionMember[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ title: string; time: string; days: number[]; message: string; recipients: string[] }>({ title: "", time: "", days: [], message: "", recipients: ["all"] });
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadHabits = useCallback(async (learn = false) => {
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

  const loadSuggestions = useCallback(async () => {
    try {
      const res = await fetch("/api/amina/suggestions");
      const data = await res.json();
      if (data.success) {
        setPending(data.pending ?? []);
        setHistory(data.history ?? []);
        setStats(data.stats ?? null);
        setMembers(data.members ?? []);
        setCanEdit(Boolean(data.canEdit));
      }
    } catch { /* réseau */ }
  }, []);

  useEffect(() => {
    loadHabits();
    loadSuggestions();
  }, [loadHabits, loadSuggestions]);

  /* ── Actions sur les suggestions ── */
  const review = async (s: AminaSuggestion, action: "accept" | "reject", overrides?: { title: string; triggerTime: string; daysOfWeek: number[]; recipients: string[]; message: string }) => {
    setBusyId(s.id);
    try {
      const res = await fetch("/api/amina/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: s.id, action, ...(overrides ? { overrides } : {}) }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        toast.success(
          action === "accept"
            ? `Règle « ${overrides?.title || parsePayload(s.payload).suggestedRule?.title || s.title} » créée et active — Amina la lira à l'heure prévue`
            : "Suggestion refusée — Amina ne la reproposera pas",
        );
        setEditingId(null);
        await loadSuggestions();
      } else {
        toast.error(data?.error || "Action impossible");
      }
    } catch {
      toast.error("Erreur réseau");
    }
    setBusyId(null);
  };

  const openEdit = (s: AminaSuggestion) => {
    const rule = parsePayload(s.payload).suggestedRule;
    if (!rule) return;
    setEditingId(s.id);
    setEditDraft({
      title: rule.title,
      time: rule.triggerTime,
      days: rule.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6],
      message: rule.message,
      recipients: rule.recipients ?? ["all"],
    });
  };

  const confidenceStyle = (c: number): string =>
    c >= 80 ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
    : c >= 40 ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
    : "bg-muted/50 text-muted-foreground border-border";

  const pendingPattern = pending.filter((s) => s.type === "pattern");
  const pendingShopping = pending.filter((s) => s.type === "shopping");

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
              <h1 className="text-2xl md:text-3xl font-serif text-foreground">Habitudes &amp; suggestions</h1>
              <p className="text-sm text-foreground/75 mt-1">Ce que Amina a retenu des routines du foyer — et ce qu&apos;elle propose d&apos;en faire</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href="/dashboard/amina/notifications" className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <ArrowLeft className="w-4 h-4" /> Notifications
            </Link>
            <button onClick={() => loadHabits(true)} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white min-h-[48px]">
              {learning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} Apprendre maintenant
            </button>
          </div>
        </div>

        {learned !== null && (
          <div className="flex items-center gap-2 p-3 rounded-xl text-sm bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" role="status">
            <TrendingUp className="w-4 h-4" /> Apprentissage terminé — {learned} nouveau(x) pattern(s) mis à jour
          </div>
        )}

        {/* ═══ SUGGESTIONS D'AMINA ═══ */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
              <Lightbulb className="w-5 h-5 text-amber-400" /> Suggestions d&apos;Amina
              {stats && stats.pending > 0 && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                  {stats.pending} en attente
                </span>
              )}
            </h2>
            {stats && stats.total > 0 && (
              <p className="text-xs text-muted-foreground">
                {stats.total} générée(s) · {stats.accepted} acceptée(s) · {stats.rejected} refusée(s) · {stats.expired} expirée(s)
              </p>
            )}
          </div>

          {!canEdit && pending.length > 0 && (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
              👁️ Consultation — l&apos;acceptation et le refus des suggestions sont réservés au propriétaire du foyer (QR Maître).
            </p>
          )}

          {pending.length === 0 ? (
            <div className="rounded-xl border border-border bg-card/60 p-5 text-sm text-muted-foreground">
              <p className="flex items-start gap-2">
                <Info className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
                <span>
                  Aucune suggestion en attente. Dès qu&apos;Amina observe une habitude <strong>fiable</strong> (au moins 5 observations, confiance ≥ 80 %),
                  elle propose ici une règle adaptée : « Bon retour {String.fromCharCode(8230)} », réveil ou coucher. Vous gardez le contrôle : accepter, ajuster ou refuser.
                  Amina propose aussi les ruptures de stock du frigo (onglet SmartShop).
                </span>
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Suggestions d'habitudes → règles */}
              {pendingPattern.map((s) => {
                const payload = parsePayload(s.payload);
                const rule = payload.suggestedRule;
                if (!rule) return null;
                const Icon = CATEGORY_ICON[payload.category ?? "return_time"] ?? LogIn;
                const isEditing = editingId === s.id;
                return (
                  <div key={s.id} className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/25">
                        <Icon className="w-4 h-4 text-amber-400" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-foreground">💡 {s.title}</p>
                        <p className="mt-1 text-xs text-foreground/75">{s.description}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="rounded-full border border-border bg-black/20 px-2 py-0.5 text-muted-foreground">
                            ⏰ {rule.triggerTime}
                          </span>
                          <span className="rounded-full border border-border bg-black/20 px-2 py-0.5 text-muted-foreground">
                            {rule.daysOfWeek.length >= 6 ? "tous les jours" : rule.daysOfWeek.map((d) => DAY_LABELS[d]).join(", ")}
                          </span>
                          <span className={`rounded-full border px-2 py-0.5 ${confidenceStyle(Math.round((payload.confidence ?? 0) * 100))}`}>
                            confiance {Math.round((payload.confidence ?? 0) * 100)}% · {payload.totalSamples ?? 0} obs.
                          </span>
                        </div>
                        {payload.memberName && (
                          <p className="mt-2 rounded-lg border border-border bg-black/20 p-2 text-xs italic text-foreground/80">
                            « {rule.message} »
                          </p>
                        )}
                      </div>
                    </div>

                    {canEdit && !isEditing && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          onClick={() => void review(s, "accept")}
                          disabled={busyId === s.id}
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-50"
                        >
                          {busyId === s.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Accepter
                        </button>
                        <button
                          onClick={() => openEdit(s)}
                          disabled={busyId === s.id}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:border-cyan-500/40 disabled:opacity-50"
                        >
                          <Pencil className="w-4 h-4" /> Ajuster
                        </button>
                        <button
                          onClick={() => void review(s, "reject")}
                          disabled={busyId === s.id}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 px-4 text-sm font-semibold text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
                        >
                          <X className="w-4 h-4" /> Refuser
                        </button>
                      </div>
                    )}

                    {/* Formulaire d'ajustement */}
                    {canEdit && isEditing && (
                      <div className="mt-3 space-y-3 rounded-xl border border-cyan-500/25 bg-black/20 p-3">
                        <label className="block">
                          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Titre de la règle</span>
                          <input
                            value={editDraft.title}
                            onChange={(e) => setEditDraft((d) => ({ ...d, title: e.target.value }))}
                            maxLength={120}
                            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none"
                          />
                        </label>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="block">
                            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">⏰ Heure de déclenchement</span>
                            <input
                              type="time"
                              value={editDraft.time}
                              onChange={(e) => setEditDraft((d) => ({ ...d, time: e.target.value }))}
                              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none"
                            />
                          </label>
                          <div>
                            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Jours</span>
                            <div className="flex flex-wrap gap-1">
                              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                                <button
                                  key={d}
                                  onClick={() => setEditDraft((dr) => ({ ...dr, days: dr.days.includes(d) ? dr.days.filter((x) => x !== d) : [...dr.days, d] }))}
                                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${editDraft.days.includes(d) ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300" : "border-border text-muted-foreground"}`}
                                >
                                  {DAY_LABELS[d]}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                        <div>
                          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Destinataires</span>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              onClick={() => setEditDraft((d) => ({ ...d, recipients: ["all"] }))}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${editDraft.recipients.includes("all") ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300" : "border-border text-muted-foreground"}`}
                            >
                              👨‍👩‍👧 Toute la famille
                            </button>
                            {members.map((m) => (
                              <button
                                key={m.id}
                                onClick={() => setEditDraft((d) => ({ ...d, recipients: d.recipients.includes(m.id) ? d.recipients.filter((x) => x !== m.id) : [...d.recipients.filter((x) => x !== "all"), m.id] }))}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${editDraft.recipients.includes(m.id) ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-300" : "border-border text-muted-foreground"}`}
                              >
                                {m.name}
                              </button>
                            ))}
                          </div>
                        </div>
                        <label className="block">
                          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Message vocal (variables {String.fromCharCode(123)}member_name{String.fromCharCode(125)}, {String.fromCharCode(123)}menu.dinner{String.fromCharCode(125)}… acceptées)</span>
                          <textarea
                            value={editDraft.message}
                            onChange={(e) => setEditDraft((d) => ({ ...d, message: e.target.value }))}
                            rows={3}
                            maxLength={500}
                            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none"
                          />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => void review(s, "accept", { title: editDraft.title, triggerTime: editDraft.time, daysOfWeek: editDraft.days, recipients: editDraft.recipients, message: editDraft.message })}
                            disabled={busyId === s.id || !editDraft.time || editDraft.days.length === 0 || editDraft.message.trim().length < 2}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-600 px-4 text-sm font-bold text-white disabled:opacity-50"
                          >
                            {busyId === s.id ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Enregistrer et activer
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="inline-flex min-h-[44px] items-center rounded-xl border border-border px-4 text-sm text-muted-foreground"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Suggestions de rupture de stock → courses (rappel : l'action détaillée vit dans le SmartShop) */}
              {pendingShopping.map((s) => {
                const payload = parsePayload(s.payload);
                return (
                  <div key={s.id} className="rounded-2xl border border-border bg-card/60 p-4">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/25">
                        <span className="text-lg" aria-hidden>🛒</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-foreground">{s.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{s.description}</p>
                        {payload.productName && (
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Suggestion de liste de courses — ajoutez-la depuis le SmartShop (dashboard) ou refusez ici.
                          </p>
                        )}
                      </div>
                      {canEdit && (
                        <button
                          onClick={() => void review(s, "reject")}
                          disabled={busyId === s.id}
                          className="min-h-[44px] shrink-0 rounded-xl border border-rose-500/40 px-3 text-xs font-semibold text-rose-400 disabled:opacity-50"
                        >
                          Ignorer
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Historique des décisions */}
          {history.length > 0 && (
            <details className="rounded-xl border border-border bg-card/60 p-4">
              <summary className="cursor-pointer text-sm font-bold text-foreground">Historique des décisions ({history.length})</summary>
              <ul className="mt-3 space-y-2">
                {history.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className={`rounded-full border px-2 py-0.5 font-bold ${s.status === "accepted" ? "border-emerald-500/40 text-emerald-300" : s.status === "rejected" ? "border-rose-500/40 text-rose-300" : "border-border"}`}>
                      {s.status === "accepted" ? "acceptée" : s.status === "rejected" ? "refusée" : "expirée"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground/80">{s.title}</span>
                    <span className="shrink-0">{new Date(s.reviewedAt ?? s.createdAt).toLocaleDateString("fr-FR")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        {/* ═══ HABITUDES APPRISES ═══ */}
        <section className="space-y-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Brain className="w-5 h-5 text-cyan-400" /> Habitudes apprises
          </h2>

          <div className="flex items-start gap-2 p-4 rounded-xl bg-card/60 border border-border text-sm text-foreground/80">
            <Info className="w-4 h-4 mt-0.5 shrink-0 text-cyan-400" />
            <p>
              Amina observe l&apos;historique des 60 derniers jours : confirmations d&apos;arrivée, passages de position du suivi familial et scans de présence.
              Dès <strong>2 observations</strong> le même jour de semaine, une habitude apparaît (confiance 40 %) ; à 5 observations, elle est fiable (100 %) et devient
              éligible aux suggestions de règles. Ces horaires nourrissent le briefing du matin, le point du soir et l&apos;alerte de retard.
            </p>
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
          ) : patterns.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Brain className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">Pas encore d&apos;habitude apprise — Amina a besoin de quelques observations (suivi familial, scans de présence ou confirmations d&apos;arrivée). Revenez après quelques jours d&apos;utilisation.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {patterns.map((m) => {
                const Icon = CATEGORY_ICON[m.category] ?? Clock;
                return (
                  <div key={`${m.memberId}-${m.category}`} className="bg-card/60 border border-border rounded-xl p-5">
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20">
                          <Icon className="w-4 h-4 text-cyan-400" />
                        </div>
                        <div>
                          <p className="font-semibold text-foreground">
                            {m.name} <span className="text-xs font-normal text-muted-foreground">· {m.categoryLabel}</span>
                          </p>
                          <p className="text-xs text-muted-foreground">{m.totalSamples} observation(s) sur 60 jours</p>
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
                );
              })}
            </div>
          )}
        </section>

        <p className="text-xs text-muted-foreground flex items-center gap-2">
          <Bell className="w-3 h-3" /> Habitudes recalculées automatiquement toutes les 30 minutes ; nouvelles suggestions évaluées toutes les heures (max 3 par jour, expiration 7 jours).
        </p>
      </div>
    </div>
  );
}
