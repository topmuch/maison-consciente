'use server';

import { db } from '@/lib/db';
import { getAuthUser, getOptionalAuthUser } from '@/lib/server-auth';

/* ═══ GARDE D'ACCÈS (v20.0 — cahier des charges Amina) ═══
   La modification, l'ajout et la suppression d'éléments de la
   Base de Connaissances sont réservés au propriétaire du foyer
   (QR Maître) et au Super Admin. Les autres membres consultent
   seulement (getKnowledgeItems / getKnowledgeCategories). */
const MANAGER_ROLES = ['owner', 'superadmin'];

function isManager(auth: { user: { role?: string | null } }): boolean {
  return MANAGER_ROLES.includes(auth.user.role || '');
}

export async function getKnowledgeItems(householdId: string) {
  try {
    const auth = await getOptionalAuthUser();
    if (auth && householdId !== auth.householdId) {
      return [];
    }
    return await db.knowledgeBaseItem.findMany({
      where: { householdId, isActive: true },
      orderBy: [{ category: 'asc' }, { question: 'asc' }],
    });
  } catch {
    return [];
  }
}

export async function createKnowledgeItem(input: {
  householdId: string;
  question: string;
  answer: string;
  category: string;
  room?: string;
  keywords?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    if (!isManager(auth)) {
      return { success: false, error: 'Ajout réservé au propriétaire du foyer (QR Maître)' };
    }
    if (!input.question || !input.answer || !input.category || !input.householdId) {
      return { success: false, error: 'Champs requis manquants' };
    }
    if (input.householdId !== auth.householdId) {
      return { success: false, error: 'Foyer invalide' };
    }
    await db.knowledgeBaseItem.create({
      data: {
        householdId: input.householdId,
        question: input.question,
        answer: input.answer,
        category: input.category,
        room: input.room || null,
        keywords: JSON.stringify(input.keywords || []),
      },
    });
    return { success: true };
  } catch (error) {
    console.error('[knowledge-actions] create error:', error);
    return { success: false, error: 'Erreur serveur' };
  }
}

export async function updateKnowledgeItem(id: string, updates: {
  question?: string;
  answer?: string;
  category?: string;
  room?: string;
  keywords?: string[];
  isActive?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    if (!isManager(auth)) {
      return { success: false, error: 'Modification réservée au propriétaire du foyer (QR Maître)' };
    }
    // Verify household ownership
    const existing = await db.knowledgeBaseItem.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!existing || existing.householdId !== auth.householdId) {
      return { success: false, error: 'Élément non trouvé ou accès refusé' };
    }
    const data: Record<string, unknown> = {};
    if (updates.question !== undefined) data.question = updates.question;
    if (updates.answer !== undefined) data.answer = updates.answer;
    if (updates.category !== undefined) data.category = updates.category;
    if (updates.room !== undefined) data.room = updates.room;
    if (updates.keywords !== undefined) data.keywords = JSON.stringify(updates.keywords);
    if (updates.isActive !== undefined) data.isActive = updates.isActive;

    await db.knowledgeBaseItem.update({ where: { id }, data });
    return { success: true };
  } catch {
    return { success: false, error: 'Erreur serveur' };
  }
}

export async function deleteKnowledgeItem(id: string): Promise<{ success: boolean }> {
  try {
    const auth = await getAuthUser();
    if (!isManager(auth)) {
      return { success: false };
    }
    // Verify household ownership
    const existing = await db.knowledgeBaseItem.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!existing || existing.householdId !== auth.householdId) {
      return { success: false };
    }
    await db.knowledgeBaseItem.delete({ where: { id } });
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function getKnowledgeCategories(householdId: string): Promise<string[]> {
  try {
    const auth = await getOptionalAuthUser();
    if (auth && householdId !== auth.householdId) {
      return [];
    }
    const items = await db.knowledgeBaseItem.findMany({
      where: { householdId, isActive: true },
      select: { category: true },
      distinct: ['category'],
    });
    return items.map(i => i.category);
  } catch {
    return [];
  }
}

/* ═══ Wrappers « mon foyer » (v21.0) — householdId pris de la session,
   jamais du client. Consultation : tous les membres ; écriture : déjà
   gardée owner/superadmin dans les fonctions ci-dessus. ═══ */

export async function getMyKnowledgeItems() {
  try {
    const auth = await getAuthUser();
    return await db.knowledgeBaseItem.findMany({
      where: { householdId: auth.householdId, isActive: true },
      orderBy: [{ category: 'asc' }, { question: 'asc' }],
    });
  } catch {
    return [];
  }
}

export async function getMyKnowledgeCategories(): Promise<string[]> {
  try {
    const auth = await getAuthUser();
    const items = await db.knowledgeBaseItem.findMany({
      where: { householdId: auth.householdId, isActive: true },
      select: { category: true },
      distinct: ['category'],
    });
    return items.map(i => i.category);
  } catch {
    return [];
  }
}

export async function createMyKnowledgeItem(input: {
  question: string;
  answer: string;
  category: string;
  room?: string;
  keywords?: string[];
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await getAuthUser();
    return await createKnowledgeItem({ ...input, householdId: auth.householdId });
  } catch {
    return { success: false, error: 'Erreur serveur' };
  }
}
