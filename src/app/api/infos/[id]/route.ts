/* ═════════════════════════════════════════════════════════
   INFOS API — modification / suppression d'un lien épinglé

   PATCH  /api/infos/[id]   body: { title?, url?, source?, isActive? }
   DELETE /api/infos/[id]
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

const updateLinkSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  url: z.string().trim().url().max(2048).optional(),
  source: z.string().trim().max(60).nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const parsed = updateLinkSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const existing = await db.newsLink.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lien introuvable" }, { status: 404 });
    }
    const data: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.url !== undefined) data.url = parsed.data.url;
    if (parsed.data.source !== undefined) data.source = parsed.data.source?.trim() || null;
    if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;
    const link = await db.newsLink.update({ where: { id }, data });
    return NextResponse.json({ success: true, link });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[INFOS] update link error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const existing = await db.newsLink.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Lien introuvable" }, { status: 404 });
    }
    await db.newsLink.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[INFOS] delete link error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
