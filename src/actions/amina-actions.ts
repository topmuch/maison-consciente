'use server';

/* ═══════════════════════════════════════════════════════════════
   AMINA — Actions CRUD de la Base de Connaissances (Phase 1, v21.0)

   ACCÈS (cahier des charges) :
   • Lecture  → tous les membres du foyer (consultation via Amina)
   • Écriture → UNIQUEMENT le propriétaire du foyer (QR Maître)
                ou le Super Admin (dashboard)
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { getAuthUser } from '@/lib/server-auth';
import { revalidatePath } from 'next/cache';

const MANAGER_ROLES = ['owner', 'superadmin'];

async function requireManager() {
  const auth = await getAuthUser();
  if (!MANAGER_ROLES.includes(auth.user.role || '')) {
    throw new Error('Modification réservée au propriétaire du foyer (QR Maître)');
  }
  return auth;
}

async function requireMember() {
  return getAuthUser();
}

/* ═══ FAMILLE ═══ */

export async function getFamilyMembers() {
  try {
    const auth = await requireMember();
    return await db.familyMember.findMany({
      where: { householdId: auth.householdId, isActive: true },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, name: true, role: true, phone: true, school: true,
        allergies: true, memberPreferences: true, email: true,
      },
    });
  } catch {
    return [];
  }
}

export async function saveFamilyMember(input: {
  id?: string;
  name: string;
  role?: string;
  phone?: string;
  school?: string;
  allergies?: string[];
  preferences?: Record<string, string>;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireManager();
    if (!input.name?.trim()) return { success: false, error: 'Le nom est requis' };
    const data = {
      name: input.name.trim(),
      role: input.role || 'Parent',
      phone: input.phone?.trim() || null,
      school: input.school?.trim() || null,
      allergies: JSON.stringify(input.allergies ?? []),
      memberPreferences: JSON.stringify(input.preferences ?? {}),
    };
    if (input.id) {
      await db.familyMember.update({ where: { id: input.id }, data });
    } else {
      await db.familyMember.create({
        data: {
          ...data,
          householdId: auth.householdId,
          trackingToken: crypto.randomUUID(),
        },
      });
    }
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erreur serveur' };
  }
}

export async function deleteFamilyMember(id: string): Promise<{ success: boolean }> {
  try {
    const auth = await requireManager();
    await db.familyMember.updateMany({
      where: { id, householdId: auth.householdId },
      data: { isActive: false },
    });
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch {
    return { success: false };
  }
}

/* ═══ RÈGLES DE LA MAISON ═══ */

export async function getHouseRules() {
  try {
    const auth = await requireMember();
    return await db.houseRule.findMany({
      where: { householdId: auth.householdId },
      orderBy: { createdAt: 'asc' },
    });
  } catch {
    return [];
  }
}

export async function saveHouseRule(input: { id?: string; text: string }): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireManager();
    if (!input.text?.trim()) return { success: false, error: 'Le texte est requis' };
    if (input.id) {
      await db.houseRule.updateMany({ where: { id: input.id, householdId: auth.householdId }, data: { text: input.text.trim() } });
    } else {
      await db.houseRule.create({ data: { householdId: auth.householdId, text: input.text.trim() } });
    }
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erreur serveur' };
  }
}

export async function deleteHouseRule(id: string): Promise<{ success: boolean }> {
  try {
    const auth = await requireManager();
    await db.houseRule.deleteMany({ where: { id, householdId: auth.householdId } });
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch {
    return { success: false };
  }
}

/* ═══ CONTACTS IMPORTANTS ═══ */

const CONTACT_CATEGORIES = ['plombier', 'electricien', 'voisin', 'medecin', 'garage', 'autre'] as const;

export async function getHouseContacts() {
  try {
    const auth = await requireMember();
    return await db.houseContact.findMany({
      where: { householdId: auth.householdId },
      orderBy: { createdAt: 'asc' },
    });
  } catch {
    return [];
  }
}

export async function saveHouseContact(input: {
  id?: string;
  category?: string;
  name: string;
  phone: string;
  specialty?: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await requireManager();
    if (!input.name?.trim() || !input.phone?.trim()) return { success: false, error: 'Nom et téléphone requis' };
    const category = CONTACT_CATEGORIES.includes((input.category ?? 'autre') as (typeof CONTACT_CATEGORIES)[number])
      ? (input.category ?? 'autre')
      : 'autre';
    const data = {
      category,
      name: input.name.trim(),
      phone: input.phone.trim(),
      specialty: input.specialty?.trim() || null,
    };
    if (input.id) {
      await db.houseContact.updateMany({ where: { id: input.id, householdId: auth.householdId }, data });
    } else {
      await db.houseContact.create({ data: { ...data, householdId: auth.householdId } });
    }
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erreur serveur' };
  }
}

export async function deleteHouseContact(id: string): Promise<{ success: boolean }> {
  try {
    const auth = await requireManager();
    await db.houseContact.deleteMany({ where: { id, householdId: auth.householdId } });
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch {
    return { success: false };
  }
}

/* ═══ PRÉFÉRENCES GÉNÉRALES ═══ */

export async function getKnowledgePreferences(): Promise<Record<string, string>> {
  try {
    const auth = await requireMember();
    const household = await db.household.findUnique({
      where: { id: auth.householdId },
      select: { knowledgePrefs: true },
    });
    const parsed = household?.knowledgePrefs;
    return (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, string>;
  } catch {
    return {};
  }
}

export async function saveKnowledgePreferences(prefs: Record<string, string>): Promise<{ success: boolean }> {
  try {
    const auth = await requireManager();
    await db.household.update({ where: { id: auth.householdId }, data: { knowledgePrefs: prefs } });
    revalidatePath('/dashboard/settings/knowledge');
    return { success: true };
  } catch {
    return { success: false };
  }
}
