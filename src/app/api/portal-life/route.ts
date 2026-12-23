import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";

export const dynamic = "force-dynamic";

/* ═══════════════════════════════════════════════════════════════
   VIE PRATIQUE — PORTAIL PUBLIC (QR des pièces)

   Le zoneSlug (QR scanné) EST l'autorisation — même modèle que
   /api/scan et /api/scan/actions. Lecture publique :
     • salon    → get-life       (bonnes adresses + FAQ dépannage)
     • chambre  → get-room-tasks (checklist ménage de la pièce)
     • cuisine  → get-shop-extras (favoris rapides + péremption)
   Écriture publique (familiale, volontaire) :
     • done-task  → cocher « fait le … » sur une tâche ménage
     • quick-add  → bouton 1-tap « il manque du gaz » → liste de courses
   ═══════════════════════════════════════════════════════════════ */

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("get-life"), zoneSlug: z.string().min(1).max(120) }),
  z.object({ action: z.literal("get-room-tasks"), zoneSlug: z.string().min(1).max(120) }),
  z.object({ action: z.literal("done-task"), zoneSlug: z.string().min(1).max(120), taskId: z.string().min(1) }),
  z.object({ action: z.literal("get-shop-extras"), zoneSlug: z.string().min(1).max(120) }),
  z.object({
    action: z.literal("quick-add"),
    zoneSlug: z.string().min(1).max(120),
    name: z.string().trim().min(1).max(80),
    unit: z.string().trim().max(20).optional(),
    category: z.string().trim().max(40).optional(),
  }),
]);

async function resolveZone(zoneSlug: string) {
  return db.zone.findUnique({
    where: { qrCode: zoneSlug },
    select: { id: true, householdId: true, name: true },
  });
}

export async function POST(request: NextRequest) {
  try {
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Validation échouée" }, { status: 400 });
    }
    const body = parsed.data;
    const zone = await resolveZone(body.zoneSlug);
    if (!zone) {
      return NextResponse.json({ success: false, error: "Zone introuvable" }, { status: 404 });
    }
    const householdId = zone.householdId;

    /* ── Salon : adresses + FAQ dépannage ── */
    if (body.action === "get-life") {
      const [places, tips] = await Promise.all([
        db.proximityPlace.findMany({
          where: { householdId },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
        db.troubleshootingTip.findMany({
          where: { householdId },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        }),
      ]);
      return NextResponse.json({ success: true, places, tips, contacts: true });
    }

    /* ── Chambre (toute pièce) : checklist ménage ── */
    if (body.action === "get-room-tasks") {
      const tasks = await db.roomTask.findMany({
        where: { householdId },
        orderBy: [{ zoneName: "asc" }, { sortOrder: "asc" }],
      });
      // Tâches de CETTE pièce : rattachement par zoneId, sinon par nom
      const mine = tasks.filter(
        (t) => t.zoneId === zone.id || t.zoneName.toLowerCase() === zone.name.toLowerCase(),
      );
      return NextResponse.json({ success: true, tasks: mine, zoneName: zone.name });
    }

    /* ── « Fait le … » : cocher une tâche depuis la pièce ── */
    if (body.action === "done-task") {
      const task = await db.roomTask.findFirst({
        where: { id: body.taskId, householdId },
      });
      if (!task) {
        return NextResponse.json({ success: false, error: "Tâche introuvable" }, { status: 404 });
      }
      const updated = await db.roomTask.update({
        where: { id: task.id },
        data: { lastDoneAt: new Date() },
      });
      return NextResponse.json({ success: true, task: updated });
    }

    /* ── Cuisine : favoris rapides + produits qui périment bientôt ── */
    if (body.action === "get-shop-extras") {
      const [favorites, expiring] = await Promise.all([
        db.shoppingFavorite.findMany({ where: { householdId }, orderBy: { sortOrder: "asc" } }),
        db.pantryProduct.findMany({
          where: { householdId, expiresAt: { not: null, lte: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) } },
          orderBy: { expiresAt: "asc" },
          take: 20,
        }),
      ]);
      return NextResponse.json({ success: true, favorites, expiring });
    }

    /* ── Cuisine : « il manque … » → liste de courses active ── */
    if (body.action === "quick-add") {
      const name = body.name.slice(0, 80);
      const unit = body.unit?.trim() || "pièce";
      const category = body.category?.trim() || "alimentaire";
      let list = await db.shoppingList.findFirst({
        where: { householdId, status: "active" },
        orderBy: { startedAt: "desc" },
      });
      if (!list) {
        list = await db.shoppingList.create({
          data: { householdId, name: "Courses maison" },
        });
      }
      const already = await db.shoppingListItem.findFirst({
        where: { listId: list.id, productName: name, isChecked: false },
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
              productName: name,
              quantity: 1,
              unit,
              category,
              suggestedBy: "user",
            },
          });
      return NextResponse.json({ success: true, item, listId: list.id });
    }

    return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
  } catch (error) {
    console.error("[PORTAL-LIFE] POST error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
