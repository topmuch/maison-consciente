import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { parseJson } from "@/core/db";

/* ═══════════════════════════════════════════════════════
   MAISON PUBLIC API — Hub de navigation par zones

   GET /api/maison/{code}  (public, sans session)
     code = household.maisonCode (ex: "maison-x7k2p9q3")
     → { success, household: { name }, zones: [...] }

   Utilisé par la page publique /maison/[code] affichée
   après scan du QRcode "Maison" (chevalet de table).
   ═══════════════════════════════════════════════════════ */

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const maisonCode = decodeURIComponent(code);

    if (!maisonCode.startsWith("maison-")) {
      return NextResponse.json(
        { success: false, error: "Code maison invalide" },
        { status: 404 }
      );
    }

    const household = await db.household.findUnique({
      where: { maisonCode },
      select: {
        id: true,
        name: true,
        zones: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            icon: true,
            color: true,
            qrCode: true,
            config: true,
            _count: { select: { interactions: true } },
          },
        },
      },
    });

    if (!household) {
      return NextResponse.json(
        { success: false, error: "Maison non trouvée" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      household: {
        name: household.name,
      },
      zones: household.zones.map((z) => ({
        id: z.id,
        name: z.name,
        icon: z.icon,
        color: z.color,
        qrCode: z.qrCode,
        displayMessage:
          parseJson<{ displayMessage?: string }>(z.config, {})
            .displayMessage || null,
        interactionCount: z._count.interactions,
      })),
    });
  } catch (error) {
    console.error("[Maison Public] error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
