import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleMemberScan } from "@/lib/family-detection";

/* ═══════════════════════════════════════════════════════
   FAMILY SCAN API — Identification d'un membre dans une pièce

   POST /api/family/scan
   Body: { zoneSlug, memberId?, scanQrToken?, source? }

   Public (comme POST /api/scan) : l'identification SE FAIT
   par le QR personnel (token secret) ou la sélection d'avatar
   sur la tablette de la maison. Le foyer est déduit du slug
   de la zone scannée.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { zoneSlug, memberId, scanQrToken, source } = body as {
      zoneSlug?: string;
      memberId?: string;
      scanQrToken?: string;
      source?: string;
    };

    if (!zoneSlug) {
      return NextResponse.json({ success: false, error: "zoneSlug requis" }, { status: 400 });
    }

    const zone = await prisma.zone.findUnique({ where: { qrCode: zoneSlug } });
    if (!zone) {
      return NextResponse.json({ success: false, error: "QR code non reconnu" }, { status: 404 });
    }

    // ── Résolution du membre : QR personnel (prioritaire) ou sélection avatar
    // Le QR encode désormais l'URL /m/<token> — on tolère plusieurs formats :
    // token brut « MQLS-<uuid> », forme historique « MQLS:<token> », ou UUID seul.
    let resolvedMemberId = memberId ?? null;
    if (scanQrToken) {
      const raw = scanQrToken.trim();
      const candidates = Array.from(
        new Set([raw, raw.replace(/^MQLS:/i, ""), raw.replace(/^MQLS[:-]/i, "")])
      );
      let member: Awaited<ReturnType<typeof prisma.familyMember.findUnique>> = null;
      for (const candidate of candidates) {
        member = await prisma.familyMember.findUnique({ where: { scanQrToken: candidate } });
        if (member) break;
      }
      if (!member || member.householdId !== zone.householdId || !member.isActive) {
        return NextResponse.json(
          { success: false, error: "QR personnel non reconnu pour cette maison" },
          { status: 404 },
        );
      }
      resolvedMemberId = member.id;
    }

    if (!resolvedMemberId) {
      return NextResponse.json(
        { success: false, error: "memberId ou scanQrToken requis" },
        { status: 400 },
      );
    }

    const result = await handleMemberScan({
      zoneId: zone.id,
      householdId: zone.householdId,
      memberId: resolvedMemberId,
      source,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Error && err.message === "MEMBER_OR_ZONE_INVALID") {
      return NextResponse.json({ success: false, error: "Membre ou pièce invalide" }, { status: 404 });
    }
    console.error("[FamilyScan] Error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
