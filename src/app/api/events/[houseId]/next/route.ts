import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fail,
  idleRateLimit,
  resolvePortalScope,
  scopeMatchesHousehold,
} from "@/lib/portal-scope";

/* ═══════════════════════════════════════════════════════════════
   PROCHAIN ÉVÉNEMENT — ÉCRAN DE VEILLE PREMIUM (v42)

   GET /api/events/<houseId>/next?zone=<slug>

   Fusionne les 2 sources réelles d'agenda du foyer :
     • Appointment  (RDV — titre, date, LIEU — carnet famille)
     • CalendarEvent (agenda — anniversaires, rappels, sorties)
     • Reminder     (rappels santé — médicaments, vaccins)
   et renvoie le PLUS PROCHE (fenêtre : commencé il y a < 1 h).
   Le RDV santé garde la priorité d'affichage à titre égal.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

interface NextEventData {
  id: string;
  title: string;
  date: string;
  location: string | null;
  kind: "rdv" | "agenda" | "rappel";
  memberName: string | null;
  countdownMin: number;
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ houseId: string }> },
) {
  if (!idleRateLimit(req, "events")) {
    return fail(429, "Trop de requêtes — réessayez dans une minute.");
  }

  const { houseId } = await ctx.params;
  if (!houseId) return fail(400, "houseId requis.");

  const scope = await resolvePortalScope(req);
  if (!scope) return fail(401, "QR de zone requis (?zone=<slug>).");
  if (!scopeMatchesHousehold(scope, houseId)) {
    return fail(403, "Cette pièce n'appartient pas à ce foyer.");
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() - 60 * 60 * 1000); // commencé depuis < 1 h

  const [appointments, calendar, reminders] = await Promise.all([
    prisma.appointment
      .findMany({
        where: { householdId: houseId, date: { gte: windowStart } },
        orderBy: { date: "asc" },
        take: 5,
        select: { id: true, title: true, date: true, location: true },
      })
      .catch(() => []),
    prisma.calendarEvent
      .findMany({
        where: { householdId: houseId, date: { gte: windowStart } },
        orderBy: { date: "asc" },
        take: 5,
        select: { id: true, title: true, date: true, type: true },
      })
      .catch(() => []),
    prisma.reminder
      .findMany({
        where: { householdId: houseId, triggerAt: { gte: windowStart } },
        orderBy: { triggerAt: "asc" },
        take: 5,
        select: { id: true, text: true, triggerAt: true, type: true, member: { select: { name: true } } },
      })
      .catch(() => []),
  ]);

  const candidates: NextEventData[] = [];

  for (const a of appointments) {
    candidates.push({
      id: `appt-${a.id}`,
      title: a.title,
      date: a.date.toISOString(),
      location: a.location,
      kind: "rdv",
      memberName: null,
      countdownMin: Math.round((a.date.getTime() - now.getTime()) / 60000),
    });
  }
  for (const c of calendar) {
    candidates.push({
      id: `cal-${c.id}`,
      title: c.title,
      date: c.date.toISOString(),
      location: null,
      kind: "agenda",
      memberName: null,
      countdownMin: Math.round((c.date.getTime() - now.getTime()) / 60000),
    });
  }
  for (const r of reminders) {
    candidates.push({
      id: `rem-${r.id}`,
      title: r.text,
      date: r.triggerAt.toISOString(),
      location: null,
      kind: "rappel",
      memberName: r.member?.name ?? null,
      countdownMin: Math.round((r.triggerAt.getTime() - now.getTime()) / 60000),
    });
  }

  // RDV santé prioritaires à titre égal (tri par date puis par kind)
  const kindOrder = { rdv: 0, rappel: 1, agenda: 2 } as const;
  candidates.sort((a, b) => {
    const byDate = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (byDate !== 0) return byDate;
    return kindOrder[a.kind] - kindOrder[b.kind];
  });

  const next = candidates[0] ?? null;
  return NextResponse.json({ success: true, event: next, total: candidates.length });
}
