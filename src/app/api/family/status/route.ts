import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getFamilyStatus, getMenuToday } from "@/lib/family-detection";
import { getOptionalAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   FAMILY STATUS API — "Qui est à la maison ?"

   GET /api/family/status?zoneSlug=<slug>   (public, portail scan)
   GET /api/family/status                   (authentifié, dashboard)

   Retourne la présence de chaque membre :
   present (<2h) · en_route (GPS) · recent (2-4h) · absent (>4h)
   + le menu du jour pour l'affichage contextuel
   + les ZONES du foyer (v42 — sidebar pièces de l'écran de
     veille premium : icônes cliquables vers les portails).
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    let householdId: string | null = null;

    // 1. Foyer par slug de zone (portail anonyme)
    const zoneSlug = req.nextUrl.searchParams.get("zoneSlug");
    if (zoneSlug) {
      const zone = await prisma.zone.findUnique({
        where: { qrCode: zoneSlug },
        select: { householdId: true },
      });
      if (zone) householdId = zone.householdId;
    }

    // 2. Sinon foyer authentifié (dashboard)
    if (!householdId) {
      try {
        const auth = await getOptionalAuthUser();
        householdId = auth?.householdId ?? null;
      } catch {
        // pas de session
      }
    }

    if (!householdId) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }

    const [status, menuToday, zones] = await Promise.all([
      getFamilyStatus(householdId),
      getMenuToday(householdId).catch(() => null),
      prisma.zone
        .findMany({
          where: { householdId },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true, qrCode: true, color: true },
        })
        .catch(() => []),
    ]);

    return NextResponse.json({
      success: true,
      ...status,
      menuToday,
      zones,
      // v42 veille premium : id du foyer (bootstrap des APIs à
      // houseId — menu/RDV/photos/frigo ; accès toujours re-validé
      // par l'appartenance de la zone côté serveur)
      householdId,
    });
  } catch (err) {
    console.error("[FamilyStatus] Error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
