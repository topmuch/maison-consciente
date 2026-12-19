import { NextRequest, NextResponse } from "next/server";
import { getFamilyStats } from "@/lib/family-detection";
import { getAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   FAMILY STATS API — Statistiques d'activité

   GET /api/family/stats?days=30
   Temps moyen par pièce, heures de pointe, volume total.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const days = Math.min(Math.max(parseInt(req.nextUrl.searchParams.get("days") ?? "30", 10) || 30, 1), 90);
    const stats = await getFamilyStats(householdId, days);
    return NextResponse.json({ success: true, days, ...stats });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[FamilyStats] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
