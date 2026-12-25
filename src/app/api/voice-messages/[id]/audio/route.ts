import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════════════
   AUDIO d'un message vocal — GET /api/voice-messages/:id/audio
   ?token=<trackingToken> (portail personnel) OU ?zone=<qrCode>
   (portail QR — enregistrement laissé sur CE QR) OU session foyer.
   Le 1er chargement marque le message comme écouté
   (« conservés jusqu'à consultation », v25.0).
   ═══════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const token = req.nextUrl.searchParams.get('token');
    const zoneSlug = req.nextUrl.searchParams.get('zone');

    const message = await db.voiceMessage.findUnique({
      where: { id },
      select: { householdId: true, recipientMemberId: true, zoneSlug: true, audioBase64: true, isListened: true },
    });
    if (!message) {
      return NextResponse.json({ success: false, error: 'Message introuvable' }, { status: 404 });
    }

    // Autorisation : session du foyer OU token du membre destinataire (ou famille)
    let allowed = false;
    try {
      const auth = await getAuthUser();
      allowed = auth.householdId === message.householdId;
    } catch {
      allowed = false;
    }
    if (!allowed && token) {
      const member = await db.familyMember.findFirst({
        where: { OR: [{ scanQrToken: token }, { trackingToken: token }] },
        select: { id: true, householdId: true },
      });
      allowed = Boolean(
        member &&
        member.householdId === message.householdId &&
        (message.recipientMemberId === null || message.recipientMemberId === member.id),
      );
    }
    if (!allowed && zoneSlug) {
      // Portail QR : l'enregistrement a été laissé sur CE QR — le QR est l'autorisation
      const zone = await db.zone.findUnique({ where: { qrCode: zoneSlug }, select: { householdId: true } });
      allowed = Boolean(zone && zone.householdId === message.householdId && message.zoneSlug === zoneSlug);
    }
    if (!allowed) {
      return NextResponse.json({ success: false, error: 'Non autorisé' }, { status: 401 });
    }

    if (!message.isListened) {
      await db.voiceMessage.update({ where: { id }, data: { isListened: true, listenedAt: new Date() } });
    }

    // data:audio/…;base64,XXX → flux audio
    const commaIdx = message.audioBase64.indexOf(',');
    const header = message.audioBase64.slice(0, commaIdx);
    const data = message.audioBase64.slice(commaIdx + 1);
    const mime = header.match(/data:([^;]+)/)?.[1] ?? 'audio/webm';
    const buffer = Buffer.from(data, 'base64');
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': mime,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    console.error('[VOICE-MESSAGES] audio:', error);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
