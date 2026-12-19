/* ═══════════════════════════════════════════════════════
   YOUTUBE API — GET : arbre complet rubriques + contenus
   pour le dashboard (module YouTube).

   GET /api/youtube
   → { success, categories: [{ id, kind, title, imageUrl,
        items: [{ id, title, url, youtubeId, zoneIds, createdAt }] }] }
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

export async function GET(_request: NextRequest) {
  try {
    const { householdId } = await requireHousehold();

    const categories = await db.youTubeCategory.findMany({
      where: { householdId },
      orderBy: { createdAt: "asc" },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: { zones: { select: { zoneId: true } } },
        },
      },
    });

    return NextResponse.json({
      success: true,
      categories: categories.map((cat) => ({
        id: cat.id,
        kind: cat.kind,
        title: cat.title,
        imageUrl: cat.imageUrl,
        createdAt: cat.createdAt,
        items: cat.items.map((item) => ({
          id: item.id,
          title: item.title,
          url: item.url,
          youtubeId: item.youtubeId,
          createdAt: item.createdAt,
          zoneIds: item.zones.map((z) => z.zoneId),
        })),
      })),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] GET error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
