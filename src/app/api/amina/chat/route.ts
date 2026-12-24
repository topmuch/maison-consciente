import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server-auth';
import {
  handleAminaChat,
  getAminaChatHistory,
  clearAminaChatHistory,
  getAminaVoiceProfile,
} from '@/lib/amina-chat';

/* ═══════════════════════════════════════════════════════════════
   AMINA — API « Parler à Amina » (Phase 4)

   POST   /api/amina/chat  { message }        → demande + réponse + journal
   GET    /api/amina/chat                     → profil vocal + historique (30)
   DELETE /api/amina/chat                     → efface l'historique du foyer
   ═══════════════════════════════════════════════════════════════ */

export async function POST(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    const body = await req.json().catch(() => ({}));
    const message = typeof (body as { message?: unknown }).message === 'string' ? (body as { message: string }).message : '';
    if (!message.trim()) {
      return NextResponse.json({ success: false, error: 'Message requis' }, { status: 400 });
    }
    const reply = await handleAminaChat(auth.householdId, message);
    return NextResponse.json({ success: true, ...reply });
  } catch (err) {
    console.error('[AMINA-CHAT] POST:', err instanceof Error ? err.message : err);
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const auth = await getAuthUser();
    const [profile, history] = await Promise.all([
      getAminaVoiceProfile(auth.householdId),
      getAminaChatHistory(auth.householdId, 30),
    ]);
    return NextResponse.json({ success: true, profile, history });
  } catch {
    return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
  }
}

export async function DELETE() {
  try {
    const auth = await getAuthUser();
    const cleared = await clearAminaChatHistory(auth.householdId);
    return NextResponse.json({ success: true, cleared });
  } catch {
    return NextResponse.json({ success: false, error: 'Session expirée' }, { status: 401 });
  }
}
