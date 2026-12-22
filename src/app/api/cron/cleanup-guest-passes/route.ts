import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════
   CRON — Cleanup Passes Invités (RGPD)

   GET /api/cron/cleanup-guest-passes?secret=<CRON_SECRET>

   Supprime :
   - les GuestLog de plus de 90 jours (journal entrée/sortie) ;
   - les GuestPass expirés depuis plus de 30 jours
     (les logs restants du pass sont supprimés en cascade).

   Fréquence recommandée : 1 fois par jour
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const LOG_RETENTION_DAYS = 90;
const PASS_RETENTION_DAYS = 30;

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret") ?? "";

  if (!process.env.CRON_SECRET) {
    console.error("[CRON] CRON_SECRET non configuré dans .env");
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 500 });
  }

  if (!safeCompare(secret, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = Date.now();
    const logCutoff = new Date(now - LOG_RETENTION_DAYS * 24 * 3600_000);
    const passCutoff = new Date(now - PASS_RETENTION_DAYS * 24 * 3600_000);

    // 1. Journal : logs de plus de 90 jours
    const logs = await prisma.guestLog.deleteMany({
      where: { createdAt: { lt: logCutoff } },
    });

    // 2. Passes expirées depuis plus de 30 jours (logs liés supprimés en cascade)
    const passes = await prisma.guestPass.deleteMany({
      where: { expiresAt: { lt: passCutoff } },
    });

    console.log(
      `[CRON] Cleanup Guest Passes: ${logs.count} log(s) et ${passes.count} pass supprimé(s)`,
    );

    return NextResponse.json({
      success: true,
      deletedLogs: logs.count,
      deletedPasses: passes.count,
      retention: { logsDays: LOG_RETENTION_DAYS, passesDays: PASS_RETENTION_DAYS },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[CRON] Cleanup Guest Passes error:", error);
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
