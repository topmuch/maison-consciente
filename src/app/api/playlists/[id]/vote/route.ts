/* ═══════════════════════════════════════════════════════
   API PLAYLIST VOTE — "On regarde quoi ce soir ?" 👍 / 👎

   POST /api/playlists/[id]/vote   { mediaId, memberName, value: 1 | -1 }
   Un vote par membre et par média (mis à jour si re-vote).
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;
    const body = await request.json();

    const memberName = String(body.memberName || user.name || 'Foyer').trim().slice(0, 60);
    const mediaId = String(body.mediaId || '');
    const value = Number(body.value);

    if (!mediaId || ![1, -1].includes(value)) {
      return NextResponse.json(
        { success: false, error: 'mediaId et value (1 ou -1) requis' },
        { status: 400 }
      );
    }

    const playlist = await db.playlist.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!playlist) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    /* ── Re-voter le même sens = retirer le vote (toggle) ── */
    const existing = await db.playlistVote.findUnique({
      where: { playlistId_mediaId_memberName: { playlistId: id, mediaId, memberName } },
      select: { id: true, value: true },
    });

    let vote;
    if (existing && existing.value === value) {
      await db.playlistVote.delete({ where: { id: existing.id } });
      vote = null;
    } else if (existing) {
      vote = await db.playlistVote.update({ where: { id: existing.id }, data: { value } });
    } else {
      vote = await db.playlistVote.create({ data: { playlistId: id, mediaId, memberName, value } });
    }

    /* ── Tally à jour ── */
    const votes = await db.playlistVote.groupBy({
      by: ['mediaId', 'value'],
      where: { playlistId: id },
      _count: { _all: true },
    });

    return NextResponse.json({ success: true, vote, tally: votes });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[PlaylistVote] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
