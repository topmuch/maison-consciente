// ═══════════════════════════════════════════════════════════════
// MAISON CONSCIENTE — Household Events (pipeline emails)
//
// Chaque événement du foyer (panique, retard, checklist de nuit,
// ménage, courses…) est :
//   1. enregistré en base (modèle HouseholdEvent)
//   2. envoyé IMMÉDIATEMENT si l'événement est urgent (panique,
//      retards/alertes) ou si le foyer a activé l'envoi immédiat
//   3. sinon intégré au RÉSUMÉ QUOTIDIEN du soir (cron email-summary)
//
// Les emails sont personnalisés avec le NOM DE L'ASSISTANT du
// foyer (SaaS : chaque compte choisit son nom — Amina par défaut
// chez ce foyer, configurable dans Dashboard → Paramètres → Voix).
// ═══════════════════════════════════════════════════════════════

import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import {
  generateEmailTemplate,
  alertContent,
  infoContent,
} from "@/lib/email-template";
import {
  sendToHouseholdRecipients,
  getHouseholdEmailSettings,
} from "@/lib/household-mailer";
import { getAssistantName, personalizeText } from "@/lib/assistant-name";

/* ── Types ── */

export type HouseholdEventType =
  | "panic"
  | "late_return"
  | "absence_prolonged"
  | "no_checkin"
  | "no_scan"
  | "safe_arrival_late"
  | "family_alert"
  | "groceries_archived"
  | "night_checklist"
  | "housekeeper_arrival"
  | "housekeeper_departure"
  | "housekeeper_alert"
  | "guest_arrival"
  | "guest_departure"
  | "guest_message"
  | "frigo_expiry"
  | "frigo_urgent"
  | "test";

export interface EventBody {
  lines?: string[];
  cta?: { url: string; text: string };
  memberName?: string;
}

interface EventMeta {
  label: string;
  emoji: string;
  /** Urgent = email TOUJOURS envoyé immédiatement (even si réglage résumé seul). */
  urgent: boolean;
  priority: "emergency" | "high" | "normal";
}

export const EVENT_META: Record<HouseholdEventType, EventMeta> = {
  panic: { label: "Bouton panique activé", emoji: "🚨", urgent: true, priority: "emergency" },
  late_return: { label: "Retard de retour", emoji: "⏰", urgent: true, priority: "high" },
  absence_prolonged: { label: "Absence prolongée", emoji: "⚠️", urgent: true, priority: "high" },
  no_checkin: { label: "Absence de check-in", emoji: "⚠️", urgent: true, priority: "high" },
  no_scan: { label: "Aucun scan depuis longtemps", emoji: "⚠️", urgent: true, priority: "high" },
  safe_arrival_late: { label: "Rentrée non signalée", emoji: "🕐", urgent: true, priority: "high" },
  family_alert: { label: "Alerte famille", emoji: "🔔", urgent: true, priority: "high" },
  groceries_archived: { label: "Courses archivées", emoji: "🛒", urgent: false, priority: "normal" },
  night_checklist: { label: "Checklist de nuit", emoji: "🌙", urgent: false, priority: "normal" },
  housekeeper_arrival: { label: "Ménage — arrivée", emoji: "🧹", urgent: false, priority: "normal" },
  housekeeper_departure: { label: "Ménage — départ", emoji: "🧹", urgent: false, priority: "normal" },
  housekeeper_alert: { label: "Ménage — alerte", emoji: "🧹", urgent: true, priority: "high" },
  // Invités temporaires (QR /g/<token>) : arrivée = email IMMÉDIAT à la
  // famille, départ = inclus au résumé du soir. priority "normal" + urgent
  // true → envoi immédiat mais gabarit info (pas l'encadré rouge « Alerte
  // de Sécurité », réservé aux vraies urgences).
  guest_arrival: { label: "Invité — arrivée", emoji: "🚪", urgent: true, priority: "normal" },
  guest_departure: { label: "Invité — départ", emoji: "🚪", urgent: false, priority: "normal" },
  guest_message: { label: "Message d'un invité", emoji: "✉️", urgent: false, priority: "normal" },
  // Frigo Intelligent : J-3/J-1 → au résumé (ou immédiat si le foyer l'a
  // activé) ; J-0 → email URGENT immédiat (produit à consommer aujourd'hui).
  frigo_expiry: { label: "Frigo — péremption proche", emoji: "🧊", urgent: false, priority: "normal" },
  frigo_urgent: { label: "Frigo — produit à consommer aujourd'hui", emoji: "🚨", urgent: true, priority: "high" },
  test: { label: "Test", emoji: "✉️", urgent: false, priority: "normal" },
};

const BASE_URL = process.env.NEXTAUTH_URL || process.env.APP_URL || "";

/* ── Helpers ── */

function humanTime(d = new Date()): string {
  return d.toLocaleString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function assistantSignature(householdId: string): Promise<{ name: string; line: string }> {
  const name = await getAssistantName(householdId);
  return { name, line: `— ${name}, votre assistant(e) de maison` };
}

/* ═══════════════════════════════════════════════════════════════
   ÉMISSION D'UN ÉVÉNEMENT
   ═══════════════════════════════════════════════════════════════ */

/**
 * Enregistre l'événement puis l'envoie par email si nécessaire.
 * Ne lève JAMAIS d'exception — un échec d'email ne doit pas casser
 * l'appelant (portail, cron…).
 */
export async function emitHouseholdEvent(
  householdId: string,
  type: HouseholdEventType,
  options: { title: string; lines?: string[]; cta?: { url: string; text: string }; memberName?: string },
): Promise<{ id: string; emailedNow: boolean; sent: number }> {
  const meta = EVENT_META[type];
  const title = options.title.slice(0, 200);
  const body: EventBody = {
    lines: (options.lines ?? []).map((l) => l.slice(0, 500)),
    cta: options.cta,
    memberName: options.memberName,
  };

  // 1. Enregistrement
  let eventId = "";
  try {
    const row = await prisma.householdEvent.create({
      data: {
        householdId,
        type,
        title,
        body: body as unknown as Prisma.InputJsonValue,
        priority: meta.priority,
      },
    });
    eventId = row.id;
  } catch (err) {
    console.error("[HouseholdEvents] enregistrement impossible:", err);
    return { id: "", emailedNow: false, sent: 0 };
  }

  // 2. Décision d'envoi immédiat
  let emailedNow = false;
  let sent = 0;
  try {
    const settings = await getHouseholdEmailSettings(householdId);
    const emailEnabled = settings.enabled || (await hasGlobalEmail(householdId));
    const shouldSendNow = emailEnabled && (meta.urgent || settings.immediate);
    if (!shouldSendNow) {
      return { id: eventId, emailedNow: false, sent: 0 };
    }

    const { name: assistantName, line } = await assistantSignature(householdId);
    const subject = personalizeText(`${meta.emoji} ${title} — Maison Consciente`, assistantName);
    // Gabarit alerte (encadré rouge) réservé aux urgences réelles — les
    // événements « urgent + normal » (ex : guest_arrival) partent aussi
    // immédiatement mais avec le gabarit info lisible.
    const content = meta.urgent && meta.priority !== "normal"
      ? alertContent(
          personalizeText(`${meta.emoji} ${title}`, assistantName),
          `Événement survenu dans votre foyer le ${humanTime()}.`,
          body.lines,
        )
      : infoContent(
          personalizeText(`${meta.emoji} ${title}`, assistantName),
          `Événement survenu dans votre foyer le ${humanTime()}.${
            body.lines && body.lines.length > 0 ? "" : ""
          }`,
        ) +
        (body.lines && body.lines.length > 0
          ? `<ul style="margin:12px 0;padding:0 0 0 20px;color:#1a1a2e;font-size:15px;line-height:1.6;">${body.lines
              .map((l) => `<li style="margin-bottom:6px;">${escapeHtml(l)}</li>`)
              .join("")}</ul>`
          : "");

    const html = generateEmailTemplate({
      subject,
      preheader: personalizeText(title, assistantName),
      content,
      ctaUrl: body.cta?.url
        ? body.cta.url.startsWith("http")
          ? body.cta.url
          : `${BASE_URL}${body.cta.url}`
        : undefined,
      ctaText: body.cta?.text,
      footerText: escapeHtml(line),
    });

    const res = await sendToHouseholdRecipients(householdId, {
      subject,
      html,
      scope: "all",
    });
    emailedNow = res.sent > 0;
    sent = res.sent;

    if (emailedNow) {
      await prisma.householdEvent.update({
        where: { id: eventId },
        data: { emailedImmediately: true },
      });
    }
  } catch (err) {
    console.error("[HouseholdEvents] envoi immédiat impossible:", err);
  }

  return { id: eventId, emailedNow, sent };
}

/* ── Résumé quotidien (cron du soir) ── */

/**
 * Envoie à chaque foyer le résumé des événements du jour qui n'ont
 * pas encore été inclus dans un résumé. Appelé par le cron
 * /api/cron/email-summary (20h00).
 */
export async function sendDailySummaries(): Promise<{
  households: number;
  emailsSent: number;
  eventsIncluded: number;
}> {
  const households = await prisma.household.findMany({
    select: { id: true, name: true, emailSettings: true },
  });

  let emailsSent = 0;
  let eventsIncluded = 0;
  let householdsTouched = 0;

  for (const hh of households) {
    try {
      const settings = await getHouseholdEmailSettings(hh.id);
      const enabled = settings.enabled || (await hasGlobalEmail(hh.id));
      if (!enabled || !settings.summary) continue;

      // Événements du jour pas encore inclus dans un résumé
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      const events = await prisma.householdEvent.findMany({
        where: { householdId: hh.id, includedInSummary: false, createdAt: { gte: dayStart } },
        orderBy: { createdAt: "asc" },
        take: 40,
      });
      if (events.length === 0) continue;

      const { name: assistantName, line } = await assistantSignature(hh.id);
      const rows = events
        .map((e) => {
          const meta = EVENT_META[e.type as HouseholdEventType] ?? EVENT_META.family_alert;
          const time = e.createdAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
          const lines = ((e.body as EventBody | null)?.lines ?? [])
            .map((l) => `<div style="color:#64748b;font-size:12px;margin-top:2px;">${escapeHtml(l)}</div>`)
            .join("");
          return `<tr>
            <td style="padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:14px;width:52px;">${meta.emoji}</td>
            <td style="padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:14px;color:#1a1a2e;">
              <strong>${escapeHtml(e.title)}</strong>${lines}
            </td>
            <td style="padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:12px;color:#64748b;white-space:nowrap;">${time}</td>
          </tr>`;
        })
        .join("");

      const subject = personalizeText(
        `📊 Résumé du jour — ${events.length} événement${events.length > 1 ? "s" : ""} dans votre foyer`,
        assistantName,
      );
      const content =
        infoContent(
          personalizeText(`📊 Résumé du jour — ${hh.name}`, assistantName),
          `Voici les ${events.length} événement${events.length > 1 ? "s" : ""} enregistré${events.length > 1 ? "s" : ""} aujourd'hui dans votre foyer.`,
        ) +
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin-top:12px;">${rows}</table>`;

      const html = generateEmailTemplate({
        subject,
        preheader: `${events.length} événement${events.length > 1 ? "s" : ""} aujourd'hui`,
        content,
        footerText: escapeHtml(line),
      });

      const res = await sendToHouseholdRecipients(hh.id, {
        subject,
        html,
        scope: "summary",
      });
      if (res.sent > 0) {
        emailsSent += res.sent;
        eventsIncluded += events.length;
        householdsTouched++;
        await prisma.householdEvent.updateMany({
          where: { id: { in: events.map((e) => e.id) } },
          data: { includedInSummary: true },
        });
        await saveLastSummary(hh.id);
      }
    } catch (err) {
      console.error(`[HouseholdEvents] résumé impossible pour ${hh.name}:`, err);
    }
  }

  console.log(
    `[HouseholdEvents] Résumés du soir: ${householdsTouched} foyer(s), ${emailsSent} email(s), ${eventsIncluded} événement(s)`,
  );
  return { households: householdsTouched, emailsSent, eventsIncluded };
}

async function saveLastSummary(householdId: string) {
  try {
    const settings = await getHouseholdEmailSettings(householdId);
    await prisma.household.update({
      where: { id: householdId },
      data: {
        emailSettings: {
          ...settings,
          lastSummaryAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    /* silencieux */
  }
}

/** Un envoi global (SystemConfig) est-il disponible pour ce foyer ? */
async function hasGlobalEmail(householdId: string): Promise<boolean> {
  try {
    const { resolveEmailConfig } = await import("@/lib/household-mailer");
    const cfg = await resolveEmailConfig(householdId);
    return cfg !== null;
  } catch {
    return false;
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
