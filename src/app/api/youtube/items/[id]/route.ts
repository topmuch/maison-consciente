/* ═══════════════════════════════════════════════════════
   YOUTUBE API — modification / suppression d'un contenu

   PATCH  /api/youtube/items/[id]   body: { title?, url?, zoneIds? }
   - Si l'URL change, l'ID YouTube est re-extrait.
   - zoneIds remplace l'ensemble des associations de zones.
   DELETE /api/youtube/items/[id]
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { resolveZoneIds, authErrorResponse } from "@/lib/youtube-api";
import { parseYouTubeId } from "@/lib/youtube-utils";

const updateItemSchema = z.object({
  title: z.string().trim().max(160).optional(),
  url: z.string().trim().max(2048).optional(),
  zoneIds: z.array(z.string()).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const parsed = updateItemSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await db.youTubeItem.findFirst({
      where: { id, category: { householdId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Contenu introuvable" },
        { status: 404 }
      );
    }

    const data: {
      title?: string;
      url?: string;
      youtubeId?: string;
    } = {};

    if (parsed.data.title !== undefined && parsed.data.title.trim() !== "") {
      data.title = parsed.data.title.trim();
    }
    if (parsed.data.url !== undefined) {
      const youtubeId = parseYouTubeId(parsed.data.url);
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
      data.url = parsed.data.url.trim();
      data.youtubeId = youtubeId;
    }

    const item = await db.youTubeItem.update({ where: { id }, data });

    // Zones : remplacement complet de l'ensemble des associations
    if (parsed.data.zoneIds !== undefined) {
      const zoneIds = await resolveZoneIds(householdId, parsed.data.zoneIds);
      await db.youTubeItemZone.deleteMany({ where: { itemId: id } });
      if (zoneIds.length) {
        await db.youTubeItemZone.createMany({
          data: zoneIds.map((zoneId) => ({ itemId: id, zoneId })),
        });
      }
    }

    const zones = await db.youTubeItemZone.findMany({
      where: { itemId: id },
      select: { zoneId: true },
    });

    return NextResponse.json({
      success: true,
      item: { ...item, zones: zones.map((z) => ({ zoneId: z.zoneId })) },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] update item error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;

    const existing = await db.youTubeItem.findFirst({
      where: { id, category: { householdId } },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Contenu introuvable" },
        { status: 404 }
      );
    }

    await db.youTubeItem.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] delete item error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
