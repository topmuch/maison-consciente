'use client';

/* ═══════════════════════════════════════════════════════════════
   CARNET SANTÉ FAMILIAL — onglet Santé de la page Famille

   Vue compacte par membre : cartes avec badges (groupe sanguin,
   allergies, documents, prochain vaccin). Un clic ouvre le détail :
   profil, rappels vaccins/médicaments du membre et documents
   partagés (ouverture authentifiée, suppression, ajout).
   Réutilise les API /api/health-profile, /api/health-documents
   et /api/reminders.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import {
  Droplet,
  FileBarChart,
  FileText,
  FlaskConical,
  HeartPulse,
  Loader2,
  Pill,
  Plus,
  ShieldAlert,
  Syringe,
  Trash2,
  ExternalLink,
  ClipboardList,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

/* ── Types ── */
interface BookMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
}

interface BookDocument {
  id: string;
  title: string;
  category: string;
  mediaItemId: string;
  expiresAt: string | null;
  createdAt: string;
}

interface BookProfile {
  id: string;
  bloodType: string | null;
  allergies: string[];
  conditions: string[];
  doctorName: string | null;
  doctorPhone: string | null;
  insurance: string | null;
  notes: string | null;
}

interface BookEntry {
  member: BookMember;
  profile: BookProfile | null;
  documentsCount: number;
  documents: BookDocument[];
  nextVaccine: { triggerAt: string; text: string } | null;
}

interface MemberReminder {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  everyNDays: number | null;
  notified: boolean;
  memberId: string | null;
}

const DOC_CATEGORIES = [
  { value: 'ordonnance', label: 'Ordonnance', icon: ClipboardList, color: 'text-violet-400', bg: 'bg-violet-400/10' },
  { value: 'vaccin', label: 'Vaccin', icon: Syringe, color: 'text-teal-400', bg: 'bg-teal-400/10' },
  { value: 'analyse', label: 'Analyse', icon: FlaskConical, color: 'text-amber-400', bg: 'bg-amber-400/10' },
  { value: 'rapport', label: 'Rapport', icon: FileBarChart, color: 'text-emerald-400', bg: 'bg-emerald-400/10' },
  { value: 'autre', label: 'Autre', icon: FileText, color: 'text-muted-foreground', bg: 'bg-slate-400/10' },
] as const;

const AVATAR_FALLBACK = ['#6B46C1', '#22e3c0', '#d4a853', '#e879a0', '#3ec98e', '#c084fc'];

const MAX_DOC_BYTES = 5 * 1024 * 1024;
const DOC_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

/* ── Helpers ── */
function avatarColor(index: number, fallback?: string | null): string {
  return fallback || AVATAR_FALLBACK[index % AVATAR_FALLBACK.length];
}

function formatDateFr(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function expiryBadge(expiresAt: string | null): { label: string; className: string } | null {
  if (!expiresAt) return null;
  const d = new Date(expiresAt);
  if (Number.isNaN(d.getTime())) return null;
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
  const label = formatDateFr(expiresAt);
  if (days < 0) return { label: `Expiré le ${label}`, className: 'bg-red-500/15 text-red-400 border-red-500/30' };
  if (days <= 30) return { label: `Expire le ${label}`, className: 'bg-amber-500/15 text-amber-400 border-amber-500/30' };
  return null;
}

export function HealthBook() {
  const [entries, setEntries] = useState<BookEntry[]>([]);
  const [reminders, setReminders] = useState<MemberReminder[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<string>('ordonnance');

  /* ── Chargement du carnet + des rappels du foyer ── */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileRes, remindersRes] = await Promise.all([
        fetch('/api/health-profile'),
        fetch('/api/reminders'),
      ]);
      const profileData = await profileRes.json();
      if (profileData.success && Array.isArray(profileData.profiles)) {
        setEntries(profileData.profiles as BookEntry[]);
      } else {
        setError(profileData.error || 'Erreur lors du chargement du carnet santé');
      }
      try {
        const remindersData = await remindersRes.json();
        if (remindersData.success && Array.isArray(remindersData.reminders)) {
          setReminders(remindersData.reminders as MemberReminder[]);
        }
      } catch {
        // rappels indisponibles : la liste reste vide
      }
    } catch {
      setError('Erreur de connexion au serveur');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ── Rappels santé du membre (vaccins + médicaments + consultations) ── */
  const memberReminders = (memberId: string): MemberReminder[] =>
    reminders
      .filter(
        (r) =>
          r.memberId === memberId &&
          (r.type === 'vaccine' || r.type === 'medication' || r.type === 'checkup'),
      )
      .sort((a, b) => new Date(a.triggerAt).getTime() - new Date(b.triggerAt).getTime());

  /* ── Ouverture authentifiée d'un document ── */
  const openDocument = async (doc: BookDocument) => {
    setActionError(null);
    try {
      const res = await fetch(`/api/health-documents/file?id=${encodeURIComponent(doc.id)}`);
      if (!res.ok) {
        setActionError('Fichier indisponible');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setActionError("Erreur lors de l'ouverture du document");
    }
  };

  /* ── Suppression d'un document (confirmée) ── */
  const deleteDocument = async (doc: BookDocument) => {
    if (!confirm(`Supprimer le document « ${doc.title} » ?`)) return;
    setActionError(null);
    try {
      const res = await fetch(`/api/health-documents?id=${encodeURIComponent(doc.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        await load();
      } else {
        setActionError(data.error || 'Erreur lors de la suppression');
      }
    } catch {
      setActionError('Erreur serveur');
    }
  };

  /* ── Ajout de document sur le membre déplié ── */
  const uploadDocument = async (file: File, memberId: string) => {
    setActionError(null);
    if (file.size > MAX_DOC_BYTES) {
      setActionError('Fichier trop volumineux (max 5 Mo)');
      return;
    }
    if (!DOC_ACCEPT.split(',').includes(file.type)) {
      setActionError('Format non autorisé : PDF ou image (JPEG, PNG, WebP) uniquement');
      return;
    }
    setUploading(true);
    try {
      // Garantit l'existence du profil (upsert vide si absent)
      const putRes = await fetch('/api/health-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId }),
      });
      const putData = await putRes.json();
      if (!putData.success) {
        setActionError(putData.error || 'Profil santé indisponible');
        return;
      }
      const profileId = putData.profile.id as string;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('read-error'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.split(',')[1] ?? '';

      const res = await fetch('/api/health-documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileId,
          title: file.name.replace(/\.[^.]+$/, '').slice(0, 200) || 'Document santé',
          category: uploadCategory,
          dataBase64: base64,
          mimeType: file.type,
        }),
      });
      const data = await res.json();
      if (data.success) {
        await load();
      } else {
        setActionError(data.error || "Erreur lors de l'ajout du document");
      }
    } catch {
      setActionError('Erreur serveur lors de l\u2019envoi du fichier');
    } finally {
      setUploading(false);
    }
  };

  /* ═══════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════ */

  return (
    <section aria-labelledby="health-book-title" className="mt-6">
      <Card className="backdrop-blur-xl bg-card/60 border border-border rounded-2xl overflow-hidden">
        <CardContent className="p-4 sm:p-6">
          {/* ── En-tête ── */}
          <div className="flex items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#6B46C1]/15 flex items-center justify-center shrink-0">
                <HeartPulse className="w-4.5 h-4.5 text-[#6B46C1] dark:text-violet-300" />
              </div>
              <div className="min-w-0">
                <h2 id="health-book-title" className="text-sm sm:text-base font-semibold text-foreground">
                  Carnet santé familial
                </h2>
                <p className="text-[11px] sm:text-xs text-muted-foreground/70">
                  Profil, vaccins et documents partagés de chaque membre
                </p>
              </div>
            </div>
            <button
              onClick={load}
              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
              aria-label="Actualiser le carnet santé"
              title="Actualiser"
            >
              <Loader2 className={`w-4 h-4 ${loading ? 'animate-spin text-[#00e5d0]' : ''}`} />
            </button>
          </div>

          {/* ── États de chargement / erreur / vide ── */}
          {loading && entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3">
              <Loader2 className="w-6 h-6 text-[#00e5d0] animate-spin" />
              <span className="text-xs text-muted-foreground/70">Chargement du carnet santé…</span>
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              Ajoutez des membres à votre famille pour créer leur carnet santé.
            </p>
          ) : (
            <>
              {actionError && (
                <div className="mb-4 flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {actionError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {entries.map((entry, idx) => {
                  const member = entry.member;
                  const color = avatarColor(idx, member.avatarColor);
                  const expanded = expandedId === member.id;
                  const docs = entry.documents ?? [];
                  const raps = memberReminders(member.id);
                  const nextVaccine = entry.nextVaccine;

                  return (
                    <div
                      key={member.id}
                      className={`rounded-2xl border transition-colors ${
                        expanded
                          ? 'border-[#6B46C1]/40 bg-[#6B46C1]/[0.04] md:col-span-2 xl:col-span-3'
                          : 'border-border bg-card/40 hover:border-[var(--accent-primary)]/40'
                      }`}
                    >
                      {/* ── Carte résumé (clic → détail) ── */}
                      <button
                        onClick={() => setExpandedId(expanded ? null : member.id)}
                        aria-expanded={expanded}
                        className="w-full text-left p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6B46C1]/40 rounded-2xl"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0"
                            style={{ backgroundColor: `${color}30`, color }}
                          >
                            {member.name.charAt(0).toUpperCase()}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-semibold text-foreground truncate">
                                {member.name}
                              </h3>
                              <Badge
                                variant="outline"
                                className="text-[9px] px-1.5 py-0 border rounded-full border-border text-muted-foreground/80"
                              >
                                {member.role}
                              </Badge>
                            </div>

                            {/* Badges compacts */}
                            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                              {entry.profile?.bloodType ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#6B46C1]/10 border border-[#6B46C1]/25 text-[10px] text-violet-400 dark:text-violet-300">
                                  <Droplet className="w-3 h-3" />
                                  {entry.profile.bloodType}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted/50 border border-border text-[10px] text-muted-foreground/60">
                                  <Droplet className="w-3 h-3" />
                                  Groupe ?
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20 text-[10px] text-red-300">
                                <ShieldAlert className="w-3 h-3" />
                                {entry.profile?.allergies.length ?? 0} allergie(s)
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-500/10 border border-teal-500/20 text-[10px] text-teal-400">
                                <FileText className="w-3 h-3" />
                                {docs.length} doc(s)
                              </span>
                              {nextVaccine && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-500/10 border border-violet-500/25 text-[10px] text-violet-400 dark:text-violet-300">
                                  <Syringe className="w-3 h-3" />
                                  Vaccin : {formatDateFr(nextVaccine.triggerAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </button>

                      {/* ── Détail du membre ── */}
                      {expanded && (
                        <div className="px-4 pb-4 pt-1 border-t border-border/60 space-y-5">
                          {/* Profil */}
                          <div>
                            <h4 className="text-xs font-semibold text-foreground/80 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                              <Droplet className="w-3.5 h-3.5 text-[#6B46C1] dark:text-violet-300" />
                              Profil santé
                            </h4>
                            {entry.profile ? (
                              <div className="grid sm:grid-cols-2 gap-2 text-xs">
                                <p className="text-muted-foreground">
                                  <span className="text-foreground/80">Groupe sanguin : </span>
                                  {entry.profile.bloodType || 'non renseigné'}
                                </p>
                                <p className="text-muted-foreground">
                                  <span className="text-foreground/80">Médecin : </span>
                                  {entry.profile.doctorName || 'non renseigné'}
                                  {entry.profile.doctorPhone && (
                                    <a
                                      href={`tel:${entry.profile.doctorPhone.replace(/\s+/g, '')}`}
                                      className="text-teal-400 hover:underline ml-1"
                                    >
                                      {entry.profile.doctorPhone}
                                    </a>
                                  )}
                                </p>
                                <p className="text-muted-foreground sm:col-span-2">
                                  <span className="text-foreground/80">Allergies : </span>
                                  {entry.profile.allergies.length > 0
                                    ? entry.profile.allergies.join(', ')
                                    : 'aucune'}
                                </p>
                                <p className="text-muted-foreground sm:col-span-2">
                                  <span className="text-foreground/80">Maladies chroniques : </span>
                                  {entry.profile.conditions.length > 0
                                    ? entry.profile.conditions.join(', ')
                                    : 'aucune'}
                                </p>
                                {entry.profile.insurance && (
                                  <p className="text-muted-foreground sm:col-span-2">
                                    <span className="text-foreground/80">Mutuelle : </span>
                                    {entry.profile.insurance}
                                  </p>
                                )}
                                {entry.profile.notes && (
                                  <p className="text-muted-foreground sm:col-span-2 italic">
                                    {entry.profile.notes}
                                  </p>
                                )}
                                <p className="text-[10px] text-muted-foreground/60 sm:col-span-2">
                                  Modifier le profil complet : Dashboard → Maison → Santé
                                </p>
                              </div>
                            ) : (
                              <p className="text-xs text-muted-foreground">
                                Profil non renseigné — modifiable via le module Maison → Santé.
                              </p>
                            )}
                          </div>

                          {/* Rappels vaccins / médicaments du membre */}
                          <div>
                            <h4 className="text-xs font-semibold text-foreground/80 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#00e5d0]" />
                              Rappels vaccins &amp; médicaments
                            </h4>
                            {raps.length === 0 ? (
                              <p className="text-xs text-muted-foreground">
                                Aucun rappel santé ciblé sur ce membre.
                              </p>
                            ) : (
                              <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                                {raps.map((r) => {
                                  const isVaccine = r.type === 'vaccine';
                                  return (
                                    <li
                                      key={r.id}
                                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border border-border ${
                                        r.notified ? 'opacity-60' : ''
                                      }`}
                                    >
                                      <span
                                        className={`p-1.5 rounded-lg shrink-0 ${
                                          isVaccine
                                            ? 'bg-violet-500/10 text-violet-400'
                                            : 'bg-red-500/10 text-red-400'
                                        }`}
                                      >
                                        {isVaccine ? (
                                          <Syringe className="w-3.5 h-3.5" />
                                        ) : (
                                          <Pill className="w-3.5 h-3.5" />
                                        )}
                                      </span>
                                      <span className="flex-1 min-w-0 text-xs text-foreground truncate">
                                        {r.text}
                                      </span>
                                      <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0">
                                        {formatDateFr(r.triggerAt)}
                                      </span>
                                      {r.isRecurring && r.recurrenceRule === 'everyN' && r.everyNDays && (
                                        <Badge
                                          variant="outline"
                                          className="text-[9px] px-1.5 py-0 border-violet-500/25 text-violet-400 dark:text-violet-300 rounded-full shrink-0"
                                        >
                                          tous les {r.everyNDays} j
                                        </Badge>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>

                          {/* Documents */}
                          <div>
                            <h4 className="text-xs font-semibold text-foreground/80 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-[#00e5d0]" />
                              Documents ({docs.length})
                            </h4>
                            {docs.length === 0 ? (
                              <p className="text-xs text-muted-foreground mb-2">
                                Aucun document partagé pour ce membre.
                              </p>
                            ) : (
                              <ul className="space-y-2 max-h-48 overflow-y-auto pr-1 mb-2">
                                {docs.map((doc) => {
                                  const cat = DOC_CATEGORIES.find((c) => c.value === doc.category);
                                  const CatIcon = cat?.icon ?? FileText;
                                  const expiry = expiryBadge(doc.expiresAt);
                                  return (
                                    <li
                                      key={doc.id}
                                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border"
                                    >
                                      <span
                                        className={`p-1.5 rounded-lg shrink-0 ${cat?.bg ?? 'bg-slate-500/10'}`}
                                      >
                                        <CatIcon
                                          className={`w-3.5 h-3.5 ${cat?.color ?? 'text-muted-foreground'}`}
                                        />
                                      </span>
                                      <span className="flex-1 min-w-0">
                                        <span className="block text-xs text-foreground truncate">
                                          {doc.title}
                                        </span>
                                        <span className="flex items-center gap-2">
                                          <span className="text-[10px] text-muted-foreground">
                                            {formatDateFr(doc.createdAt)}
                                          </span>
                                          {expiry && (
                                            <span
                                              className={`text-[9px] px-1.5 rounded-full border ${expiry.className}`}
                                            >
                                              {expiry.label}
                                            </span>
                                          )}
                                        </span>
                                      </span>
                                      <button
                                        onClick={() => openDocument(doc)}
                                        className="p-1.5 rounded-lg text-muted-foreground hover:text-[var(--accent-primary)] hover:bg-muted/50 transition-colors"
                                        aria-label={`Ouvrir le document ${doc.title}`}
                                        title="Ouvrir"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={() => deleteDocument(doc)}
                                        className="p-1.5 rounded-lg text-muted-foreground hover:text-red-400 hover:bg-red-400/10 transition-colors"
                                        aria-label={`Supprimer le document ${doc.title}`}
                                        title="Supprimer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}

                            {/* Ajout compact : catégorie + fichier */}
                            <div className="flex items-center gap-2 flex-wrap">
                              <select
                                value={uploadCategory}
                                onChange={(e) => setUploadCategory(e.target.value)}
                                aria-label="Catégorie du document à ajouter"
                                className="bg-card/60 border border-border rounded-lg px-2 py-2 text-xs text-foreground focus:outline-none focus:border-[#6B46C1]/50"
                              >
                                {DOC_CATEGORIES.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-[#6B46C1]/40 bg-[#6B46C1]/5 text-xs font-medium text-[#6B46C1] dark:text-violet-300 cursor-pointer hover:bg-[#6B46C1]/10 transition-colors min-h-[40px]">
                                {uploading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                {uploading ? 'Envoi…' : 'Ajouter un fichier'}
                                <input
                                  type="file"
                                  accept={DOC_ACCEPT}
                                  className="sr-only"
                                  disabled={uploading}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) void uploadDocument(f, member.id);
                                    e.currentTarget.value = '';
                                  }}
                                />
                              </label>
                              <span className="text-[10px] text-muted-foreground/60">
                                PDF ou image, max 5 Mo
                              </span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
