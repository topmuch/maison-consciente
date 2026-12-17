/* ═══════════════════════════════════════════════════════════════
   SCAN VOICE API — assistant vocal du QR (PUBLIC)

   POST /api/scan-voice  body: { slug, text }
   Le slug du QR sert d'autorisation (impossible à deviner).
   Mode invité : intentions restreintes (météo, actualités, blague…).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { processVoiceCommand } from '@/actions/voice-actions';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  slug: z.string().trim().min(1),
  text: z.string().trim().min(1, 'Texte vocal manquant').max(500),
});

export async function POST(request: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const zone = await db.zone.findUnique({
      where: { qrCode: parsed.data.slug },
      select: { householdId: true },
    });
    if (!zone) {
      return NextResponse.json({ success: false, error: 'QR code non reconnu' }, { status: 404 });
    }

    const result = await processVoiceCommand(zone.householdId, parsed.data.text, { guest: true });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error('[SCAN-VOICE] error:', err);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
