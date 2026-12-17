/* ═════════════════════════════════════════════════════════
   RADIO API — modification / suppression d'une station

   PATCH  /api/radio/[id]  body: { name?, streamUrl?, logoUrl?, genre?, isActive?, zoneIds? }
   DELETE /api/radio/[id]
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse, resolveZoneIds } from "@/lib/youtube-api";

const updateStationSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  streamUrl: z.string().trim().url().max(2048).optional(),
  logoUrl: z.string().trim().max(2048).nullable().optional(),
  genre: z.string().trim().max(40).nullable().optional(),
  isActive: z.boolean().optional(),
  zoneIds: z.array(z.string()).optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const parsed = updateStationSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const existing = await db.radioStation.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Station introuvable" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.name !== undefined) data.name = parsed.data.name;
    if (parsed.data.streamUrl !== undefined) data.streamUrl = parsed.data.streamUrl;
    if (parsed.data.logoUrl !== undefined) data.logoUrl = parsed.data.logoUrl?.trim() || null;
    if (parsed.data.genre !== undefined) data.genre = parsed.data.genre?.trim() || null;
    if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;

    if (parsed.data.zoneIds !== undefined) {
      const zoneIds = await resolveZoneIds(householdId, parsed.data.zoneIds);
      data.zones = { set: zoneIds.map((zid) => ({ id: zid })) };
    }

    const station = await db.radioStation.update({
      where: { id },
      data,
      include: { zones: { select: { id: true } } },
    });
    return NextResponse.json({
      success: true,
      station: { ...station, zoneIds: station.zones.map((z) => z.id) },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[RADIO] update error:", error);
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
    const existing = await db.radioStation.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Station introuvable" }, { status: 404 });
    }
    await db.radioStation.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[RADIO] delete error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
