/* ═══════════════════════════════════════════════════════════════
   AMINA — INTERFACE « PARLER À AMINA » (Phase 4, v24.0)

   Conversation texte libre au-dessus du moteur vocal existant
   (processVoiceCommand : intentions, connaissances du foyer,
   recettes, RSS, mémoire…) + journal structuré des demandes
   (AminaRequestLog) + profil vocal du foyer (voiceSettings).
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { processVoiceCommand } from '@/actions/voice-actions';
import { getAssistantName } from '@/lib/assistant-name';

/** Signature du moteur d'intention — injectable pour les tests hors requête Next */
type ChatEngine = (householdId: string, text: string) => Promise<{ message: string; actionType: string }>;

/* ── Profil vocal du foyer (réglages de la voix) ── */

export interface AminaVoiceProfile {
  assistantName: string;
  volume: number;      // 0→1 (sémantique voiceSettings, validée ≤1)
  wakeWordEnabled: boolean;
}

export async function getAminaVoiceProfile(householdId: string): Promise<AminaVoiceProfile> {
  const hh = await db.household.findUnique({
    where: { id: householdId },
    select: { voiceSettings: true },
  });
  const vs = (hh?.voiceSettings && typeof hh.voiceSettings === 'object' ? hh.voiceSettings : {}) as Record<string, unknown>;
  const assistantName = await getAssistantName(householdId);
  return {
    assistantName: typeof vs.assistantName === 'string' && vs.assistantName.trim() ? vs.assistantName.trim() : assistantName,
    volume: typeof vs.volume === 'number' ? Math.max(0, Math.min(1, vs.volume)) : 0.8,
    wakeWordEnabled: vs.wakeWordEnabled !== false,
  };
}

/* ── Demande → moteur → journal ── */

export interface AminaChatReply {
  answer: string;
  actionType: string;
  assistantName: string;
  loggedAt: string;
}

const MAX_QUESTION = 500;

export async function handleAminaChat(
  householdId: string,
  rawMessage: string,
  now = new Date(),
  engine: ChatEngine = processVoiceCommand,
): Promise<AminaChatReply> {
  const message = rawMessage.trim().slice(0, MAX_QUESTION);
  if (!message) throw new Error('Message vide');

  const profile = await getAminaVoiceProfile(householdId);
  const result = await engine(householdId, message);
  const answer = (result?.message ?? '').trim() || 'Je n’ai pas compris, pouvez-vous reformuler ?';

  const log = await db.aminaRequestLog.create({
    data: {
      householdId,
      question: message,
      answer,
      actionType: result?.actionType ?? 'unknown',
      source: 'chat',
      createdAt: now,
    },
    select: { createdAt: true },
  });

  return { answer, actionType: result?.actionType ?? 'unknown', assistantName: profile.assistantName, loggedAt: log.createdAt.toISOString() };
}

/* ── Historique ── */

export interface AminaHistoryEntry {
  id: string;
  question: string;
  answer: string;
  actionType: string;
  createdAt: string;
}

export async function getAminaChatHistory(householdId: string, limit = 30): Promise<AminaHistoryEntry[]> {
  const rows = await db.aminaRequestLog.findMany({
    where: { householdId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
    select: { id: true, question: true, answer: true, actionType: true, createdAt: true },
  });
  return rows.map((r) => ({ id: r.id, question: r.question, answer: r.answer, actionType: r.actionType, createdAt: r.createdAt.toISOString() }));
}

export async function clearAminaChatHistory(householdId: string): Promise<number> {
  const res = await db.aminaRequestLog.deleteMany({ where: { householdId } });
  return res.count;
}
