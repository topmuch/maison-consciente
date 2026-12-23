import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   TV PAIRING — déconnexion (« Déconnecter la TV » /
   « Déconnecter tous les appareils »)

   POST /api/tv/pairing/revoke  { token }
   → session REVOKED : la TV repasse automatiquement à l'écran
     d'association au prochain polling (2-3 s).
   ═══════════════════════════════════════════════════════════════ */

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { token?: string };
    const token = (body.token || "").trim();
    if (!token || token.length > 80) {
      return NextResponse.json({ success: false, error: "Token requis" }, { status: 400 });
    }

    const pairing = await prisma.tvPairing.findUnique({
      where: { pairingToken: token },
      select: { id: true, status: true },
    });
    if (!pairing) {
      return NextResponse.json({ success: false, error: "Session inconnue" }, { status: 404 });
    }

    await prisma.tvPairing.update({
      where: { id: pairing.id },
      data: { status: "REVOKED", revokedAt: new Date(), commands: "[]" },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[TV PAIRING] revoke error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
