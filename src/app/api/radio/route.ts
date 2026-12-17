/* ═════════════════════════════════════════════════════════
   RADIO API — stations du foyer (module QR Divertissement)

   GET    /api/radio              → arbre stations + zones
   POST   /api/radio              → créer une station
          body: { name, streamUrl, logoUrl?, genre?, zoneIds? }
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse, resolveZoneIds } from "@/lib/youtube-api";
import { DEFAULT_SENEGAL_STATIONS } from "@/lib/radio-defaults";

export const dynamic = "force-dynamic";

const createStationSchema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(80),
  streamUrl: z.string().trim().url("URL de flux invalide").max(2048),
  logoUrl: z.string().trim().url().max(2048).nullable().optional(),
  genre: z.string().trim().max(40).nullable().optional(),
  zoneIds: z.array(z.string()).optional(),
});

export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const stations = await db.radioStation.findMany({
      where: { householdId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { zones: { select: { id: true, name: true } } },
    });
    return NextResponse.json({
      success: true,
      stations: stations.map((s) => ({
        id: s.id,
        name: s.name,
        streamUrl: s.streamUrl,
        logoUrl: s.logoUrl,
        genre: s.genre,
        isActive: s.isActive,
        sortOrder: s.sortOrder,
        zoneIds: s.zones.map((z) => z.id),
        zones: s.zones,
      })),
      defaults: DEFAULT_SENEGAL_STATIONS,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[RADIO] list error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = createStationSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const { name, streamUrl, genre } = parsed.data;
    const zoneIds = await resolveZoneIds(householdId, parsed.data.zoneIds);
    const maxOrder = await db.radioStation.aggregate({
      where: { householdId },
      _max: { sortOrder: true },
    });

    const station = await db.radioStation.create({
      data: {
        householdId,
        name,
        streamUrl,
        logoUrl: parsed.data.logoUrl?.trim() || null,
        genre: genre?.trim() || null,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
        zones: zoneIds.length ? { connect: zoneIds.map((id) => ({ id })) } : undefined,
      },
      include: { zones: { select: { id: true } } },
    });
    return NextResponse.json(
      { success: true, station: { ...station, zoneIds: station.zones.map((z) => z.id) } },
      { status: 201 }
    );
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[RADIO] create error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
