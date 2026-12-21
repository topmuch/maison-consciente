/* ═══════════════════════════════════════════════════════════════
   SCAN HOUSEKEEPER — Journal « Infos ménage » (Module 2)

   GET /api/scan/housekeeper?slug=<qr-salon>   (public, slug = autorisation)

   Agrégé par le sous-onglet « 🏠 Infos ménage » de l'onglet Messages
   du portail QR salon : le journal de la femme de ménage (pointages,
   pièces cochées, ménage terminé + photos, alertes stock, anomalies).
   `unread` = mouvements majeurs (arrivée / départ / terminé / anomalie)
   depuis la dernière consultation de la famille → badge de l'onglet.
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";

export const dynamic = "force-dynamic";

const TAKE = 25;

/* Mouvements qui déclenchent le badge de l'onglet Messages
   (arrivée / départ / ménage terminé / anomalie — demandé par le foyer).
   Les simples cases cochées (task / departure_task) ne badge pas. */
const BADGE_TYPES = ["arrival", "departure", "done", "issue"];

function safeParsePayload(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function GET(request: NextRequest) {
  try {
    const slug = request.nextUrl.searchParams.get("slug")?.trim();
    if (!slug) {
      return NextResponse.json({ success: false, error: "slug requis" }, { status: 400 });
    }

    const zone = await db.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true },
    });
    if (!zone) {
      return NextResponse.json({ success: false, error: "QR non reconnu" }, { status: 404 });
    }

    const config = await db.housekeeperConfig
      .findUnique({
        where: { householdId: zone.householdId },
        select: { housekeeperName: true, familyReadAt: true },
      })
      .catch(() => null);

    const [logs, unread] = await Promise.all([
      db.housekeeperLog
        .findMany({
          where: { householdId: zone.householdId },
          orderBy: { createdAt: "desc" },
          take: TAKE,
          select: { id: true, type: true, payload: true, createdAt: true },
        })
        .catch(() => []),
      config
        ? db.housekeeperLog
            .count({
              where: {
                householdId: zone.householdId,
                type: { in: BADGE_TYPES },
                createdAt: { gt: config.familyReadAt ?? new Date(0) },
              },
            })
            .catch(() => 0)
        : Promise.resolve(0),
    ]);

    return NextResponse.json({
      success: true,
      housekeeperName: config?.housekeeperName ?? null,
      unread,
      logs: logs.map((l) => ({
        id: l.id,
        type: l.type,
        payload: safeParsePayload(l.payload),
        createdAt: l.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("[Scan Housekeeper] error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
