import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { sendDailySummaries } from "@/lib/household-events";

/* ═══════════════════════════════════════════════════════
   CRON — Résumé quotidien des événements du foyer

   GET /api/cron/email-summary?secret=<CRON_SECRET>

   Envoie à chaque foyer activé le résumé des événements du
   jour (courses archivées, checklist de nuit, ménage…).
   Les urgences (panique, retards) partent déjà immédiatement.

   Fréquence : tous les soirs à 20h00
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
    const result = await sendDailySummaries();
    console.log(
      `[CRON] Email Summary: ${result.households} foyer(s), ${result.emailsSent} email(s), ${result.eventsIncluded} événement(s)`,
    );
    return NextResponse.json({ success: true, ...result, timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("[CRON] Email Summary error:", error);
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
