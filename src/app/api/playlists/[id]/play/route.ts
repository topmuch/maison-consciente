/* ═══════════════════════════════════════════════════════
   API PLAYLIST PLAY — statistiques de lecture

   POST /api/playlists/[id]/play   → plays +1, lastPlayedAt = now
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;

    const found = await db.playlist.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!found) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const playlist = await db.playlist.update({
      where: { id },
      data: { plays: { increment: 1 }, lastPlayedAt: new Date() },
      select: { id: true, plays: true, lastPlayedAt: true },
    });

    return NextResponse.json({ success: true, playlist });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[PlaylistPlay] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
