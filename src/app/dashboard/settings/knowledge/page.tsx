"use client";

/* ═══════════════════════════════════════════════════════════════
   AMINA — BASE DE CONNAISSANCES (Phase 1, v21.0)
   Interface admin à 5 sections (cahier des charges) :
   A. Informations Familiales  B. Règles de la Maison
   C. Contacts Importants      D. Q/R Personnalisées
   E. Préférences Générales
   Écriture réservée au propriétaire du foyer (QR Maître) /
   Super Admin — la garde est appliquée côté serveur.
   ═══════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from "react";
import {
  Plus, Trash2, BookOpen, Search, RefreshCw, CheckCircle2, Tag, X,
  Users, ScrollText, Phone, SlidersHorizontal, Pencil,
} from "lucide-react";
import {
  createMyKnowledgeItem, deleteKnowledgeItem,
  getMyKnowledgeItems, getMyKnowledgeCategories,
} from "@/actions/knowledge-actions";
import {
  getFamilyMembers, saveFamilyMember, deleteFamilyMember,
  getHouseRules, saveHouseRule, deleteHouseRule,
  getHouseContacts, saveHouseContact, deleteHouseContact,
  getKnowledgePreferences, saveKnowledgePreferences,
} from "@/actions/amina-actions";

/* ─── Types ─── */

interface KBItem {
  id: string; question: string; answer: string; category: string;
  room: string | null; keywords: string; isActive: boolean;
}
interface Member {
  id: string; name: string; role: string; phone: string | null;
  school: string | null; allergies: string; memberPreferences: string; email: string | null;
}
interface Rule { id: string; text: string }
interface Contact { id: string; category: string; name: string; phone: string; specialty: string | null }

const TABS = [
  { id: "family", label: "Famille", icon: Users },
  { id: "rules", label: "Règles", icon: ScrollText },
  { id: "contacts", label: "Contacts", icon: Phone },
  { id: "qa", label: "Q/R", icon: BookOpen },
  { id: "prefs", label: "Préférences", icon: SlidersHorizontal },
] as const;

const ROLE_LABELS: Record<string, string> = {
  Parent: "Parent", Child: "Enfant", Elderly: "Aîné", Other: "Autre",
};

const parseJson = <T,>(raw: string | null | undefined, fallback: T): T => {
  if (!raw) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

/* ═══════════════════════════════════════════════════════════════ */

export default function KnowledgeSettingsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("family");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const notify = (ok: boolean, text: string) => setNotice({ ok, text });

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* En-tête */}
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <BookOpen className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Base de Connaissances</h1>
            <p className="text-sm text-foreground/75 mt-1">
              Ce que sait Amina sur votre maison — modifications réservées au propriétaire (QR Maître)
            </p>
          </div>
        </div>

        {/* Notification */}
        {notice && (
          <div
            className={`flex items-center gap-2 p-3 rounded-xl text-sm ${
              notice.ok
                ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300"
                : "bg-red-500/10 border border-red-500/20 text-red-300"
            }`}
            role="status"
          >
            <CheckCircle2 className="w-4 h-4" /> {notice.text}
          </div>
        )}

        {/* Onglets */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
                tab === id
                  ? "bg-cyan-500/20 text-[var(--accent-primary)] border border-cyan-500/30"
                  : "bg-muted/50 text-foreground/75 border border-border hover:text-foreground"
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>

        {tab === "family" && <FamilySection notify={notify} />}
        {tab === "rules" && <RulesSection notify={notify} />}
        {tab === "contacts" && <ContactsSection notify={notify} />}
        {tab === "qa" && <QASection notify={notify} />}
        {tab === "prefs" && <PrefsSection notify={notify} />}
      </div>
    </div>
  );
}

type Notify = (ok: boolean, text: string) => void;

/* ═══════════ A. INFORMATIONS FAMILIALES ═══════════ */

function FamilySection({ notify }: { notify: Notify }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", role: "Parent", phone: "", school: "", allergies: "", prefs: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setMembers((await getFamilyMembers()) as Member[]);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openForm = (m?: Member) => {
    if (m) {
      setEditingId(m.id);
      setForm({
        name: m.name, role: m.role, phone: m.phone ?? "", school: m.school ?? "",
        allergies: parseJson<string[]>(m.allergies, []).join(", "),
        prefs: Object.entries(parseJson<Record<string, string>>(m.memberPreferences, {}))
          .map(([k, v]) => `${k}: ${v}`).join(", "),
      });
    } else {
      setEditingId(null);
      setForm({ name: "", role: "Parent", phone: "", school: "", allergies: "", prefs: "" });
    }
    setShowForm(true);
  };

  const handleSave = async () => {
    setSaving(true);
    const allergies = form.allergies.split(",").map(a => a.trim()).filter(Boolean);
    const preferences: Record<string, string> = {};
    form.prefs.split(",").forEach(pair => {
      const [k, ...rest] = pair.split(":");
      if (k?.trim() && rest.length) preferences[k.trim()] = rest.join(":").trim();
    });
    const res = await saveFamilyMember({
      id: editingId ?? undefined,
      name: form.name, role: form.role, phone: form.phone, school: form.school,
      allergies, preferences,
    });
    setSaving(false);
    if (res.success) {
      notify(true, editingId ? "Membre mis à jour" : "Membre ajouté");
      setShowForm(false);
      await load();
    } else {
      notify(false, res.error ?? "Erreur");
    }
  };

  const handleDelete = async (m: Member) => {
    if (!confirm(`Retirer ${m.name} de la Base de Connaissances ?`)) return;
    const res = await deleteFamilyMember(m.id);
    if (res.success) { notify(true, "Membre retiré"); await load(); }
    else notify(false, "Suppression refusée — réservé au propriétaire");
  };

  const input = "w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-foreground/75">{members.length} membre(s)</p>
        <button onClick={() => openForm()} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white min-h-[48px]">
          <Plus className="w-4 h-4" /> Ajouter un membre
        </button>
      </div>

      {showForm && (
        <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            <input type="text" placeholder="Nom complet (ex: Aminata Diop)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={input} />
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} className={input}>
              {Object.entries(ROLE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input type="tel" placeholder="Téléphone (ex: +221771234567)" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className={input} />
            <input type="text" placeholder="École / établissement (enfants)" value={form.school} onChange={e => setForm({ ...form, school: e.target.value })} className={input} />
            <input type="text" placeholder="Allergies (séparées par , — ex: arachides, gluten)" value={form.allergies} onChange={e => setForm({ ...form, allergies: e.target.value })} className={input} />
            <input type="text" placeholder="Préférences (ex: boisson: thé vert, musique: afrobeat)" value={form.prefs} onChange={e => setForm({ ...form, prefs: e.target.value })} className={input} />
          </div>
          <div className="flex gap-3">
            <button onClick={handleSave} disabled={saving || !form.name} className="flex-1 bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 min-h-[48px]">
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              {editingId ? "Enregistrer" : "Ajouter le membre"}
            </button>
            <button onClick={() => setShowForm(false)} className="px-5 rounded-xl border border-border text-sm">Annuler</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
      ) : members.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucun membre — ajoutez la famille pour qu'Amina réponde aux questions du foyer</p>
        </div>
      ) : (
        <div className="space-y-3">
          {members.map(m => (
            <div key={m.id} className="bg-card/60 border border-border rounded-xl p-4 hover:border-cyan-500/40 transition-all">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-sm font-semibold text-foreground">{m.name}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">{ROLE_LABELS[m.role] ?? m.role}</span>
                    {parseJson<string[]>(m.allergies, []).map(a => (
                      <span key={a} className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-300 border border-red-500/20">⚠ {a}</span>
                    ))}
                  </div>
                  <p className="text-xs text-foreground/75 mt-1">
                    {m.phone && <>📞 {m.phone} · </>}
                    {m.school && <>🏫 {m.school} · </>}
                    {(() => {
                      const prefs = Object.entries(parseJson<Record<string, string>>(m.memberPreferences, {}));
                      return prefs.length ? prefs.map(([k, v]) => `${k} : ${v}`).join(" · ") : null;
                    })()}
                  </p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button onClick={() => openForm(m)} className="p-2 text-muted-foreground hover:text-cyan-400 hover:bg-cyan-400/10 rounded-lg transition-colors" aria-label={`Modifier ${m.name}`}>
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(m)} className="p-2 text-muted-foreground hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors" aria-label={`Supprimer ${m.name}`}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════ B. RÈGLES DE LA MAISON ═══════════ */

function RulesSection({ notify }: { notify: Notify }) {
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setRules((await getHouseRules()) as Rule[]);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const handleAdd = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const res = await saveHouseRule({ text });
    setSaving(false);
    if (res.success) { setText(""); notify(true, "Règle ajoutée"); await load(); }
    else notify(false, res.error ?? "Erreur");
  };

  const handleDelete = async (r: Rule) => {
    const res = await deleteHouseRule(r.id);
    if (res.success) { notify(true, "Règle supprimée"); await load(); }
    else notify(false, "Suppression refusée — réservé au propriétaire");
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-foreground/75">Les règles que Amina rappelle à la famille (ex: « Pas de téléphone à table »)</p>
      <div className="flex gap-3">
        <input
          type="text"
          placeholder="Nouvelle règle (ex: Extinction des lumières à 22h)"
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") handleAdd(); }}
          className="flex-1 bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground"
        />
        <button onClick={handleAdd} disabled={saving || !text.trim()} className="px-5 bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl font-medium flex items-center gap-2 min-h-[48px]">
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Ajouter
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
      ) : rules.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <ScrollText className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucune règle enregistrée</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rules.map((r, i) => (
            <div key={r.id} className="bg-card/60 border border-border rounded-xl p-4 flex items-center justify-between gap-3 hover:border-cyan-500/40 transition-all">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs font-bold text-cyan-400 w-6">{i + 1}.</span>
                <p className="text-sm text-foreground">{r.text}</p>
              </div>
              <button onClick={() => handleDelete(r)} className="p-2 text-muted-foreground hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors shrink-0" aria-label="Supprimer la règle">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════ C. CONTACTS IMPORTANTS ═══════════ */

const CONTACT_CATS = ["plombier", "electricien", "voisin", "medecin", "garage", "autre"];
const CAT_LABELS: Record<string, string> = {
  plombier: "Plombier", electricien: "Électricien", voisin: "Voisin(e)",
  medecin: "Médecin", garage: "Garage", autre: "Autre",
};

function ContactsSection({ notify }: { notify: Notify }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ category: "plombier", name: "", phone: "", specialty: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setContacts((await getHouseContacts()) as Contact[]);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const handleAdd = async () => {
    setSaving(true);
    const res = await saveHouseContact(form);
    setSaving(false);
    if (res.success) { setForm({ category: form.category, name: "", phone: "", specialty: "" }); notify(true, "Contact ajouté"); await load(); }
    else notify(false, res.error ?? "Erreur");
  };

  const handleDelete = async (c: Contact) => {
    if (!confirm(`Supprimer le contact ${c.name} ?`)) return;
    const res = await deleteHouseContact(c.id);
    if (res.success) { notify(true, "Contact supprimé"); await load(); }
    else notify(false, "Suppression refusée — réservé au propriétaire");
  };

  const input = "bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground";

  return (
    <div className="space-y-4">
      <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-4">
        <div className="grid md:grid-cols-4 gap-4">
          <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className={input}>
            {CONTACT_CATS.map(c => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
          </select>
          <input type="text" placeholder="Nom (ex: M. Fall)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={input} />
          <input type="tel" placeholder="Téléphone (ex: +221771234567)" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} className={input} />
          <input type="text" placeholder="Spécialité (optionnel)" value={form.specialty} onChange={e => setForm({ ...form, specialty: e.target.value })} className={input} />
        </div>
        <button onClick={handleAdd} disabled={saving || !form.name || !form.phone} className="w-full bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 min-h-[48px]">
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Ajouter le contact
        </button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
      ) : contacts.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <Phone className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucun contact — Amina répondra « je n'ai pas encore de plombier enregistré »</p>
        </div>
      ) : (
        <div className="space-y-3">
          {contacts.map(c => (
            <div key={c.id} className="bg-card/60 border border-border rounded-xl p-4 flex items-center justify-between gap-3 hover:border-cyan-500/40 transition-all">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">{CAT_LABELS[c.category] ?? c.category}</span>
                  <span className="text-sm font-semibold text-foreground">{c.name}</span>
                  {c.specialty && <span className="text-xs text-muted-foreground">· {c.specialty}</span>}
                </div>
                <p className="text-xs text-foreground/75">📞 {c.phone}</p>
              </div>
              <button onClick={() => handleDelete(c)} className="p-2 text-muted-foreground hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors shrink-0" aria-label={`Supprimer ${c.name}`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════ D. QUESTIONS & RÉPONSES PERSONNALISÉES ═══════════ */

function QASection({ notify }: { notify: Notify }) {
  const [items, setItems] = useState<KBItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ question: "", answer: "", category: "WiFi", room: "", keywords: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setItems((await getMyKnowledgeItems()) as KBItem[]);
    setCategories(await getMyKnowledgeCategories());
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const handleCreate = async () => {
    if (!form.question || !form.answer) return;
    setSaving(true);
    const res = await createMyKnowledgeItem({
      question: form.question,
      answer: form.answer,
      category: form.category,
      room: form.room || undefined,
      keywords: form.keywords.split(",").map(k => k.trim()).filter(Boolean),
    });
    setSaving(false);
    if (res.success) {
      setForm({ question: "", answer: "", category: "WiFi", room: "", keywords: "" });
      setShowForm(false);
      notify(true, "Question ajoutée");
      await load();
    } else {
      notify(false, res.error ?? "Erreur");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Supprimer cette question ?")) return;
    await deleteKnowledgeItem(id);
    notify(true, "Question supprimée");
    await load();
  };

  const filteredItems = items.filter(item => {
    if (filter !== "all" && item.category !== filter) return false;
    if (searchQuery && !item.question.toLowerCase().includes(searchQuery.toLowerCase()) && !item.answer.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-foreground/75">{items.length} question(s)-réponse(s)</p>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white min-h-[48px]">
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? "Fermer" : "Ajouter"}
        </button>
      </div>

      {showForm && (
        <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-4">
          <input type="text" placeholder="Question (ex: Quel est le code WiFi ?)" value={form.question} onChange={e => setForm({ ...form, question: e.target.value })} className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground" />
          <textarea placeholder="Réponse..." value={form.answer} onChange={e => setForm({ ...form, answer: e.target.value })} className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground h-24 resize-none" />
          <div className="grid md:grid-cols-3 gap-4">
            <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground">
              {["TV", "WiFi", "Clim", "Cuisine", "Check-in", "Sécurité", "Machine à laver", "SDB", "Chambre", "Salon", "Autre"].map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="text" placeholder="Pièce (optionnel)" value={form.room} onChange={e => setForm({ ...form, room: e.target.value })} className="bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground" />
            <input type="text" placeholder="Mots-clés (séparés par ,)" value={form.keywords} onChange={e => setForm({ ...form, keywords: e.target.value })} className="bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground" />
          </div>
          <button onClick={handleCreate} disabled={saving || !form.question || !form.answer} className="w-full bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 min-h-[48px]">
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Ajouter la question
          </button>
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input type="text" placeholder="Rechercher..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="w-full bg-card/60 border border-border rounded-xl pl-10 pr-4 py-2.5 text-foreground text-sm" />
        </div>
        <button onClick={() => setFilter("all")} className={`px-3 py-2 rounded-full text-sm ${filter === "all" ? "bg-cyan-500/20 text-[var(--accent-primary)] border border-cyan-500/30" : "bg-muted/50 text-foreground/75 border border-border"}`}>
          Tous ({items.length})
        </button>
        {categories.map(c => (
          <button key={c} onClick={() => setFilter(c)} className={`px-3 py-2 rounded-full text-xs ${filter === c ? "bg-cyan-500/20 text-[var(--accent-primary)] border border-cyan-500/30" : "bg-muted/50 text-foreground/75 border border-border"}`}>
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucune question trouvée</p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[500px] overflow-y-auto">
          {filteredItems.map(item => (
            <div key={item.id} className="bg-card/60 border border-border rounded-xl p-4 hover:border-cyan-500/40 transition-all">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Tag className="w-3 h-3 text-cyan-400" />
                    <span className="text-xs text-cyan-400 font-medium">{item.category}</span>
                    {item.room && <span className="text-xs text-muted-foreground">· {item.room}</span>}
                  </div>
                  <p className="text-sm font-medium text-foreground">{item.question}</p>
                  <p className="text-xs text-foreground/75 mt-1 line-clamp-2">{item.answer}</p>
                </div>
                <button onClick={() => handleDelete(item.id)} className="p-2 text-muted-foreground hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors shrink-0">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ═══════════ E. PRÉFÉRENCES GÉNÉRALES ═══════════ */

function PrefsSection({ notify }: { notify: Notify }) {
  const [prefs, setPrefs] = useState({ music: "", movies: "", temperature: "", cookingStyle: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const saved = await getKnowledgePreferences();
      setPrefs({
        music: saved.music ?? "", movies: saved.movies ?? "",
        temperature: saved.temperature ?? "", cookingStyle: saved.cookingStyle ?? "",
      });
      setLoading(false);
    })();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    const res = await saveKnowledgePreferences({
      music: prefs.music, movies: prefs.movies,
      temperature: prefs.temperature, cookingStyle: prefs.cookingStyle,
    });
    setSaving(false);
    notify(res.success, res.success ? "Préférences enregistrées" : "Enregistrement refusé — réservé au propriétaire");
  };

  const input = "w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground";
  const label = "text-xs font-medium text-muted-foreground uppercase tracking-wider";

  if (loading) return <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>;

  return (
    <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-5">
      <div className="grid md:grid-cols-2 gap-5">
        <div className="space-y-1.5">
          <label className={label}>Musique préférée</label>
          <input type="text" placeholder="Jazz, Afrobeat" value={prefs.music} onChange={e => setPrefs({ ...prefs, music: e.target.value })} className={input} />
        </div>
        <div className="space-y-1.5">
          <label className={label}>Films préférés</label>
          <input type="text" placeholder="Films d'action, Drames" value={prefs.movies} onChange={e => setPrefs({ ...prefs, movies: e.target.value })} className={input} />
        </div>
        <div className="space-y-1.5">
          <label className={label}>Température idéale</label>
          <input type="text" placeholder="22°C" value={prefs.temperature} onChange={e => setPrefs({ ...prefs, temperature: e.target.value })} className={input} />
        </div>
        <div className="space-y-1.5">
          <label className={label}>Style de cuisine</label>
          <select value={prefs.cookingStyle} onChange={e => setPrefs({ ...prefs, cookingStyle: e.target.value })} className={input}>
            <option value="">— Choisir —</option>
            {["Sénégalais traditionnel", "Africain moderne", "Français", "Fusion", "Végétarien", "Autre"].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <button onClick={handleSave} disabled={saving} className="w-full bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 min-h-[48px]">
        {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Enregistrer les préférences
      </button>
      <p className="text-xs text-muted-foreground">Amina utilisera ces préférences pour ses suggestions (repas, musique, ambiance).</p>
    </div>
  );
}
