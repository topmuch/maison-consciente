/* ═══════════════════════════════════════════════════════
   API PLAYLIST DUPLICATE — copier une playlist existante

   POST /api/playlists/[id]/duplicate   → "Copie de <nom>"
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

    const source = await db.playlist.findFirst({
      where: { id, householdId: householdId },
      include: { items: { orderBy: { position: 'asc' }, select: { mediaId: true, addedByName: true } } },
    });
    if (!source) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const copy = await db.playlist.create({
      data: {
        householdId: householdId,
        name: `Copie de ${source.name}`.slice(0, 120),
        type: source.type,
        zoneSlug: source.zoneSlug,
        createdByName: user.name || 'Foyer',
        scheduleEnabled: false, // la copie n'hérite pas de la programmation
        recurring: source.recurring,
        items: {
          create: source.items.map((item, index) => ({
            mediaId: item.mediaId,
            position: index,
            addedByName: item.addedByName,
          })),
        },
      },
      include: { items: { orderBy: { position: 'asc' }, include: { media: true } } },
    });

    return NextResponse.json({ success: true, playlist: copy }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[PlaylistDuplicate] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
