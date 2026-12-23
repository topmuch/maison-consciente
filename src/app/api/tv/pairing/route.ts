import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   TV PAIRING — création d'une session d'association

   POST /api/tv/pairing  { zoneSlug }        (slug public du QR pièce)
   → { success, pairingCode, token, pairUrl, householdName, zoneName, expiresAt }

   Appelé par l'écran d'association ouvert dans le navigateur de la
   TV (/tv/pair?zone=…). Le code à 12 chiffres + le QR (pairUrl)
   restent valables 10 minutes ; usage unique.
   ═══════════════════════════════════════════════════════════════ */

export const PAIRING_TTL_MINUTES = 10;

function generatePairingCode(): string {
  // 12 chiffres groupés lisibles (0-9 tous autorisés)
  return Array.from({ length: 12 }, () => Math.floor(Math.random() * 10)).join("");
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { zoneSlug?: string };
    const zoneSlug = (body.zoneSlug || "").trim();
    if (!zoneSlug || zoneSlug.length > 80) {
      return NextResponse.json(
        { success: false, error: "Slug de pièce requis" },
        { status: 400 }
      );
    }

    const zone = await prisma.zone.findUnique({
      where: { qrCode: zoneSlug },
      select: { id: true, name: true, householdId: true, household: { select: { name: true } } },
    });
    if (!zone) {
      return NextResponse.json({ success: false, error: "Pièce inconnue" }, { status: 404 });
    }

    // Purge douce : sessions PENDING expirées de ce foyer (hygiène)
    await prisma.tvPairing.updateMany({
      where: { householdId: zone.householdId, status: "PENDING", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED" },
    });

    const expiresAt = new Date(Date.now() + PAIRING_TTL_MINUTES * 60 * 1000);
    const pairingToken = randomBytes(24).toString("hex");

    // Code à 12 chiffres unique (retry en cas de collision improbable)
    let pairingCode = generatePairingCode();
    for (let i = 0; i < 5; i++) {
      const exists = await prisma.tvPairing.findUnique({ where: { pairingCode } });
      if (!exists) break;
      pairingCode = generatePairingCode();
    }

    const pairing = await prisma.tvPairing.create({
      data: {
        householdId: zone.householdId,
        zoneId: zone.id,
        zoneName: zone.name,
        pairingCode,
        pairingToken,
        status: "PENDING",
        expiresAt,
      },
    });

    const origin = request.nextUrl.origin;
    return NextResponse.json({
      success: true,
      id: pairing.id,
      pairingCode,
      token: pairingToken,
      pairUrl: `${origin}/tv/pair?token=${pairingToken}`,
      householdName: zone.household.name,
      zoneName: zone.name,
      expiresAt: expiresAt.toISOString(),
      ttlMinutes: PAIRING_TTL_MINUTES,
    });
  } catch (error) {
    console.error("[TV PAIRING] create error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
