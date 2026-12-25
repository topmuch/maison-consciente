import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { getAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════════════
   MESSAGES VOCAUX (v25.0)

   POST  /api/voice-messages        — laisser un message depuis un QR
         { zoneSlug, senderName?, recipientId?|null, audioBase64, durationSec }
         Autorisation : le QR (zone) du foyer. recipientId null = famille.
   GET   /api/voice-messages       — boîte de réception du membre
         ?token=<trackingToken membre> (portail personnel)
         ?memberId=<id> (dashboard, foyer de la session)
         ?zoneSlug=<qrCode> (portail QR — enregistrements laissés sur CE QR)
         (sans token/memberId : messages famille de la session)
         → { personal, family, unread }
   ═══════════════════════════════════════════════════════════════ */

const MAX_AUDIO_CHARS = 2_800_000; // ~2 MB d'audio base64 (≈ 90 s opus)
const MAX_DURATION = 120;

const postSchema = z.object({
  zoneSlug: z.string().min(1).max(120),
  senderName: z.string().trim().max(40).optional(),
  recipientId: z.string().min(1).nullable().optional(),
  audioBase64: z.string().min(100).max(MAX_AUDIO_CHARS),
  durationSec: z.number().int().min(0).max(MAX_DURATION).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const parsed = postSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: 'Validation échouée' }, { status: 400 });
    }
    const body = parsed.data;

    // Autorisation par QR : la zone appartient au foyer
    const zone = await db.zone.findUnique({
      where: { qrCode: body.zoneSlug },
      select: { householdId: true, name: true },
    });
    if (!zone) {
      return NextResponse.json({ success: false, error: 'Zone introuvable' }, { status: 404 });
    }

    // Destinataire optionnel (membre du foyer)
    let recipientId: string | null = null;
    if (body.recipientId) {
      const member = await db.familyMember.findFirst({
        where: { id: body.recipientId, householdId: zone.householdId, isActive: true },
        select: { id: true },
      });
      if (!member) {
        return NextResponse.json({ success: false, error: 'Destinataire introuvable' }, { status: 400 });
      }
      recipientId = member.id;
    }

    const message = await db.voiceMessage.create({
      data: {
        householdId: zone.householdId,
        zoneSlug: body.zoneSlug,
        senderName: body.senderName?.trim() || 'Un invité',
        senderKind: 'guest',
        recipientMemberId: recipientId,
        audioBase64: body.audioBase64,
        durationSec: body.durationSec ?? 0,
      },
      select: { id: true, createdAt: true },
    });

    return NextResponse.json({ success: true, id: message.id, createdAt: message.createdAt });
  } catch (error) {
    console.error('[VOICE-MESSAGES] POST:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token');
    const memberId = req.nextUrl.searchParams.get('memberId');
    const zoneSlug = req.nextUrl.searchParams.get('zoneSlug');

    /* ── Mode portail QR : les enregistrements laissés sur CE QR.
          Le QR scanné est l'autorisation (même modèle que le POST). ── */
    if (zoneSlug) {
      const zone = await db.zone.findUnique({
        where: { qrCode: zoneSlug },
        select: { householdId: true },
      });
      if (!zone) {
        return NextResponse.json({ success: false, error: 'Zone introuvable' }, { status: 404 });
      }
      const listSelect = {
        id: true,
        zoneSlug: true,
        senderName: true,
        senderKind: true,
        recipientMemberId: true,
        durationSec: true,
        isListened: true,
        createdAt: true,
      } as const;
      const items = await db.voiceMessage.findMany({
        where: { householdId: zone.householdId, zoneSlug },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: listSelect,
      });
      return NextResponse.json({ success: true, zoneItems: items, unread: items.filter((m) => !m.isListened).length });
    }

    // Le token du QR personnel (portail /m/<token>, visité SANS session)
    // est une autorisation à part entière — la session n'est requise que sans token.
    let householdId: string;
    let auth: { householdId: string; user: { id: string } } | null = null;
    let member: { id: string; householdId: string } | null = null;

    if (token) {
      // Le QR personnel utilise scanQrToken ; l'API mobile trackingToken — les deux acceptés
      member = await db.familyMember.findFirst({
        where: { OR: [{ scanQrToken: token }, { trackingToken: token }] },
        select: { id: true, householdId: true },
      });
      if (!member) {
        return NextResponse.json({ success: false, error: 'Membre introuvable' }, { status: 404 });
      }
      householdId = member.householdId;
    } else {
      auth = await getAuthUser();
      householdId = auth.householdId;
      if (memberId) {
        member = await db.familyMember.findFirst({
          where: { id: memberId, householdId: auth.householdId },
          select: { id: true, householdId: true },
        });
      } else {
        // Membre lié à la session (FamilyMember.userId) si existant
        member = await db.familyMember.findFirst({
          where: { userId: auth.user.id, householdId: auth.householdId },
          select: { id: true, householdId: true },
        });
      }
    }

    const listSelect = {
      id: true,
      zoneSlug: true,
      senderName: true,
      senderKind: true,
      recipientMemberId: true,
      durationSec: true,
      isListened: true,
      createdAt: true,
    } as const;

    const whereFamily = { householdId, recipientMemberId: null };
    const family = await db.voiceMessage.findMany({ where: whereFamily, orderBy: { createdAt: 'desc' }, take: 30, select: listSelect });
    const personal = member
      ? await db.voiceMessage.findMany({
          where: { householdId, recipientMemberId: member.id },
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: listSelect,
        })
      : [];
    const unread = family.filter((m) => !m.isListened).length + personal.filter((m) => !m.isListened).length;

    return NextResponse.json({ success: true, personal, family, unread, memberId: member?.id ?? null });
  } catch {
    return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
  }
}
