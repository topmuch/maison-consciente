import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════════════
   DELETE /api/voice-messages/:id — suppression manuelle d'un
   message vocal (conservé jusqu'à suppression ; l'écoute ne
   supprime rien automatiquement).

   Autorisations acceptées (le QR est visité SANS session) :
     • Session dashboard       — foyer de la session (comportement historique) ;
     • ?token=<QR personnel>   — membre du portail /m/<token> : peut supprimer
       n'importe quel message de SON foyer (personnel ou famille) ;
     • ?zone=<qrCode zone>     — portail QR /scan/<zone> : peut supprimer les
       enregistrements laissés sur CE QR (même modèle que le POST public).
   ═══════════════════════════════════════════════════════════════ */

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const token = req.nextUrl.searchParams.get('token');
    const zoneSlug = req.nextUrl.searchParams.get('zone');

    const message = await db.voiceMessage.findUnique({
      where: { id },
      select: { householdId: true, zoneSlug: true },
    });
    if (!message) {
      return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
    }

    /* 1) Session dashboard (comportement historique) */
    let sessionHouseholdId: string | null = null;
    try {
      const auth = await getAuthUser();
      sessionHouseholdId = auth.householdId;
    } catch {
      sessionHouseholdId = null; // Visite QR sans session — autorisations alternatives ci-dessous
    }
    if (sessionHouseholdId) {
      if (message.householdId !== sessionHouseholdId) {
        return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
      }
      await db.voiceMessage.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    /* 2) QR personnel du membre (portail /m/<token>) — membre du foyer du message */
    if (token) {
      const member = await db.familyMember.findFirst({
        where: { OR: [{ scanQrToken: token }, { trackingToken: token }] },
        select: { householdId: true, isActive: true },
      });
      if (!member || !member.isActive || member.householdId !== message.householdId) {
        return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
      }
      await db.voiceMessage.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    /* 3) QR de la zone (portail /scan/<slug>) — uniquement les messages laissés sur CE QR */
    if (zoneSlug) {
      const zone = await db.zone.findUnique({
        where: { qrCode: zoneSlug },
        select: { householdId: true },
      });
      if (!zone || zone.householdId !== message.householdId || message.zoneSlug !== zoneSlug) {
        return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
      }
      await db.voiceMessage.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json(
      { success: false, error: 'Autorisation requise — session, token membre ou zone du QR' },
      { status: 401 }
    );
  } catch {
    return NextResponse.json({ success: false, error: 'Suppression impossible — réessayez' }, { status: 500 });
  }
}
