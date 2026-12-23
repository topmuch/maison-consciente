/* ═══════════════════════════════════════════════════════════════
   HEALTH DOCUMENTS FILE API — binaire authentifié du carnet santé

   GET /api/health-documents/file?id=<docId>
     → session du même foyer OBLIGATOIRE (jamais public) ;
       renvoie Buffer.from(data,'base64') avec Content-Type correct
       et Content-Disposition inline (nom propre dérivé du titre).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';
import { sanitizeFileName } from '@/lib/media-utils';

export const dynamic = 'force-dynamic';

const EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export async function GET(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const id = request.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'id requis' }, { status: 400 });
    }

    // Scoping strict : le document doit appartenir au foyer de la session
    const doc = await db.healthDocument.findFirst({
      where: { id, householdId },
      select: { title: true, mediaItemId: true },
    });
    if (!doc) {
      return NextResponse.json({ success: false, error: 'Document introuvable' }, { status: 404 });
    }

    const item = await db.mediaItem.findUnique({
      where: { id: doc.mediaItemId },
      select: { data: true, mimeType: true },
    });
    if (!item) {
      return NextResponse.json({ success: false, error: 'Fichier introuvable' }, { status: 404 });
    }

    const bytes = Buffer.from(item.data, 'base64');
    const ext = EXTENSIONS[item.mimeType] ?? '';
    const fileName = sanitizeFileName(doc.title || 'document-sante') + ext;

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': item.mimeType,
        'Content-Length': String(bytes.byteLength),
        'Content-Disposition': `inline; filename="${encodeURIComponent(fileName)}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-DOCS] file error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
