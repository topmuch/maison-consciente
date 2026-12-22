'use server';

import { db } from '@/lib/db';
import { getAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Health Server Actions

   CRUD des rappels santé (médicaments, vaccins, consultations).
   Extension carnet santé : cible membre (memberId validé comme
   appartenant au foyer), types vaccine/checkup, récurrence
   « tous les N jours » (everyNDays + règle "everyN").
   ═══════════════════════════════════════════════════════ */

/* ── Types ── */
export interface ReminderRecord {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
  isRecurring: boolean;
  recurrenceRule: string | null;
  everyNDays: number | null;
  memberId: string | null;
  memberName: string | null;
  memberAvatarColor: string | null;
  notified: boolean;
  createdAt: string;
}

const HEALTH_REMINDER_TYPES = [
  'general',
  'medication',
  'vaccine',
  'checkup',
  'birthday',
  'appointment',
] as const;

type HealthReminderType = (typeof HEALTH_REMINDER_TYPES)[number];

function isHealthReminderType(value: string): value is HealthReminderType {
  return (HEALTH_REMINDER_TYPES as readonly string[]).includes(value);
}

function isValidEveryN(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650;
}

/* ── Validation du membre cible (appartenance au foyer) ── */
async function verifyMember(householdId: string, memberId: string) {
  return db.familyMember.findFirst({
    where: { id: memberId, householdId },
    select: { id: true, name: true, avatarColor: true },
  });
}

export async function getReminders(
  type?: string,
  householdId?: string,
  memberId?: string,
): Promise<ReminderRecord[]> {
  try {
    const auth = await getAuthUser();
    if (householdId && householdId !== auth.householdId) {
      return [];
    }
    const effectiveHouseholdId = auth.householdId;

    const where: Record<string, unknown> = {};
    if (type && type !== 'all' && isHealthReminderType(type)) {
      where.type = type;
    }
    if (effectiveHouseholdId) {
      where.householdId = effectiveHouseholdId;
    }
    if (memberId) {
      where.memberId = memberId;
    }

    const reminders = await db.reminder.findMany({
      where,
      orderBy: { triggerAt: 'asc' },
      take: 100,
      include: {
        member: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    return reminders.map((r) => ({
      id: r.id,
      text: r.text,
      triggerAt: r.triggerAt.toISOString(),
      type: r.type,
      isRecurring: r.isRecurring,
      recurrenceRule: r.recurrenceRule,
      everyNDays: r.everyNDays,
      memberId: r.memberId,
      memberName: r.member?.name ?? null,
      memberAvatarColor: r.member?.avatarColor ?? null,
      notified: r.notified,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch {
    return [];
  }
}

export async function createReminder(input: {
  text: string;
  triggerAt: string;
  type?: string;
  isRecurring?: boolean;
  recurrenceRule?: string;
  everyNDays?: number | null;
  memberId?: string | null;
  householdId?: string;
}): Promise<{ success: boolean; error?: string; reminder?: ReminderRecord }> {
  try {
    const auth = await getAuthUser();
    if (!input.text || !input.triggerAt) {
      return { success: false, error: 'Champs requis manquants' };
    }

    const triggerDate = new Date(input.triggerAt);
    if (isNaN(triggerDate.getTime())) {
      return { success: false, error: 'Date invalide' };
    }

    const householdId = auth.householdId;
    if (!householdId) {
      return { success: false, error: 'Aucun foyer trouvé' };
    }

    // Cible membre : validation stricte de l'appartenance au foyer
    let memberId: string | null = null;
    let memberName: string | null = null;
    let memberAvatarColor: string | null = null;
    if (input.memberId) {
      const member = await verifyMember(householdId, input.memberId);
      if (!member) {
        return { success: false, error: 'Membre introuvable dans ce foyer' };
      }
      memberId = member.id;
      memberName = member.name;
      memberAvatarColor = member.avatarColor;
    }

    // Récurrence « tous les N jours » : everyNDays présent ⇒ règle "everyN"
    let isRecurring = input.isRecurring ?? false;
    let recurrenceRule = input.recurrenceRule ?? null;
    let everyNDays: number | null = null;
    if (isValidEveryN(input.everyNDays)) {
      everyNDays = input.everyNDays;
      recurrenceRule = 'everyN';
      isRecurring = true;
    } else if (recurrenceRule === 'everyN') {
      // règle everyN sans everyNDays valide → refus explicite
      return { success: false, error: 'everyNDays (1-3650) est requis avec la règle everyN' };
    }

    const type = input.type && isHealthReminderType(input.type) ? input.type : 'general';

    const created = await db.reminder.create({
      data: {
        householdId,
        text: input.text,
        triggerAt: triggerDate,
        type,
        isRecurring,
        recurrenceRule,
        everyNDays,
        memberId,
        nextFireAt: triggerDate,
      },
    });

    return {
      success: true,
      reminder: {
        id: created.id,
        text: created.text,
        triggerAt: created.triggerAt.toISOString(),
        type: created.type,
        isRecurring: created.isRecurring,
        recurrenceRule: created.recurrenceRule,
        everyNDays: created.everyNDays,
        memberId: created.memberId,
        memberName,
        memberAvatarColor,
        notified: created.notified,
        createdAt: created.createdAt.toISOString(),
      },
    };
  } catch (error) {
    console.error('[health-actions] createReminder error:', error);
    return { success: false, error: 'Erreur serveur' };
  }
}

export async function updateReminder(
  id: string,
  updates: {
    text?: string;
    triggerAt?: string;
    type?: string;
    isRecurring?: boolean;
    recurrenceRule?: string;
    everyNDays?: number | null;
    memberId?: string | null;
  },
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    if (!id) {
      return { success: false, error: 'ID requis' };
    }

    // Verify household ownership
    const existing = await db.reminder.findUnique({
      where: { id },
      select: { householdId: true, recurrenceRule: true },
    });
    if (!existing || existing.householdId !== auth.householdId) {
      return { success: false, error: 'Rappel non trouvé ou accès refusé' };
    }

    const data: Record<string, unknown> = {};
    if (updates.text !== undefined) data.text = updates.text;
    if (updates.triggerAt !== undefined) {
      const d = new Date(updates.triggerAt);
      if (isNaN(d.getTime())) return { success: false, error: 'Date invalide' };
      data.triggerAt = d;
    }
    if (updates.type !== undefined && isHealthReminderType(updates.type)) {
      data.type = updates.type;
    }

    // Cible membre : validation stricte de l'appartenance au foyer
    if (updates.memberId !== undefined) {
      if (updates.memberId === null) {
        data.memberId = null;
      } else {
        const member = await verifyMember(auth.householdId, updates.memberId);
        if (!member) {
          return { success: false, error: 'Membre introuvable dans ce foyer' };
        }
        data.memberId = member.id;
      }
    }

    // Récurrence everyN : everyNDays présent ⇒ règle "everyN" ; null ⇒ sortie
    if (updates.everyNDays !== undefined) {
      if (isValidEveryN(updates.everyNDays)) {
        data.everyNDays = updates.everyNDays;
        data.recurrenceRule = 'everyN';
        data.isRecurring = true;
      } else {
        data.everyNDays = null;
        // On sort de la règle everyN seulement si c'était la règle en cours
        if (updates.recurrenceRule === undefined && existing.recurrenceRule === 'everyN') {
          data.recurrenceRule = null;
          data.isRecurring = Boolean(updates.isRecurring ?? false);
        }
      }
    } else if (updates.recurrenceRule !== undefined) {
      if (updates.recurrenceRule === 'everyN' && !isValidEveryN(updates.everyNDays)) {
        return { success: false, error: 'everyNDays (1-3650) est requis avec la règle everyN' };
      }
      data.recurrenceRule = updates.recurrenceRule || null;
      if (updates.isRecurring !== undefined) data.isRecurring = updates.isRecurring;
    }

    await db.reminder.update({
      where: { id },
      data,
    });

    return { success: true };
  } catch {
    return { success: false, error: 'Erreur serveur' };
  }
}

export async function deleteReminder(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    if (!id) {
      return { success: false, error: 'ID requis' };
    }

    // Verify household ownership
    const existing = await db.reminder.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!existing || existing.householdId !== auth.householdId) {
      return { success: false, error: 'Rappel non trouvé ou accès refusé' };
    }

    await db.reminder.delete({
      where: { id },
    });

    return { success: true };
  } catch {
    return { success: false, error: 'Erreur serveur' };
  }
}

export async function toggleReminderNotified(
  id: string,
): Promise<{ success: boolean }> {
  try {
    const auth = await getAuthUser();
    const reminder = await db.reminder.findUnique({
      where: { id },
      select: { notified: true, householdId: true },
    });

    if (!reminder || reminder.householdId !== auth.householdId) {
      return { success: false };
    }

    await db.reminder.update({
      where: { id },
      data: { notified: !reminder.notified },
    });

    return { success: true };
  } catch {
    return { success: false };
  }
}
