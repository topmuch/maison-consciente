/* ═══════════════════════════════════════════════════════
   YOUTUBE API — ajout d'un contenu (vidéo ou musique)

   POST /api/youtube/items
   body: { categoryId, url, title?, zoneIds? }
   - L'ID YouTube est extrait du lien (watch, youtu.be, Shorts,
     YouTube Music…) — la miniature vient automatiquement.
   - Si aucun titre : récupéré via l'oEmbed YouTube, sinon
     titre générique selon le type de la rubrique.
   - zoneIds : zones de QR codes où le contenu doit apparaître.
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { fetchYouTubeTitle, resolveZoneIds, authErrorResponse } from "@/lib/youtube-api";
import { parseYouTubeId } from "@/lib/youtube-utils";

const createItemSchema = z.object({
  categoryId: z.string().min(1),
  url: z.string().trim().min(1).max(2048),
  title: z.string().trim().max(160).optional(),
  zoneIds: z.array(z.string()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = createItemSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { categoryId, url } = parsed.data;

    const category = await db.youTubeCategory.findFirst({
      where: { id: categoryId, householdId },
    });
    if (!category) {
      return NextResponse.json(
        { success: false, error: "Rubrique introuvable" },
        { status: 404 }
      );
    }

    const youtubeId = parseYouTubeId(url);
    if (!youtubeId) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Lien YouTube non reconnu — collez un lien watch, youtu.be, Shorts ou YouTube Music.",
        },
        { status: 400 }
      );
    }

    const zoneIds = await resolveZoneIds(householdId, parsed.data.zoneIds);

    let title = parsed.data.title?.trim() || "";
    if (!title) {
      title = (await fetchYouTubeTitle(youtubeId)) || "";
    }
    if (!title) {
      title = category.kind === "music" ? "Musique YouTube" : "Vidéo YouTube";
    }

    const item = await db.youTubeItem.create({
      data: { categoryId, title, url, youtubeId },
    });

    // Associations zones (via le modèle de jointure — clé composée itemId/zoneId)
    if (zoneIds.length) {
      await db.youTubeItemZone.createMany({
        data: zoneIds.map((zoneId) => ({ itemId: item.id, zoneId })),
      });
    }

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] create item error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
