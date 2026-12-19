/* ═══════════════════════════════════════════════════════════════
   PHOTO DE PROFIL D'UN MEMBRE FAMILLE — sans changement de schéma

   GET    /api/family-members/:id/avatar  → image binaire (si définie)
   POST   /api/family-members/:id/avatar  { dataBase64, mimeType }
          → enregistre la photo (MediaItem « membre-avatar-<id> »)
   DELETE /api/family-members/:id/avatar  → supprime la photo

   La photo est stockée dans la bibliothèque média du foyer sous un
   nom réservé — elle n'apparaît PAS dans l'onglet Photos du portail
   (filtrée par préfixe côté /api/scan comme les autres pochettes).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

export const dynamic = 'force-dynamic';

/* Nom réservé dans la bibliothèque média (Next n'autorise que les
   handlers en export dans un fichier route — helper local). */
function avatarMediaName(memberId: string): string {
  return `membre-avatar-${memberId}`;
}

async function findAvatar(memberId: string, householdId: string) {
  return db.mediaItem.findFirst({
    where: { householdId, name: avatarMediaName(memberId) },
    orderBy: { createdAt: 'desc' },
  });
}

/* ── GET : servir la photo ── */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const member = await db.familyMember.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!member) {
      return NextResponse.json({ success: false, error: 'Membre inconnu' }, { status: 404 });
    }
    const item = await findAvatar(id, member.householdId);
    if (!item) {
      return NextResponse.json({ success: false, error: 'Pas de photo' }, { status: 404 });
    }
    const bytes = Buffer.from(item.data, 'base64');
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': item.mimeType,
        'Cache-Control': 'private, max-age=60',
      },
    });
  } catch (error) {
    console.error('[FamilyMemberAvatar] GET error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ── POST : définir / remplacer la photo (auth dashboard) ── */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await getAuthUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    const { id } = await params;
    const member = await db.familyMember.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!member || member.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Membre non trouvé' }, { status: 404 });
    }

    const body = (await req.json()) as { dataBase64?: string; mimeType?: string };
    const dataBase64 = (body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
    const mimeType = (body.mimeType || 'image/jpeg').toLowerCase();
    if (!dataBase64 || !mimeType.startsWith('image/')) {
      return NextResponse.json(
        { success: false, error: 'Image invalide (base64 + mimeType image/* requis)' },
        { status: 400 },
      );
    }
    const decoded = Buffer.from(dataBase64, 'base64');
    if (decoded.length === 0 || decoded.length > 2_000_000) {
      return NextResponse.json(
        { success: false, error: 'Image trop volumineuse (max ~2 Mo)' },
        { status: 400 },
      );
    }

    // Remplacement : l'ancienne photo est retirée
    const existing = await findAvatar(id, member.householdId);
    if (existing) {
      await db.mediaItem.delete({ where: { id: existing.id } });
    }
    const item = await db.mediaItem.create({
      data: {
        householdId: member.householdId,
        name: avatarMediaName(id),
        mimeType,
        size: decoded.length,
        data: dataBase64,
        uploadedBy: auth.user?.id ?? null,
      },
      select: { id: true },
    });
    return NextResponse.json({ success: true, avatarId: item.id }, { status: 201 });
  } catch (error) {
    console.error('[FamilyMemberAvatar] POST error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

/* ── DELETE : retirer la photo (auth dashboard) ── */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await getAuthUser();
    if (!auth) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }
    const { id } = await params;
    const member = await db.familyMember.findUnique({
      where: { id },
      select: { householdId: true },
    });
    if (!member || member.householdId !== auth.householdId) {
      return NextResponse.json({ success: false, error: 'Membre non trouvé' }, { status: 404 });
    }
    const existing = await findAvatar(id, member.householdId);
    if (existing) {
      await db.mediaItem.delete({ where: { id: existing.id } });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[FamilyMemberAvatar] DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
