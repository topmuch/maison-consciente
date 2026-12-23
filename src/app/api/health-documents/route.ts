/* ═══════════════════════════════════════════════════════════════
   HEALTH DOCUMENTS API — ordonnances, vaccins, analyses, rapports

   GET    /api/health-documents?profileId=… → liste métadonnées
   POST   /api/health-documents { profileId, title, category?,
                                   expiresAt?, dataBase64, mimeType }
   DELETE /api/health-documents?id=…

   Le fichier binaire vit dans MediaItem sous un nom réservé
   « sante-doc-<docId> » (jamais servi via /api/media public) ;
   le binaire authentifié est servi par /api/health-documents/file.
   Limites : 5 Mo, MIME whitelist (PDF + JPEG/PNG/WebP).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';

export const dynamic = 'force-dynamic';

const MAX_DOC_SIZE = 5 * 1024 * 1024; // 5 Mo
const ALLOWED_DOC_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
const CATEGORIES = ['ordonnance', 'vaccin', 'analyse', 'rapport', 'autre'] as const;

const uploadSchema = z.object({
  profileId: z.string().trim().min(1, 'profileId requis'),
  title: z.string().trim().min(1, 'Titre requis').max(200),
  category: z.enum(CATEGORIES).optional(),
  expiresAt: z.string().optional().nullable(),
  dataBase64: z.string().min(1, 'Fichier requis'),
  mimeType: z.string().trim().min(1),
});

function isAllowedDocMime(mime: string): boolean {
  return (ALLOWED_DOC_MIME as readonly string[]).includes(mime);
}

/* ═══ GET — liste des documents d'un profil (métadonnées) ═══ */
export async function GET(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const profileId = request.nextUrl.searchParams.get('profileId');
    if (!profileId) {
      return NextResponse.json(
        { success: false, error: 'profileId requis' },
        { status: 400 },
      );
    }
    const profile = await db.healthProfile.findFirst({
      where: { id: profileId, householdId },
      select: { id: true },
    });
    if (!profile) {
      return NextResponse.json(
        { success: false, error: 'Profil introuvable dans ce foyer' },
        { status: 404 },
      );
    }
    const documents = await db.healthDocument.findMany({
      where: { profileId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        category: true,
        mediaItemId: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ success: true, documents });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-DOCS] list error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ═══ POST — upload : HealthDocument (métadonnées) + MediaItem (fichier) ═══ */
export async function POST(request: NextRequest) {
  try {
    const { householdId, user } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const parsed = uploadSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const { profileId, title, dataBase64, mimeType } = parsed.data;
    const category = parsed.data.category ?? 'autre';

    const profile = await db.healthProfile.findFirst({
      where: { id: profileId, householdId },
      select: { id: true },
    });
    if (!profile) {
      return NextResponse.json(
        { success: false, error: 'Profil introuvable dans ce foyer' },
        { status: 404 },
      );
    }

    if (!isAllowedDocMime(mimeType)) {
      return NextResponse.json(
        { success: false, error: `Type de fichier non autorisé : ${mimeType} (PDF ou image uniquement)` },
        { status: 415 },
      );
    }

    const decoded = Buffer.from(dataBase64, 'base64');
    if (decoded.byteLength === 0) {
      return NextResponse.json({ success: false, error: 'Fichier vide' }, { status: 400 });
    }
    if (decoded.byteLength > MAX_DOC_SIZE) {
      return NextResponse.json(
        { success: false, error: 'Fichier trop volumineux (max 5 Mo)' },
        { status: 413 },
      );
    }

    let expiresAt: Date | null = null;
    if (parsed.data.expiresAt) {
      const d = new Date(parsed.data.expiresAt);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ success: false, error: 'Date d\u2019expiration invalide' }, { status: 400 });
      }
      expiresAt = d;
    }

    // L'id du MediaItem est réservé à l'avance (unique) pour que le
    // HealthDocument référence toujours le bon fichier dès sa création.
    const mediaItemId = randomUUID();

    // 1) Métadonnées d'abord — le docId sert au nom réservé du MediaItem
    let docId: string;
    try {
      const doc = await db.healthDocument.create({
        data: {
          householdId,
          profileId,
          title,
          category,
          expiresAt,
          mediaItemId,
        },
        select: { id: true },
      });
      docId = doc.id;
    } catch (docError) {
      console.error('[HEALTH-DOCS] create doc error:', docError);
      return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
    }

    // 2) Fichier binaire dans MediaItem (nom réservé « sante-doc-<docId> »)
    try {
      await db.mediaItem.create({
        data: {
          id: mediaItemId,
          householdId,
          name: `sante-doc-${docId}`,
          mimeType,
          size: decoded.byteLength,
          data: dataBase64,
          uploadedBy: user.id || null,
        },
        select: { id: true },
      });
    } catch (mediaError) {
      // Nettoyage : pas de HealthDocument orphelin sans fichier
      await db.healthDocument.delete({ where: { id: docId } }).catch(() => {});
      console.error('[HEALTH-DOCS] upload media error:', mediaError);
      return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
    }

    const document = await db.healthDocument.findUnique({
      where: { id: docId },
      select: {
        id: true,
        title: true,
        category: true,
        mediaItemId: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ success: true, document }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-DOCS] upload error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ═══ DELETE — suppression du document ET du fichier associé ═══ */
export async function DELETE(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'id requis' }, { status: 400 });
    }
    const existing = await db.healthDocument.findFirst({
      where: { id, householdId },
      select: { id: true, mediaItemId: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Document introuvable' }, { status: 404 });
    }
    await db.mediaItem
      .deleteMany({ where: { id: existing.mediaItemId, householdId } })
      .catch(() => {});
    await db.healthDocument.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-DOCS] delete error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
