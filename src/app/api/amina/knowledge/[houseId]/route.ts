import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server-auth';
import { getKnowledgeContext } from '@/lib/amina-knowledge';

/* ═══════════════════════════════════════════════════════
   AMINA — API de consultation de la Base de Connaissances

   GET /api/amina/knowledge/[houseId]
   → contexte complet (manuel + temps réel) en JSON.

   Consultation : tous les membres du foyer (session requise).
   Modification : JAMAIS ici — voir src/actions/amina-actions.ts
   (réservée au propriétaire QR Maître / Super Admin).
   ═══════════════════════════════════════════════════════ */

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ houseId: string }> },
) {
  try {
    const auth = await getAuthUser();
    const { houseId } = await params;

    if (houseId !== auth.householdId && auth.user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Accès refusé' }, { status: 403 });
    }

    const context = await getKnowledgeContext(houseId);
    return NextResponse.json({ success: true, householdId: houseId, ...context });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Session expirée ou erreur serveur' },
      { status: 401 },
    );
  }
}
