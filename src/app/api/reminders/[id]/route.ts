/* ═══════════════════════════════════════════════════════════════
   REMINDERS API — modification / suppression / activation

   PATCH  /api/reminders/[id]  → { text?, triggerAt?, type?,
                                   recurrenceRule?, isActive? }
   DELETE /api/reminders/[id]
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';
import { computeNextFire, computeNextStrict, isValidRecurrence } from '@/lib/reminder-utils';

const updateSchema = z.object({
  text: z.string().trim().min(1).max(300).optional(),
  triggerAt: z.string().min(4).optional(),
  type: z.enum(['general', 'medication', 'birthday', 'appointment']).optional(),
  recurrenceRule: z.string().nullable().optional(),
  isActive: z.boolean().optional(), // réactiver un rappel ponctuel déclenché
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const { id } = await params;
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const existing = await db.reminder.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Rappel introuvable' }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.text !== undefined) data.text = parsed.data.text;
    if (parsed.data.type !== undefined) data.type = parsed.data.type;

    let rule = existing.recurrenceRule;
    let triggerAt = existing.triggerAt;
    if (parsed.data.recurrenceRule !== undefined) {
      rule = parsed.data.recurrenceRule && isValidRecurrence(parsed.data.recurrenceRule)
        ? parsed.data.recurrenceRule
        : null;
      data.recurrenceRule = rule;
      data.isRecurring = Boolean(rule);
    }
    if (parsed.data.triggerAt !== undefined) {
      const d = new Date(parsed.data.triggerAt);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ success: false, error: 'Date invalide' }, { status: 400 });
      }
      triggerAt = d;
      data.triggerAt = d;
    }

    if (parsed.data.isActive === false) {
      // Désactivation : le rappel ne se déclenchera plus
      data.notified = true;
      data.nextFireAt = null;
    } else if (parsed.data.isActive === true) {
      // Réactivation : prochaine occurrence future selon la récurrence
      data.notified = false;
      if (rule && isValidRecurrence(rule) && triggerAt.getTime() <= Date.now()) {
        data.triggerAt = computeNextStrict(rule, new Date(), triggerAt);
        data.nextFireAt = data.triggerAt;
      } else {
        data.nextFireAt = triggerAt;
        data.triggerAt = triggerAt;
      }
    } else {
      // Maj simple : la prochaine occurrence est la date choisie
      // (si elle est passée et récurrente, on avance à la première future)
      if (rule && isValidRecurrence(rule) && triggerAt.getTime() <= Date.now()) {
        data.triggerAt = computeNextStrict(rule, new Date(), triggerAt);
        data.nextFireAt = data.triggerAt;
      } else {
        data.nextFireAt = triggerAt;
      }
      data.notified = false;
    }

    const reminder = await db.reminder.update({ where: { id }, data });
    return NextResponse.json({ success: true, reminder });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[REMINDERS] update error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const { id } = await params;
    const existing = await db.reminder.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Rappel introuvable' }, { status: 404 });
    }
    await db.reminder.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[REMINDERS] delete error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
