/* ═════════════════════════════════════════════════════════
   SCAN ACTIONS — actions publiques autorisées aux visiteurs

   Le QR est public : le visiteur peut :
   - add-list-item    : ajouter un produit à la liste de courses commune
   - report-missing   : signaler un produit épuisé (stock = 0 + liste)

   Auth = le slug du QR lui-même (impossible à deviner).
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { broadcastEvent } from "@/lib/sse";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  slug: z.string().trim().min(1),
  action: z.enum(["add-list-item", "report-missing"]),
  name: z.string().trim().min(1, "Nom du produit requis").max(80),
  quantity: z.number().min(1).max(99).optional(),
  unit: z.string().trim().max(20).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const { slug, action, name } = parsed.data;

    // Le slug du QR sert de clé d'autorisation
    const zone = await db.zone.findUnique({
      where: { qrCode: slug },
      select: { id: true, householdId: true },
    });
    if (!zone) {
      return NextResponse.json({ success: false, error: "QR code non reconnu" }, { status: 404 });
    }
    const householdId = zone.householdId;

    // Liste de courses active du foyer (créée si besoin)
    let list = await db.shoppingList.findFirst({
      where: { householdId, status: "active" },
      orderBy: { startedAt: "desc" },
    });
    if (!list) {
      list = await db.shoppingList.create({ data: { householdId, name: "Courses maison" } });
    }

    if (action === "add-list-item") {
      const item = await db.shoppingListItem.create({
        data: {
          householdId,
          listId: list.id,
          productName: name,
          quantity: parsed.data.quantity ?? 1,
          unit: parsed.data.unit?.trim() || "pièce",
          suggestedBy: "user",
        },
      });
      broadcastEvent(householdId, "shopping:updated", { listId: list.id });
      // Synchro temps réel Smart Shop — un visiteur du QR a ajouté un produit
      broadcastEvent(householdId, "smart-shop-update", {
        action: "item-added",
        listId: list.id,
        item,
        byUserId: "qr-visitor",
        byName: "Visiteur du QR",
      });
      return NextResponse.json({ success: true, item }, { status: 201 });
    }

    // report-missing : crée/éteint le produit du stock et pousse dans la liste
    const product = await db.pantryProduct.findFirst({
      where: { householdId, name: { equals: name } },
    });
    if (product) {
      await db.pantryProduct.update({ where: { id: product.id }, data: { quantity: 0 } });
    } else {
      await db.pantryProduct.create({
        data: { householdId, name, quantity: 0, minQuantity: 1, unit: parsed.data.unit?.trim() || "pièce" },
      });
    }
    const already = await db.shoppingListItem.findFirst({
      where: { listId: list.id, productName: name, isChecked: false },
    });
    if (!already) {
      await db.shoppingListItem.create({
        data: {
          householdId,
          listId: list.id,
          productName: name,
          quantity: parsed.data.quantity ?? 1,
          unit: parsed.data.unit?.trim() || "pièce",
          suggestedBy: "routine",
        },
      });
    }
    broadcastEvent(householdId, "shopping:updated", { listId: list.id });
    broadcastEvent(householdId, "pantry:updated", {});
    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error("[SCAN-ACTIONS] error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
