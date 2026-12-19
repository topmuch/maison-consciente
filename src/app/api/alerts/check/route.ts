import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { checkFamilyAlerts, anonymizeOldScans } from "@/lib/family-detection";
import { getAuthUser, getOptionalAuthUser } from "@/lib/server-auth";
import { timingSafeEqual } from "crypto";

/* ═══════════════════════════════════════════════════════
   ALERTS CHECK API — Détection d'anomalies familiales

   POST /api/alerts/check?secret=<CRON_SECRET>   (cron)
   POST /api/alerts/check                         (authentifié)

   Optionnel : ?anonymize=1 → purge RGPD des scans > 30 jours.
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

async function runChecks(householdId: string | null, anonymize: boolean) {
  let purged = 0;
  if (anonymize) purged = await anonymizeOldScans(30);

  if (householdId) {
    const result = await checkFamilyAlerts(householdId);
    return { ...result, purged };
  }

  // Sans foyer précis → tous les foyers actifs
  const households = await prisma.household.findMany({ select: { id: true } });
  let totalAlerts = 0;
  const details: { householdId: string; alerts: number }[] = [];
  for (const h of households) {
    const r = await checkFamilyAlerts(h.id);
    totalAlerts += r.alerts.length;
    details.push({ householdId: h.id, alerts: r.alerts.length });
  }
  return { alerts: [], checked: households.length, totalAlerts, details, purged };
}

export async function POST(req: NextRequest) {
  try {
    const anonymize = req.nextUrl.searchParams.get("anonymize") === "1";
    const secret = req.nextUrl.searchParams.get("secret") ?? "";

    // 1. Accès cron par secret
    if (process.env.CRON_SECRET && secret && safeCompare(secret, process.env.CRON_SECRET)) {
      const result = await runChecks(null, anonymize);
      return NextResponse.json({ success: true, mode: "cron", ...result, timestamp: new Date().toISOString() });
    }

    // 2. Accès authentifié (un seul foyer)
    try {
      const { householdId } = await getAuthUser();
      const result = await runChecks(householdId, anonymize);
      return NextResponse.json({ success: true, mode: "auth", ...result, timestamp: new Date().toISOString() });
    } catch {
      // continue vers l'échec
    }

    // 3. Accès optionnel sans session refusé
    await getOptionalAuthUser();
    return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
  } catch (err) {
    console.error("[AlertsCheck] Error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return POST(req);
}
