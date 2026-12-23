/* ═══════════════════════════════════════════════════════════════
   FRIGO INTELLIGENT — API CRUD + stats

   GET  /api/fridge                → produits actifs + stats (3 sections)
   GET  /api/fridge?all=1          → + produits consommés (journal)
   POST /api/fridge                → actions :
     { action: "add",      name, category?, quantity?, unit?,
       purchaseDate?, expirationDate?, location?, barcode?,
       addedBy?, addedFrom?, estimatedPriceCents? }
     { action: "update",   id, …champs modifiables }
     { action: "consume",  id, consumedBy? }        → ✅ Consommé
     { action: "restore",  id }                     → annuler « consommé »
     { action: "delete",   id }

   Chaque mutation broadcast `frigo:updated` (SSE) → synchro
   instantanée sur tous les appareils du foyer (dashboard,
   portail QR cuisine, QR personnel).
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";
import { broadcastEvent } from "@/lib/sse";
import {
  FRIGO_CATEGORIES,
  FRIGO_LOCATIONS,
  type FrigoCategory,
  type FrigoLocation,
} from "@/lib/frigo";

export const dynamic = "force-dynamic";

const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Date invalide")
  .nullable()
  .optional();

const categoryEnum = z.enum(FRIGO_CATEGORIES).optional();
const locationEnum = z.enum(FRIGO_LOCATIONS).optional();

const addSchema = z.object({
  action: z.literal("add"),
  name: z.string().trim().min(1, "Nom requis").max(80),
  category: categoryEnum,
  quantity: z.number().min(0.01).max(100000).optional(),
  unit: z.string().trim().max(20).optional(),
  purchaseDate: isoDate,
  expirationDate: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Péremption requise"),
  location: locationEnum,
  barcode: z.string().trim().max(40).nullable().optional(),
  addedBy: z.string().trim().max(60).nullable().optional(),
  addedFrom: z.string().trim().max(20).optional(),
  estimatedPriceCents: z.number().int().min(0).max(100000000).nullable().optional(),
});

const updateSchema = z.object({
  action: z.literal("update"),
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  category: categoryEnum,
  quantity: z.number().min(0.01).max(100000).optional(),
  unit: z.string().trim().max(20).optional(),
  purchaseDate: isoDate,
  expirationDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Péremption invalide")
    .optional(),
  location: locationEnum,
  estimatedPriceCents: z.number().int().min(0).max(100000000).nullable().optional(),
});

const consumeSchema = z.object({
  action: z.literal("consume"),
  id: z.string().min(1),
  consumedBy: z.string().trim().max(60).nullable().optional(),
});

const restoreSchema = z.object({
  action: z.literal("restore"),
  id: z.string().min(1),
});

const deleteSchema = z.object({
  action: z.literal("delete"),
  id: z.string().min(1),
});

const bodySchema = z.discriminatedUnion("action", [
  addSchema,
  updateSchema,
  consumeSchema,
  restoreSchema,
  deleteSchema,
]);

/* ── Sérialisation commune (DTO avec jours restants + statut) ── */
function toDTO(item: {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  purchaseDate: Date | null;
  expirationDate: Date;
  barcode: string | null;
  location: string;
  addedBy: string | null;
  addedFrom: string;
  estimatedPriceCents: number | null;
  consumed: boolean;
  consumedAt: Date | null;
  consumedBy: string | null;
}) {
  const now = new Date();
  const startExp = new Date(
    item.expirationDate.getFullYear(),
    item.expirationDate.getMonth(),
    item.expirationDate.getDate()
  );
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dLeft = Math.round((startExp.getTime() - startNow.getTime()) / (24 * 60 * 60 * 1000));
  return {
    ...item,
    expirationDate: item.expirationDate.toISOString(),
    purchaseDate: item.purchaseDate ? item.purchaseDate.toISOString() : null,
    consumedAt: item.consumedAt ? item.consumedAt.toISOString() : null,
    category: (FRIGO_CATEGORIES as readonly string[]).includes(item.category)
      ? (item.category as FrigoCategory)
      : ("autre" as FrigoCategory),
    location: (FRIGO_LOCATIONS as readonly string[]).includes(item.location)
      ? (item.location as FrigoLocation)
      : ("frigo" as FrigoLocation),
    daysLeft: dLeft,
    status: dLeft <= 0 ? "urgent" : dLeft <= 3 ? "soon" : "fresh",
  };
}

export async function GET(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const includeConsumed = request.nextUrl.searchParams.get("all") === "1";

    const items = await db.fridgeItem.findMany({
      where: includeConsumed ? { householdId } : { householdId, consumed: false },
      orderBy: { expirationDate: "asc" },
    });

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const consumedItems = includeConsumed
      ? items.filter((i) => i.consumed)
      : await db.fridgeItem.findMany({
          where: { householdId, consumed: true, consumedAt: { gte: monthStart } },
        });

    const dtos = items.map(toDTO);
    const active = dtos.filter((i) => !i.consumed);
    const stats = {
      totalItems: active.length,
      urgentItems: active.filter((i) => i.status === "urgent").length,
      expiringSoon: active.filter((i) => i.status === "soon").length,
      freshItems: active.filter((i) => i.status === "fresh").length,
      consumedThisMonth: consumedItems.length,
      wastePreventedCents: consumedItems.reduce(
        (sum, i) => sum + (i.estimatedPriceCents ?? 0),
        0
      ),
    };

    return NextResponse.json({
      success: true,
      items: dtos,
      stats,
      lastSync: now.toISOString(),
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[FRIDGE] list error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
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
      const item = await db.fridgeItem.create({
        data: {
          householdId,
          name: body.name,
          category: body.category ?? "autre",
          quantity: body.quantity ?? 1,
          unit: body.unit?.trim() || "pièce",
          purchaseDate: body.purchaseDate ? new Date(body.purchaseDate) : new Date(),
          expirationDate: new Date(body.expirationDate),
          barcode: body.barcode?.trim() || null,
          location: body.location ?? "frigo",
          addedBy: body.addedBy?.trim() || null,
          addedFrom: body.addedFrom?.trim() || "manual",
          estimatedPriceCents: body.estimatedPriceCents ?? null,
        },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "add", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) }, { status: 201 });
    }

    const existing = await db.fridgeItem.findFirst({
      where: { id: body.id, householdId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Produit introuvable" }, { status: 404 });
    }

    if (body.action === "update") {
      const data: Record<string, unknown> = {};
      if (body.name !== undefined) data.name = body.name;
      if (body.category !== undefined) data.category = body.category;
      if (body.quantity !== undefined) data.quantity = body.quantity;
      if (body.unit !== undefined) data.unit = body.unit.trim() || "pièce";
      if (body.purchaseDate !== undefined)
        data.purchaseDate = body.purchaseDate ? new Date(body.purchaseDate) : null;
      if (body.expirationDate !== undefined)
        data.expirationDate = new Date(body.expirationDate);
      if (body.location !== undefined) data.location = body.location;
      if (body.estimatedPriceCents !== undefined)
        data.estimatedPriceCents = body.estimatedPriceCents;
      // Nouvelle péremption → les notifications J-3/J-1/J-0 repartent de zéro
      if (body.expirationDate !== undefined) data.notifications = "{}";
      const item = await db.fridgeItem.update({ where: { id: existing.id }, data });
      broadcastEvent(householdId, "frigo:updated", { action: "update", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) });
    }

    if (body.action === "consume") {
      const item = await db.fridgeItem.update({
        where: { id: existing.id },
        data: {
          consumed: true,
          consumedAt: new Date(),
          consumedBy: body.consumedBy?.trim() || null,
        },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "consume", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) });
    }

    if (body.action === "restore") {
      const item = await db.fridgeItem.update({
        where: { id: existing.id },
        data: { consumed: false, consumedAt: null, consumedBy: null },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "restore", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) });
    }

    // delete
    await db.fridgeItem.delete({ where: { id: existing.id } });
    broadcastEvent(householdId, "frigo:updated", { action: "delete", id: existing.id });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[FRIDGE] action error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
