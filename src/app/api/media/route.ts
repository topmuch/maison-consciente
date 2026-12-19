/* ═══════════════════════════════════════════════════════
   API MÉDIAS — Union de deux bibliothèques :

   1) Bibliothèque de contenus YouTube / films (MediaAsset)
      GET    /api/media?q=&genre=&type=&year=&maxDurationMin=
             → { success, media, genres }  (+ items des fichiers)
      POST   /api/media { title, url, type, genre, year,
                          durationMin, description, actors }
      DELETE /api/media/:id  (voir ./[id]/route.ts)

   2) Fichiers multimédia du foyer (MediaItem, base64)
      GET /api/media?id=…       → Téléchargement inline (public — page scan)
      GET /api/media            → Liste fichiers → { success, items }
      POST /api/media           → Upload JSON { name, mimeType, dataBase64 }
      DELETE /api/media?id=…    → Suppression fichier
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';
import { extractYouTubeId, youtubeThumbnail } from '@/lib/youtube';
import {
  MAX_MEDIA_SIZE,
  isAllowedMimeType,
  sanitizeFileName,
} from '@/lib/media-utils';

export const dynamic = 'force-dynamic';

function isAuthError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'UNAUTHORIZED' || error.message === 'NO_HOUSEHOLD')
  );
}

/* ═══ GET — fichier inline (public) OU listes du foyer (auth) ═══ */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');

  // ── Fichier inline : public (affiché sur les pages scan) ──
  if (id) {
    try {
      const item = await db.mediaItem.findUnique({
        where: { id },
        select: { data: true, mimeType: true, name: true },
      });
      if (!item) {
        return NextResponse.json({ error: 'Média introuvable' }, { status: 404 });
      }
      const bytes = Buffer.from(item.data, 'base64');
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          'Content-Type': item.mimeType,
          'Content-Length': String(bytes.byteLength),
          'Content-Disposition': `inline; filename="${encodeURIComponent(item.name)}"`,
          'Cache-Control': 'public, max-age=86400, immutable',
        },
      });
    } catch (error) {
      console.error('[MEDIA] GET(id) error:', error);
      return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
    }
  }

  // ── Listes : réservées au foyer connecté ──
  //    - media + genres : bibliothèque YouTube/films filtrable (MediaAsset)
  //    - items : fichiers uploadés du foyer (MediaItem)
  try {
    const { householdId } = await requireHousehold();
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

    const [media, genres, items] = await Promise.all([
      db.mediaAsset.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: {
          progress: {
            select: { positionSec: true, durationSec: true, memberName: true, updatedAt: true },
          },
        },
      }),
      db.mediaAsset.findMany({
        where: { householdId: householdId ?? '' },
        select: { genre: true },
        distinct: ['genre'],
      }),
      db.mediaItem.findMany({
        where: { householdId },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          name: true,
          mimeType: true,
          size: true,
          uploadedBy: true,
          createdAt: true,
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      media,
      genres: genres.map((g) => g.genre).filter(Boolean).sort(),
      items,
    });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MEDIA] GET error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ═══ POST — ajout média YouTube (MediaAsset) OU upload fichier (MediaItem) ═══ */
export async function POST(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
    }

    /* ── A) Upload de fichier (name/mimeType/dataBase64) → MediaItem ── */
    if (body.dataBase64 !== undefined) {
      const name = sanitizeFileName(String(body.name || ''));
      const mimeType = String(body.mimeType || '').toLowerCase();
      const dataBase64 = String(body.dataBase64 || '');

      if (!name || !mimeType || !dataBase64) {
        return NextResponse.json(
          { error: 'name, mimeType et dataBase64 sont requis' },
          { status: 400 },
        );
      }
      if (!isAllowedMimeType(mimeType)) {
        return NextResponse.json({ error: `Type non autorisé : ${mimeType}` }, { status: 415 });
      }

      const decoded = Buffer.from(dataBase64, 'base64');
      if (decoded.byteLength === 0) {
        return NextResponse.json({ error: 'Fichier vide' }, { status: 400 });
      }
      if (decoded.byteLength > MAX_MEDIA_SIZE) {
        return NextResponse.json(
          { error: 'Fichier trop volumineux (max 20 Mo)' },
          { status: 413 },
        );
      }

      const item = await db.mediaItem.create({
        data: {
          householdId,
          name,
          mimeType,
          size: decoded.byteLength,
          data: dataBase64,
          uploadedBy: user?.id || null,
        },
        select: {
          id: true,
          name: true,
          mimeType: true,
          size: true,
          createdAt: true,
        },
      });

      return NextResponse.json({ success: true, item }, { status: 201 });
    }

    /* ── B) Ajout d'un média YouTube à la bibliothèque → MediaAsset ── */
    const url = String(body.url || '').trim();
    if (!url) {
      return NextResponse.json(
        { success: false, error: 'URL YouTube requise (ou name/mimeType/dataBase64 pour un fichier)' },
        { status: 400 }
      );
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
        type: ['movie', 'serie', 'youtube', 'music'].includes(String(body.type)) ? String(body.type) : 'youtube',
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
    if (isAuthError(error)) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MEDIA] POST error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ═══ DELETE — Suppression d'un fichier (MediaItem, auth foyer) ═══
   (les MediaAsset se suppriment via DELETE /api/media/:id) ═══ */
export async function DELETE(request: NextRequest) {
  try {
    const { householdId } = await requireHousehold();
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'id requis' }, { status: 400 });
    }

    const existing = await db.mediaItem.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!existing || existing.householdId !== householdId) {
      return NextResponse.json({ error: 'Média introuvable' }, { status: 404 });
    }

    await db.mediaItem.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MEDIA] DELETE error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
