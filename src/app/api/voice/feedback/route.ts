import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { processVoiceCommandInternal, processLLMCommandInternal } from '@/actions/voice-actions';
import { interpretWithLLM } from '@/lib/voice-llm';
import { getAssistantName } from '@/lib/assistant-name';
import { getAuthUser, getOptionalAuthUser } from '@/lib/server-auth';

/* ═══════════════════════════════════════════════════════
   VOICE FEEDBACK API — correction utilisateur

   POST /api/voice/feedback
   Body: { originalText, correctedText, zoneSlug? }

   "Non, je voulais du rock" → re-traite la commande corrigée
   et la journalise pour l'apprentissage.
   ═══════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { originalText, correctedText, zoneSlug } = body as {
      originalText?: string;
      correctedText?: string;
      zoneSlug?: string;
    };

    if (!correctedText || correctedText.trim().length === 0) {
      return NextResponse.json({ success: false, error: 'correctedText requis' }, { status: 400 });
    }

    let householdId: string | null = null;
    try {
      const auth = await getAuthUser();
      householdId = auth.householdId;
    } catch {
      if (zoneSlug) {
        const zone = await prisma.zone.findUnique({
          where: { qrCode: zoneSlug },
          select: { householdId: true },
        });
        householdId = zone?.householdId ?? null;
      }
    }

    if (!householdId) {
      await getOptionalAuthUser().catch(() => null);
      return NextResponse.json({ success: false, error: 'Non autorisé' }, { status: 401 });
    }

    const corrected = correctedText.trim();

    // Re-traitement complet de la commande corrigée (regex → LLM → fallback)
    const llm = await interpretWithLLM(corrected, {
      hour: new Date().getHours(),
      householdId,
      assistantName: await getAssistantName(householdId),
    });
    let result;
    let intent: string;
    let engine: string;

    if (llm) {
      result = await processLLMCommandInternal(householdId, llm);
      intent = `llm:${llm.intent}`;
      engine = llm.engine;
    } else {
      result = await processVoiceCommandInternal(householdId, corrected);
      intent = 'feedback_retry';
      engine = 'regex';
    }

    // Journal : la correction référence la commande d'origine
    await prisma.voiceLog
      .create({
        data: {
          householdId,
          intent,
          originalText: `${originalText ?? '—'} ⟶ CORRIGÉ : ${corrected}`.slice(0, 400),
          success: true,
        },
      })
      .catch(() => null);

    return NextResponse.json({
      success: true,
      message: result.message,
      actionType: result.actionType,
      data: result.data ?? null,
      intent,
      engine,
      transcript: corrected,
    });
  } catch (err) {
    console.error('[VoiceFeedback] Error:', err);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
