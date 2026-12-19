/* ═══════════════════════════════════════════════════════
   API CONTINUE WATCHING — position de lecture partagée foyer

   POST /api/media/progress
        { mediaId, positionSec, durationSec?, deviceLabel?, memberName? }
        Public (QR physique dans la maison — même modèle de confiance
        que /api/scan/actions). Household dérivé du média lui-même.

   GET  /api/media/progress?mediaId=…   → position de reprise
   GET  /api/media/progress?list=1      → derniers visionnages du foyer (auth)
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { mediaId, positionSec, durationSec, deviceLabel, memberName } = body || {};

    if (!mediaId || typeof positionSec !== 'number' || !Number.isFinite(positionSec)) {
      return NextResponse.json(
        { success: false, error: 'mediaId et positionSec requis' },
        { status: 400 }
      );
    }

    const media = await db.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { id: true, householdId: true, durationSec: true },
    });
    if (!media) {
      return NextResponse.json({ success: false, error: 'Média introuvable' }, { status: 404 });
    }

    const pos = Math.max(0, Math.round(positionSec));
    const dur = Math.max(0, Math.round(durationSec ?? media.durationSec ?? 0));

    const progress = await db.watchProgress.upsert({
      where: { mediaId },
      update: {
        positionSec: pos,
        durationSec: dur,
        deviceLabel: deviceLabel ? String(deviceLabel).slice(0, 60) : '',
        memberName: memberName ? String(memberName).slice(0, 60) : '',
      },
      create: {
        householdId: media.householdId,
        mediaId,
        positionSec: pos,
        durationSec: dur,
        deviceLabel: deviceLabel ? String(deviceLabel).slice(0, 60) : '',
        memberName: memberName ? String(memberName).slice(0, 60) : '',
      },
    });

    return NextResponse.json({ success: true, progress }, { status: 201 });
  } catch (error) {
    console.error('[MediaProgress POST] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mediaId = searchParams.get('mediaId');
    const list = searchParams.get('list');

    /* ── Position d'un média précis (public — page scan) ── */
    if (mediaId) {
      const progress = await db.watchProgress.findUnique({
        where: { mediaId },
        select: {
          positionSec: true,
          durationSec: true,
          deviceLabel: true,
          memberName: true,
          updatedAt: true,
        },
      });
      return NextResponse.json({ success: true, progress: progress || null });
    }

    /* ── Liste "reprendre" du foyer (dashboard) ── */
    if (list) {
      const { householdId, user } = await requireHousehold();
      const items = await db.watchProgress.findMany({
        where: { householdId: householdId, positionSec: { gt: 5 } },
        orderBy: { updatedAt: 'desc' },
        take: 12,
        include: {
          media: { select: { id: true, title: true, posterUrl: true, durationSec: true } },
        },
      });
      return NextResponse.json({ success: true, items });
    }

    return NextResponse.json({ success: false, error: 'Paramètre requis' }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[MediaProgress GET] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
