// ═══════════════════════════════════════════════════════════════
// MAISON CONSCIENTE — Rapport hebdomadaire automatique
//
// Chaque dimanche à 19h00 (cron externe → /api/cron/weekly-report),
// chaque foyer dont le réglage « Rapport hebdomadaire » est actif
// reçoit un bilan des 7 derniers jours :
//   • Activités : scans de QR, zones les plus utilisées, présences
//   • Tâches familiales accomplies (et leur top contributeur)
//   • Dépenses des courses (sessions Smart Shop + listes)
//   • Invités & maison : QR personnels, ménage, événements notifiés
//
// Anti-doublon : la date du dernier envoi est marquée dans
// Household.emailSettings.lastWeeklyAt — pas de renvoi si le
// dernier envoi date de moins de 6 jours.
// ═══════════════════════════════════════════════════════════════

import { prisma } from "@/lib/db";
import {
  generateEmailTemplate,
  weeklyReportContent,
  escapeHtml,
  type WeeklySection,
  type WeeklyStat,
} from "@/lib/email-template";
import {
  sendToHouseholdRecipients,
  getHouseholdEmailSettings,
  saveHouseholdEmailSettings,
} from "@/lib/household-mailer";
import { getAssistantName, personalizeText } from "@/lib/assistant-name";

const BASE_URL = process.env.NEXTAUTH_URL || process.env.APP_URL || "";

/** Tolérance anti-doublon : pas de renvoi si déjà envoyé il y a moins de 6 jours. */
const MIN_DAYS_BETWEEN = 6;

/* ── Formats ── */

/** Montant en centimes → chaîne lisible. Devise XOF (FCFA) par défaut, EUR supporté (Smart Shop). */
function money(cents: number, currency: string): string {
  if (currency === "EUR") {
    return (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  }
  return `${Math.round(cents / 100).toLocaleString("fr-FR")} F`;
}

function dayLabel(d: Date): string {
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}

/** Libellés des HousekeeperLog (singulier, pluriel). */
const HK_TYPE_LABELS: Record<string, [string, string]> = {
  arrival: ["arrivée", "arrivées"],
  departure: ["départ", "départs"],
  task: ["tâche faite", "tâches faites"],
  departure_task: ["tâche de départ", "tâches de départ"],
  supply: ["fourniture notée", "fournitures notées"],
  issue: ["anomalie signalée", "anomalies signalées"],
  done: ["point terminé", "points terminés"],
};

/* ── Collecte des données de la semaine ── */

interface WeekData {
  isEmpty: boolean;
  scanCount: number;
  topZones: Array<{ name: string; count: number }>;
  presences: Array<{ name: string; count: number }>;
  qrPersonalCount: number;
  tasksTotal: number;
  tasksTop: string | null;
  taskLines: string[];
  sessions: Array<{ currency: string; totalCents: number; count: number }>;
  listsTotalCents: number;
  listsCount: number;
  housekeeperLines: string[];
  eventsTotal: number;
  eventsNotified: number;
}

async function collectWeek(householdId: string, weekStart: Date, now: Date): Promise<WeekData> {
  const window = { gte: weekStart, lte: now };

  const [scanCount, topZonesRaw, presencesRaw, qrPersonalCount, tasks, sessionsRaw, listsRaw, hkRaw, events] =
    await Promise.all([
      // Nombre de scans (interactions) sur les zones du foyer
      prisma.interaction.count({ where: { zone: { householdId }, createdAt: window } }),
      // Zones les plus utilisées (top 3)
      prisma.interaction.groupBy({
        by: ["zoneId"],
        where: { zone: { householdId }, createdAt: window },
        _count: { zoneId: true },
        orderBy: { _count: { zoneId: "desc" } },
        take: 3,
      }),
      // Présences des membres (scans groupés par membre)
      prisma.memberScan.groupBy({
        by: ["memberId"],
        where: { householdId, createdAt: window },
        _count: { memberId: true },
        orderBy: { _count: { memberId: "desc" } },
      }),
      // Identifications par QR personnel (source « qr_personnel »)
      prisma.memberScan.count({ where: { householdId, source: "qr_personnel", createdAt: window } }),
      // Tâches familiales faites dans les 7 jours
      prisma.familyTask.findMany({
        where: { householdId, doneAt: window },
        orderBy: { doneAt: "desc" },
        take: 40,
        select: { title: true, doneByName: true, doneAt: true },
      }),
      // Sessions de courses closes (Smart Shop — devise XOF ou EUR)
      prisma.shoppingSession.findMany({
        where: { householdId, status: "closed", closedAt: window },
        select: { totalCents: true, currency: true },
      }),
      // Listes de courses terminées / archivées (montants FCFA)
      prisma.shoppingList.findMany({
        where: { householdId, status: { in: ["completed", "archived"] }, completedAt: window },
        select: { spentCents: true },
      }),
      // Journal ménage groupé par type
      prisma.housekeeperLog.groupBy({
        by: ["type"],
        where: { householdId, createdAt: window },
        _count: { type: true },
      }),
      // Événements du foyer de la semaine (notifiés ou non)
      prisma.householdEvent.findMany({
        where: { householdId, createdAt: window },
        select: { emailedImmediately: true },
      }),
    ]);

  // Noms des zones (les zones peuvent avoir disparu entre-temps)
  const zoneIds = topZonesRaw.map((z) => z.zoneId);
  const zoneNames = new Map(
    zoneIds.length
      ? (
          await prisma.zone.findMany({
            where: { id: { in: zoneIds } },
            select: { id: true, name: true },
          })
        ).map((z) => [z.id, z.name])
      : [],
  );
  const topZones = topZonesRaw
    .filter((z) => zoneNames.has(z.zoneId))
    .map((z) => ({ name: zoneNames.get(z.zoneId) as string, count: z._count.zoneId }));

  // Noms des membres (enrichissement des présences)
  const memberIds = presencesRaw.map((p) => p.memberId);
  const memberNames = new Map(
    memberIds.length
      ? (
          await prisma.familyMember.findMany({
            where: { id: { in: memberIds } },
            select: { id: true, name: true },
          })
        ).map((m) => [m.id, m.name])
      : [],
  );
  const presences = presencesRaw
    .filter((p) => memberNames.has(p.memberId))
    .map((p) => ({ name: memberNames.get(p.memberId) as string, count: p._count.memberId }));

  // Tâches : total + top contributeur + lignes détaillées (max 6)
  const tasksTotal = tasks.length;
  const byContributor = new Map<string, number>();
  for (const t of tasks) {
    const name = (t.doneByName ?? "").trim();
    if (!name) continue;
    byContributor.set(name, (byContributor.get(name) ?? 0) + 1);
  }
  let tasksTop: string | null = null;
  let maxDone = 0;
  for (const [name, n] of byContributor) {
    if (n > maxDone) {
      maxDone = n;
      tasksTop = name;
    }
  }
  const taskLines = tasks.slice(0, 6).map((t) => {
    const who = t.doneByName ? ` par <strong>${escapeHtml(t.doneByName)}</strong>` : "";
    const when = t.doneAt ? ` le ${dayLabel(t.doneAt)}` : "";
    return `<strong>${escapeHtml(t.title)}</strong> — faite${who}${when}`;
  });

  // Sessions de courses agrégées par devise
  const sessionMap = new Map<string, { currency: string; totalCents: number; count: number }>();
  for (const s of sessionsRaw) {
    const cur = s.currency === "EUR" ? "EUR" : "XOF";
    const entry = sessionMap.get(cur) ?? { currency: cur, totalCents: 0, count: 0 };
    entry.totalCents += s.totalCents;
    entry.count += 1;
    sessionMap.set(cur, entry);
  }
  const sessions = Array.from(sessionMap.values()).sort((a, b) => b.totalCents - a.totalCents);

  // Listes terminées (FCFA par convention Smart Shop)
  const listsTotalCents = listsRaw.reduce((sum, l) => sum + l.spentCents, 0);
  const listsCount = listsRaw.length;

  // Ménage : une ligne par type de journal
  const housekeeperLines = hkRaw
    .sort((a, b) => b._count.type - a._count.type)
    .map((h) => {
      const n = h._count.type;
      const label = HK_TYPE_LABELS[h.type] ?? [h.type, `${h.type}s`];
      return `Ménage — ${n} ${n > 1 ? label[1] : label[0]}`;
    });

  const eventsTotal = events.length;
  const eventsNotified = events.filter((e) => e.emailedImmediately).length;

  const isEmpty =
    scanCount === 0 &&
    presences.length === 0 &&
    qrPersonalCount === 0 &&
    tasksTotal === 0 &&
    sessions.length === 0 &&
    listsCount === 0 &&
    hkRaw.length === 0 &&
    eventsTotal === 0;

  return {
    isEmpty,
    scanCount,
    topZones,
    presences,
    qrPersonalCount,
    tasksTotal,
    tasksTop,
    taskLines,
    sessions,
    listsTotalCents,
    listsCount,
    housekeeperLines,
    eventsTotal,
    eventsNotified,
  };
}

/* ── Construction du contenu ── */

function buildStats(d: WeekData): WeeklyStat[] {
  const xofTotal =
    d.listsTotalCents + (d.sessions.find((s) => s.currency === "XOF")?.totalCents ?? 0);
  const eurTotal = d.sessions.find((s) => s.currency === "EUR")?.totalCents ?? 0;
  const parts: string[] = [];
  if (xofTotal > 0) parts.push(money(xofTotal, "XOF"));
  if (eurTotal > 0) parts.push(money(eurTotal, "EUR"));

  return [
    { value: String(d.scanCount), label: "Scans" },
    { value: String(d.tasksTotal), label: "Tâches faites" },
    { value: parts.length ? parts.join(" · ") : "0 F", label: "Dépenses" },
    { value: String(d.eventsTotal), label: "Événements" },
  ];
}

function buildSections(d: WeekData): WeeklySection[] {
  const sections: WeeklySection[] = [];

  /* 1. Activités & présence */
  const act: string[] = [];
  if (d.topZones.length) {
    act.push(
      `Zones les plus utilisées : ${d.topZones
        .map((z) => `<strong>${escapeHtml(z.name)}</strong> (${z.count})`)
        .join(", ")}`,
    );
  }
  for (const p of d.presences) {
    act.push(
      `<strong>${escapeHtml(p.name)}</strong> — ${p.count} présence${p.count > 1 ? "s" : ""} enregistrée${p.count > 1 ? "s" : ""}`,
    );
  }
  if (act.length) sections.push({ title: "Activités & présence", lines: act });

  /* 2. Tâches familiales */
  if (d.tasksTotal > 0) {
    const head = d.tasksTop
      ? `<strong>${d.tasksTotal} tâche${d.tasksTotal > 1 ? "s" : ""}</strong> accomplie${d.tasksTotal > 1 ? "s" : ""} cette semaine — top contributeur : <strong>${escapeHtml(d.tasksTop)}</strong>`
      : `<strong>${d.tasksTotal} tâche${d.tasksTotal > 1 ? "s" : ""}</strong> accomplie${d.tasksTotal > 1 ? "s" : ""} cette semaine`;
    sections.push({ title: "Tâches familiales", lines: [head, ...d.taskLines] });
  }

  /* 3. Dépenses des courses */
  const dep: string[] = [];
  for (const s of d.sessions) {
    dep.push(
      `<strong>${s.count} course${s.count > 1 ? "s" : ""}</strong> (Smart Shop) — total ${money(s.totalCents, s.currency)}`,
    );
  }
  if (d.listsCount > 0) {
    dep.push(
      `<strong>${d.listsCount} liste${d.listsCount > 1 ? "s" : ""}</strong> terminée${d.listsCount > 1 ? "s" : ""} — total ${money(d.listsTotalCents, "XOF")}`,
    );
  }
  if (dep.length) sections.push({ title: "Dépenses des courses", lines: dep });

  /* 4. Invités & maison */
  const maison: string[] = [];
  if (d.qrPersonalCount > 0) {
    maison.push(
      `${d.qrPersonalCount} identification${d.qrPersonalCount > 1 ? "s" : ""} par QR personnel`,
    );
  }
  for (const line of d.housekeeperLines) maison.push(line);
  if (d.eventsTotal > 0) {
    maison.push(
      `<strong>${d.eventsTotal} événement${d.eventsTotal > 1 ? "s" : ""}</strong> enregistré${d.eventsTotal > 1 ? "s" : ""} dans la semaine, dont <strong>${d.eventsNotified}</strong> notifié${d.eventsNotified > 1 ? "s" : ""} par email`,
    );
  }
  if (maison.length) sections.push({ title: "Invités & maison", lines: maison });

  return sections;
}

/* ── Un canal d'envoi global (plateforme / env) est-il disponible ? ── */

async function hasGlobalEmail(householdId: string): Promise<boolean> {
  try {
    const { resolveEmailConfig } = await import("@/lib/household-mailer");
    const cfg = await resolveEmailConfig(householdId);
    return cfg !== null;
  } catch {
    return false;
  }
}

/* ═══════════════════════════════════════════════════════════════
   ENVOI DU RAPPORT HEBDOMADAIRE
   ═══════════════════════════════════════════════════════════════ */

/**
 * Parcourt tous les foyers et envoie le rapport hebdomadaire à ceux
 * dont le réglage est activé. Appelé par /api/cron/weekly-report
 * (dimanche 19h00 — tolérant à un appel plus tôt ou plus tard).
 */
export async function sendWeeklySummaries(): Promise<{
  householdsScanned: number;
  households: number;
  emailsSent: number;
  skippedDisabled: number;
  skippedAlreadySent: number;
  errors: string[];
}> {
  const now = new Date();
  const weekStart = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const periodLabel = `du ${dayLabel(weekStart)} au ${dayLabel(now)}`;

  const households = await prisma.household.findMany({
    select: { id: true, name: true },
  });

  let emailsSent = 0;
  let touched = 0;
  let skippedDisabled = 0;
  let skippedAlreadySent = 0;
  const errors: string[] = [];

  for (const hh of households) {
    try {
      const settings = await getHouseholdEmailSettings(hh.id);

      // Réglage hebdo désactivé par le foyer
      if (!settings.weeklyReport) {
        skippedDisabled++;
        continue;
      }

      // Anti-doublon : déjà envoyé il y a moins de 6 jours
      if (settings.lastWeeklyAt) {
        const last = new Date(settings.lastWeeklyAt);
        if (!Number.isNaN(last.getTime())) {
          const daysSince = (now.getTime() - last.getTime()) / 86_400_000;
          if (daysSince < MIN_DAYS_BETWEEN) {
            skippedAlreadySent++;
            continue;
          }
        }
      }

      // Un canal d'envoi doit exister (foyer, plateforme ou environnement)
      const emailEnabled = settings.enabled || (await hasGlobalEmail(hh.id));
      if (!emailEnabled) {
        skippedDisabled++;
        continue;
      }

      const data = await collectWeek(hh.id, weekStart, now);
      const assistantName = await getAssistantName(hh.id);
      const title = personalizeText("Votre semaine avec Maellis", assistantName);
      const subject = personalizeText(
        `Votre semaine avec Maellis — bilan ${periodLabel}`,
        assistantName,
      );

      const stats = buildStats(data);
      const sections = buildSections(data);
      const content = weeklyReportContent({
        title,
        householdName: hh.name,
        periodLabel,
        isEmpty: data.isEmpty,
        stats,
        sections,
      });

      const html = generateEmailTemplate({
        subject,
        preheader: data.isEmpty
          ? `Semaine paisible à ${hh.name} — rien à signaler`
          : `${stats[0].value} scans, ${stats[1].value} tâches faites, ${stats[2].value} de dépenses`,
        content,
        ctaUrl: `${BASE_URL}/dashboard`,
        ctaText: "Ouvrir mon tableau de bord",
        footerText: escapeHtml(`— ${assistantName}, votre assistant(e) de maison`),
      });

      const res = await sendToHouseholdRecipients(hh.id, { subject, html, scope: "weekly" });
      if (res.sent > 0) {
        emailsSent += res.sent;
        touched++;
        // Marque l'envoi (anti-doublon) — seulement si au moins un email est parti
        await saveHouseholdEmailSettings(hh.id, { lastWeeklyAt: now.toISOString() });
      }
      for (const e of res.errors) errors.push(`${hh.name}: ${e}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${hh.name}: ${msg}`);
      console.error(`[WeeklyReport] échec pour ${hh.name}:`, err);
    }
  }

  console.log(
    `[WeeklyReport] Rapports hebdo: ${touched} foyer(s) servi(s) sur ${households.length}, ${emailsSent} email(s), ${skippedDisabled} désactivé(s), ${skippedAlreadySent} déjà envoyé(s)`,
  );
  return {
    householdsScanned: households.length,
    households: touched,
    emailsSent,
    skippedDisabled,
    skippedAlreadySent,
    errors,
  };
}
