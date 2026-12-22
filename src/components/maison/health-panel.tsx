"use client";

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Dashboard: Health Settings

   Carnet santé familial : rappels (médicaments, vaccins,
   consultations), profil santé par membre (groupe sanguin,
   allergies, maladies chroniques, médecin traitant, mutuelle)
   et documents partagés (ordonnances, analyses, rapports).
   ═══════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from "react";
import {
  Plus,
  Trash2,
  Pill,
  Clock,
  CalendarDays,
  Heart,
  RefreshCw,
  CheckCircle2,
  Circle,
  AlertCircle,
  X,
  Syringe,
  Stethoscope,
  ClipboardList,
  FlaskConical,
  FileBarChart,
  FileText,
  Droplet,
  Users,
  Upload,
  ExternalLink,
  Phone,
  Loader2,
} from "lucide-react";
import {
  createReminder,
  deleteReminder,
  getReminders,
  toggleReminderNotified,
} from "@/actions/health-actions";

/* ── Types ── */
interface ReminderItem {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  everyNDays: number | null;
  memberId: string | null;
  memberName: string | null;
  memberAvatarColor: string | null;
  notified: boolean;
  createdAt: string;
}

interface MemberLite {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
}

interface ProfileDocument {
  id: string;
  title: string;
  category: string;
  mediaItemId: string;
  expiresAt: string | null;
  createdAt: string;
}

interface ProfileState {
  id: string | null;
  bloodType: string | null;
  allergies: string[];
  conditions: string[];
  doctorName: string | null;
  doctorPhone: string | null;
  insurance: string | null;
  notes: string | null;
}

/* ── Constants ── */
const REMINDER_TYPES = [
  { value: "medication", label: "Médicament", icon: Pill, color: "text-red-400", bg: "bg-red-400/10" },
  { value: "vaccine", label: "Vaccin", icon: Syringe, color: "text-violet-400", bg: "bg-violet-400/10" },
  { value: "checkup", label: "Consultation", icon: Stethoscope, color: "text-teal-400", bg: "bg-teal-400/10" },
  { value: "general", label: "Général", icon: Clock, color: "text-cyan-400", bg: "bg-cyan-400/10" },
  { value: "appointment", label: "Rendez-vous", icon: CalendarDays, color: "text-cyan-400", bg: "bg-cyan-400/10" },
  { value: "birthday", label: "Anniversaire", icon: Heart, color: "text-pink-400", bg: "bg-pink-400/10" },
] as const;

const TYPE_LABELS: Record<string, string> = {
  medication: "Médicament",
  vaccine: "Vaccin",
  checkup: "Consultation",
  general: "Général",
  appointment: "Rendez-vous",
  birthday: "Anniversaire",
};

const BLOOD_TYPES = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const DOC_CATEGORIES = [
  { value: "ordonnance", label: "Ordonnance", icon: ClipboardList, color: "text-violet-400", bg: "bg-violet-400/10" },
  { value: "vaccin", label: "Vaccin", icon: Syringe, color: "text-teal-400", bg: "bg-teal-400/10" },
  { value: "analyse", label: "Analyse", icon: FlaskConical, color: "text-amber-400", bg: "bg-amber-400/10" },
  { value: "rapport", label: "Rapport", icon: FileBarChart, color: "text-emerald-400", bg: "bg-emerald-400/10" },
  { value: "autre", label: "Autre", icon: FileText, color: "text-muted-foreground", bg: "bg-slate-400/10" },
] as const;

const DOC_CATEGORY_LABELS: Record<string, string> = {
  ordonnance: "Ordonnance",
  vaccin: "Vaccin",
  analyse: "Analyse",
  rapport: "Rapport",
  autre: "Autre",
};

const AVATAR_FALLBACK = ["#6B46C1", "#22e3c0", "#d4a853", "#e879a0", "#3ec98e", "#c084fc"];

const MAX_DOC_BYTES = 5 * 1024 * 1024;
const DOC_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";

/* ── Helpers ── */
function memberColor(index: number, fallback?: string | null): string {
  return fallback || AVATAR_FALLBACK[index % AVATAR_FALLBACK.length];
}

/** Élision française : « de Awa » → « d'Awa » */
function deName(name: string): string {
  return /^[aeiouyéèêàâîôûh]/i.test(name) ? `d'${name}` : `de ${name}`;
}

function expiryInfo(expiresAt: string | null): { label: string; className: string } | null {
  if (!expiresAt) return null;
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return null;
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
  const label = d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  if (days < 0) {
    return { label: `Expiré le ${label}`, className: "bg-red-500/15 text-red-400 border-red-500/30" };
  }
  if (days <= 30) {
    return { label: `Expire le ${label}`, className: "bg-amber-500/15 text-amber-400 border-amber-500/30" };
  }
  return { label: `Valide jusqu'au ${label}`, className: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25" };
}

const EMPTY_PROFILE: ProfileState = {
  id: null,
  bloodType: null,
  allergies: [],
  conditions: [],
  doctorName: null,
  doctorPhone: null,
  insurance: null,
  notes: null,
};

type Section = "reminders" | "profile" | "documents";

export function HealthPanel() {
  const [section, setSection] = useState<Section>("reminders");
  const [members, setMembers] = useState<MemberLite[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const [newReminder, setNewReminder] = useState({
    name: "",
    time: "08:00",
    type: "medication",
    recurring: true,
    memberId: "",
    everyNDays: 180,
  });
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  /* ── Profil santé ── */
  const [profile, setProfile] = useState<ProfileState>(EMPTY_PROFILE);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [allergyInput, setAllergyInput] = useState("");
  const [conditionInput, setConditionInput] = useState("");

  /* ── Documents ── */
  const [documents, setDocuments] = useState<ProfileDocument[]>([]);
  const [docUpload, setDocUpload] = useState({
    title: "",
    category: "ordonnance",
    expiresAt: "",
  });
  const [uploading, setUploading] = useState(false);

  /* ── Load members ── */
  const loadMembers = useCallback(async () => {
    try {
      const res = await fetch("/api/family-members");
      const data = await res.json();
      if (data.success && Array.isArray(data.members)) {
        const list: MemberLite[] = data.members.map((m: { id: string; name: string; role: string; avatarColor: string }) => ({
          id: m.id,
          name: m.name,
          role: m.role,
          avatarColor: m.avatarColor,
        }));
        setMembers(list);
        setSelectedMemberId((prev) => prev ?? list[0]?.id ?? null);
      }
    } catch {
      // silencieux : le sélecteur affichera l'état vide
    }
  }, []);

  /* ── Load reminders ── */
  const loadReminders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getReminders(filter === "all" ? undefined : filter);
      setReminders(data);
    } catch {
      setError("Erreur lors du chargement des rappels");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  /* ── Load profile + documents for the selected member ── */
  const loadProfile = useCallback(async (memberId: string) => {
    setProfileLoading(true);
    try {
      const res = await fetch(`/api/health-profile?memberId=${encodeURIComponent(memberId)}`);
      const data = await res.json();
      if (data.success) {
        if (data.profile) {
          setProfile({
            id: data.profile.id,
            bloodType: data.profile.bloodType ?? null,
            allergies: Array.isArray(data.profile.allergies) ? data.profile.allergies : [],
            conditions: Array.isArray(data.profile.conditions) ? data.profile.conditions : [],
            doctorName: data.profile.doctorName ?? null,
            doctorPhone: data.profile.doctorPhone ?? null,
            insurance: data.profile.insurance ?? null,
            notes: data.profile.notes ?? null,
          });
          setDocuments(Array.isArray(data.profile.documents) ? data.profile.documents : []);
        } else {
          setProfile(EMPTY_PROFILE);
          setDocuments([]);
        }
      }
    } catch {
      // silencieux : état vide
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedMemberId) {
      loadProfile(selectedMemberId);
    }
  }, [selectedMemberId, loadProfile]);

  /* ── Auto-dismiss success ── */
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  const selectedMember = members.find((m) => m.id === selectedMemberId) ?? null;

  /* ── Add reminder ── */
  const handleAdd = async () => {
    if (!newReminder.name.trim()) {
      setError("Entrez le nom du rappel");
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const [h, m] = newReminder.time.split(":").map(Number);
      const triggerDate = new Date();
      triggerDate.setHours(h, m, 0, 0);
      if (triggerDate < new Date()) {
        triggerDate.setDate(triggerDate.getDate() + 1);
      }

      /* Texte annoncé à voix haute : inclut le nom du membre ciblé */
      const member = members.find((mm) => mm.id === newReminder.memberId) ?? null;
      let text: string;
      if (newReminder.type === "medication") {
        text = `Prendre ${newReminder.name}${member ? ` — ${member.name}` : ""}`;
      } else if (newReminder.type === "vaccine") {
        text = member
          ? `Vaccin ${deName(member.name)} — rappel ${newReminder.name}`
          : `Vaccin — rappel ${newReminder.name}`;
      } else if (newReminder.type === "checkup") {
        text = member
          ? `Consultation ${deName(member.name)} — ${newReminder.name}`
          : `Consultation — ${newReminder.name}`;
      } else {
        text = member ? `${member.name} — ${newReminder.name}` : newReminder.name;
      }

      const result = await createReminder({
        text,
        triggerAt: triggerDate.toISOString(),
        type: newReminder.type,
        isRecurring: newReminder.type === "vaccine" ? true : newReminder.recurring,
        everyNDays: newReminder.type === "vaccine" ? newReminder.everyNDays : undefined,
        memberId: newReminder.memberId || undefined,
      });

      if (result.success) {
        setNewReminder({ name: "", time: "08:00", type: "medication", recurring: true, memberId: "", everyNDays: 180 });
        setSuccess("Rappel ajouté avec succès");
        await loadReminders();
      } else {
        setError(result.error || "Erreur lors de l'ajout");
      }
    } catch {
      setError("Erreur serveur");
    } finally {
      setSaving(false);
    }
  };

  /* ── Delete reminder ── */
  const handleDelete = async (id: string) => {
    if (!confirm("Supprimer ce rappel ?")) return;
    setError(null);
    try {
      const result = await deleteReminder(id);
      if (result.success) {
        await loadReminders();
      } else {
        setError(result.error || "Erreur lors de la suppression");
      }
    } catch {
      setError("Erreur serveur");
    }
  };

  /* ── Toggle notified ── */
  const handleToggleNotified = async (id: string) => {
    await toggleReminderNotified(id);
    await loadReminders();
  };

  /* ── Profil : PUT /api/health-profile ── */
  const saveProfile = async () => {
    if (!selectedMemberId) return;
    setProfileSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/health-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          memberId: selectedMemberId,
          bloodType: profile.bloodType || null,
          allergies: profile.allergies,
          conditions: profile.conditions,
          doctorName: profile.doctorName || null,
          doctorPhone: profile.doctorPhone || null,
          insurance: profile.insurance || null,
          notes: profile.notes || null,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setProfile((p) => ({ ...p, id: data.profile.id }));
        setSuccess("Profil santé enregistré");
        await loadProfile(selectedMemberId);
      } else {
        setError(data.error || "Erreur lors de l'enregistrement du profil");
      }
    } catch {
      setError("Erreur serveur");
    } finally {
      setProfileSaving(false);
    }
  };

  /* ── Chips allergies / conditions ── */
  const addChip = (kind: "allergies" | "conditions") => {
    const value = (kind === "allergies" ? allergyInput : conditionInput).trim();
    if (!value) return;
    setProfile((p) => ({
      ...p,
      [kind]: p[kind].includes(value) ? p[kind] : [...p[kind], value].slice(0, 30),
    }));
    if (kind === "allergies") setAllergyInput("");
    else setConditionInput("");
  };

  const removeChip = (kind: "allergies" | "conditions", value: string) => {
    setProfile((p) => ({ ...p, [kind]: p[kind].filter((c) => c !== value) }));
  };

  /* ── Documents : upload / open / delete ── */
  const ensureProfileId = async (): Promise<string | null> => {
    if (profile.id) return profile.id;
    if (!selectedMemberId) return null;
    try {
      const res = await fetch("/api/health-profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: selectedMemberId }),
      });
      const data = await res.json();
      if (data.success) {
        setProfile((p) => ({ ...p, id: data.profile.id }));
        return data.profile.id as string;
      }
    } catch {
      // erreurs remontées par l'appelant
    }
    return null;
  };

  const handleUpload = async (file: File) => {
    if (!selectedMemberId) return;
    setError(null);
    setSuccess(null);

    if (file.size > MAX_DOC_BYTES) {
      setError("Fichier trop volumineux (max 5 Mo)");
      return;
    }
    if (!DOC_ACCEPT.split(",").includes(file.type)) {
      setError("Format non autorisé : PDF ou image (JPEG, PNG, WebP) uniquement");
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("read-error"));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(",")[1] ?? "";

      const profileId = await ensureProfileId();
      if (!profileId) {
        setError("Impossible de créer le profil santé");
        return;
      }

      const res = await fetch("/api/health-documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          title: (docUpload.title.trim() || file.name.replace(/\.[^.]+$/, "")).slice(0, 200),
          category: docUpload.category,
          expiresAt: docUpload.expiresAt || null,
          dataBase64: base64,
          mimeType: file.type,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setDocUpload({ title: "", category: "ordonnance", expiresAt: "" });
        setSuccess("Document ajouté");
        await loadProfile(selectedMemberId);
      } else {
        setError(data.error || "Erreur lors de l'ajout du document");
      }
    } catch {
      setError("Erreur serveur lors de l'envoi du fichier");
    } finally {
      setUploading(false);
    }
  };

  const openDocument = async (doc: ProfileDocument) => {
    try {
      const res = await fetch(`/api/health-documents/file?id=${encodeURIComponent(doc.id)}`);
      if (!res.ok) {
        setError("Fichier indisponible");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setError("Erreur lors de l'ouverture du document");
    }
  };

  const handleDeleteDocument = async (doc: ProfileDocument) => {
    if (!confirm(`Supprimer le document « ${doc.title} » ?`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/health-documents?id=${encodeURIComponent(doc.id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.success && selectedMemberId) {
        await loadProfile(selectedMemberId);
      } else {
        setError(data.error || "Erreur lors de la suppression");
      }
    } catch {
      setError("Erreur serveur");
    }
  };

  /* ── Format time ── */
  const formatTime = (isoStr: string) => {
    const d = new Date(isoStr);
    return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (isoStr: string) => {
    const d = new Date(isoStr);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  };

  /* ── Filtered reminders ── */
  const filteredReminders =
    filter === "all" ? reminders : reminders.filter((r) => r.type === filter);

  /* ═══════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════ */

  return (
    <div className="text-foreground">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* ── Header ── */}
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-[#6B46C1]/10 border border-[#6B46C1]/25">
            <Heart className="w-6 h-6 text-[#6B46C1] dark:text-violet-400" />
          </div>
          <div>
            <h2 className="text-xl md:text-2xl font-serif text-foreground">
              Santé &amp; Rappels
            </h2>
            <p className="text-sm text-foreground/75 mt-1">
              Rappels de médicaments, vaccins, profil santé et documents par membre
            </p>
          </div>
        </div>

        {/* ── Sélecteur de membre ── */}
        <div className="bg-card/60 backdrop-blur-xl border border-border rounded-2xl p-4 sm:p-5">
          <div className="flex items-center gap-2 mb-3">
            <Users className="w-4 h-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-semibold text-foreground/85">
              {selectedMember ? (
                <span>
                  Santé de <span className="text-[var(--accent-primary)]">{selectedMember.name}</span>
                </span>
              ) : (
                "Santé de la famille"
              )}
            </h3>
          </div>
          {members.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Aucun membre dans le foyer. Ajoutez des membres depuis la page Famille pour
              personnaliser le carnet santé.
            </p>
          ) : (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
              {members.map((m, idx) => {
                const color = memberColor(idx, m.avatarColor);
                const active = m.id === selectedMemberId;
                return (
                  <button
                    key={m.id}
                    onClick={() => setSelectedMemberId(m.id)}
                    aria-pressed={active}
                    className={`flex items-center gap-2 px-3 py-2 rounded-full border text-sm whitespace-nowrap transition-all min-h-[44px] ${
                      active
                        ? "bg-[#6B46C1]/10 border-[#6B46C1]/40 text-foreground"
                        : "bg-muted/40 border-border text-foreground/75 hover:border-[var(--accent-primary)]/40"
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                      style={{ backgroundColor: `${color}30`, color }}
                    >
                      {m.name.charAt(0).toUpperCase()}
                    </span>
                    {m.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Onglets de section ── */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {([
            { value: "reminders", label: "Rappels", icon: Clock },
            { value: "profile", label: "Profil santé", icon: Droplet },
            { value: "documents", label: "Documents", icon: FileText },
          ] as const).map((tab) => {
            const TabIcon = tab.icon;
            const active = section === tab.value;
            return (
              <button
                key={tab.value}
                onClick={() => setSection(tab.value)}
                aria-pressed={active}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                  active
                    ? "bg-[#6B46C1]/15 text-[#6B46C1] dark:text-violet-300 border border-[#6B46C1]/30"
                    : "bg-muted/50 text-foreground/75 border border-border hover:border-[var(--accent-primary)]/40"
                }`}
              >
                <TabIcon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── Error / Success banners ── */}
        {error && (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}
        {success && (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {success}
          </div>
        )}

        {/* ═════ SECTION RAPPELS ═════ */}
        {section === "reminders" && (
          <>
            {/* ── Stats Row ── */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-card/60 border border-border rounded-xl p-4 text-center">
                <p className="text-2xl font-serif text-foreground">
                  {reminders.filter((r) => r.type === "medication").length}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Médicaments</p>
              </div>
              <div className="bg-card/60 border border-border rounded-xl p-4 text-center">
                <p className="text-2xl font-serif text-violet-400">
                  {reminders.filter((r) => r.type === "vaccine").length}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Vaccins</p>
              </div>
              <div className="bg-card/60 border border-border rounded-xl p-4 text-center">
                <p className="text-2xl font-serif text-emerald-500">
                  {reminders.filter((r) => !r.notified).length}
                </p>
                <p className="text-xs text-muted-foreground mt-1">En attente</p>
              </div>
              <div className="bg-card/60 border border-border rounded-xl p-4 text-center">
                <p className="text-2xl font-serif text-foreground/90">
                  {reminders.filter((r) => r.isRecurring).length}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Récurrents</p>
              </div>
            </div>

            {/* ── Add Form ── */}
            <div className="bg-card/60 backdrop-blur-xl border border-border rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
                <Plus className="w-5 h-5 text-cyan-400" />
                Nouveau rappel
              </h2>

              <div className="grid md:grid-cols-2 gap-4">
                {/* Name */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Nom / Médicament
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Doliprane 1000mg, rappel DTCoq..."
                    value={newReminder.name}
                    onChange={(e) => setNewReminder({ ...newReminder, name: e.target.value })}
                    className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition-all"
                    onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                  />
                </div>

                {/* Member */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Membre concerné
                  </label>
                  <select
                    value={newReminder.memberId}
                    onChange={(e) => setNewReminder({ ...newReminder, memberId: e.target.value })}
                    className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition-all"
                  >
                    <option value="">Toute la famille</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {/* Time */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Heure
                  </label>
                  <input
                    type="time"
                    value={newReminder.time}
                    onChange={(e) => setNewReminder({ ...newReminder, time: e.target.value })}
                    className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-cyan-500/50 focus:ring-1 focus:ring-cyan-500/20 transition-all"
                  />
                </div>

                {/* Recurring toggle / everyNDays pour les vaccins */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Récurrence
                  </label>
                  {newReminder.type === "vaccine" ? (
                    <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-violet-400/30 bg-violet-400/5">
                      <span className="text-sm text-foreground/80 whitespace-nowrap">
                        Tous les
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={newReminder.everyNDays}
                        onChange={(e) =>
                          setNewReminder({
                            ...newReminder,
                            everyNDays: Math.max(1, Math.min(3650, Number(e.target.value) || 1)),
                          })
                        }
                        aria-label="Nombre de jours entre deux rappels de vaccin"
                        className="w-20 bg-card/80 border border-border rounded-lg px-2 py-1.5 text-center text-sm text-foreground focus:outline-none focus:border-violet-400/50"
                      />
                      <span className="text-sm text-foreground/80">jours</span>
                    </div>
                  ) : (
                    <button
                      onClick={() =>
                        setNewReminder({ ...newReminder, recurring: !newReminder.recurring })
                      }
                      className={`flex items-center gap-3 px-4 py-3 rounded-xl border w-full text-sm transition-all ${
                        newReminder.recurring
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-500"
                          : "bg-card/60 border-border text-foreground/75"
                      }`}
                    >
                      {newReminder.recurring ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                      {newReminder.recurring ? "Tous les jours" : "Une seule fois"}
                    </button>
                  )}
                </div>
              </div>

              {/* Type selector */}
              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                  Type
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {REMINDER_TYPES.map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.value}
                        onClick={() =>
                          setNewReminder({ ...newReminder, type: t.value })
                        }
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-all ${
                          newReminder.type === t.value
                            ? "bg-cyan-500/10 border-cyan-500/30 text-[var(--accent-primary)]"
                            : "bg-card/60 border-border text-foreground/75 hover:border-[var(--accent-primary)]/40"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
                {newReminder.type === "vaccine" && (
                  <p className="text-xs text-muted-foreground/80">
                    Ex : 180 jours = rappel tous les 6 mois (rappel de rappel à voix haute).
                  </p>
                )}
              </div>

              {/* Submit */}
              <button
                onClick={handleAdd}
                disabled={saving || !newReminder.name.trim()}
                className="w-full bg-gradient-to-r from-cyan-600 to-cyan-700 hover:from-cyan-500 hover:to-cyan-600 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 transition-all min-h-[48px]"
              >
                {saving ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {saving ? "Ajout en cours..." : "Ajouter le rappel"}
              </button>
            </div>

            {/* ── Filter tabs ── */}
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              <button
                onClick={() => setFilter("all")}
                className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                  filter === "all"
                    ? "bg-cyan-500/20 text-[var(--accent-primary)] border border-cyan-500/30"
                    : "bg-muted/50 text-foreground/75 border border-border hover:border-[var(--accent-primary)]/40"
                }`}
              >
                Tous ({reminders.length})
              </button>
              {REMINDER_TYPES.map((t) => {
                const count = reminders.filter((r) => r.type === t.value).length;
                return (
                  <button
                    key={t.value}
                    onClick={() => setFilter(t.value)}
                    className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition-all ${
                      filter === t.value
                        ? `${t.bg} ${t.color} border border-current/30`
                        : "bg-muted/50 text-foreground/75 border border-border hover:border-[var(--accent-primary)]/40"
                    }`}
                  >
                    {t.label} ({count})
                  </button>
                );
              })}
            </div>

            {/* ── Reminders List ── */}
            <div className="space-y-3">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
                </div>
              ) : filteredReminders.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-muted-foreground">
                  <Pill className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm">
                    {filter === "all"
                      ? "Aucun rappel configuré"
                      : `Aucun rappel de type "${TYPE_LABELS[filter] ?? filter}"`}
                  </p>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    Ajoutez votre premier rappel ci-dessus
                  </p>
                </div>
              ) : (
                filteredReminders.map((reminder) => {
                  const typeInfo = REMINDER_TYPES.find(
                    (t) => t.value === reminder.type
                  );
                  const TypeIcon = typeInfo?.icon ?? Clock;
                  const memberIndex = members.findIndex((m) => m.id === reminder.memberId);
                  const memberFallback =
                    reminder.memberAvatarColor || memberColor(Math.max(memberIndex, 0));

                  return (
                    <div
                      key={reminder.id}
                      className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                        reminder.notified
                          ? "bg-card/40 border-border opacity-60"
                          : "bg-card/60 border-border hover:border-[var(--accent-primary)]/40"
                      }`}
                    >
                      {/* Left: icon + info */}
                      <div className="flex items-center gap-4 min-w-0">
                        <div
                          className={`p-2.5 rounded-xl shrink-0 ${
                            typeInfo?.bg ?? "bg-slate-500/10"
                          }`}
                        >
                          <TypeIcon
                            className={`w-5 h-5 ${
                              typeInfo?.color ?? "text-foreground/75"
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`font-medium text-foreground truncate ${
                              reminder.notified ? "line-through text-foreground/75" : ""
                            }`}
                          >
                            {reminder.text}
                          </p>
                          <div className="flex items-center gap-3 mt-1 flex-wrap">
                            <span className="text-xs text-foreground/75 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatTime(reminder.triggerAt)}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {formatDate(reminder.triggerAt)}
                            </span>
                            {reminder.isRecurring && (
                              <span className="text-xs text-emerald-400/70">
                                {reminder.recurrenceRule === "everyN" && reminder.everyNDays
                                  ? `Tous les ${reminder.everyNDays} jours`
                                  : "Quotidien"}
                              </span>
                            )}
                            {reminder.memberName && (
                              <span className="text-xs inline-flex items-center gap-1.5">
                                <span
                                  className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold"
                                  style={{
                                    backgroundColor: `${memberFallback}30`,
                                    color: memberFallback,
                                  }}
                                >
                                  {reminder.memberName.charAt(0).toUpperCase()}
                                </span>
                                <span className="text-foreground/75">{reminder.memberName}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: actions */}
                      <div className="flex items-center gap-1 shrink-0 ml-3">
                        {/* Toggle notified */}
                        <button
                          onClick={() => handleToggleNotified(reminder.id)}
                          className={`p-2 rounded-lg transition-colors ${
                            reminder.notified
                              ? "text-emerald-400 hover:bg-emerald-400/10"
                              : "text-muted-foreground hover:bg-muted/50"
                          }`}
                          aria-label={
                            reminder.notified
                              ? "Marquer comme non fait"
                              : "Marquer comme fait"
                          }
                          title={
                            reminder.notified
                              ? "Marquer comme non fait"
                              : "Marquer comme fait"
                          }
                        >
                          {reminder.notified ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Circle className="w-4 h-4" />
                          )}
                        </button>

                        {/* Delete */}
                        <button
                          onClick={() => handleDelete(reminder.id)}
                          className="p-2 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-400/10 transition-colors"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* ── Info section ── */}
            <div className="bg-card/40 border border-border rounded-2xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-foreground/75 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                Informations
              </h3>
              <ul className="space-y-2 text-xs text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400/50 mt-0.5">•</span>
                  Les rappels médicamenteux sont notifiés avec un ton bienveillant sur la tablette.
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400/50 mt-0.5">•</span>
                  Les rappels récurrents se déclenchent chaque jour à l&apos;heure configurée ;
                  les rappels de vaccin reviennent tous les N jours choisis.
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400/50 mt-0.5">•</span>
                  Vous pouvez aussi créer des rappels par commande vocale : &quot;Maison, rappelle-moi de...&quot;
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-cyan-400/50 mt-0.5">•</span>
                  Le bouton d&apos;urgence sur la tablette permet d&apos;alerter directement l&apos;hôte par WhatsApp.
                </li>
              </ul>
            </div>
          </>
        )}

        {/* ═════ SECTION PROFIL SANTÉ ═════ */}
        {section === "profile" && (
          <div className="bg-card/60 backdrop-blur-xl border border-border rounded-2xl p-6 space-y-5">
            <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
              <Droplet className="w-5 h-5 text-[#6B46C1] dark:text-violet-400" />
              Profil santé {selectedMember ? `— ${selectedMember.name}` : ""}
            </h2>

            {!selectedMember ? (
              <p className="text-sm text-muted-foreground">
                Sélectionnez un membre ci-dessus pour consulter son profil santé.
              </p>
            ) : profileLoading ? (
              <div className="flex items-center justify-center py-10">
                <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
              </div>
            ) : (
              <div className="space-y-5">
                {/* Groupe sanguin + médecin */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                      Groupe sanguin
                    </label>
                    <select
                      value={profile.bloodType ?? ""}
                      onChange={(e) =>
                        setProfile({ ...profile, bloodType: e.target.value || null })
                      }
                      className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                    >
                      <option value="">Non renseigné</option>
                      {BLOOD_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                      Mutuelle / Assurance
                    </label>
                    <input
                      type="text"
                      placeholder="Ex : CNAM, AXA Santé..."
                      value={profile.insurance ?? ""}
                      onChange={(e) => setProfile({ ...profile, insurance: e.target.value })}
                      className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                    />
                  </div>
                </div>

                {/* Allergies */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Allergies
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Ex : arachide, pénicilline..."
                      value={allergyInput}
                      onChange={(e) => setAllergyInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addChip("allergies"))}
                      className="flex-1 bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                    />
                    <button
                      onClick={() => addChip("allergies")}
                      className="px-4 py-3 rounded-xl bg-[#6B46C1]/15 text-[#6B46C1] dark:text-violet-300 border border-[#6B46C1]/30 text-sm font-medium hover:bg-[#6B46C1]/25 transition-all min-h-[48px]"
                      aria-label="Ajouter l'allergie"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {profile.allergies.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {profile.allergies.map((a) => (
                        <span
                          key={a}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500/10 border border-red-500/25 text-xs text-red-300"
                        >
                          {a}
                          <button
                            onClick={() => removeChip("allergies", a)}
                            aria-label={`Retirer l'allergie ${a}`}
                            className="rounded-full hover:bg-red-500/20 p-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Maladies chroniques */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Maladies chroniques
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Ex : asthme, diabète type 1..."
                      value={conditionInput}
                      onChange={(e) => setConditionInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addChip("conditions"))}
                      className="flex-1 bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                    />
                    <button
                      onClick={() => addChip("conditions")}
                      className="px-4 py-3 rounded-xl bg-[#6B46C1]/15 text-[#6B46C1] dark:text-violet-300 border border-[#6B46C1]/30 text-sm font-medium hover:bg-[#6B46C1]/25 transition-all min-h-[48px]"
                      aria-label="Ajouter la maladie chronique"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  {profile.conditions.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {profile.conditions.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300"
                        >
                          {c}
                          <button
                            onClick={() => removeChip("conditions", c)}
                            aria-label={`Retirer ${c}`}
                            className="rounded-full hover:bg-amber-500/20 p-0.5"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Médecin traitant */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                      Médecin traitant
                    </label>
                    <input
                      type="text"
                      placeholder="Ex : Dr Ndiaye"
                      value={profile.doctorName ?? ""}
                      onChange={(e) => setProfile({ ...profile, doctorName: e.target.value })}
                      className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                      Téléphone du médecin
                    </label>
                    {profile.doctorPhone ? (
                      <a
                        href={`tel:${profile.doctorPhone.replace(/\s+/g, "")}`}
                        className="flex items-center gap-2 px-4 py-3 rounded-xl border border-teal-400/30 bg-teal-400/5 text-teal-400 text-sm font-medium hover:bg-teal-400/10 transition-all min-h-[48px]"
                      >
                        <Phone className="w-4 h-4" />
                        {profile.doctorPhone}
                      </a>
                    ) : (
                      <input
                        type="tel"
                        placeholder="Ex : +221 77 123 45 67"
                        value={profile.doctorPhone ?? ""}
                        onChange={(e) => setProfile({ ...profile, doctorPhone: e.target.value })}
                        className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                      />
                    )}
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                    Notes libres
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Informations utiles : traitement en cours, contacts d'urgence..."
                    value={profile.notes ?? ""}
                    onChange={(e) => setProfile({ ...profile, notes: e.target.value })}
                    className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all resize-y"
                  />
                </div>

                {/* Save */}
                <button
                  onClick={saveProfile}
                  disabled={profileSaving}
                  className="w-full bg-gradient-to-r from-[#6B46C1] to-[#5a3aa6] hover:from-[#7c55d4] hover:to-[#6B46C1] disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 transition-all min-h-[48px]"
                >
                  {profileSaving ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {profileSaving ? "Enregistrement..." : "Enregistrer le profil santé"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ═════ SECTION DOCUMENTS ═════ */}
        {section === "documents" && (
          <div className="space-y-4">
            {/* Upload */}
            <div className="bg-card/60 backdrop-blur-xl border border-border rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
                <Upload className="w-5 h-5 text-[#6B46C1] dark:text-violet-400" />
                Ajouter un document {selectedMember ? `— ${selectedMember.name}` : ""}
              </h2>

              {!selectedMember ? (
                <p className="text-sm text-muted-foreground">
                  Sélectionnez un membre ci-dessus pour lui associer des documents.
                </p>
              ) : (
                <>
                  <div className="grid md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                        Titre
                      </label>
                      <input
                        type="text"
                        placeholder="Ex : Ordonnance septembre"
                        value={docUpload.title}
                        onChange={(e) => setDocUpload({ ...docUpload, title: e.target.value })}
                        className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                        Catégorie
                      </label>
                      <select
                        value={docUpload.category}
                        onChange={(e) => setDocUpload({ ...docUpload, category: e.target.value })}
                        className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                      >
                        {DOC_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-medium text-foreground/75 uppercase tracking-wider">
                        Expire le (optionnel)
                      </label>
                      <input
                        type="date"
                        value={docUpload.expiresAt}
                        onChange={(e) => setDocUpload({ ...docUpload, expiresAt: e.target.value })}
                        className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-foreground focus:outline-none focus:border-[#6B46C1]/50 focus:ring-1 focus:ring-[#6B46C1]/20 transition-all"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-center gap-2 w-full rounded-xl border border-dashed border-[#6B46C1]/40 bg-[#6B46C1]/5 px-4 py-4 text-sm font-medium text-[#6B46C1] dark:text-violet-300 cursor-pointer hover:bg-[#6B46C1]/10 transition-all min-h-[48px]">
                    {uploading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Upload className="w-4 h-4" />
                    )}
                    {uploading
                      ? "Envoi en cours..."
                      : "Choisir un fichier (PDF ou image, max 5 Mo)"}
                    <input
                      type="file"
                      accept={DOC_ACCEPT}
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUpload(f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </>
              )}
            </div>

            {/* Liste */}
            <div className="bg-card/60 backdrop-blur-xl border border-border rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#6B46C1] dark:text-violet-400" />
                Documents {selectedMember ? `de ${selectedMember.name}` : ""}
                <span className="text-xs text-muted-foreground font-sans font-normal">
                  ({documents.length})
                </span>
              </h2>

              {!selectedMember ? (
                <p className="text-sm text-muted-foreground">
                  Aucun membre sélectionné.
                </p>
              ) : profileLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                </div>
              ) : documents.length === 0 ? (
                <div className="flex flex-col items-center py-10 text-muted-foreground">
                  <FileText className="w-10 h-10 mb-3 opacity-30" />
                  <p className="text-sm">Aucun document pour ce membre</p>
                  <p className="text-xs text-muted-foreground/70 mt-1">
                    Ajoutez une ordonnance, une analyse ou un rapport de vaccination
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {documents.map((doc) => {
                    const cat = DOC_CATEGORIES.find((c) => c.value === doc.category);
                    const CatIcon = cat?.icon ?? FileText;
                    const expiry = expiryInfo(doc.expiresAt);
                    return (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 p-4 rounded-xl border border-border bg-card/60 hover:border-[var(--accent-primary)]/40 transition-all"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`p-2.5 rounded-xl shrink-0 ${cat?.bg ?? "bg-slate-500/10"}`}>
                            <CatIcon className={`w-5 h-5 ${cat?.color ?? "text-foreground/75"}`} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">{doc.title}</p>
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted/60 border border-border text-muted-foreground">
                                {DOC_CATEGORY_LABELS[doc.category] ?? doc.category}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                Ajouté le {formatDate(doc.createdAt)}
                              </span>
                              {expiry && (
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full border ${expiry.className}`}
                                >
                                  {expiry.label}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => openDocument(doc)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-[var(--accent-primary)] hover:bg-muted/50 transition-colors"
                            aria-label={`Ouvrir le document ${doc.title}`}
                            title="Ouvrir"
                          >
                            <ExternalLink className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteDocument(doc)}
                            className="p-2 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-400/10 transition-colors"
                            aria-label={`Supprimer le document ${doc.title}`}
                            title="Supprimer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
