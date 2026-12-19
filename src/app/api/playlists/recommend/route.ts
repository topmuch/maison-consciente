/* ═══════════════════════════════════════════════════════
   API RECOMMANDATIONS — "Maellis, quel film ce soir ?"

   GET /api/playlists/recommend?mode=tonight
   GET /api/playlists/recommend?mode=similar&similarTo=American+History+X
   GET /api/playlists/recommend?genre=action&maxDurationMin=120
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { requireHousehold } from '@/core/auth/guards';
import { recommendForHousehold } from '@/lib/playlist-recommend';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();
    const { searchParams } = new URL(request.url);

    const mode = searchParams.get('mode') === 'similar' ? 'similar' : 'tonight';
    const genre = searchParams.get('genre') || undefined;
    const maxDurationMin = Number(searchParams.get('maxDurationMin')) || undefined;
    const similarTo = searchParams.get('similarTo') || undefined;

    const result = await recommendForHousehold({
      householdId: householdId,
      mode,
      genre,
      maxDurationMin,
      similarToTitle: similarTo,
      limit: 3,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Recommend] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
