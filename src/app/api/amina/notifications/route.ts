import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { runAminaNotificationsForHousehold } from '@/lib/amina-notifications';

/* ═══════════════════════════════════════════════════════════════
   AMINA — API du Centre de Notifications Vocales (Phase 2)

   GET  /api/amina/notifications           → liste récente + non lues
   GET  /api/amina/notifications?refresh=1 → génère d'abord les
        notifications dues pour CE foyer (aucun doublon grâce aux
        dedupKey) puis renvoie la liste — bouton « Actualiser »
   PATCH /api/amina/notifications          → { id, isRead?, spoken? }
   ═══════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    const refresh = req.nextUrl.searchParams.get('refresh') === '1';

    if (refresh) {
      await runAminaNotificationsForHousehold(auth.householdId).catch(() => 0);
    }

    const [items, unreadCount] = await Promise.all([
      db.voiceNotification.findMany({
        where: { householdId: auth.householdId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      db.voiceNotification.count({ where: { householdId: auth.householdId, isRead: false } }),
    ]);

    return NextResponse.json({ success: true, unreadCount, items });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Session expirée ou erreur serveur' },
      { status: 401 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    const body = (await req.json()) as { id?: string; ids?: string[]; isRead?: boolean; spoken?: boolean };
    const ids = (body.ids && body.ids.length > 0 ? body.ids : body.id ? [body.id] : []);
    if (ids.length === 0) {
      return NextResponse.json({ success: false, error: 'id manquant' }, { status: 400 });
    }
    await db.voiceNotification.updateMany({
      where: { id: { in: ids }, householdId: auth.householdId },
      data: {
        ...(body.isRead === true ? { isRead: true } : {}),
        ...(body.spoken === true ? { spokenAt: new Date() } : {}),
      },
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 });
  }
}
