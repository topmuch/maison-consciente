/* ═══════════════════════════════════════════════════════════════
   HISTORIQUE DE CONNEXION / PRÉSENCE D'UN MEMBRE FAMILLE

   GET /api/family-members/:id/history
   → 15 derniers évènements de tracking (LocationLog) : entrées /
     sorties de zones (« Maison », « École »…), mises à jour GPS,
     batterie. Auth dashboard requise.
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await getAuthUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    const { id } = await params;
    const member = await db.familyMember.findUnique({
      where: { id },
      select: { householdId: true, name: true },
    });
    if (!member || member.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Membre non trouvé' }, { status: 404 });
    }

    const logs = await db.locationLog.findMany({
      where: { memberId: id },
      orderBy: { createdAt: 'desc' },
      take: 15,
      select: {
        id: true,
        event: true,
        geoFenceName: true,
        lat: true,
        lng: true,
        battery: true,
        createdAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      member: { id, name: member.name },
      logs: logs.map((l) => ({
        id: l.id,
        event: l.event,
        geoFenceName: l.geoFenceName,
        lat: l.lat,
        lng: l.lng,
        battery: l.battery,
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error('[FamilyMemberHistory] error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
