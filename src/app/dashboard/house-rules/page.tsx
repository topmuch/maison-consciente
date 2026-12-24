"use client";

/* ═══════════════════════════════════════════════════════════════
   RÈGLES DE LA MAISON (Amina) — v26.0
   Stratégie hybride : 40 templates (30 actives / 10 désactivées)
   injectés automatiquement + règles personnalisées du propriétaire.
   • Toggle ON/OFF en 1 clic (zéro saisie)
   • Personnalisation optionnelle : heure, destinataires, message,
     intensité (modifiable = propriétaire uniquement)
   • « + Créer une nouvelle règle manuelle » pour les règles 100 % custom
   • Les rappels programmés sont lus par Amina à l'heure du foyer
     (scheduler existant → centre de notifications vocales + SSE)
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ScrollText, Search, Plus, Pencil, Trash2, Clock, Users, Zap,
  ChevronUp, X, Loader2, Mic, Volume2,
} from "lucide-react";
import { toast } from "sonner";

interface HouseRule {
  id: string;
  title: string;
  description: string;
  text: string;
  category: string;
  isActive: boolean;
  triggerType: string;
  triggerTime: string | null;
  triggerCondition: string;
  daysOfWeek: string;
  recipients: string;
  defaultMessage: string;
  customMessage: string | null;
  intensity: string;
  voice: string;
  isTemplate: boolean;
  createdBy: string;
}

interface Member { id: string; name: string; avatarColor: string }

const CATEGORIES: Record<string, string> = {
  repas: "🍽️ Repas", sommeil: "🛏️ Sommeil", ecole: "🎒 École",
  securite: "🔒 Sécurité", entretien: "🧹 Entretien", economie: "💰 Économie",
  religion: "🕌 Religion & culture", famille: "👨‍👩‍👧 Famille",
  numerique: "📱 Numérique", courses: "🛒 Courses", autre: "📌 Autre",
};
const CAT_ORDER = ["repas", "sommeil", "ecole", "securite", "entretien", "economie", "religion", "famille", "numerique", "courses", "autre"];
const DAYS_LABEL = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

function parseRecipients(json: string): string[] {
  try { const a = JSON.parse(json || '["all"]'); return Array.isArray(a) ? a : ["all"]; } catch { return ["all"]; }
}
function parseDays(json: string): number[] {
  try { const a = JSON.parse(json || "[0,1,2,3,4,5,6]"); return Array.isArray(a) ? a : [0,1,2,3,4,5,6]; } catch { return [0,1,2,3,4,5,6]; }
}

/* Interrupteur ON/OFF — bascule en 1 clic */
function Toggle({ on, disabled, onChange }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => !disabled && onChange(!on)}
      disabled={disabled}
      aria-pressed={on}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
      style={{ background: on ? "#22c55e" : "rgba(255,255,255,0.15)" }}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-6" : "left-1"}`} />
    </button>
  );
}

export default function HouseRulesPage() {
  const [rules, setRules] = useState<HouseRule[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  /* ── Test voix (v28) : Amina lit la règle MAINTENANT avec les variables substituées ── */
  const testVoice = async (rule: HouseRule) => {
    setTestingId(rule.id);
    try {
      const res = await fetch("/api/amina/test", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ruleId: rule.id }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) toast.success(`Amina dit : « ${data.message} »`, { duration: 8000 });
      else toast.error(data?.error || "Test impossible");
    } catch { toast.error("Erreur réseau"); }
    setTestingId(null);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/house-rules");
      const data = await res.json();
      if (data.success) {
        setRules(data.rules ?? []);
        setMembers(data.members ?? []);
        setCanEdit(Boolean(data.canEdit));
      } else toast.error(data.error || "Chargement impossible");
    } catch { toast.error("Erreur réseau"); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  /* ── Toggle 1 clic ── */
  const toggle = async (rule: HouseRule) => {
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: !r.isActive } : r)));
    const res = await fetch(`/api/house-rules/${rule.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !rule.isActive }),
    });
    const data = await res.json().catch(() => null);
    if (data?.success) {
      toast.success(!rule.isActive ? `« ${rule.title} » activée — Amina la lira à l'heure prévue` : `« ${rule.title} » désactivée`);
    } else {
      setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: rule.isActive } : r)));
      toast.error(data?.error || "Modification impossible");
    }
  };

  /* ── Personnalisation ── */
  const [editDraft, setEditDraft] = useState<{ time: string; recipients: string[]; message: string; intensity: string }>({ time: "", recipients: ["all"], message: "", intensity: "normal" });
  const openEdit = (r: HouseRule) => {
    setOpenId(r.id);
    setEditDraft({
      time: r.triggerTime ?? "",
      recipients: parseRecipients(r.recipients),
      message: r.customMessage ?? r.defaultMessage ?? "",
      intensity: r.intensity,
    });
  };
  const saveEdit = async (rule: HouseRule) => {
    setBusy(true);
    const res = await fetch(`/api/house-rules/${rule.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        triggerTime: editDraft.time || null,
        recipients: editDraft.recipients.length ? editDraft.recipients : ["all"],
        customMessage: editDraft.message.trim() || null,
        intensity: editDraft.intensity,
      }),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (data?.success) { toast.success("Règle personnalisée"); setOpenId(null); load(); }
    else toast.error(data?.error || "Enregistrement impossible");
  };

  /* ── Création personnalisée ── */
  const [draft, setDraft] = useState({ title: "", category: "autre", time: "", recipients: ["all"] as string[], message: "", intensity: "normal" });
  const create = async () => {
    if (draft.title.trim().length < 2) { toast.error("Donnez un titre à votre règle"); return; }
    setBusy(true);
    const res = await fetch("/api/house-rules", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: draft.title.trim(),
        category: draft.category,
        triggerType: draft.time ? "scheduled" : "manual",
        triggerTime: draft.time || null,
        triggerCondition: draft.time ? "daily" : "manual",
        recipients: draft.recipients.length ? draft.recipients : ["all"],
        message: draft.message.trim() || undefined,
        intensity: draft.intensity,
      }),
    });
    const data = await res.json().catch(() => null);
    setBusy(false);
    if (data?.success) {
      toast.success(`Règle « ${draft.title.trim()} » créée`);
      setCreating(false);
      setDraft({ title: "", category: "autre", time: "", recipients: ["all"], message: "", intensity: "normal" });
      load();
    } else toast.error(data?.error || "Création impossible");
  };

  const remove = async (rule: HouseRule) => {
    const res = await fetch(`/api/house-rules/${rule.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => null);
    if (data?.success) { toast.success("Règle supprimée"); load(); }
    else toast.error(data?.error || "Suppression impossible");
  };

  /* ── Destinataires lisibles ── */
  const recipientsLabel = (r: HouseRule) => {
    const ids = parseRecipients(r.recipients);
    if (ids.includes("all")) return "👨‍👩‍👧 Toute la famille";
    const named = ids.map((id) => members.find((m) => m.id === id)?.name).filter(Boolean);
    if (named.length > 0) return `👤 ${named.join(", ")}`;
    return "👤 À personnaliser";
  };

  /* ── Regroupement par catégorie + recherche ── */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter((r) => `${r.title} ${r.description} ${r.defaultMessage} ${r.customMessage ?? ""}`.toLowerCase().includes(q));
  }, [rules, query]);
  const grouped = useMemo(() => {
    const g = new Map<string, HouseRule[]>();
    for (const r of filtered) {
      const list = g.get(r.category) ?? [];
      list.push(r);
      g.set(r.category, list);
    }
    return CAT_ORDER.filter((c) => g.has(c)).map((c) => [c, g.get(c)!] as const);
  }, [filtered]);
  const activeCount = rules.filter((r) => r.isActive).length;
  const customCount = rules.filter((r) => !r.isTemplate).length;

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* En-tête */}
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <ScrollText className="w-6 h-6 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Règles de la maison <span className="text-cyan-400">(Amina)</span></h1>
            <p className="text-sm text-foreground/75 mt-1">
              {loading ? "Chargement…" : `${activeCount} règles activées sur ${rules.length} · ${customCount} personnalisée(s)`}
              {" — "}<Mic className="inline w-3.5 h-3.5 -mt-0.5" /> Amina lit les rappels à l&apos;heure du foyer
            </p>
          </div>
        </div>

        {!canEdit && !loading && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
            👁️ Consultation — l&apos;activation, la personnalisation et la création sont réservées au propriétaire du foyer (QR Maître).
          </p>
        )}

        {/* Recherche */}
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une règle…"
            className="w-full rounded-xl border border-border bg-card px-10 py-3 text-sm text-foreground placeholder-muted-foreground/60 focus:border-cyan-500/40 focus:outline-none"
          />
          {query && (
            <button onClick={() => setQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Groupes par catégorie */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Chargement du catalogue…</div>
        ) : grouped.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">Aucune règle ne correspond à « {query} ».</p>
        ) : (
          grouped.map(([cat, list]) => {
            const act = list.filter((r) => r.isActive).length;
            return (
              <section key={cat}>
                <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  {CATEGORIES[cat] ?? cat} <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">{act}/{list.length} activée(s)</span>
                </h2>
                <div className="space-y-2">
                  {list.map((r) => (
                    <div key={r.id} className={`rounded-2xl border bg-card p-4 ${r.isActive ? "border-cyan-500/30" : "border-border"}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground">
                            {r.title}
                            {!r.isTemplate && <span className="ml-2 rounded-full border border-cyan-500/40 px-2 py-0.5 text-[10px] font-bold text-cyan-300">ma règle</span>}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {r.triggerType === "automatic" ? (
                              <span className="inline-flex items-center gap-1"><Zap className="h-3 w-3" /> ⚡ Automatique (capteurs)</span>
                            ) : r.triggerType === "scheduled" && r.triggerTime ? (
                              <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {r.triggerTime}{parseDays(r.daysOfWeek).length < 7 ? ` · ${parseDays(r.daysOfWeek).map((d) => DAYS_LABEL[d]).join(", ")}` : ""}</span>
                            ) : (
                              "Manuelle"
                            )}
                            {" · "}
                            <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {recipientsLabel(r)}</span>
                          </p>
                          {r.isActive && (
                            <p className="mt-1.5 text-xs italic text-foreground/70">« {r.customMessage?.trim() || r.defaultMessage} »</p>
                          )}
                        </div>
                        <Toggle on={r.isActive} disabled={!canEdit} onChange={() => toggle(r)} />
                      </div>

                      {canEdit && (
                        <div className="mt-2 flex items-center gap-3">
                          <button onClick={() => (openId === r.id ? setOpenId(null) : openEdit(r))} className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-400 hover:text-cyan-300">
                            {openId === r.id ? <ChevronUp className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                            Modifier le message, l&apos;heure et les destinataires
                          </button>
                          {r.isActive && (
                            <button onClick={() => testVoice(r)} disabled={testingId !== null} className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 disabled:opacity-50">
                              {testingId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                              Tester la voix
                            </button>
                          )}
                          {!r.isTemplate && (
                            <button onClick={() => remove(r)} className="ml-auto text-muted-foreground hover:text-rose-400" aria-label="Supprimer">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Panneau de personnalisation */}
                      {openId === r.id && (
                        <div className="mt-3 space-y-3 rounded-xl border border-cyan-500/20 bg-black/10 p-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label className="block">
                              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">⏰ Heure (heure du foyer)</span>
                              <input type="time" value={editDraft.time} onChange={(e) => setEditDraft((d) => ({ ...d, time: e.target.value }))}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none" />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">🔊 Intensité</span>
                              <select value={editDraft.intensity} onChange={(e) => setEditDraft((d) => ({ ...d, intensity: e.target.value }))}
                                className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none">
                                <option value="doux">Doux — info discrète</option>
                                <option value="normal">Normal — rappel standard</option>
                                <option value="insistant">Insistant — urgent</option>
                              </select>
                            </label>
                          </div>
                          <div>
                            <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">👤 Destinataires</span>
                            <div className="flex flex-wrap gap-2">
                              <button onClick={() => setEditDraft((d) => ({ ...d, recipients: ["all"] }))}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${editDraft.recipients.includes("all") ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300" : "border-border text-muted-foreground"}`}>
                                👨‍👩‍👧 Toute la famille
                              </button>
                              {members.map((m) => (
                                <button key={m.id}
                                  onClick={() => setEditDraft((d) => ({ ...d, recipients: d.recipients.includes("all") ? [m.id] : d.recipients.includes(m.id) ? d.recipients.filter((x) => x !== m.id) : [...d.recipients.filter((x) => x !== "all"), m.id] }))}
                                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${editDraft.recipients.includes(m.id) ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300" : "border-border text-muted-foreground"}`}>
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-black/80" style={{ background: m.avatarColor }}>
                                    {m.name.slice(0, 1).toUpperCase()}
                                  </span>
                                  {m.name}
                                </button>
                              ))}
                            </div>
                          </div>
                          <label className="block">
                            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">🎙️ Message vocal</span>
                            <textarea value={editDraft.message} onChange={(e) => setEditDraft((d) => ({ ...d, message: e.target.value }))} rows={2} maxLength={500}
                              placeholder="Ce qu'Amina dira à voix haute…"
                              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder-muted-foreground/60 focus:outline-none" />
                          </label>
                          <div className="flex gap-2">
                            <button onClick={() => saveEdit(r)} disabled={busy}
                              className="rounded-lg bg-cyan-500/20 px-4 py-2 text-sm font-bold text-cyan-300 hover:bg-cyan-500/30 disabled:opacity-40">
                              Enregistrer
                            </button>
                            <button onClick={() => setOpenId(null)} className="rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
                              Annuler
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            );
          })
        )}

        {/* Règles personnalisées */}
        {canEdit && (
          <div className="rounded-2xl border border-dashed border-cyan-500/40 bg-cyan-500/[0.04] p-4">
            {!creating ? (
              <button onClick={() => setCreating(true)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/15 py-3 text-sm font-bold text-cyan-300 hover:bg-cyan-500/25">
                <Plus className="h-4 w-4" /> Créer une nouvelle règle manuelle
              </button>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-bold text-foreground">➕ Ma règle personnalisée</p>
                  <button onClick={() => setCreating(false)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
                </div>
                <input value={draft.title} onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="Titre (ex: Ne pas nourrir le chat après 20h)"
                  className="w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/60 focus:outline-none" />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Catégorie</span>
                    <select value={draft.category} onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                      className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none">
                      {CAT_ORDER.map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">⏰ Heure (vide = règle manuelle)</span>
                    <input type="time" value={draft.time} onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
                      className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none" />
                  </label>
                </div>
                <div>
                  <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">👤 Destinataires</span>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setDraft((d) => ({ ...d, recipients: ["all"] }))}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${draft.recipients.includes("all") ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300" : "border-border text-muted-foreground"}`}>
                      👨‍👩‍👧 Toute la famille
                    </button>
                    {members.map((m) => (
                      <button key={m.id}
                        onClick={() => setDraft((d) => ({ ...d, recipients: d.recipients.includes("all") ? [m.id] : d.recipients.includes(m.id) ? d.recipients.filter((x) => x !== m.id) : [...d.recipients.filter((x) => x !== "all"), m.id] }))}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${draft.recipients.includes(m.id) ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300" : "border-border text-muted-foreground"}`}>
                        <span className="flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black text-black/80" style={{ background: m.avatarColor }}>
                          {m.name.slice(0, 1).toUpperCase()}
                        </span>
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea value={draft.message} onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))} rows={2} maxLength={500}
                  placeholder="Message vocal d'Amina (optionnel — par défaut le titre)"
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder-muted-foreground/60 focus:outline-none" />
                <label className="block sm:w-1/2">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">🔊 Intensité</span>
                  <select value={draft.intensity} onChange={(e) => setDraft((d) => ({ ...d, intensity: e.target.value }))}
                    className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground focus:outline-none">
                    <option value="doux">Doux — info discrète</option>
                    <option value="normal">Normal — rappel standard</option>
                    <option value="insistant">Insistant — urgent</option>
                  </select>
                </label>
                <button onClick={create} disabled={busy}
                  className="w-full rounded-xl bg-cyan-500 py-3 text-sm font-bold text-black hover:bg-cyan-400 disabled:opacity-40">
                  {busy ? "Création…" : "Créer la règle"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
