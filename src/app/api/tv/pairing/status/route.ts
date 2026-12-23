import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   TV PAIRING — statut (polling de la TV)

   GET /api/tv/pairing/status?token=<token>[&consume=1]
   → { success, status, zoneName, householdName, connectedBy,
       connectedVia, secondsLeft, commands[] }

   • La TV interroge toutes les 2-3 s : status PENDING → écran QR,
     CONNECTED → lecteur piloté, REVOKED/EXPIRED → retour pairing.
   • consume=1 : renvoie ET vide la file des commandes du téléphone
     (video / play / pause / next / volume / stop).
   ═══════════════════════════════════════════════════════════════ */

export async function GET(request: NextRequest) {
  try {
    const token = (request.nextUrl.searchParams.get("token") || "").trim();
    const consume = request.nextUrl.searchParams.get("consume") === "1";
    if (!token || token.length > 80) {
      return NextResponse.json({ success: false, error: "Token requis" }, { status: 400 });
    }

    const pairing = await prisma.tvPairing.findUnique({
      where: { pairingToken: token },
      select: {
        status: true,
        zoneName: true,
        connectedBy: true,
        connectedVia: true,
        expiresAt: true,
        commands: true,
        household: { select: { name: true } },
      },
    });
    if (!pairing) {
      return NextResponse.json({ success: false, error: "Session inconnue" }, { status: 404 });
    }

    let status = pairing.status;
    // Expiration automatique à la volée
    if (status === "PENDING" && pairing.expiresAt.getTime() < Date.now()) {
      await prisma.tvPairing.update({ where: { pairingToken: token }, data: { status: "EXPIRED" } });
      status = "EXPIRED";
    }

    // File des commandes : consommée (vidée) si consume=1
    let commands: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(pairing.commands || "[]");
      if (Array.isArray(parsed)) commands = parsed as Array<Record<string, unknown>>;
    } catch {
      commands = [];
    }
    if (consume && commands.length > 0) {
      await prisma.tvPairing.update({ where: { pairingToken: token }, data: { commands: "[]" } });
    }

    return NextResponse.json({
      success: true,
      status,
      zoneName: pairing.zoneName,
      householdName: pairing.household?.name ?? null,
      connectedBy: pairing.connectedBy,
      connectedVia: pairing.connectedVia,
      secondsLeft: Math.max(0, Math.floor((pairing.expiresAt.getTime() - Date.now()) / 1000)),
      commands,
    });
  } catch (error) {
    console.error("[TV PAIRING] status error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
