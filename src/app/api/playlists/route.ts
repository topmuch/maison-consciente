/* ═══════════════════════════════════════════════════════
   API PLAYLISTS — CRUD complet

   GET   /api/playlists          → playlists + items + votes agrégés
   POST  /api/playlists          { name, type, zoneSlug?, createdByName?,
                                   mediaIds?, schedule? { enabled, day, time, recurring } }
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

/* ── GET : toutes les playlists du foyer ── */
export async function GET() {
  try {
    const { householdId, user } = await requireHousehold();

    const playlists = await db.playlist.findMany({
      where: { householdId: householdId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: {
          orderBy: { position: 'asc' },
          include: {
            media: {
              select: {
                id: true,
                title: true,
                type: true,
                source: true,
                youtubeId: true,
                posterUrl: true,
                durationSec: true,
                genre: true,
                year: true,
              },
            },
          },
        },
        votes: { select: { mediaId: true, memberName: true, value: true } },
      },
    });

    return NextResponse.json({ success: true, playlists });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Playlists GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ── POST : créer une playlist ── */
export async function POST(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();
    const body = await request.json();

    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ success: false, error: 'Nom requis' }, { status: 400 });
    }

    const schedule = body.schedule || {};
    const scheduleEnabled = Boolean(schedule.enabled);
    if (scheduleEnabled && (!schedule.day || !schedule.time)) {
      return NextResponse.json(
        { success: false, error: 'Jour et heure requis si programmation activée' },
        { status: 400 }
      );
    }

    const mediaIds: string[] = Array.isArray(body.mediaIds) ? body.mediaIds.slice(0, 100) : [];

    // Vérifier que les médias appartiennent au foyer
    const validMedia = mediaIds.length
      ? await db.mediaAsset.findMany({
          where: { id: { in: mediaIds }, householdId: householdId },
          select: { id: true },
        })
      : [];
    const validIds = new Set(validMedia.map((m) => m.id));

    const playlist = await db.playlist.create({
      data: {
        householdId: householdId,
        name: name.slice(0, 120),
        type: ['movie', 'serie', 'youtube', 'music'].includes(body.type) ? body.type : 'movie',
        zoneSlug: body.zoneSlug ? String(body.zoneSlug).slice(0, 120) : null,
        createdByName: body.createdByName ? String(body.createdByName).slice(0, 60) : 'Foyer',
        scheduleEnabled,
        scheduleDay: scheduleEnabled && schedule.day ? String(schedule.day) : null,
        scheduleTime: scheduleEnabled && schedule.time ? String(schedule.time) : null,
        recurring: ['daily', 'weekly', 'monthly', 'once'].includes(schedule.recurring)
          ? schedule.recurring
          : 'weekly',
        items: {
          create: mediaIds
            .filter((id) => validIds.has(id))
            .map((mediaId, index) => ({
              mediaId,
              position: index,
              addedByName: body.createdByName || 'Foyer',
            })),
        },
      },
      include: { items: { orderBy: { position: 'asc' }, include: { media: true } } },
    });

    return NextResponse.json({ success: true, playlist }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Playlists POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
