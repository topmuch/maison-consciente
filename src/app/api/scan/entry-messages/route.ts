/* ═══════════════════════════════════════════════════════════════
   SCAN ENTRY MESSAGES — Messages laissés sur le QR de l'entrée

   GET /api/scan/entry-messages?slug=<qr-slug>   (public, slug = autorisation)

   Agrégé par l'onglet « Messages » du portail QR salon (Feature 3) :
   tous les messages texte (post-message) et vocaux (post-voice-message)
   épinglés aux zones « entrée » du foyer, du plus récent au plus ancien.
   Les audios sont renvoyés en dataURL (même contrat que zonePostIts).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { findEntranceZoneIds, VOICE_MESSAGE_PREFIX } from "@/lib/scan-entry";

export const dynamic = "force-dynamic";

const TAKE = 15;

export async function GET(request: NextRequest) {
  try {
    const slug = request.nextUrl.searchParams.get("slug")?.trim();
    if (!slug) {
      return NextResponse.json(
        { success: false, error: "slug requis" },
        { status: 400 }
      );
    }

    const zone = await db.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true },
    });
    if (!zone) {
      return NextResponse.json(
        { success: false, error: "QR non reconnu" },
        { status: 404 }
      );
    }

    const entranceIds = await findEntranceZoneIds(zone.householdId);
    if (!entranceIds.length) {
      // Aucune zone « entrée » reconnue dans ce foyer — onglet vide
      return NextResponse.json({ success: true, messages: [], unread: 0 });
    }

    const rows = await db.message
      .findMany({
        where: {
          householdId: zone.householdId,
          zoneId: { in: entranceIds },
          type: { in: ["note", "voice"] },
        },
        orderBy: { createdAt: "desc" },
        take: TAKE,
        select: { id: true, content: true, type: true, isRead: true, createdAt: true },
      })
      .catch(() => []);

    const messages = rows.map((m) => {
      const isVoice =
        m.type === "voice" && m.content.startsWith(VOICE_MESSAGE_PREFIX);
      return {
        id: m.id,
        type: (isVoice ? "voice" : "note") as "voice" | "note",
        text: isVoice ? null : m.content,
        audio: isVoice ? m.content.slice(VOICE_MESSAGE_PREFIX.length) : null,
        isRead: m.isRead,
        createdAt: m.createdAt.toISOString(),
      };
    });

    const unread = await db.message
      .count({
        where: {
          householdId: zone.householdId,
          zoneId: { in: entranceIds },
          isRead: false,
        },
      })
      .catch(() => 0);

    return NextResponse.json({ success: true, messages, unread });
  } catch (error) {
    console.error("[Entry Messages] error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
