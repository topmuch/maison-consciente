import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";
import QRCode from "qrcode";
import { randomUUID } from "crypto";
import { publicOrigin, serializePass } from "@/lib/guest-pass";

/* ═══════════════════════════════════════════════════════
   PASSES INVITÉS TEMPORAIRES — API dashboard (auth session)

   GET  /api/guest-passes
     → liste des passes du foyer (état dérivé : actif / expiré /
       révoqué) + journal récent (30 derniers GuestLog enrichis
       du nom de l'invité).
   POST /api/guest-passes { guestName, guestType, company?, phone?,
       durationHours (4|24|48|72, défaut 24), allowedZoneIds[] }
     → crée un pass « GPAS-<uuid> » valable durationHours heures,
       renvoie le pass + le SVG du QR encodant
       ${origine publique}/g/<token>.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const GUEST_TYPES = ["invite", "artisan", "livreur"] as const;
const DURATIONS_HOURS = [4, 24, 48, 72] as const;

/* ── GET : liste + journal récent ── */
export async function GET() {
  try {
    const { householdId } = await getAuthUser();

    const [passes, logs, zones] = await Promise.all([
      prisma.guestPass.findMany({
        where: { householdId },
        orderBy: [{ expiresAt: "desc" }, { createdAt: "desc" }],
        take: 100,
      }),
      prisma.guestLog.findMany({
        where: { householdId },
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { guestPass: { select: { guestName: true, guestType: true } } },
      }),
      prisma.zone.findMany({
        where: { householdId },
        select: { id: true, name: true },
      }),
    ]);

    const zoneNames = new Map(zones.map((z) => [z.id, z.name]));

    return NextResponse.json({
      success: true,
      passes: passes.map(serializePass),
      journal: logs.map((l) => {
        let note = "";
        try {
          const p = JSON.parse(l.payload || "{}") as { note?: unknown };
          if (typeof p.note === "string") note = p.note;
        } catch {
          /* payload vide */
        }
        return {
          id: l.id,
          guestPassId: l.guestPassId,
          type: l.type,
          note,
          guestName: l.guestPass?.guestName ?? "Invité",
          guestType: l.guestPass?.guestType ?? "invite",
          createdAt: l.createdAt.toISOString(),
        };
      }),
      zoneNames: Object.fromEntries(zoneNames),
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[GuestPasses] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/* ── POST : création d'un pass invité ── */
export async function POST(req: NextRequest) {
  try {
    const { householdId, user } = await getAuthUser();
    const body = (await req.json().catch(() => null)) as {
      guestName?: string;
      guestType?: string;
      company?: string;
      phone?: string;
      durationHours?: number;
      allowedZoneIds?: string[];
    } | null;
    if (!body) {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }

    const guestName = (body.guestName || "").trim();
    if (!guestName || guestName.length > 80) {
      return NextResponse.json(
        { success: false, error: "Nom de l'invité requis (80 caractères max)" },
        { status: 400 },
      );
    }

    const guestType = body.guestType || "invite";
    if (!GUEST_TYPES.includes(guestType as (typeof GUEST_TYPES)[number])) {
      return NextResponse.json(
        { success: false, error: "Type d'invité invalide (invite, artisan ou livreur)" },
        { status: 400 },
      );
    }

    const durationHours = body.durationHours === undefined ? 24 : Number(body.durationHours);
    if (!DURATIONS_HOURS.includes(durationHours as (typeof DURATIONS_HOURS)[number])) {
      return NextResponse.json(
        { success: false, error: "Durée invalide — choisissez 4, 24, 48 ou 72 heures" },
        { status: 400 },
      );
    }

    // Zones autorisées : on ne garde que les zones réellement du foyer
    const requestedZoneIds = Array.isArray(body.allowedZoneIds)
      ? [...new Set(body.allowedZoneIds.filter((z): z is string => typeof z === "string"))]
      : [];
    let allowedZoneIds: string[] = [];
    if (requestedZoneIds.length > 0) {
      const zones = await prisma.zone.findMany({
        where: { householdId, id: { in: requestedZoneIds } },
        select: { id: true },
      });
      allowedZoneIds = zones.map((z) => z.id);
    }

    const company = (body.company || "").trim().slice(0, 100) || null;
    const phone = (body.phone || "").trim().slice(0, 30) || null;

    const token = `GPAS-${randomUUID()}`;
    const expiresAt = new Date(Date.now() + durationHours * 3600_000);

    const pass = await prisma.guestPass.create({
      data: {
        householdId,
        token,
        guestName,
        guestType,
        company,
        phone,
        allowedZoneIds: JSON.stringify(allowedZoneIds),
        expiresAt,
        createdBy: user.id,
      },
    });

    const qrUrl = `${publicOrigin(req)}/g/${token}`;
    const svg = await QRCode.toString(qrUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "H",
      color: { dark: "#04201c", light: "#ffffff" },
    });

    return NextResponse.json({
      success: true,
      pass: serializePass(pass),
      qrUrl,
      svg,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[GuestPasses] POST error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
