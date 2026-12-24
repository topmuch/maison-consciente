'use server';

/* ═══════════════════════════════════════════════════════════════
   AMINA — Configuration du Centre de Notifications Vocales
   Lecture : tous les membres · Écriture : propriétaire (QR Maître)
   ou Super Admin uniquement.
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { getAuthUser } from '@/lib/server-auth';
import { revalidatePath } from 'next/cache';

const MANAGER_ROLES = ['owner', 'superadmin'];

const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
const safeTime = (v: unknown, fallback: string): string =>
  typeof v === 'string' && TIME_RE.test(v) ? (v.length === 4 ? `0${v}` : v) : fallback;

export async function getAminaVoiceConfig(): Promise<Record<string, string | number | boolean>> {
  try {
    const auth = await getAuthUser();
    const hh = await db.household.findUnique({
      where: { id: auth.householdId },
      select: { aminaVoiceConfig: true, timezone: true },
    });
    const raw = (hh?.aminaVoiceConfig && typeof hh.aminaVoiceConfig === 'object' ? hh.aminaVoiceConfig : {}) as Record<string, unknown>;
    return { ...raw, timezone: hh?.timezone ?? 'Europe/Paris' };
  } catch {
    return { timezone: 'Europe/Paris' };
  }
}

export async function saveAminaVoiceConfig(input: {
  morningTime?: string;
  afternoonTime?: string;
  schoolCheckEnabled?: boolean;
  schoolCheckTime?: string;
  trashDay?: string;
  trashTime?: string;
  sundayTime?: string;
  quietStart?: string;
  quietEnd?: string;
  lateThresholdMin?: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    if (!MANAGER_ROLES.includes(auth.user.role || '')) {
      return { success: false, error: 'Modification réservée au propriétaire du foyer (QR Maître)' };
    }
    const hh = await db.household.findUnique({
      where: { id: auth.householdId },
      select: { aminaVoiceConfig: true },
    });
    const prev = (hh?.aminaVoiceConfig && typeof hh.aminaVoiceConfig === 'object' ? hh.aminaVoiceConfig : {}) as Record<string, unknown>;
    const next = {
      ...prev,
      morningTime: safeTime(input.morningTime ?? prev.morningTime, '07:30'),
      afternoonTime: safeTime(input.afternoonTime ?? prev.afternoonTime, '18:00'),
      schoolCheckEnabled: input.schoolCheckEnabled ?? Boolean(prev.schoolCheckEnabled ?? false),
      schoolCheckTime: safeTime(input.schoolCheckTime ?? prev.schoolCheckTime, '17:15'),
      trashDay: typeof input.trashDay === 'string' ? input.trashDay : (prev.trashDay ?? 'lundi'),
      trashTime: safeTime(input.trashTime ?? prev.trashTime, '19:30'),
      sundayTime: safeTime(input.sundayTime ?? prev.sundayTime, '19:00'),
      quietStart: safeTime(input.quietStart ?? prev.quietStart, '22:00'),
      quietEnd: safeTime(input.quietEnd ?? prev.quietEnd, '07:00'),
      lateThresholdMin: Math.max(0, Math.min(720, Math.round(Number(input.lateThresholdMin ?? prev.lateThresholdMin ?? 30)))),
    };
    await db.household.update({ where: { id: auth.householdId }, data: { aminaVoiceConfig: next } });
    revalidatePath('/dashboard/amina/notifications');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erreur serveur' };
  }
}
