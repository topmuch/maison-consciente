import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthUser } from '@/lib/server-auth';
import { isOwnerUser } from '@/lib/owner';
import { db } from '@/lib/db';
import { acceptSuggestion, SUGGESTION_TTL_DAYS } from '@/lib/amina-suggestions';

/* ═══════════════════════════════════════════════════════════════
   AMINA — API DES SUGGESTIONS (v30.0, Phase 3)

   GET  /api/amina/suggestions
        → suggestions du foyer (pattern + shopping) + statistiques
          (total / acceptées / refusées / en attente) + canEdit
          (propriétaire seul) ; les pending de plus de 7 jours
          basculent automatiquement en « expired ».
   POST /api/amina/suggestions
        { id, action: "accept" | "reject",
          overrides?: { title, triggerTime, daysOfWeek, recipients, message } }
        → propriétaire uniquement ; accept crée la vraie règle
          programmée (HouseRule) ou ajoute l'article à la liste
          active (shopping) — immédiatement actif dans Amina.
   ═══════════════════════════════════════════════════════════════ */

const postSchema = z.object({
  id: z.string().trim().min(1).max(64),
  action: z.enum(['accept', 'reject']),
  overrides: z
    .object({
      title: z.string().trim().min(2).max(120).optional(),
      triggerTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
      recipients: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
      message: z.string().trim().min(2).max(500).optional(),
    })
    .optional(),
});

/* Expiration automatique des suggestions trop anciennes */
async function expireOld(householdId: string): Promise<void> {
  const cutoff = new Date(Date.now() - SUGGESTION_TTL_DAYS * 86_400_000);
  await db.aminaSuggestion.updateMany({
    where: { householdId, status: 'pending', createdAt: { lt: cutoff } },
    data: { status: 'expired' },
  }).catch(() => { /* non bloquant */ });
}

export async function GET() {
  try {
    const auth = await getAuthUser();
    await expireOld(auth.householdId);

    const [suggestions, members] = await Promise.all([
      db.aminaSuggestion.findMany({
        where: { householdId: auth.householdId },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 60,
      }),
      db.familyMember.findMany({
        where: { householdId: auth.householdId, isActive: true },
        select: { id: true, name: true, avatarColor: true },
      }),
    ]);

    const pending = suggestions.filter((s) => s.status === 'pending');
    const history = suggestions.filter((s) => s.status !== 'pending');
    const stats = {
      total: suggestions.length,
      accepted: suggestions.filter((s) => s.status === 'accepted').length,
      rejected: suggestions.filter((s) => s.status === 'rejected').length,
      pending: pending.length,
      expired: suggestions.filter((s) => s.status === 'expired').length,
    };

    const canEdit = await isOwnerUser(auth.user.id);

    return NextResponse.json({
      success: true,
      pending,
      history: history.slice(0, 30),
      stats,
      members,
      canEdit,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('UNAUTHORIZED') || msg.includes('NO_HOUSEHOLD')) {
      return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
    }
    console.error('[AMINA-SUGGESTIONS] GET:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    if (!(await isOwnerUser(auth.user.id))) {
      return NextResponse.json({ success: false, error: 'Réservé au propriétaire du foyer (QR Maître)' }, { status: 403 });
    }
    const parsed = postSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message ?? 'Validation échouée' }, { status: 400 });
    }
    const { id, action, overrides } = parsed.data;

    if (action === 'reject') {
      const suggestion = await db.aminaSuggestion.findFirst({ where: { id, householdId: auth.householdId } });
      if (!suggestion) {
        return NextResponse.json({ success: false, error: 'Suggestion introuvable' }, { status: 404 });
      }
      if (suggestion.status !== 'pending') {
        return NextResponse.json({ success: false, error: 'Suggestion déjà traitée' }, { status: 400 });
      }
      await db.aminaSuggestion.update({
        where: { id: suggestion.id },
        data: { status: 'rejected', reviewedAt: new Date(), reviewedBy: auth.user.id },
      });
      return NextResponse.json({ success: true, status: 'rejected' });
    }

    // accept
    const result = await acceptSuggestion(auth.householdId, id, auth.user.id, overrides ?? {});
    if (!result.ok) {
      return NextResponse.json({ success: false, error: result.error }, { status: result.error?.includes('introuvable') ? 404 : 400 });
    }
    return NextResponse.json({ success: true, status: 'accepted', ruleId: result.ruleId });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('UNAUTHORIZED') || msg.includes('NO_HOUSEHOLD')) {
      return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
    }
    console.error('[AMINA-SUGGESTIONS] POST:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
