import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { z } from "zod";

/* ═══════════════════════════════════════════════════════
   SCAN ACTIONS — Actions famille depuis une page de scan
   (QR collé dans la maison, scan sans compte requis)

   POST /api/scan/actions
     - post-message    : Laisser un message / post-it sur le Mur Familial
     - toggle-list-item: Cocher/décocher un article de la liste de courses
     - add-list-item   : Ajouter un article à la liste de courses active

   Toutes les actions sont rattachées à un foyer via le slug QR
   de la zone (le QR est physique, scanné à l'intérieur de la maison).
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const actionsSchema = z.object({
  action: z.enum(["post-message", "post-voice-message", "toggle-list-item", "add-list-item"]),
  zoneSlug: z.string().min(1).max(120).optional(),
  content: z.string().trim().min(1).max(1000).optional(),
  // Message vocal : base64 (audio/webm ~30-60 s ≈ 300-450 Ko encodés)
  audio: z.string().min(32).max(700_000).optional(),
  itemId: z.string().min(1).max(100).optional(),
  productName: z.string().trim().min(1).max(120).optional(),
  pinned: z.boolean().optional(), // true = post-it épinglé à la zone ; false = Mur Familial général
});

async function resolveZone(zoneSlug: string) {
  return db.zone.findUnique({
    where: { qrCode: zoneSlug },
    select: { id: true, householdId: true, name: true },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = actionsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Validation échouée" },
        { status: 400 }
      );
    }

    const { action, zoneSlug, content, itemId, productName, pinned, audio } = parsed.data;

    /* ── Laisser un message / post-it sur le Mur Familial ── */
    if (action === "post-message") {
      if (!content?.trim()) {
        return NextResponse.json(
          { success: false, error: "Message requis" },
          { status: 400 }
        );
      }

      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise pour envoyer un message" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const message = await db.message.create({
        data: {
          householdId: zone.householdId,
          senderId: null, // Scan anonyme — un membre de la famille
          zoneId: pinned ? zone.id : null, // post-it épinglé OU mur familial général
          content: content.trim(),
          type: "note",
        },
      });

      return NextResponse.json({ success: true, message }, { status: 201 });
    }

    /* ── Laisser un MESSAGE VOCAL dans une pièce (salon, cuisine, chambre…) ──
       L'audio (base64, ≤ ~60 s) est stocké dans le contenu du message avec
       le préfixe MAELLIS_AUDIO:<mime>:<base64> ; le portail sait le rejouer. */
    if (action === "post-voice-message") {
      if (!audio || !audio.startsWith("data:audio/")) {
        return NextResponse.json(
          { success: false, error: "Audio vocal requis" },
          { status: 400 }
        );
      }

      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise pour laisser un message vocal" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      // Le message vocal est épinglé à la pièce scannée (visible par la famille)
      const message = await db.message.create({
        data: {
          householdId: zone.householdId,
          senderId: null,
          zoneId: zone.id,
          content: `MAELLIS_AUDIO:${audio}`,
          type: "voice",
        },
      });

      return NextResponse.json({ success: true, message }, { status: 201 });
    }

    /* ── Cocher / décocher un article de la liste de courses ── */
    if (action === "toggle-list-item") {
      if (!itemId) {
        return NextResponse.json(
          { success: false, error: "Article requis" },
          { status: 400 }
        );
      }

      const item = await db.shoppingListItem.findUnique({
        where: { id: itemId },
        select: { id: true, isChecked: true, priceCents: true, listId: true },
      });

      if (!item) {
        return NextResponse.json(
          { success: false, error: "Article introuvable" },
          { status: 404 }
        );
      }

      const newChecked = !item.isChecked;
      await db.shoppingListItem.update({
        where: { id: item.id },
        data: { isChecked: newChecked, checkedAt: newChecked ? new Date() : null },
      });

      // Recalculer le total dépensé de la liste (items cochés)
      const agg = await db.shoppingListItem.aggregate({
        where: { listId: item.listId, isChecked: true },
        _sum: { priceCents: true },
      });
      await db.shoppingList.update({
        where: { id: item.listId },
        data: { spentCents: agg._sum.priceCents || 0 },
      });

      return NextResponse.json({ success: true, isChecked: newChecked });
    }

    /* ── Ajouter un article à la liste de courses active ── */
    if (action === "add-list-item") {
      if (!productName?.trim() || !zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Nom d'article et zone requis" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const activeList = await db.shoppingList.findFirst({
        where: { householdId: zone.householdId, status: "active" },
        orderBy: { startedAt: "desc" },
        select: { id: true },
      });

      let listId = activeList?.id;
      if (!listId) {
        const created = await db.shoppingList.create({
          data: { householdId: zone.householdId, name: "Mes courses" },
          select: { id: true },
        });
        listId = created.id;
      }

      const item = await db.shoppingListItem.create({
        data: {
          householdId: zone.householdId,
          listId,
          productName: productName.trim(),
          quantity: 1,
        },
      });

      return NextResponse.json({ success: true, item }, { status: 201 });
    }

    return NextResponse.json(
      { success: false, error: "Action inconnue" },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Scan Actions] Error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
