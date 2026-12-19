/* ═══════════════════════════════════════════════════════
   API MÉDIAS — Bibliothèque de contenus (YouTube actif)

   GET    /api/media?q=&genre=&type=&year=&maxDurationMin=
   POST   /api/media          { title, url, type, genre, year, durationMin, description, actors }
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';
import { extractYouTubeId, youtubeThumbnail } from '@/lib/youtube';

export const dynamic = 'force-dynamic';

/* ── GET : bibliothèque filtrable ── */
export async function GET(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get('q')?.trim();
    const genre = searchParams.get('genre')?.trim();
    const type = searchParams.get('type')?.trim();
    const year = searchParams.get('year')?.trim();
    const maxDurationMin = searchParams.get('maxDurationMin');

    const where: Record<string, unknown> = { householdId: householdId };
    if (q) where.title = { contains: q };
    if (genre && genre !== 'all') where.genre = { contains: genre };
    if (type && type !== 'all') where.type = type;
    if (year && Number.isFinite(Number(year))) where.year = Number(year);
    if (maxDurationMin && Number.isFinite(Number(maxDurationMin))) {
      where.durationSec = { lte: Number(maxDurationMin) * 60, gt: 0 };
    }

    const media = await db.mediaAsset.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        progress: {
          select: { positionSec: true, durationSec: true, memberName: true, updatedAt: true },
        },
      },
    });

    const genres = await db.mediaAsset.findMany({
      where: { householdId: householdId ?? '' },
      select: { genre: true },
      distinct: ['genre'],
    });

    return NextResponse.json({
      success: true,
      media,
      genres: genres.map((g) => g.genre).filter(Boolean).sort(),
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Media GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ── POST : ajout d'un média YouTube à la bibliothèque ── */
export async function POST(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();
    const body = await request.json();

    const url = String(body.url || '').trim();
    if (!url) {
      return NextResponse.json({ success: false, error: 'URL YouTube requise' }, { status: 400 });
    }
    if (!body.title || !String(body.title).trim()) {
      return NextResponse.json({ success: false, error: 'Titre requis' }, { status: 400 });
    }

    const youtubeId = extractYouTubeId(url);
    if (!youtubeId) {
      return NextResponse.json(
        { success: false, error: 'URL YouTube invalide — aucun ID de vidéo trouvé' },
        { status: 400 }
      );
    }

    const durationMin = Number(body.durationMin);
    const year = Number(body.year);

    const media = await db.mediaAsset.create({
      data: {
        householdId: householdId,
        title: String(body.title).trim().slice(0, 200),
        type: ['movie', 'serie', 'youtube', 'music'].includes(body.type) ? body.type : 'youtube',
        source: 'youtube',
        url: url.trim(),
        youtubeId,
        posterUrl: youtubeThumbnail(youtubeId),
        durationSec: Number.isFinite(durationMin) && durationMin > 0 ? Math.round(durationMin * 60) : 0,
        genre: body.genre ? String(body.genre).trim().slice(0, 60) : '',
        year: Number.isFinite(year) && year > 1880 && year < 2100 ? Math.round(year) : null,
        description: body.description ? String(body.description).trim().slice(0, 600) : '',
        actors: JSON.stringify(
          Array.isArray(body.actors) ? body.actors.slice(0, 12).map(String) : []
        ),
        addedByName: 'Dashboard',
      },
    });

    return NextResponse.json({ success: true, media }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Media POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
