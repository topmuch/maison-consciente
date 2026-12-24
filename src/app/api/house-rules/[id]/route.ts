import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';
import { isOwnerUser } from '@/lib/owner';

/* ═══════════════════════════════════════════════════════════════
   RÈGLES DE LA MAISON — règle individuelle (v26.0)

   PATCH  /api/house-rules/:id  (propriétaire uniquement)
          • toggle      : { isActive: true|false }        — 1 clic
          • personnaliser : { customMessage?, triggerTime?,
                              recipients?, intensity?, voice?,
                              daysOfWeek?, title?, description?, category? }
   DELETE /api/house-rules/:id  (propriétaire, règles personnalisées
          seulement — les templates du catalogue se désactivent)
   ═══════════════════════════════════════════════════════════════ */

const patchSchema = z.object({
  isActive: z.boolean().optional(),
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(300).optional(),
  category: z.string().trim().max(30).optional(),
  triggerTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  recipients: z.array(z.string().trim().min(1).max(64)).min(1).optional(),
  customMessage: z.string().trim().max(500).nullable().optional(),
  intensity: z.enum(['doux', 'normal', 'insistant']).optional(),
  voice: z.enum(['female', 'male']).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthUser();
    if (!(await isOwnerUser(auth.user.id))) {
      return NextResponse.json({ success: false, error: 'Réservé au propriétaire du foyer (QR Maître)' }, { status: 403 });
    }
    const { id } = await params;
    const existing = await db.houseRule.findUnique({ where: { id } });
    if (!existing || existing.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Règle introuvable' }, { status: 404 });
    }

    const parsed = patchSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? 'Validation échouée' }, { status: 400 });
    }
    const d = parsed.data;

    const rule = await db.houseRule.update({
      where: { id },
      data: {
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
        ...(d.title !== undefined ? { title: d.title, text: `${d.title} — ${existing.description}` } : {}),
        ...(d.description !== undefined ? { description: d.description, text: `${existing.title} — ${d.description}` } : {}),
        ...(d.category !== undefined ? { category: d.category } : {}),
        ...(d.triggerTime !== undefined ? { triggerTime: d.triggerTime } : {}),
        ...(d.daysOfWeek !== undefined ? { daysOfWeek: JSON.stringify(d.daysOfWeek) } : {}),
        ...(d.recipients !== undefined ? { recipients: JSON.stringify(d.recipients) } : {}),
        ...(d.customMessage !== undefined ? { customMessage: d.customMessage } : {}),
        ...(d.intensity !== undefined ? { intensity: d.intensity } : {}),
        ...(d.voice !== undefined ? { voice: d.voice } : {}),
      },
    });

    return NextResponse.json({ success: true, rule });
  } catch (error) {
    console.error('[HOUSE-RULES] PATCH:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthUser();
    if (!(await isOwnerUser(auth.user.id))) {
      return NextResponse.json({ success: false, error: 'Réservé au propriétaire du foyer (QR Maître)' }, { status: 403 });
    }
    const { id } = await params;
    const existing = await db.houseRule.findUnique({ where: { id } });
    if (!existing || existing.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Règle introuvable' }, { status: 404 });
    }
    if (existing.isTemplate) {
      return NextResponse.json({ success: false, error: 'Les règles du catalogue ne se suppriment pas — désactivez-les' }, { status: 400 });
    }
    await db.houseRule.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[HOUSE-RULES] DELETE:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
