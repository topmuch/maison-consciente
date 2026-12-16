import { NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import QRCode from "qrcode";

/* ═══════════════════════════════════════════════════════
   QR CODE API — retourne le SVG du QR + l'URL encodée

   IMPORTANT : le QR encode l'URL COMPLÈTE de scan
   ({origin}/scan/{slug}) — jamais le slug seul, sinon
   le téléphone affiche du texte brut et rien ne s'ouvre.

   Réponse JSON : { success, svg, url }
   SVG standard : modules sombres sur fond blanc (scannable).
   ═══════════════════════════════════════════════════════ */

function resolveOrigin(request: Request): string {
  const headers = request.headers;
  const proto =
    headers.get("x-forwarded-proto") ||
    (headers.get("x-forwarded-ssl") === "on" ? "https" : null) ||
    (process.env.NODE_ENV === "production" ? "https" : "http");
  const host =
    headers.get("x-forwarded-host") ||
    headers.get("host") ||
    "localhost:3000";
  return `${proto}://${host}`;
}

export async function GET(request: Request) {
  try {
    const { householdId } = await requireHousehold();

    const { searchParams } = new URL(request.url);
    const zoneId = searchParams.get("zoneId");

    if (!zoneId) {
      return NextResponse.json(
        { success: false, error: "Paramètre zoneId requis" },
        { status: 400 }
      );
    }

    // Verify zone belongs to user's household
    const zone = await db.zone.findFirst({
      where: { id: zoneId, householdId: householdId! },
    });

    if (!zone) {
      return NextResponse.json(
        { success: false, error: "Zone introuvable" },
        { status: 404 }
      );
    }

    // URL complète de scan — le QR doit toujours pointer vers la page publique
    const origin = resolveOrigin(request);
    const scanUrl = `${origin}/scan/${zone.qrCode}`;

    // QR standard : sombre sur blanc, niveau H (tolère le logo central)
    const svgString = await QRCode.toString(scanUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "H",
      color: {
        dark: "#04201c",
        light: "#ffffff",
      },
    });

    return NextResponse.json({
      success: true,
      svg: svgString,
      url: scanUrl,
      zone: {
        id: zone.id,
        name: zone.name,
        qrCode: zone.qrCode,
      },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "NO_HOUSEHOLD")) {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }
    console.error("Generate QR code error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
