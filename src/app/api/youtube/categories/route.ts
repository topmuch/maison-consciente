/* ═══════════════════════════════════════════════════════
   YOUTUBE API — création d'une rubrique (Vidéo ou Musique)

   POST /api/youtube/categories
   body: { kind: "video" | "music", title, imageUrl? }
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

const createCategorySchema = z.object({
  kind: z.enum(["video", "music"]),
  title: z.string().trim().min(1, "Titre requis").max(80),
  imageUrl: z.string().trim().max(2048).nullable().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = createCategorySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { kind, title } = parsed.data;
    const imageUrl = parsed.data.imageUrl?.trim() || null;

    const category = await db.youTubeCategory.create({
      data: { householdId, kind, title, imageUrl },
    });

    return NextResponse.json({ success: true, category }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] create category error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
