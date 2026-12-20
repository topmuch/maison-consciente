/* ═════════════════════════════════════════════════════════
   PANTRY API — stock de la maison (SmartShop)

   GET  /api/pantry                  → produits + statuts (ok / bientôt épuisé / manquant)
   POST /api/pantry                  → actions :
     { action: "add",        name, quantity?, minQuantity?, unit?, category? }
     { action: "update",     id, name?, quantity?, minQuantity?, unit?, category? }
     { action: "restock",    id, addQuantity }           → réapprovisionner
     { action: "consume",    id, removeQuantity? }       → consommer (défaut 1)
     { action: "to-list",    id }                        → pousser un produit manquant dans la liste de courses active
     { action: "delete",     id }
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";
import { broadcastEvent } from "@/lib/sse";
import { pantryStatus } from "@/lib/pantry-utils";

export const dynamic = "force-dynamic";

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Date invalide")
  .nullable()
  .optional();

const addSchema = z.object({
  action: z.literal("add"),
  name: z.string().trim().min(1, "Nom requis").max(80),
  quantity: z.number().min(0).max(100000).optional(),
  minQuantity: z.number().min(0).max(100000).optional(),
  unit: z.string().trim().max(20).optional(),
  category: z.string().trim().max(40).optional(),
  expiresAt: isoDate, // date de péremption (alerte J-3 / jour J)
  openedAt: isoDate, // produit entamé ouvert le…
});

const updateSchema = z.object({
  action: z.literal("update"),
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  quantity: z.number().min(0).max(100000).optional(),
  minQuantity: z.number().min(0).max(100000).optional(),
  unit: z.string().trim().max(20).optional(),
  category: z.string().trim().max(40).optional(),
  expiresAt: isoDate,
  openedAt: isoDate,
});

const restockSchema = z.object({
  action: z.literal("restock"),
  id: z.string().min(1),
  addQuantity: z.number().min(0.01).max(100000),
});

const consumeSchema = z.object({
  action: z.literal("consume"),
  id: z.string().min(1),
  removeQuantity: z.number().min(0.01).max(100000).optional(),
});

const toListSchema = z.object({
  action: z.literal("to-list"),
  id: z.string().min(1),
});

const deleteSchema = z.object({
  action: z.literal("delete"),
  id: z.string().min(1),
});

const expiringSchema = z.object({
  action: z.literal("expiring"),
  days: z.number().min(0).max(60).optional(), // fenêtre J-N (défaut 3)
});

const bodySchema = z.discriminatedUnion("action", [
  addSchema,
  updateSchema,
  restockSchema,
  consumeSchema,
  toListSchema,
  deleteSchema,
  expiringSchema,
]);

export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const products = await db.pantryProduct.findMany({
      where: { householdId },
      orderBy: [{ name: "asc" }],
    });
    return NextResponse.json({
      success: true,
      products: products.map((p) => ({
        ...p,
        status: pantryStatus(p.quantity, p.minQuantity),
      })),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[PANTRY] list error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const body = parsed.data;

    if (body.action === "add") {
      const product = await db.pantryProduct.create({
        data: {
          householdId,
          name: body.name,
          quantity: body.quantity ?? 1,
          minQuantity: body.minQuantity ?? 1,
          unit: body.unit?.trim() || "pièce",
          category: body.category?.trim() || null,
          ...(body.expiresAt !== undefined
            ? { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }
            : {}),
          ...(body.openedAt !== undefined
            ? { openedAt: body.openedAt ? new Date(body.openedAt) : null }
            : {}),
        },
      });
      broadcastEvent(householdId, "pantry:updated", { id: product.id });
      return NextResponse.json(
        {
          success: true,
          product: { ...product, status: pantryStatus(product.quantity, product.minQuantity) },
        },
        { status: 201 }
      );
    }

    if (body.action === "expiring") {
      // Péremption proche : produits dont la date arrive sous J-N (défaut 3)
      const windowDays = body.days ?? 3;
      const end = new Date(Date.now() + windowDays * 24 * 60 * 60 * 1000);
      const products = await db.pantryProduct.findMany({
        where: { householdId, expiresAt: { not: null, lte: end } },
        orderBy: { expiresAt: "asc" },
      });
      return NextResponse.json({
        success: true,
        products: products.map((p) => ({
          ...p,
          status: pantryStatus(p.quantity, p.minQuantity),
        })),
      });
    }

    const existing = await db.pantryProduct.findFirst({
      where: { id: body.id, householdId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Produit introuvable" }, { status: 404 });
    }

    if (body.action === "update") {
      const data: Record<string, unknown> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.quantity !== undefined) data.quantity = body.quantity;
      if (body.minQuantity !== undefined) data.minQuantity = body.minQuantity;
      if (body.unit !== undefined) data.unit = body.unit.trim() || "pièce";
      if (body.category !== undefined) data.category = body.category?.trim() || null;
      if (body.expiresAt !== undefined)
        data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
      if (body.openedAt !== undefined)
        data.openedAt = body.openedAt ? new Date(body.openedAt) : null;
      const product = await db.pantryProduct.update({ where: { id: existing.id }, data });
      broadcastEvent(householdId, "pantry:updated", { id: product.id });
      return NextResponse.json({
        success: true,
        product: { ...product, status: pantryStatus(product.quantity, product.minQuantity) },
      });
    }

    if (body.action === "restock") {
      const product = await db.pantryProduct.update({
        where: { id: existing.id },
        data: { quantity: existing.quantity + body.addQuantity },
      });
      broadcastEvent(householdId, "pantry:updated", { id: product.id });
      return NextResponse.json({
        success: true,
        product: { ...product, status: pantryStatus(product.quantity, product.minQuantity) },
      });
    }

    if (body.action === "consume") {
      const remove = body.removeQuantity ?? 1;
      const product = await db.pantryProduct.update({
        where: { id: existing.id },
        data: { quantity: Math.max(0, existing.quantity - remove) },
      });
      broadcastEvent(householdId, "pantry:updated", { id: product.id });
      return NextResponse.json({
        success: true,
        product: { ...product, status: pantryStatus(product.quantity, product.minQuantity) },
      });
    }

    if (body.action === "to-list") {
      // Pousser le produit manquant dans la liste de courses active (créée si besoin)
      let list = await db.shoppingList.findFirst({
        where: { householdId, status: "active" },
        orderBy: { startedAt: "desc" },
      });
      if (!list) {
        list = await db.shoppingList.create({ data: { householdId, name: "Courses maison" } });
      }
      const already = await db.shoppingListItem.findFirst({
        where: { listId: list.id, productName: existing.name, isChecked: false },
      });
      const item = already
        ? await db.shoppingListItem.update({
            where: { id: already.id },
            data: { quantity: already.quantity + 1 },
          })
        : await db.shoppingListItem.create({
            data: {
              householdId,
              listId: list.id,
              productName: existing.name,
              quantity: Math.max(1, Math.ceil(existing.minQuantity)),
              unit: existing.unit,
              category: existing.category,
              suggestedBy: "routine",
            },
          });
      broadcastEvent(householdId, "shopping:updated", { listId: list.id });
      return NextResponse.json({ success: true, item, listId: list.id });
    }

    // delete
    await db.pantryProduct.delete({ where: { id: existing.id } });
    broadcastEvent(householdId, "pantry:updated", { id: existing.id });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[PANTRY] action error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
