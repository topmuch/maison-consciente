/* ═══════════════════════════════════════════════════════
   API PLAYLIST ITEMS — ajout / retrait d'un média

   POST   /api/playlists/[id]/items   { mediaId, addedByName? }
   DELETE /api/playlists/[id]/items?itemId=…
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/* ── POST : ajouter un média en fin de playlist ── */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;
    const body = await request.json();

    const playlist = await db.playlist.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!playlist) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const media = await db.mediaAsset.findFirst({
      where: { id: String(body.mediaId || ''), householdId: householdId },
      select: { id: true },
    });
    if (!media) {
      return NextResponse.json({ success: false, error: 'Média introuvable' }, { status: 404 });
    }

    const last = await db.playlistItem.findFirst({
      where: { playlistId: id },
      orderBy: { position: 'desc' },
      select: { position: true },
    });

    const item = await db.playlistItem.create({
      data: {
        playlistId: id,
        mediaId: media.id,
        position: (last?.position ?? -1) + 1,
        addedByName: body.addedByName ? String(body.addedByName).slice(0, 60) : 'Foyer',
      },
      include: { media: true },
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[PlaylistItems POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ── DELETE : retirer un média de la playlist ── */
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;
    const itemId = new URL(request.url).searchParams.get('itemId');

    if (!itemId) {
      return NextResponse.json({ success: false, error: 'itemId requis' }, { status: 400 });
    }

    const playlist = await db.playlist.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!playlist) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const item = await db.playlistItem.findFirst({
      where: { id: itemId, playlistId: id },
      select: { id: true },
    });
    if (!item) {
      return NextResponse.json({ success: false, error: 'Élément introuvable' }, { status: 404 });
    }

    await db.playlistItem.delete({ where: { id: itemId } });

    /* ── Recompacter les positions après retrait ── */
    const remaining = await db.playlistItem.findMany({
      where: { playlistId: id },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    await db.$transaction(
      remaining.map((it, index) =>
        db.playlistItem.update({ where: { id: it.id }, data: { position: index } })
      )
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[PlaylistItems DELETE] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
