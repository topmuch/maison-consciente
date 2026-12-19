import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAuthUser, getOptionalAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════
   VOICE HISTORY API — dernières commandes vocales

   GET /api/voice/history?zoneSlug=<slug>&take=10
   (session OU zoneSlug du portail)
   ═══════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    let householdId: string | null = null;
    try {
      const auth = await getAuthUser();
      householdId = auth.householdId;
    } catch {
      const zoneSlug = req.nextUrl.searchParams.get('zoneSlug');
      if (zoneSlug) {
        const zone = await prisma.zone.findUnique({
          where: { qrCode: zoneSlug },
          select: { householdId: true },
        });
        householdId = zone?.householdId ?? null;
      }
    }

    if (!householdId) {
      await getOptionalAuthUser().catch(() => null);
      return NextResponse.json({ success: false, error: 'Non autorisé' }, { status: 401 });
    }

    const take = Math.min(Math.max(parseInt(req.nextUrl.searchParams.get('take') ?? '10', 10) || 10, 1), 30);
    const logs = await prisma.voiceLog.findMany({
      where: { householdId },
      orderBy: { createdAt: 'desc' },
      take,
      select: { id: true, intent: true, originalText: true, success: true, createdAt: true },
    });

    return NextResponse.json({ success: true, history: logs });
  } catch (err) {
    console.error('[VoiceHistory] Error:', err);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
