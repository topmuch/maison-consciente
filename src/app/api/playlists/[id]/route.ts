/* ═══════════════════════════════════════════════════════
   API PLAYLIST — Détail, modification, suppression

   GET    /api/playlists/[id]
   PATCH  /api/playlists/[id]   { name?, type?, zoneSlug?, schedule?, itemOrder? }
   DELETE /api/playlists/[id]
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

async function getHouseholdPlaylist(playlistId: string, householdId: string) {
  return db.playlist.findFirst({
    where: { id: playlistId, householdId },
    select: { id: true },
  });
}

/* ── GET : détail complet ── */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;

    const found = await getHouseholdPlaylist(id, householdId);
    if (!found) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const playlist = await db.playlist.findUnique({
      where: { id },
      include: {
        items: {
          orderBy: { position: 'asc' },
          include: { media: { select: { id: true, title: true, youtubeId: true, posterUrl: true, durationSec: true, genre: true, year: true } } },
        },
        votes: true,
      },
    });

    return NextResponse.json({ success: true, playlist });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Playlist GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ── PATCH : renommer, programmer, réordonner ── */
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;
    const body = await request.json();

    const found = await getHouseholdPlaylist(id, householdId);
    if (!found) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    const data: Record<string, unknown> = {};

    if (body.name !== undefined) data.name = String(body.name).trim().slice(0, 120);
    if (body.type !== undefined && ['movie', 'serie', 'youtube', 'music'].includes(body.type))
      data.type = body.type;
    if (body.zoneSlug !== undefined)
      data.zoneSlug = body.zoneSlug ? String(body.zoneSlug).slice(0, 120) : null;

    if (body.schedule !== undefined) {
      const s = body.schedule || {};
      const enabled = Boolean(s.enabled);
      if (enabled && (!s.day || !s.time)) {
        return NextResponse.json(
          { success: false, error: 'Jour et heure requis si programmation activée' },
          { status: 400 }
        );
      }
      data.scheduleEnabled = enabled;
      data.scheduleDay = enabled && s.day ? String(s.day) : null;
      data.scheduleTime = enabled && s.time ? String(s.time) : null;
      if (s.recurring && ['daily', 'weekly', 'monthly', 'once'].includes(s.recurring))
        data.recurring = s.recurring;
    }

    /* ── Réordonnancement drag & drop : itemOrder = [itemId…] ── */
    if (Array.isArray(body.itemOrder)) {
      const items = await db.playlistItem.findMany({
        where: { playlistId: id },
        select: { id: true },
      });
      const owned = new Set(items.map((i) => i.id));
      const order = body.itemOrder.filter((itemId: string) => owned.has(itemId));
      await db.$transaction(
        order.map((itemId: string, index: number) =>
          db.playlistItem.update({ where: { id: itemId }, data: { position: index } })
        )
      );
    }

    const playlist = await db.playlist.update({
      where: { id },
      data,
      include: { items: { orderBy: { position: 'asc' }, include: { media: true } }, votes: true },
    });

    return NextResponse.json({ success: true, playlist });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Playlist PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ── DELETE ── */
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;

    const found = await getHouseholdPlaylist(id, householdId);
    if (!found) {
      return NextResponse.json({ success: false, error: 'Playlist introuvable' }, { status: 404 });
    }

    await db.playlist.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Playlist DELETE] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
