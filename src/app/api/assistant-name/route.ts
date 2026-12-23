import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { DEFAULT_ASSISTANT_NAME, getAssistantName } from '@/lib/assistant-name';

// ═══════════════════════════════════════════════════════════════
// ASSISTANT NAME API — nom public de l'assistant du foyer
//
// GET /api/assistant-name            → { name: "Maellis" } (défaut)
// GET /api/assistant-name?zoneSlug=x → nom du foyer possédant la zone
//
// Public (comme /api/scan) : le nom de l'assistant n'est pas une
// donnée sensible et permet aux portails QR publics (orbe vocale,
// annonces) d'annoncer le bon nom (ex. « Amina »).
// ═══════════════════════════════════════════════════════════════

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const zoneSlug = req.nextUrl.searchParams.get('zoneSlug');

    if (zoneSlug) {
      const zone = await prisma.zone.findUnique({
        where: { qrCode: zoneSlug },
        select: { householdId: true },
      });
      if (zone?.householdId) {
        const name = await getAssistantName(zone.householdId);
        return NextResponse.json({ success: true, name });
      }
    }

    // Session authentifiée : nom du foyer de l'utilisateur
    try {
      const { getAuthUser } = await import('@/lib/server-auth');
      const auth = await getAuthUser();
      if (auth?.householdId) {
        const name = await getAssistantName(auth.householdId);
        return NextResponse.json({ success: true, name });
      }
    } catch {
      /* non connecté → défaut */
    }

    return NextResponse.json({ success: true, name: DEFAULT_ASSISTANT_NAME });
  } catch {
    return NextResponse.json({ success: true, name: DEFAULT_ASSISTANT_NAME });
  }
}
