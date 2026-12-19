/* ═══════════════════════════════════════════════════════
   YOUTUBE API — modification / suppression d'une rubrique

   PATCH  /api/youtube/categories/[id]   body: { title?, imageUrl? }
   DELETE /api/youtube/categories/[id]   (supprime aussi ses contenus)
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

const updateCategorySchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  imageUrl: z.string().trim().max(2048).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const parsed = updateCategorySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await db.youTubeCategory.findFirst({
      where: { id, householdId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Rubrique introuvable" },
        { status: 404 }
      );
    }

    const data: { title?: string; imageUrl?: string | null } = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.imageUrl !== undefined) data.imageUrl = parsed.data.imageUrl?.trim() || null;

    const category = await db.youTubeCategory.update({ where: { id }, data });
    return NextResponse.json({ success: true, category });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] update category error:", error);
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

    const existing = await db.youTubeCategory.findFirst({
      where: { id, householdId },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Rubrique introuvable" },
        { status: 404 }
      );
    }

    await db.youTubeCategory.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[YOUTUBE] delete category error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
