import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   TV PAIRING — connexion du téléphone (scan QR ou code manuel)

   POST /api/tv/pairing/connect
   {
     token?: string,       // QR de la TV scanné
     code?: string,        // code à 12 chiffres saisi à la main
     zoneSlug?: string,    // slug de la pièce du portail (vérif foyer)
     connectedBy?: string, // prénom déclaratif
     via: "qr" | "manual" | "web"
   }
   → { success, zoneName, householdName, token }

   SÉCURITÉ (spec QRdomotik) :
   • Usage unique — une session déjà CONNECTED/EXPIRED/REVOKED est refusée ;
   • QR + code valables 10 minutes (expiration serveur) ;
   • Limite au foyer — si le téléphone vient du portail d'une pièce
     (zoneSlug), le foyer du portail doit correspondre à celui du QR TV ;
   • Code réutilisé → refusé après la première connexion.
   ═══════════════════════════════════════════════════════════════ */

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
      code?: string;
      zoneSlug?: string;
      connectedBy?: string;
      deviceName?: string;
      via?: string;
    };

    const via = ["qr", "manual", "web"].includes(body.via || "") ? body.via! : "qr";
    const token = (body.token || "").trim();
    const code = (body.code || "").replace(/\D/g, "");
    const zoneSlug = (body.zoneSlug || "").trim();
    const connectedBy = (body.connectedBy || "").trim().slice(0, 40) || null;
    const deviceName = (body.deviceName || "").trim().slice(0, 60) || null;

    if (!token && !code) {
      return NextResponse.json(
        { success: false, error: "QR ou code requis" },
        { status: 400 }
      );
    }
    if (code && code.length !== 12) {
      return NextResponse.json(
        { success: false, error: "Le code doit contenir 12 chiffres" },
        { status: 400 }
      );
    }

    const pairing = await prisma.tvPairing.findUnique({
      where: token ? { pairingToken: token } : { pairingCode: code },
      select: {
        id: true,
        status: true,
        zoneName: true,
        pairingToken: true,
        expiresAt: true,
        householdId: true,
        household: { select: { name: true } },
      },
    });
    if (!pairing) {
      return NextResponse.json(
        { success: false, error: "QR ou code inconnu — regénérez l'écran d'association sur la TV" },
        { status: 404 }
      );
    }

    // Usage unique + expiration
    if (pairing.status === "CONNECTED") {
      return NextResponse.json(
        { success: false, error: "Cette TV est déjà associée à un téléphone (code à usage unique)" },
        { status: 409 }
      );
    }
    if (pairing.status !== "PENDING" || pairing.expiresAt.getTime() < Date.now()) {
      if (pairing.status === "PENDING") {
        await prisma.tvPairing.update({
          where: { id: pairing.id },
          data: { status: "EXPIRED" },
        });
      }
      return NextResponse.json(
        { success: false, error: "Session expirée — regénérez l'écran d'association sur la TV (10 minutes)" },
        { status: 410 }
      );
    }

    // Limite au foyer : le portail pièce du téléphone doit appartenir au même foyer
    if (zoneSlug) {
      const zone = await prisma.zone.findUnique({
        where: { qrCode: zoneSlug },
        select: { householdId: true },
      });
      if (!zone || zone.householdId !== pairing.householdId) {
        return NextResponse.json(
          { success: false, error: "Cette TV appartient à un autre foyer — connexion refusée" },
          { status: 403 }
        );
      }
    }

    await prisma.tvPairing.update({
      where: { id: pairing.id },
      data: {
        status: "CONNECTED",
        connectedAt: new Date(),
        connectedBy,
        deviceName,
        connectedVia: via,
      },
    });

    return NextResponse.json({
      success: true,
      zoneName: pairing.zoneName,
      householdName: pairing.household?.name ?? null,
      token: pairing.pairingToken,
    });
  } catch (error) {
    console.error("[TV PAIRING] connect error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
