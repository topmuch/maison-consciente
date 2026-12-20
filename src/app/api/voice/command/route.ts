import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  parseVoiceCommand,
  containsWakeWord,
  stripWakeWord,
} from '@/lib/voice-command-router';
import { processVoiceCommandInternal, processLLMCommandInternal } from '@/actions/voice-actions';
import { interpretWithLLM } from '@/lib/voice-llm';
import { getFamilyStatus } from '@/lib/family-detection';
import { getAuthUser, getOptionalAuthUser } from '@/lib/server-auth';
import { getAssistantName, wakeWordVariants } from '@/lib/assistant-name';

/* ═══════════════════════════════════════════════════════
   VOICE COMMAND API — "Maellis, mets du jazz"

   POST /api/voice/command
   Body: { text: string, zoneSlug?: string }

   Hybride :
   1. Regex d'abord (< 100 ms) si confiance suffisante
   2. LLM (OpenRouter → SDK interne) si intention inconnue/ambigüe
   3. Fallback : moteur d'apprentissage du routeur regex

   Accès : session authentifiée OU zoneSlug (portail scan anonyme,
   même modèle de confiance que POST /api/scan).
   Chaque commande est journalisée dans VoiceLog (historique).
   ═══════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { text, zoneSlug } = body as { text?: string; zoneSlug?: string };

    if (!text || text.trim().length === 0) {
      return NextResponse.json({ success: false, error: 'Texte vocal manquant' }, { status: 400 });
    }

    // ── Résolution du foyer : session d'abord, puis zoneSlug (portail)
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
      // Tentative optionnelle (log de diagnostic)
      await getOptionalAuthUser().catch(() => null);
      return NextResponse.json(
        { success: false, error: 'Session requise ou zoneSlug du portail' },
        { status: 401 },
      );
    }

    // ── Nettoyage du wake word pour l'analyse (suit le nom du foyer : ex. « Amina »)
    let cleanText = text.trim();
    const assistantName = await getAssistantName(householdId);
    for (const name of wakeWordVariants(assistantName)) {
      if (containsWakeWord(cleanText, name)) {
        cleanText = stripWakeWord(cleanText, name);
        break;
      }
    }

    const now = new Date();
    const hour = now.getHours();

    // ── Contexte maison pour le LLM (zones, heure, membres + présence réelle)
    const [zones, familyStatus] = await Promise.all([
      prisma.zone.findMany({ where: { householdId }, select: { name: true } }),
      getFamilyStatus(householdId),
    ]);
    const context = {
      hour,
      rooms: zones.map((z) => z.name),
      // Présence RÉELLE par membre — le LLM répond avec les vraies positions
      family: familyStatus.members.map((m) => {
        if (m.state === 'present') return `${m.name} (${m.role}) — à la maison : ${m.statusText}`;
        if (m.state === 'en_route') return `${m.name} (${m.role}) — en route vers la maison`;
        if (m.state === 'recent') return `${m.name} (${m.role}) — vu récemment (${m.statusText})`;
        return `${m.name} (${m.role}) — absent`;
      }),
    };

    // ── 1. Regex d'abord (rapide, gratuit, déterministe)
    const parsed = parseVoiceCommand(cleanText);
    const regexUsable = parsed.intent !== 'unknown' && parsed.confidence >= 0.45;

    let responseMessage: string;
    let actionType: string;
    let data: unknown;
    let intent: string = parsed.intent;
    let engine: 'regex' | 'openrouter' | 'interne' | 'fallback' = 'regex';

    if (regexUsable) {
      const result = await processVoiceCommandInternal(householdId, cleanText);
      responseMessage = result.message;
      actionType = result.actionType;
      data = result.data ?? null;
    } else {
      // ── 2. LLM (OpenRouter → SDK interne) — le prompt porte le nom du foyer
      const llm = await interpretWithLLM(cleanText, { ...context, householdId, assistantName });
      if (llm) {
        const result = await processLLMCommandInternal(householdId, llm);
        responseMessage = result.message;
        actionType = result.actionType;
        data = { ...(result.data as Record<string, unknown> | null), llmResponse: llm.response };
        intent = `llm:${llm.intent}`;
        engine = llm.engine;
      } else {
        // ── 3. Fallback : apprentissage du routeur regex
        const result = await processVoiceCommandInternal(householdId, cleanText);
        responseMessage = result.message;
        actionType = result.actionType;
        data = result.data ?? null;
        intent = parsed.intent;
        engine = 'fallback';
      }
    }

    // ── Journalisation (historique vocal + suggestions)
    await prisma.voiceLog
      .create({
        data: {
          householdId,
          intent,
          originalText: text.slice(0, 300),
          success: actionType !== 'unknown' && actionType !== 'llm_clarify',
        },
      })
      .catch(() => null);

    return NextResponse.json({
      success: true,
      message: responseMessage,
      actionType,
      data,
      intent,
      engine,
      transcript: text,
    });
  } catch (err) {
    console.error('[VoiceCommand] Error:', err);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
