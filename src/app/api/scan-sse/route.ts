/* ═══════════════════════════════════════════════════════════════
   SCAN SSE — flux temps réel du QR (PUBLIC, slug = autorisation)

   GET /api/scan-sse?slug=<qr-slug>
   Enregistre la connexion dans le sseManager du foyer : la page QR
   reçoit les annonces broadcastées (rappels, achats, stock…).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest } from 'next/server';
import { db } from '@/core/db';
import { sseManager } from '@/lib/sse';
import { randomUUID } from 'crypto';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const slug = request.nextUrl.searchParams.get('slug')?.trim();
    if (!slug) {
      return new Response(JSON.stringify({ success: false, error: 'slug requis' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const zone = await db.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true },
    });
    if (!zone) {
      return new Response(JSON.stringify({ success: false, error: 'QR non reconnu' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const householdId = zone.householdId;
    const connectionId = randomUUID();
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      start(controller) {
        // Enregistre la connexion pour recevoir broadcastEvent(foyer, …)
        sseManager!.addConnection(connectionId, householdId, controller);

        const connectEvent = `event: connected\ndata: ${JSON.stringify({ connectionId, householdId })}\nid: 0\n\n`;
        controller.enqueue(encoder.encode(connectEvent));

        const heartbeat = setInterval(() => {
          try {
            const ping = `event: ping\ndata: ${JSON.stringify({ ts: Date.now() })}\nid: ${Date.now()}\n\n`;
            controller.enqueue(encoder.encode(ping));
          } catch {
            clearInterval(heartbeat);
            sseManager!.removeConnection(connectionId);
            try { controller.close(); } catch { /* déjà fermé */ }
          }
        }, 30000);

        request.signal.addEventListener('abort', () => {
          clearInterval(heartbeat);
          sseManager!.removeConnection(connectionId);
        });
      },
      cancel() {
        sseManager!.removeConnection(connectionId);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    console.error('[SCAN-SSE] error:', error);
    return new Response(JSON.stringify({ success: false, error: 'Erreur interne du serveur' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
