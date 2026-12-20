/* ═══════════════════════════════════════════════════════════════
   SCAN VOICE API — assistant vocal du QR (PUBLIC)

   POST /api/scan-voice  body: { slug, text }
                          | { slug, audio: "data:audio/webm;codecs=opus;base64,…" }
   Le slug du QR sert d'autorisation (impossible à deviner).
   Mode invité : intentions restreintes (météo, actualités, blague…).

   Fallback MICRO : quand la reconnaissance vocale du navigateur est
   indisponible (webview QR, navigateur exotique), le portail envoie
   l'enregistrement en base64 — transcription serveur (SDK ASR) puis
   même pipeline d'intentions.
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { processVoiceCommand } from '@/actions/voice-actions';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  slug: z.string().trim().min(1),
  text: z.string().trim().min(1, 'Texte vocal manquant').max(500).optional(),
  // Enregistrement micro en data URL (≤ ~60 s) pour l'ASR serveur —
  // paramètres codecs optionnels (Chrome émet "audio/webm;codecs=opus")
  audio: z
    .string()
    .trim()
    .regex(
      /^data:audio\/(webm|ogg|mp4|wav|mpeg|mp3|aac);(codecs=[A-Za-z0-9,.-]+;)?base64,[A-Za-z0-9+/=]+$/,
      'Audio invalide',
    )
    .max(900_000)
    .optional(),
});

/* ── Transcription serveur (SDK z-ai — même pattern que /api/demo/voice) ── */
async function transcribeAudio(dataUrl: string): Promise<string> {
  const ZAI = (await import('z-ai-web-dev-sdk')).default;
  const zai = await ZAI.create();
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const response = await zai.audio.asr.create({ file_base64: base64 });
  return (response.text || '').trim();
}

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

    /* ── Texte direct (STT navigateur ou clavier) ── */
    let text = parsed.data.text?.trim() || '';
    if (!text && parsed.data.audio) {
      // ── Fallback micro : enregistrement → ASR serveur ──
      try {
        text = await transcribeAudio(parsed.data.audio);
      } catch (err) {
        console.error('[SCAN-VOICE] ASR error:', err);
        return NextResponse.json(
          { success: false, error: "Je n'ai pas réussi à écouter l'enregistrement — reformulez au clavier." },
          { status: 502 },
        );
      }
      if (!text) {
        return NextResponse.json(
          { success: false, error: "L'enregistrement était muet — appuyez et parlez plus fort." },
          { status: 400 },
        );
      }
    }
    if (!text) {
      return NextResponse.json({ success: false, error: 'Texte vocal manquant' }, { status: 400 });
    }

    const result = await processVoiceCommand(zone.householdId, text.slice(0, 500), { guest: true });
    return NextResponse.json({ success: true, ...result, transcript: text });
  } catch (err) {
    console.error('[SCAN-VOICE] error:', err);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
