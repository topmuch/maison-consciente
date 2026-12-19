import { NextResponse } from "next/server";
import { getMenuToday } from "@/lib/family-detection";
import { getAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   MENU TODAY API — Menu du jour (midi + soir)

   GET /api/menu/today — authentifié (dashboard, orbe vocal)
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { householdId } = await getAuthUser();
    const menu = await getMenuToday(householdId);
    return NextResponse.json({ success: true, menu });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[MenuToday] Error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
