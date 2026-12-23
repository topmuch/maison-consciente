import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold, requireRole } from "@/core/auth/guards";
import { z } from "zod";

/* ═══════════════════════════════════════════════════════════════
   APPAREILS & GARANTIES — vie pratique (QR salon)

   Le foyer enregistre ses appareils : date d'achat, numéro de
   série, contact SAV direct et fin de garantie. Le QR salon
   affiche les fiches avec badge d'alerte (orange < 30 jours,
   rouge expirée).

   GET    — liste (dashboard)
   POST   — créer (owner, superadmin)
   DELETE — supprimer ?id=… (owner, superadmin)
   ═══════════════════════════════════════════════════════════════ */

const applianceSchema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(80),
  brand: z.string().trim().max(60).optional().nullable(),
  purchaseDate: z.string().optional().nullable(),
  serialNumber: z.string().trim().max(80).optional().nullable(),
  savName: z.string().trim().max(60).optional().nullable(),
  savPhone: z.string().trim().max(30).optional().nullable(),
  warrantyEnd: z.string().optional().nullable(),
  notes: z.string().trim().max(400).optional().nullable(),
});

function parseDate(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

export async function GET() {
  try {
    const { householdId } = await requireHousehold();
    const appliances = await db.householdAppliance.findMany({
      where: { householdId: householdId! },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ success: true, appliances });
  } catch (error) {
    console.error("[APPLIANCES] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const body = await request.json();
    const parsed = applianceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 }
      );
    }
    const data = parsed.data;
    const appliance = await db.householdAppliance.create({
      data: {
        householdId: householdId!,
        name: data.name,
        brand: data.brand || null,
        purchaseDate: parseDate(data.purchaseDate),
        serialNumber: data.serialNumber || null,
        savName: data.savName || null,
        savPhone: data.savPhone || null,
        warrantyEnd: parseDate(data.warrantyEnd),
        notes: data.notes || null,
      },
    });
    return NextResponse.json({ success: true, appliance });
  } catch (error) {
    console.error("[APPLIANCES] POST error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "id requis" }, { status: 400 });
    }
    await db.householdAppliance.deleteMany({ where: { id, householdId: householdId! } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[APPLIANCES] DELETE error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
