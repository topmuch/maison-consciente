/* ═══════════════════════════════════════════════════════
   API CRON PLAYLISTS — Programmation automatique

   GET /api/cron/playlists?secret=<CRON_SECRET>
   Appelé par un cron externe (Coolify / cron-job.org) toutes
   les 5 minutes, ou manuellement. Pour chaque playlist :
   - jour + heure programmés atteints (fenêtre ±5 min)
   - pas déjà notifiée dans les 12 dernières heures
   → crée une notification sur le Mur Familial :
     « Soirée Famille est programmée maintenant — lancez-la
       depuis le QR du Salon ! »
   Note : l'autoplay silencieux est bloqué par les navigateurs,
   donc la notification + bouton Lancer est le déclenchement
   convenu (décision utilisateur).
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { db } from '@/core/db';

export const dynamic = 'force-dynamic';

const DAY_NAMES = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

const WINDOW_MIN = 5; // fenêtre de déclenchement autour de l'heure programmée
const COOLDOWN_H = 12; // pas de doublon de notification pendant 12h

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  /* ── Auth cron (même mécanique que les autres routes cron) ── */
  const secret = req.nextUrl.searchParams.get("secret") ?? "";

  if (!process.env.CRON_SECRET) {
    console.error("[CRON] CRON_SECRET non configuré");
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 500 });
  }
  if (!safeCompare(secret, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
    const todayDay = DAY_NAMES[now.getDay()];
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const scheduled = await db.playlist.findMany({
      where: { scheduleEnabled: true, scheduleDay: todayDay, scheduleTime: { not: null } },
      select: {
        id: true,
        name: true,
        householdId: true,
        scheduleTime: true,
        recurring: true,
        lastFiredAt: true,
      },
    });

    const fired: string[] = [];
    const skipped: string[] = [];

    for (const pl of scheduled) {
      if (!pl.scheduleTime) continue;
      const [h, m] = pl.scheduleTime.split(':').map((v) => parseInt(v, 10));
      if (!Number.isFinite(h)) continue;
      const schedMinutes = h * 60 + (Number.isFinite(m) ? m : 0);
      const diff = Math.abs(nowMinutes - schedMinutes);
      if (diff > WINDOW_MIN) {
        skipped.push(pl.id);
        continue;
      }

      /* ── Cooldown anti-doublon ── */
      if (pl.lastFiredAt) {
        const hoursSince = (now.getTime() - pl.lastFiredAt.getTime()) / 3_600_000;
        if (hoursSince < COOLDOWN_H) {
          skipped.push(pl.id);
          continue;
        }
      }

      /* ── Notification Mur Familial ── */
      await db.message.create({
        data: {
          householdId: pl.householdId,
          senderId: null,
          zoneId: null,
          content: `${pl.name} est programmée maintenant — lancez-la depuis le QR du Salon !`,
          type: 'reminder',
        },
      });
      await db.playlist.update({
        where: { id: pl.id },
        data: { lastFiredAt: now },
      });
      fired.push(pl.id);
    }

    return NextResponse.json({
      success: true,
      checked: scheduled.length,
      fired,
      skipped,
      now: now.toISOString(),
    });
  } catch (error) {
    console.error('[CronPlaylists] Error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
