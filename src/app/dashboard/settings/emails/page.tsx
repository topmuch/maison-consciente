"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Mail,
  CheckCircle2,
  RefreshCw,
  Send,
  Server,
  Clock,
  Users,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

/* ═══════════════════════════════════════════════════════
   EMAIL SETTINGS PAGE (SaaS)

   Chaque compte configure son serveur d'envoi :
   • Gmail (mot de passe d'application)
   • Brevo (300 emails/jour gratuits)
   • Autre SMTP
   Repli automatique sur le serveur de la plateforme si le
   foyer n'a rien configuré. Fréquence : immédiat + résumé du soir.
   ═══════════════════════════════════════════════════════ */

interface EmailSettingsResponse {
  success: boolean;
  settings: {
    enabled: boolean;
    provider: "gmail" | "brevo" | "custom";
    email: string;
    fromName: string;
    immediate: boolean;
    summary: boolean;
    weeklyReport: boolean;
    hasPassword: boolean;
    lastSummaryAt: string | null;
    lastWeeklyAt: string | null;
  };
  status: { ready: boolean; source: "household" | "global" | "env" | "none"; label: string };
  ownerEmail: string | null;
  householdName: string;
  members: Array<{
    id: string;
    name: string;
    email: string | null;
    notifyMode: "all" | "summary" | "none";
  }>;
  presets: Record<string, { label: string; host: string; port: number; secure: boolean; hint: string }>;
}

const MODE_LABELS: Record<string, string> = {
  all: "Reçoit tout",
  summary: "Résumé du soir uniquement",
  none: "Aucun email",
};

export default function EmailSettingsPage() {
  const [data, setData] = useState<EmailSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [password, setPassword] = useState("");
  const [draft, setDraft] = useState({
    enabled: false,
    provider: "gmail" as "gmail" | "brevo" | "custom",
    email: "",
    fromName: "",
    immediate: true,
    summary: true,
    weeklyReport: true,
    customHost: "",
    customPort: 587,
    customSecure: false,
  });

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/household/email-settings");
      if (!res.ok) throw new Error("load failed");
      const d: EmailSettingsResponse = await res.json();
      setData(d);
      setDraft({
        enabled: d.settings.enabled,
        provider: d.settings.provider,
        email: d.settings.email,
        fromName: d.settings.fromName,
        immediate: d.settings.immediate,
        summary: d.settings.summary,
        weeklyReport: d.settings.weeklyReport,
        customHost: "",
        customPort: 587,
        customSecure: false,
      });
    } catch {
      toast.error("Impossible de charger les réglages email");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        enabled: draft.enabled,
        provider: draft.provider,
        email: draft.email.trim().toLowerCase(),
        fromName: draft.fromName.trim(),
        immediate: draft.immediate,
        summary: draft.summary,
        weeklyReport: draft.weeklyReport,
      };
      if (draft.provider === "custom") {
        body.host = draft.customHost.trim();
        body.port = draft.customPort;
        body.secure = draft.customSecure;
      }
      if (password.trim()) body.newPassword = password.trim();

      const res = await fetch("/api/household/email-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || "save failed");
      setPassword("");
      toast.success("Réglages email enregistrés");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur d'enregistrement");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/household/email-settings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok || !d.success) throw new Error(d.error || "test failed");
      toast.success(`Email de test envoyé — vérifiez votre boîte (${data?.ownerEmail ?? ""})`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Échec de l'envoi de test");
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-transparent flex items-center justify-center">
        <RefreshCw className="w-8 h-8 text-cyan-400 animate-spin" />
      </div>
    );
  }

  const preset = data?.presets?.[draft.provider];
  const sourceReady = data?.status.ready ?? false;
  const ownServerReady = draft.enabled && draft.email && (draft.provider !== "custom" || draft.customHost) && (data?.settings.hasPassword || password.trim());

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* ── En-tête ── */}
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <Mail className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Emails du foyer</h1>
            <p className="text-sm text-foreground/75 mt-1">
              Alertes, checklist de nuit, ménage — envoyés à votre famille
            </p>
          </div>
        </div>

        {/* ── Statut ── */}
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            sourceReady
              ? "border-emerald-500/30 bg-emerald-500/10"
              : "border-amber-500/30 bg-amber-500/10"
          }`}
        >
          {sourceReady ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="text-sm">
            <p className="font-semibold">
              {sourceReady ? "Envoi d'emails opérationnel" : "Email non configuré"}
            </p>
            <p className="text-foreground/70 mt-0.5">
              {sourceReady
                ? `Serveur actif : ${data?.status.label}`
                : "Configurez votre serveur ci-dessous (Gmail ou Brevo en 1 minute) pour recevoir les notifications."}
            </p>
          </div>
        </div>

        {/* ── Serveur d'envoi ── */}
        <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
            <Server className="w-5 h-5 text-cyan-400" />
            Serveur d'envoi
          </h2>

          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Utiliser mon propre serveur</p>
              <p className="text-xs text-foreground/60">
                Sinon, le serveur de la plateforme est utilisé automatiquement.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.enabled}
              onClick={() => setDraft((p) => ({ ...p, enabled: !p.enabled }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                draft.enabled ? "bg-cyan-500" : "bg-muted"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                  draft.enabled ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>

          {draft.enabled && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-3 gap-2">
                {(["gmail", "brevo", "custom"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, provider: p }))}
                    className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                      draft.provider === p
                        ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300"
                        : "border-border bg-muted/40 text-foreground/70 hover:bg-muted/70"
                    }`}
                  >
                    {data?.presets?.[p]?.label ?? p}
                  </button>
                ))}
              </div>
              {preset && <p className="text-xs text-foreground/60">{preset.hint}</p>}

              {draft.provider === "custom" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-foreground/60">Hôte SMTP</label>
                    <input
                      type="text"
                      value={draft.customHost}
                      onChange={(e) => setDraft((p) => ({ ...p, customHost: e.target.value }))}
                      placeholder="smtp.exemple.com"
                      className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-foreground/60">Port</label>
                    <input
                      type="number"
                      value={draft.customPort}
                      onChange={(e) => setDraft((p) => ({ ...p, customPort: Number(e.target.value) || 587 }))}
                      className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    />
                  </div>
                  <label className="col-span-2 flex items-center gap-2 text-sm text-foreground/70">
                    <input
                      type="checkbox"
                      checked={draft.customSecure}
                      onChange={(e) => setDraft((p) => ({ ...p, customSecure: e.target.checked }))}
                      className="h-4 w-4 accent-cyan-500"
                    />
                    Connexion TLS directe (port 465)
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-foreground/60">Votre adresse email</label>
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft((p) => ({ ...p, email: e.target.value }))}
                    placeholder={draft.provider === "gmail" ? "vous@gmail.com" : "vous@exemple.com"}
                    className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-foreground/60">
                    Mot de passe / clé {data?.settings.hasPassword ? "(déjà enregistré — laisser vide pour conserver)" : ""}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={data?.settings.hasPassword ? "••••••••" : "mot de passe d'application"}
                    className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-foreground/60">
                    Nom de l'expéditeur (optionnel — ex. « Villa Île de Ré »)
                  </label>
                  <input
                    type="text"
                    value={draft.fromName}
                    onChange={(e) => setDraft((p) => ({ ...p, fromName: e.target.value }))}
                    placeholder={data?.householdName || "Maison Consciente"}
                    className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Fréquence ── */}
        <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
            <Clock className="w-5 h-5 text-cyan-400" />
            Fréquence d'envoi
          </h2>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Envoi immédiat</p>
              <p className="text-xs text-foreground/60">
                Chaque événement part aussitôt (courses, checklist de nuit, ménage…). Les urgences
                (panique, retards) partent <strong>toujours</strong> immédiatement.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.immediate}
              onClick={() => setDraft((p) => ({ ...p, immediate: !p.immediate }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                draft.immediate ? "bg-cyan-500" : "bg-muted"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                  draft.immediate ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Résumé quotidien du soir (20h00)</p>
              <p className="text-xs text-foreground/60">
                Un seul email récapitulant tous les événements du jour.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.summary}
              onClick={() => setDraft((p) => ({ ...p, summary: !p.summary }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                draft.summary ? "bg-cyan-500" : "bg-muted"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                  draft.summary ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <p className="text-sm font-medium">Rapport hebdomadaire (dimanche 19h00)</p>
              <p className="text-xs text-foreground/60">
                Un bilan complet chaque dimanche soir : activités, présences, tâches, dépenses et vie
                de maison.
                {data?.settings.lastWeeklyAt
                  ? ` Dernier envoi : ${new Date(data.settings.lastWeeklyAt).toLocaleDateString("fr-FR", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}.`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.weeklyReport}
              onClick={() => setDraft((p) => ({ ...p, weeklyReport: !p.weeklyReport }))}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                draft.weeklyReport ? "bg-cyan-500" : "bg-muted"
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${
                  draft.weeklyReport ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>
        </div>

        {/* ── Destinataires ── */}
        <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-serif text-foreground flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-400" />
            Destinataires
          </h2>
          <div className="rounded-xl border border-border bg-muted/30 p-3 text-sm">
            <p className="font-medium">Propriétaire — {data?.householdName}</p>
            <p className="text-xs text-foreground/60 mt-0.5">
              {data?.ownerEmail
                ? `${data.ownerEmail} — reçoit tout`
                : "Aucun email propriétaire — ajoutez-le dans Module maison → adresses de contact"}
            </p>
          </div>
          {(data?.members ?? []).filter((m) => m.email).length > 0 ? (
            <div className="space-y-2">
              {(data?.members ?? [])
                .filter((m) => m.email)
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{m.name}</p>
                      <p className="text-xs text-foreground/60">{m.email}</p>
                    </div>
                    <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300">
                      {MODE_LABELS[m.notifyMode] ?? m.notifyMode}
                    </span>
                  </div>
                ))}
              <p className="text-xs text-foreground/50">
                Modifiable par membre dans l'onglet Famille du dashboard (habitudes & alertes).
              </p>
            </div>
          ) : (
            <p className="text-xs text-foreground/60">
              Aucun membre avec un email — ajoutez-les dans l'onglet Famille du dashboard.
            </p>
          )}
        </div>

        {/* ── Actions ── */}
        <div className="flex flex-wrap items-center gap-3 pb-8">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-400 px-5 py-3 text-sm font-semibold text-slate-950 hover:opacity-90 disabled:opacity-60"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Enregistrer
          </button>
          <button
            type="button"
            onClick={() => void handleTest()}
            disabled={testing || !sourceReady}
            className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-5 py-3 text-sm font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
          >
            {testing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Envoyer un email de test
          </button>
          {!ownServerReady && sourceReady && (
            <p className="text-xs text-foreground/50">
              Le test part via le serveur actif ({data?.status.label}).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
