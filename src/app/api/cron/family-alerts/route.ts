import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkFamilyAlerts, anonymizeOldScans } from "@/lib/family-detection";
import { timingSafeEqual } from "crypto";

/* ═══════════════════════════════════════════════════════
   CRON — Alertes familiales + purge RGPD

   GET /api/cron/family-alerts?secret=<CRON_SECRET>

   1. Vérifie les anomalies de chaque foyer (enfant sans check-in,
      pas de scan depuis X h, absence > 24 h, retard de retour)
   2. Anonymise les scans de plus de 30 jours (RGPD)

   Fréquence recommandée : toutes les 15 minutes.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = url.searchParams.get("secret") ?? "";

  if (!process.env.CRON_SECRET) {
    console.error("[CRON] CRON_SECRET non configuré dans .env");
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 500 });
  }

  if (!safeCompare(secret, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const households = await prisma.household.findMany({ select: { id: true } });
    let totalAlerts = 0;
    const details: { householdId: string; alerts: { type: string; memberName: string; message: string }[] }[] = [];

    for (const h of households) {
      const r = await checkFamilyAlerts(h.id);
      totalAlerts += r.alerts.length;
      if (r.alerts.length > 0) {
        details.push({
          householdId: h.id,
          alerts: r.alerts.map((a) => ({ type: a.type, memberName: a.memberName, message: a.message })),
        });
      }
    }

    const purged = await anonymizeOldScans(30);

    console.log(`[CRON] Family Alerts: ${households.length} foyer(s), ${totalAlerts} alerte(s), ${purged} scan(s) purgé(s)`);

    return NextResponse.json({
      success: true,
      households: households.length,
      totalAlerts,
      details,
      purgedScans: purged,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[CRON] Family Alerts error:", error);
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
