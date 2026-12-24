import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════════════
   DELETE /api/voice-messages/:id — suppression manuelle d'un
   message vocal par le foyer (les messages sont conservés jusqu'à
   consultation ; l'écoute ne les supprime pas automatiquement).
   ═══════════════════════════════════════════════════════════════ */

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getAuthUser();
    const { id } = await params;
    const message = await db.voiceMessage.findUnique({ where: { id }, select: { householdId: true } });
    if (!message || message.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
    }
    await db.voiceMessage.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
  }
}
