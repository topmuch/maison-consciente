/* ═══════════════════════════════════════════════════════
   API MÉDIAS — Modification / suppression d'un média

   PATCH   /api/media/[id]   { title, genre, year, durationMin, description, actors }
   DELETE  /api/media/[id]
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireHousehold } from '@/core/auth/guards';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;
    const body = await request.json();

    const existing = await db.mediaAsset.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Média introuvable' }, { status: 404 });
    }

    const durationMin = Number(body.durationMin);
    const year = Number(body.year);

    const media = await db.mediaAsset.update({
      where: { id },
      data: {
        ...(body.title !== undefined
          ? { title: String(body.title).trim().slice(0, 200) }
          : {}),
        ...(body.genre !== undefined ? { genre: String(body.genre).trim().slice(0, 60) } : {}),
        ...(body.type !== undefined && ['movie', 'serie', 'youtube', 'music'].includes(body.type)
          ? { type: body.type }
          : {}),
        ...(Number.isFinite(durationMin) && durationMin > 0
          ? { durationSec: Math.round(durationMin * 60) }
          : {}),
        ...(Number.isFinite(year) && year > 1880 && year < 2100
          ? { year: Math.round(year) }
          : {}),
        ...(body.description !== undefined
          ? { description: String(body.description).trim().slice(0, 600) }
          : {}),
        ...(body.actors !== undefined
          ? {
              actors: JSON.stringify(
                Array.isArray(body.actors) ? body.actors.slice(0, 12).map(String) : []
              ),
            }
          : {}),
      },
    });

    return NextResponse.json({ success: true, media });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Media PATCH] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const { householdId, user } = await requireHousehold();
    const { id } = await params;

    const existing = await db.mediaAsset.findFirst({
      where: { id, householdId: householdId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Média introuvable' }, { status: 404 });
    }

    await db.mediaAsset.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED') {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    console.error('[Media DELETE] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
