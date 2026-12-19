/* ═══════════════════════════════════════════════════════════════
   REMINDERS API — rappels programmés annoncés par Maellis (TTS)

   GET    /api/reminders   → liste (actifs + déclenchés récemment)
   POST   /api/reminders   → { text, triggerAt, type?, recurrenceRule? }
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';
import { isValidRecurrence } from '@/lib/reminder-utils';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  text: z.string().trim().min(1, 'Message requis').max(300),
  triggerAt: z.string().min(4), // ISO
  type: z.enum(['general', 'medication', 'birthday', 'appointment']).optional(),
  recurrenceRule: z.string().optional().nullable(), // "hourly"|"daily"|"weekly"|"monthly"|null
});

export async function GET() {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const reminders = await db.reminder.findMany({
      where: { householdId },
      orderBy: [{ triggerAt: 'asc' }],
      take: 100,
    });
    const now = Date.now();
    return NextResponse.json({
      success: true,
      reminders: reminders
        .map((r) => ({
          ...r,
          active: r.isRecurring || (!r.notified && r.triggerAt.getTime() > now - 3600 * 1000),
        }))
        .sort((a, b) => {
          // Actifs d'abord (par triggerAt), puis historique récent
          if (a.active !== b.active) return a.active ? -1 : 1;
          return new Date(a.triggerAt).getTime() - new Date(b.triggerAt).getTime();
        }),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[REMINDERS] list error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const triggerAt = new Date(parsed.data.triggerAt);
    if (Number.isNaN(triggerAt.getTime())) {
      return NextResponse.json({ success: false, error: 'Date invalide' }, { status: 400 });
    }
    const rule = parsed.data.recurrenceRule && isValidRecurrence(parsed.data.recurrenceRule)
      ? parsed.data.recurrenceRule
      : null;

    // La PREMIÈRE occurrence se déclenche à triggerAt exactement —
    // le scheduler avance ensuite la récurrence après chaque annonce.
    const reminder = await db.reminder.create({
      data: {
        householdId,
        text: parsed.data.text,
        triggerAt,
        type: parsed.data.type ?? 'general',
        isRecurring: Boolean(rule),
        recurrenceRule: rule,
        nextFireAt: triggerAt,
      },
    });
    return NextResponse.json({ success: true, reminder }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[REMINDERS] create error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
