/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Media API (Phase 2)

   GET /api/media            → Liste (métadonnées, auth foyer)
   GET /api/media?id=…       → Téléchargement inline (public — page scan)
   POST /api/media           → Upload JSON { name, mimeType, dataBase64 } (auth foyer)
   DELETE /api/media?id=…    → Suppression (auth foyer)
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';
import {
  MAX_MEDIA_SIZE,
  isAllowedMimeType,
  sanitizeFileName,
} from '@/lib/media-utils';

function isAuthError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message === 'UNAUTHORIZED' || error.message === 'NO_HOUSEHOLD')
  );
}

/* ═══ GET — liste (auth) ou fichier inline (public) ═══ */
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

  // ── Liste : réservée au foyer connecté ──
  try {
    const { householdId } = await requireHousehold();
    const items = await db.mediaItem.findMany({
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
    });
    return NextResponse.json({ success: true, items });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MEDIA] GET error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ═══ POST — Upload (auth foyer) ═══ */
export async function POST(request: NextRequest) {
  try {
    const { householdId, user } = await requireHousehold();

    let body: { name?: string; mimeType?: string; dataBase64?: string };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
    }

    const name = sanitizeFileName(body.name || '');
    const mimeType = (body.mimeType || '').toLowerCase();
    const dataBase64 = body.dataBase64 || '';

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

    return NextResponse.json({ success: true, item });
  } catch (error) {
    if (isAuthError(error)) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MEDIA] POST error:', error);
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ═══ DELETE — Suppression (auth foyer) ═══ */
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
