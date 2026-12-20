import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";
import QRCode from "qrcode";
import { randomUUID } from "crypto";

/* ═══════════════════════════════════════════════════════
   MEMBER QR API — QR personnel d'un membre de la famille

   GET /api/family/member-qr?memberId=<id>
   → génère le token s'il n'existe pas + renvoie le SVG du QR
     encodant l'URL publique ${origin}/m/<token> : scannée avec
     l'appareil photo du téléphone, elle ouvre la page
     d'identification (choix de la pièce → /api/family/scan).

   POST /api/family/member-qr { memberId }
   → régénère le token (QR perdu / compromis).
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

/* Origine PUBLIQUE : derrière un proxy (Coolify/Traefik), req.nextUrl.origin
   vaut l'adresse interne du conteneur (ex: 0.0.0.0:3000) → les QR imprimés
   pointeraient vers une adresse morte. On reconstruit depuis les en-têtes
   forwarded du proxy, puis NEXT_PUBLIC_APP_URL, puis l'origine de la requête. */
function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (
    host &&
    !host.startsWith("0.0.0.0") &&
    !host.startsWith("localhost") &&
    !host.startsWith("127.")
  ) {
    const proto = req.headers.get("x-forwarded-proto") ?? "https";
    return `${proto}://${host}`;
  }
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (envUrl) return envUrl.replace(/\/+$/, "");
  return req.nextUrl.origin;
}

async function getMemberWithToken(householdId: string, memberId: string, forceNew: boolean) {
  const member = await prisma.familyMember.findFirst({ where: { id: memberId, householdId } });
  if (!member) return null;

  if (!member.scanQrToken || forceNew) {
    const token = `MQLS-${randomUUID()}`;
    return prisma.familyMember.update({
      where: { id: member.id },
      data: { scanQrToken: token },
    });
  }
  return member;
}

export async function GET(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const memberId = req.nextUrl.searchParams.get("memberId");
    if (!memberId) {
      return NextResponse.json({ success: false, error: "memberId requis" }, { status: 400 });
    }

    const member = await getMemberWithToken(householdId, memberId, false);
    if (!member) {
      return NextResponse.json({ success: false, error: "Membre introuvable" }, { status: 404 });
    }

    const token = member.scanQrToken;
    if (!token) {
      return NextResponse.json({ success: false, error: "Token QR indisponible" }, { status: 500 });
    }

    const qrUrl = `${publicOrigin(req)}/m/${token}`;
    const svg = await QRCode.toString(qrUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#04201c", light: "#ffffff" },
    });

    return NextResponse.json({
      success: true,
      memberId: member.id,
      memberName: member.name,
      token: member.scanQrToken,
      qrUrl,
      svg,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[MemberQR] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const body = await req.json();
    const { memberId } = body as { memberId?: string };
    if (!memberId) {
      return NextResponse.json({ success: false, error: "memberId requis" }, { status: 400 });
    }

    const member = await getMemberWithToken(householdId, memberId, true);
    if (!member) {
      return NextResponse.json({ success: false, error: "Membre introuvable" }, { status: 404 });
    }

    const token = member.scanQrToken;
    if (!token) {
      return NextResponse.json({ success: false, error: "Token QR indisponible" }, { status: 500 });
    }

    const qrUrl = `${publicOrigin(req)}/m/${token}`;
    const svg = await QRCode.toString(qrUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#04201c", light: "#ffffff" },
    });

    return NextResponse.json({
      success: true,
      memberId: member.id,
      memberName: member.name,
      token: member.scanQrToken,
      qrUrl,
      svg,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[MemberQR] POST error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
