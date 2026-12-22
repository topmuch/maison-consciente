// ═══════════════════════════════════════════════════════════════
// MAISON CONSCIENTE — Household Mailer (SaaS)
//
// Chaque COMPTE (foyer) configure son propre serveur d'envoi :
//   • Gmail — mot de passe d'application (smtp.gmail.com:587)
//   • Brevo — 300 emails/jour gratuit (smtp-relay.brevo.com:587)
//   • Custom — n'importe quel SMTP
//
// Repli automatique si le foyer n'a rien configuré :
//   SMTP global (SystemConfig du SuperAdmin) → variables d'env.
//
// Le mot de passe est chiffré (AES) avant stockage et n'est
// JAMAIS renvoyé au client (masqué côté API).
// ═══════════════════════════════════════════════════════════════

import nodemailer from "nodemailer";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/aes-crypto";

/* ── Types ── */

export type EmailProvider = "gmail" | "brevo" | "custom";

export interface HouseholdEmailSettings {
  enabled: boolean;
  provider: EmailProvider;
  host: string;
  port: number;
  secure: boolean;
  email: string;
  /** Mot de passe / clé SMTP — chiffré au repos (passEnc). */
  passEnc: string;
  fromName: string;
  /** Envoi immédiat des événements (hors urgences, toujours immédiates). */
  immediate: boolean;
  /** Résumé quotidien (du soir) des événements du foyer. */
  summary: boolean;
  /** Rapport hebdomadaire automatique (dimanche 19h). */
  weeklyReport: boolean;
  lastSummaryAt: string | null;
  /** Date du dernier envoi du rapport hebdomadaire (anti-doublon). */
  lastWeeklyAt: string | null;
}

export const DEFAULT_EMAIL_SETTINGS: HouseholdEmailSettings = {
  enabled: false,
  provider: "gmail",
  host: "smtp.gmail.com",
  port: 587,
  secure: false,
  email: "",
  passEnc: "",
  fromName: "",
  immediate: true,
  summary: true,
  weeklyReport: true,
  lastSummaryAt: null,
  lastWeeklyAt: null,
};

/** Préréglages serveur — le mot de passe reste à saisir par le foyer. */
export const SMTP_PRESETS: Record<EmailProvider,
  { label: string; host: string; port: number; secure: boolean; hint: string }
> = {
  gmail: {
    label: "Gmail",
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    hint: "Mot de passe d'application à 16 caractères (Google Compte → Sécurité → Mots de passe d'application).",
  },
  brevo: {
    label: "Brevo",
    host: "smtp-relay.brevo.com",
    port: 587,
    secure: false,
    hint: "Clé SMTP Brevo (Brevo → Expéditeurs & comptes → SMTP). 300 emails/jour gratuits.",
  },
  custom: {
    label: "Autre SMTP",
    host: "",
    port: 587,
    secure: false,
    hint: "Hôte, port et identifiants de votre propre serveur SMTP.",
  },
};

interface ResolvedConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  source: "household" | "global" | "env";
}

export interface SendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  source?: ResolvedConfig["source"];
}

/* ── Lecture / écriture des réglages du foyer ── */

export function parseEmailSettings(raw: unknown): HouseholdEmailSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_EMAIL_SETTINGS };
  const r = raw as Record<string, unknown>;
  return {
    enabled: r.enabled === true,
    provider: r.provider === "brevo" || r.provider === "custom" ? r.provider : "gmail",
    host: typeof r.host === "string" ? r.host : DEFAULT_EMAIL_SETTINGS.host,
    port: typeof r.port === "number" && r.port > 0 ? r.port : 587,
    secure: r.secure === true,
    email: typeof r.email === "string" ? r.email : "",
    passEnc: typeof r.passEnc === "string" ? r.passEnc : "",
    fromName: typeof r.fromName === "string" ? r.fromName : "",
    immediate: r.immediate !== false,
    summary: r.summary !== false,
    weeklyReport: r.weeklyReport !== false,
    lastSummaryAt: typeof r.lastSummaryAt === "string" ? r.lastSummaryAt : null,
    lastWeeklyAt: typeof r.lastWeeklyAt === "string" ? r.lastWeeklyAt : null,
  };
}

export async function getHouseholdEmailSettings(
  householdId: string,
): Promise<HouseholdEmailSettings> {
  const hh = await prisma.household.findUnique({
    where: { id: householdId },
    select: { emailSettings: true },
  });
  return parseEmailSettings(hh?.emailSettings);
}

export async function saveHouseholdEmailSettings(
  householdId: string,
  patch: Partial<HouseholdEmailSettings> & { newPassword?: string },
): Promise<HouseholdEmailSettings> {
  const current = await getHouseholdEmailSettings(householdId);
  const next: HouseholdEmailSettings = {
    ...current,
    ...patch,
    passEnc:
      patch.newPassword && patch.newPassword.trim()
        ? encryptSecret(patch.newPassword.trim())
        : current.passEnc,
    lastSummaryAt: patch.lastSummaryAt ?? current.lastSummaryAt,
    lastWeeklyAt: patch.lastWeeklyAt ?? current.lastWeeklyAt,
  };
  delete (next as unknown as Record<string, unknown>).newPassword;
  await prisma.household.update({
    where: { id: householdId },
    data: { emailSettings: next as unknown as Prisma.InputJsonValue },
  });
  // La signature du transport change potentiellement → vider le cache
  transportCache.delete(`${householdId}:${current.email}:${current.passEnc}`);
  transportCache.delete(`${householdId}:${next.email}:${next.passEnc}`);
  return next;
}

/* ── Résolution de la config (foyer → global → env) ── */

async function readGlobalConfig(): Promise<{
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
} | null> {
  try {
    const keys = ["smtp_host", "smtp_port", "smtp_secure", "smtp_user", "smtp_pass", "smtp_from_email"];
    const rows = await prisma.systemConfig.findMany({ where: { key: { in: keys } } });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const get = (k: string) => map.get(k) ?? "";
    const pass = get("smtp_pass") ? decryptSecret(get("smtp_pass")) : "";
    const cfg = {
      host: get("smtp_host"),
      port: get("smtp_port") ? parseInt(get("smtp_port"), 10) : 587,
      secure: get("smtp_secure") === "true",
      user: get("smtp_user") ? decryptSecret(get("smtp_user")) : "",
      pass,
      fromEmail: get("smtp_from_email"),
    };
    return cfg.host && cfg.user && cfg.pass && cfg.fromEmail ? cfg : null;
  } catch {
    return null;
  }
}

function envConfig() {
  return {
    host: process.env.SMTP_HOST || "",
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    fromEmail: process.env.SMTP_FROM_EMAIL || "",
  };
}

export async function resolveEmailConfig(householdId: string): Promise<ResolvedConfig | null> {
  const hh = await prisma.household.findUnique({
    where: { id: householdId },
    select: { emailSettings: true, name: true },
  });
  const hs = parseEmailSettings(hh?.emailSettings);

  if (hs.enabled && hs.email && hs.passEnc) {
    const host = hs.provider === "custom" ? hs.host : SMTP_PRESETS[hs.provider].host;
    const port = hs.provider === "custom" ? hs.port : SMTP_PRESETS[hs.provider].port;
    const secure = hs.provider === "custom" ? hs.secure : SMTP_PRESETS[hs.provider].secure;
    let pass = "";
    try {
      pass = hs.passEnc ? decryptSecret(hs.passEnc) : "";
    } catch {
      pass = "";
    }
    if (host && pass) {
      return {
        host,
        port,
        secure,
        user: hs.email,
        pass,
        fromEmail: hs.email,
        fromName: hs.fromName || hh?.name || "Maison Consciente",
        source: "household",
      };
    }
  }

  const global = await readGlobalConfig();
  if (global) {
    return { ...global, fromName: hs.fromName || hh?.name || "Maison Consciente", source: "global" };
  }

  const env = envConfig();
  if (env.host && env.user && env.pass && env.fromEmail) {
    return { ...env, fromName: hs.fromName || hh?.name || "Maison Consciente", source: "env" };
  }

  return null;
}

/** Statut lisible pour le dashboard. */
export async function getEmailStatus(householdId: string): Promise<{
  ready: boolean;
  source: "household" | "global" | "env" | "none";
  label: string;
}> {
  const cfg = await resolveEmailConfig(householdId);
  if (!cfg) return { ready: false, source: "none", label: "Email non configuré" };
  const label =
    cfg.source === "household"
      ? `Serveur du foyer (${cfg.fromEmail})`
      : cfg.source === "global"
        ? `Serveur de la plateforme (${cfg.fromEmail})`
        : `Serveur d'environnement (${cfg.fromEmail})`;
  return { ready: true, source: cfg.source, label };
}

/* ── Transport par foyer (cache par signature) ── */

const transportCache = new Map<string, nodemailer.Transporter>();

async function getTransportFor(householdId: string, cfg: ResolvedConfig): Promise<nodemailer.Transporter> {
  const sig = `${householdId}:${cfg.user}:${cfg.pass}:${cfg.host}:${cfg.port}`;
  const cached = transportCache.get(sig);
  if (cached) return cached;
  const t = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
  });
  // Cache même sans verify() — le verify() coûteux n'est utile qu'au test
  if (transportCache.size > 24) transportCache.clear();
  transportCache.set(sig, t);
  return t;
}

/* ── Destinataires du foyer ── */

export interface Recipient {
  email: string;
  name: string;
  kind: "owner" | "member";
  notifyMode: "owner" | "all" | "summary";
}

/**
 * Destinataires des emails du foyer :
 *  • le propriétaire (Household.contactEmail)
 *  • les membres avec un email — notifyMode « all » reçoit tout,
 *    « summary » uniquement le résumé quotidien.
 */
export async function getRecipients(householdId: string): Promise<Recipient[]> {
  const hh = await prisma.household.findUnique({
    where: { id: householdId },
    select: { contactEmail: true, name: true },
  });
  const members = await prisma.familyMember.findMany({
    where: { householdId, isActive: true },
    select: { name: true, email: true, notifyMode: true },
  });

  const out: Recipient[] = [];
  const seen = new Set<string>();
  if (hh?.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hh.contactEmail)) {
    seen.add(hh.contactEmail.toLowerCase());
    out.push({ email: hh.contactEmail, name: hh.name || "Propriétaire", kind: "owner", notifyMode: "owner" });
  }
  for (const m of members) {
    if (!m.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) continue;
    if (seen.has(m.email.toLowerCase())) continue;
    seen.add(m.email.toLowerCase());
    const mode = m.notifyMode === "all" || m.notifyMode === "summary" ? m.notifyMode : "none";
    if (mode === "none") continue;
    out.push({ email: m.email, name: m.name, kind: "member", notifyMode: mode });
  }
  return out;
}

/**
 * Envoie un email aux destinataires du foyer.
 * @param scope « all » = propriétaire + membres reçoit-tout · « summary » = propriétaire + membres résumé (+ reçoit-tout)
 *             · « weekly » = rapport hebdomadaire (mêmes destinataires que le résumé)
 */
export async function sendToHouseholdRecipients(
  householdId: string,
  options: { subject: string; html: string; scope: "all" | "summary" | "weekly" },
): Promise<{ sent: number; errors: string[] }> {
  const cfg = await resolveEmailConfig(householdId);
  if (!cfg) return { sent: 0, errors: ["Email non configuré"] };

  const recipients = await getRecipients(householdId);
  const eligible = recipients.filter((r) =>
    options.scope === "all"
      ? r.notifyMode === "owner" || r.notifyMode === "all"
      : r.notifyMode === "owner" || r.notifyMode === "all" || r.notifyMode === "summary",
  );
  if (eligible.length === 0) return { sent: 0, errors: ["Aucun destinataire"] };

  const transport = await getTransportFor(householdId, cfg);
  const from = cfg.fromName
    ? `${cfg.fromName.replace(/[<>\r\n]/g, "")} <${cfg.fromEmail}>`
    : cfg.fromEmail;

  const errors: string[] = [];
  let sent = 0;
  for (const r of eligible) {
    try {
      const info = await transport.sendMail({
        from,
        to: r.email,
        subject: options.subject,
        html: options.html,
      });
      sent++;
      console.log(`[HouseholdMailer] Email envoyé à ${r.email} (${r.kind}) — ${info.messageId}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${r.email}: ${msg}`);
      console.error(`[HouseholdMailer] Échec envoi à ${r.email}: ${msg}`);
    }
  }
  return { sent, errors };
}

/** Envoi simple à une adresse précise (test). */
export async function sendDirect(
  householdId: string,
  to: string,
  subject: string,
  html: string,
): Promise<SendResult> {
  const cfg = await resolveEmailConfig(householdId);
  if (!cfg) return { success: false, error: "Email non configuré" };
  try {
    const transport = await getTransportFor(householdId, cfg);
    const from = cfg.fromName
      ? `${cfg.fromName.replace(/[<>\r\n]/g, "")} <${cfg.fromEmail}>`
      : cfg.fromEmail;
    const info = await transport.sendMail({ from, to, subject, html });
    return { success: true, messageId: info.messageId, source: cfg.source };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, error: msg, source: cfg.source };
  }
}
