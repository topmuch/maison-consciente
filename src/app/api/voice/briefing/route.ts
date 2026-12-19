/* ═══════════════════════════════════════════════════════════════
   VOICE BRIEFING — briefing vocal personnalisé (dashboard)

   GET /api/voice/briefing →
   { name, greeting, eventsToday: [], remindersToday: [],
     missedReminders: [] (rattrapage : déclenchés pendant l'absence) }
   ═══════════════════════════════════════════════════════════════ */

import { NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';
import { getAuthUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await getAuthUser();
    const { householdId } = auth;
    const name = auth.user?.name?.trim() || null;

    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart.getTime() + 86400000);

    // Rendez-vous & événements du jour
    const [events, appointments, reminders] = await Promise.all([
      db.calendarEvent.findMany({
        where: { householdId, date: { gte: dayStart, lt: dayEnd } },
        orderBy: { date: 'asc' },
        select: { id: true, title: true, date: true, type: true },
      }),
      db.appointment.findMany({
        where: { householdId, date: { gte: dayStart, lt: dayEnd } },
        orderBy: { date: 'asc' },
        select: { id: true, title: true, date: true, location: true },
      }),
      db.reminder.findMany({
        where: {
          householdId,
          triggerAt: { gte: dayStart, lt: dayEnd },
          OR: [{ notified: false }, { isRecurring: true }],
        },
        orderBy: { triggerAt: 'asc' },
        select: { id: true, text: true, triggerAt: true, type: true },
      }),
    ]);

    // Rattrapage : rappels déclenchés pendant l'absence (24 dernières heures)
    const missed = await db.reminder.findMany({
      where: {
        householdId,
        lastFiredAt: { gte: new Date(now.getTime() - 86400000) },
      },
      orderBy: { lastFiredAt: 'desc' },
      take: 5,
      select: { id: true, text: true, lastFiredAt: true },
    });

    const hour = now.getHours();
    const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

    return NextResponse.json({
      success: true,
      name,
      greeting,
      eventsToday: events.map((e) => ({
        id: e.id,
        title: e.title,
        at: e.date.toISOString(),
        kind: 'event',
        type: e.type,
      })),
      appointmentsToday: appointments.map((a) => ({
        id: a.id,
        title: a.title,
        at: a.date.toISOString(),
        location: a.location,
        kind: 'appointment',
      })),
      remindersToday: reminders.map((r) => ({
        id: r.id,
        text: r.text,
        at: r.triggerAt.toISOString(),
        type: r.type,
        kind: 'reminder',
      })),
      missedReminders: missed.map((r) => ({
        id: r.id,
        text: r.text,
        firedAt: r.lastFiredAt?.toISOString() ?? null,
      })),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[BRIEFING] error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
