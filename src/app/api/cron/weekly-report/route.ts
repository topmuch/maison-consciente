import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { sendWeeklySummaries } from "@/lib/weekly-report";

/* ═══════════════════════════════════════════════════════
   CRON — Rapport hebdomadaire automatique

   GET /api/cron/weekly-report?secret=<CRON_SECRET>

   Envoie à chaque foyer activé le bilan des 7 derniers jours :
   activités & présence, tâches familiales, dépenses des
   courses, invités & maison. Anti-doublon intégré (un envoi
   marqué dans emailSettings.lastWeeklyAt, tolérance 6 jours).

   Fréquence : chaque dimanche à 19h00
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

export async function GET(req: NextRequest) {
  const secret = req.nextUrl.searchParams.get("secret") ?? "";

  if (!process.env.CRON_SECRET) {
    console.error("[CRON] CRON_SECRET non configuré");
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 500 });
  }
  if (!safeCompare(secret, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await sendWeeklySummaries();
    console.log(
      `[CRON] Weekly Report: ${result.households} foyer(s) servi(s), ${result.emailsSent} email(s), ${result.skippedAlreadySent} déjà envoyé(s)`,
    );
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("[CRON] Weekly Report error:", error);
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
