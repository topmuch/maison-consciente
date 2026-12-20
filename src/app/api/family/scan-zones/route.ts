import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════
   FAMILY SCAN ZONES — listing public pour le QR personnel

   GET /api/family/scan-zones?token=<scanQrToken>
   → { member: { name, avatarColor }, zones: [{ qrCode, name }] }

   Public (comme /api/family/scan) : le token personnel EST
   l'autorisation — il révèle uniquement le prénom du membre
   et les noms de pièces du foyer, aucune donnée familiale.
   Consommé par la page d'identification /m/[token].
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) {
      return NextResponse.json({ success: false, error: "token requis" }, { status: 400 });
    }

    const raw = token.trim();
    const candidates = Array.from(
      new Set([raw, raw.replace(/^MQLS:/i, ""), raw.replace(/^MQLS[:-]/i, "")])
    );
    let member: {
      id: string;
      name: string;
      avatarColor: string;
      householdId: string;
      isActive: boolean;
    } | null = null;
    for (const candidate of candidates) {
      member = await prisma.familyMember.findUnique({
        where: { scanQrToken: candidate },
        select: { id: true, name: true, avatarColor: true, householdId: true, isActive: true },
      });
      if (member) break;
    }
    if (!member || !member.isActive) {
      return NextResponse.json(
        { success: false, error: "QR personnel non reconnu" },
        { status: 404 }
      );
    }

    const zones = await prisma.zone.findMany({
      where: { householdId: member.householdId },
      select: { qrCode: true, name: true },
      orderBy: { name: "asc" },
    });

    return NextResponse.json({
      success: true,
      member: { name: member.name, avatarColor: member.avatarColor || "#d4a853" },
      zones: zones.map((z) => ({ qrCode: z.qrCode, name: z.name })),
    });
  } catch (err) {
    console.error("[FamilyScanZones] error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
