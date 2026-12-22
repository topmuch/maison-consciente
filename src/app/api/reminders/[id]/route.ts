/* ═══════════════════════════════════════════════════════════════
   REMINDERS API — modification / suppression / activation

   PATCH  /api/reminders/[id]  → { text?, triggerAt?, type?,
                                   memberId?, recurrenceRule?,
                                   everyNDays?, isActive? }
   DELETE /api/reminders/[id]

   Extension carnet santé : memberId (validé dans le foyer), types
   vaccine/checkup, récurrence "everyN" + everyNDays (1-3650) —
   convention documentée dans src/lib/reminder-utils.ts.
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';
import { computeNextStrict, isValidEveryNDays, isValidRecurrence } from '@/lib/reminder-utils';

const updateSchema = z.object({
  text: z.string().trim().min(1).max(300).optional(),
  triggerAt: z.string().min(4).optional(),
  type: z
    .enum(['general', 'medication', 'vaccine', 'checkup', 'birthday', 'appointment'])
    .optional(),
  memberId: z.string().trim().min(1).nullable().optional(),
  recurrenceRule: z.string().nullable().optional(),
  everyNDays: z.number().int().min(1).max(3650).nullable().optional(),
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

    // Cible membre : validation d'appartenance au foyer (scoping strict)
    if (parsed.data.memberId !== undefined) {
      if (parsed.data.memberId === null) {
        data.memberId = null;
      } else {
        const member = await db.familyMember.findFirst({
          where: { id: parsed.data.memberId, householdId },
          select: { id: true },
        });
        if (!member) {
          return NextResponse.json(
            { success: false, error: 'Membre introuvable dans ce foyer' },
            { status: 400 },
          );
        }
        data.memberId = member.id;
      }
    }

    let rule = existing.recurrenceRule;
    let triggerAt = existing.triggerAt;
    let everyNDays = existing.everyNDays;

    // everyNDays explicite ⇒ bascule "everyN" (ou retour ponctuel si null)
    if (parsed.data.everyNDays !== undefined) {
      everyNDays = parsed.data.everyNDays;
      data.everyNDays = everyNDays;
      if (everyNDays !== null) rule = 'everyN';
      else if (rule === 'everyN') rule = null;
      data.recurrenceRule = rule;
    }

    if (parsed.data.recurrenceRule !== undefined) {
      rule = parsed.data.recurrenceRule && isValidRecurrence(parsed.data.recurrenceRule)
        ? parsed.data.recurrenceRule
        : null;
      if (rule === 'everyN' && !isValidEveryNDays(everyNDays)) {
        return NextResponse.json(
          { success: false, error: 'everyNDays (1-3650) est requis avec la règle everyN' },
          { status: 400 },
        );
      }
      if (rule !== 'everyN') {
        everyNDays = null;
        data.everyNDays = null;
      }
      data.recurrenceRule = rule;
    }

    // Cohérence : la règle "everyN" exige un everyNDays valide
    if (rule === 'everyN' && !isValidEveryNDays(everyNDays)) {
      return NextResponse.json(
        { success: false, error: 'everyNDays (1-3650) est requis avec la règle everyN' },
        { status: 400 },
      );
    }

    if (parsed.data.triggerAt !== undefined) {
      const d = new Date(parsed.data.triggerAt);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ success: false, error: 'Date invalide' }, { status: 400 });
      }
      triggerAt = d;
      data.triggerAt = d;
    }

    data.isRecurring = Boolean(rule);

    if (parsed.data.isActive === false) {
      // Désactivation : le rappel ne se déclenchera plus
      data.notified = true;
      data.nextFireAt = null;
    } else if (parsed.data.isActive === true) {
      // Réactivation : prochaine occurrence future selon la récurrence
      data.notified = false;
      if (rule && isValidRecurrence(rule) && triggerAt.getTime() <= Date.now()) {
        data.triggerAt = computeNextStrict(rule, new Date(), triggerAt, everyNDays);
        data.nextFireAt = data.triggerAt;
      } else {
        data.nextFireAt = triggerAt;
        data.triggerAt = triggerAt;
      }
    } else {
      // Maj simple : la prochaine occurrence est la date choisie
      // (si elle est passée et récurrente, on avance à la première future)
      if (rule && isValidRecurrence(rule) && triggerAt.getTime() <= Date.now()) {
        data.triggerAt = computeNextStrict(rule, new Date(), triggerAt, everyNDays);
        data.nextFireAt = data.triggerAt;
      } else {
        data.nextFireAt = triggerAt;
      }
      data.notified = false;
    }

    const reminder = await db.reminder.update({
      where: { id },
      data,
      include: { member: { select: { id: true, name: true, avatarColor: true } } },
    });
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
