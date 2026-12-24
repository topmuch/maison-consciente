import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';
import { seedHouseRulesForHousehold } from '@/lib/house-rules-seed';
import { isOwnerUser } from '@/lib/owner';

/* ═══════════════════════════════════════════════════════════════
   RÈGLES DE LA MAISON (v26.0) — catalogue hybride d'Amina

   GET    /api/house-rules
          → seed automatique (idempotent) + règles + compteurs +
            membres (destinataires) + canEdit (propriétaire seul)
   POST   /api/house-rules        — créer une règle personnalisée (owner)
          { title, category?, triggerTime?, triggerCondition?, recipients?,
            message?, intensity?, voice?, daysOfWeek? }
   ═══════════════════════════════════════════════════════════════ */

const createSchema = z.object({
  title: z.string().trim().min(2, 'Le titre doit contenir au moins 2 caractères').max(120),
  description: z.string().trim().max(300).optional(),
  category: z.string().trim().max(30).default('autre'),
  triggerType: z.enum(['scheduled', 'automatic', 'manual']).default('scheduled'),
  triggerTime: z.string().regex(/^\d{2}:\d{2}$/, 'Heure invalide (HH:MM)').nullable().optional(),
  triggerCondition: z.string().trim().max(60).default('daily'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  recipients: z.array(z.string().trim().min(1).max(64)).min(1).default(['all']),
  message: z.string().trim().max(500).optional(),
  intensity: z.enum(['doux', 'normal', 'insistant']).default('normal'),
  voice: z.enum(['female', 'male']).default('female'),
});

export async function GET() {
  try {
    const auth = await getAuthUser();

    // Seed idempotent NON bloquant : si l'import échoue, le dashboard reste lisible
    let seed: { imported: number; migrated: number; alreadySeeded: boolean } | null = null;
    try {
      seed = await seedHouseRulesForHousehold(auth.householdId);
    } catch (e) {
      console.error('[HOUSE-RULES] seed (non bloquant):', e);
    }

    const rules = await db.houseRule.findMany({
      where: { householdId: auth.householdId },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });

    // Membres du foyer (sélecteur de destinataires)
    const members = await db.familyMember.findMany({
      where: { householdId: auth.householdId, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, avatarColor: true },
    });

    // Compteurs par catégorie
    const counts: Record<string, { total: number; active: number }> = {};
    for (const r of rules) {
      const c = (counts[r.category] ??= { total: 0, active: 0 });
      c.total += 1;
      if (r.isActive) c.active += 1;
    }

    const canEdit = await isOwnerUser(auth.user.id);

    return NextResponse.json({
      success: true,
      rules,
      counts,
      members,
      canEdit,
      seed,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[HOUSE-RULES] GET error:', message);
    if (message.includes('UNAUTHORIZED') || message.includes('NO_HOUSEHOLD')) {
      return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
    }
    return NextResponse.json({ success: false, error: `Erreur serveur: ${message}` }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    if (!(await isOwnerUser(auth.user.id))) {
      return NextResponse.json({ success: false, error: 'Réservé au propriétaire du foyer (QR Maître)' }, { status: 403 });
    }
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? 'Validation échouée' }, { status: 400 });
    }
    const d = parsed.data;
    if (d.triggerType === 'scheduled' && !d.triggerTime) {
      return NextResponse.json({ success: false, error: 'Une règle programmée doit avoir une heure (HH:MM)' }, { status: 400 });
    }

    const rule = await db.houseRule.create({
      data: {
        householdId: auth.householdId,
        text: `${d.title} — ${d.description || 'règle personnalisée du foyer'}`,
        title: d.title,
        description: d.description ?? '',
        category: d.category,
        isActive: true,
        triggerType: d.triggerType,
        triggerTime: d.triggerType === 'scheduled' ? d.triggerTime! : null,
        triggerCondition: d.triggerCondition,
        daysOfWeek: JSON.stringify(d.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6]),
        recipients: JSON.stringify(d.recipients),
        defaultMessage: d.message ?? d.title,
        customMessage: d.message ?? null,
        voice: d.voice,
        intensity: d.intensity,
        isTemplate: false,
        priority: 200,
        createdBy: 'owner',
      },
    });

    return NextResponse.json({ success: true, rule });
  } catch (error) {
    console.error('[HOUSE-RULES] POST:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
