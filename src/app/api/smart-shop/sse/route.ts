import { NextRequest } from 'next/server';
import { getSession } from '@/core/auth/lucia';
import { sseManager } from '@/lib/sse';
import { prisma } from '@/lib/db';
import { resolveMemberByToken } from '@/lib/qr-owner';

export const dynamic = 'force-dynamic';

/* ═══════════════════════════════════════════════════════════════
   SSE SMART SHOP — flux temps réel par foyer (v27)

   Trois modes d'authentification pour que les 4 espaces du
   SmartShop centralisé reçoivent les événements instantanément :
     1. session connectée (dashboard) — cookie Lucia ;
     2. ?token=<scanQrToken> — QR personnel d'un membre actif ;
     3. ?slug=<qrCode> — QR de zone (Salon, Cuisine…).

   Le foyer est résolu côté serveur à la connexion ; les événements
   « smart-shop-update » émis par le dashboard ET par les QR
   (/api/smart-shop/portal) arrivent donc partout.
   ═══════════════════════════════════════════════════════════════ */

async function resolveTokenHousehold(req: NextRequest): Promise<string | null> {
  const token = req.nextUrl.searchParams.get('token');
  if (token) {
    const member = await resolveMemberByToken(token).catch(() => null);
    if (member?.isActive) return member.householdId;
    return null;
  }
  const slug = req.nextUrl.searchParams.get('slug');
  if (slug) {
    const zone = await prisma.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true },
    });
    return zone?.householdId ?? null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    let householdId: string | null = null;

    // 1. Session connectée (dashboard) — prioritaire
    try {
      const { session, user } = await getSession();
      if (session && user?.householdId) {
        householdId = user.householdId as string;
      }
    } catch {
      /* pas de session → on tente le token QR */
    }

    // 2/3. QR personnel (token) ou QR de zone (slug)
    if (!householdId) {
      householdId = await resolveTokenHousehold(req);
    }

    if (!householdId) {
      return new Response('Non authentifié', { status: 401 });
    }

    const connectionId = crypto.randomUUID();
    if (!sseManager) {
      return new Response('SSE non disponible', { status: 503 });
    }
    const stream = sseManager.createStream(connectionId, householdId);

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch {
    return new Response('Erreur', { status: 500 });
  }
}
