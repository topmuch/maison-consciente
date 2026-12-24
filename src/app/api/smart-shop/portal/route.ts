import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken } from "@/lib/qr-owner";
import { broadcastEvent } from "@/lib/sse";

/* ═══════════════════════════════════════════════════════════════
   SMART SHOP PORTAL — API unifiée du SmartShop centralisé (v27)

   UN seul SmartShop pour toute la maison : les 4 espaces
   (Dashboard Admin, QR Personnel, QR Salon, QR Cuisine) partagent
   les MÊMES listes (table ShoppingList par foyer) et les mêmes
   mutations passent par cette route.

   Autorisation — le token EST le portail (même modèle que
   /api/admin/qr et /api/portal-life) :
     • zoneSlug    → QR de zone (Salon, Cuisine, Entrée…)
     • memberToken → QR personnel d'un membre actif (/m/<token>)

   POST /api/smart-shop/portal  { zoneSlug?|memberToken?, action, ... }

     Lists :
       get-lists                   → listes actives + historique complétées
       create-list   { name }      → nouvelle liste du foyer
       rename-list   { listId, name }
       complete-list { listId }    → statut completed (conservée)
       archive-list  { listId }    → statut archived (conservée)

     Items (toujours ciblés par listId — plus de liste implicite) :
       add-item      { listId, name, quantity?, unit?, category? }
       toggle-item   { listId, itemId }   → coche/décoche (+ historique achat, réappro stock)
       update-item   { listId, itemId, productName?, quantity?, unit?, notes? }
       delete-item   { listId, itemId }

   Chaque mutation diffuse l'événement SSE « smart-shop-update »
   du foyer → visible instantanément dans les 3 autres espaces.
   Rate-limit 60 req/min/IP.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ success: false, error, ...extra }, { status });
}

/* ── Résolution du foyer par zone OU membre — le token EST
      l'autorisation ; vérifiée à CHAQUE requête. ── */
interface ShopScope {
  householdId: string;
  actorName: string;
  source: "zone" | "member";
}

async function resolveScope(
  zoneSlug: unknown,
  memberToken: unknown
): Promise<ShopScope | null> {
  const slug = typeof zoneSlug === "string" ? zoneSlug.trim() : "";
  if (slug) {
    const zone = await prisma.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true, name: true },
    });
    if (!zone) return null;
    return { householdId: zone.householdId, actorName: `QR ${zone.name}`, source: "zone" };
  }

  const token = typeof memberToken === "string" ? memberToken.trim() : "";
  if (token) {
    const member = await resolveMemberByToken(token);
    if (!member || !member.isActive) return null;
    return { householdId: member.householdId, actorName: member.name, source: "member" };
  }

  return null;
}

/* ── Recalcul du total dépensé (identique au dashboard) —
      transaction atomique contre les conditions de course. ── */
async function recalcSpentCents(listId: string): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const checked = await tx.shoppingListItem.findMany({
      where: { listId, isChecked: true },
      select: { priceCents: true, quantity: true },
    });
    const spent = checked.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);
    await tx.shoppingList.update({ where: { id: listId }, data: { spentCents: spent } });
    return spent;
  });
}

/* ── La liste appartient bien au foyer résolu (sécurité croisée) ── */
async function requireList(householdId: string, listId: unknown) {
  if (typeof listId !== "string" || !listId) return null;
  return prisma.shoppingList.findFirst({
    where: { id: listId, householdId },
  });
}

function broadcast(householdId: string, payload: Record<string, unknown>) {
  try {
    broadcastEvent(householdId, "smart-shop-update", payload);
    broadcastEvent(householdId, "shopping:updated", { listId: payload.listId ?? null });
  } catch {
    /* le temps réel ne doit jamais casser la requête */
  }
}

export async function POST(request: NextRequest) {
  try {
    const limit = rateLimit(`shop-portal:${clientIp(request)}`, 60, 60_000);
    if (limit.limited) {
      return fail(429, "Trop de requêtes — réessayez dans un instant", {
        retryAfter: limit.retryAfter,
      });
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return fail(400, "Requête invalide");
    }

    const scope = await resolveScope(body.zoneSlug, body.memberToken);
    if (!scope) {
      return fail(403, "QR non reconnu ou désactivé");
    }
    const { householdId, actorName } = scope;

    const action = typeof body.action === "string" ? body.action : "";

    /* ═══════════ LISTS ═══════════ */

    if (action === "get-lists") {
      const [lists, completedLists] = await Promise.all([
        prisma.shoppingList.findMany({
          where: { householdId, status: "active" },
          orderBy: { startedAt: "desc" },
          take: 20,
          select: {
            id: true,
            name: true,
            storeName: true,
            budgetCents: true,
            spentCents: true,
            createdAt: true,
            items: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                productName: true,
                quantity: true,
                unit: true,
                isChecked: true,
                category: true,
              },
            },
          },
        }),
        prisma.shoppingList.findMany({
          where: { householdId, status: { in: ["completed", "archived"] } },
          orderBy: { updatedAt: "desc" },
          take: 12,
          select: {
            id: true,
            name: true,
            status: true,
            spentCents: true,
            completedAt: true,
            _count: { select: { items: true } },
          },
        }),
      ]);
      return NextResponse.json({ success: true, lists, completedLists });
    }

    if (action === "create-list") {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
      if (!name) return fail(400, "Nom de liste requis");
      const list = await prisma.shoppingList.create({
        data: { householdId, name },
      });
      broadcast(householdId, { action: "list-created", listId: list.id, name: list.name, byName: actorName });
      return NextResponse.json({ success: true, list: { id: list.id, name: list.name } });
    }

    if (action === "rename-list") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 60) : "";
      if (!name) return fail(400, "Nom de liste requis");
      await prisma.shoppingList.update({ where: { id: list.id }, data: { name } });
      broadcast(householdId, { action: "list-renamed", listId: list.id, name, byName: actorName });
      return NextResponse.json({ success: true, name });
    }

    if (action === "complete-list") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      if (list.status !== "active") return fail(400, "Liste déjà clôturée");
      const updated = await prisma.shoppingList.update({
        where: { id: list.id },
        data: { status: "completed", completedAt: new Date() },
      });
      broadcast(householdId, {
        action: "list-completed",
        listId: list.id,
        name: list.name,
        spentCents: updated.spentCents,
        byName: actorName,
      });
      return NextResponse.json({ success: true, status: "completed" });
    }

    if (action === "archive-list") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      if (list.status === "archived") return fail(400, "Liste déjà archivée");
      await prisma.shoppingList.update({
        where: { id: list.id },
        data: { status: "archived" },
      });
      broadcast(householdId, { action: "list-archived", listId: list.id, name: list.name, byName: actorName });
      return NextResponse.json({ success: true, status: "archived" });
    }

    /* ═══════════ ITEMS ═══════════ */

    if (action === "add-item") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      if (list.status !== "active") return fail(400, "Cette liste est clôturée");

      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
      if (!name) return fail(400, "Nom du produit requis");
      const quantity = Math.min(Math.max(Number(body.quantity) || 1, 1), 99);
      const unit = typeof body.unit === "string" && body.unit.trim() ? body.unit.trim().slice(0, 20) : "pièce";
      const category =
        typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 40) : "alimentaire";

      // Dé-dup : le même produit non coché → on augmente la quantité
      const existing = await prisma.shoppingListItem.findFirst({
        where: { listId: list.id, productName: { equals: name }, isChecked: false },
      });
      const item = existing
        ? await prisma.shoppingListItem.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + quantity },
          })
        : await prisma.shoppingListItem.create({
            data: { householdId, listId: list.id, productName: name, quantity, unit, category, suggestedBy: "user" },
          });

      broadcast(householdId, { action: "item-added", listId: list.id, item, byName: actorName });
      return NextResponse.json({ success: true, item, listId: list.id });
    }

    if (action === "toggle-item") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      const itemId = typeof body.itemId === "string" ? body.itemId : "";
      if (!itemId) return fail(400, "itemId requis");

      const existing = await prisma.shoppingListItem.findFirst({
        where: { id: itemId, householdId },
      });
      if (!existing) return fail(404, "Article introuvable");
      if (existing.listId !== list.id) return fail(400, "Cet article n'appartient pas à cette liste");

      const nowChecked = !existing.isChecked;
      await prisma.shoppingListItem.update({
        where: { id: existing.id },
        data: { isChecked: nowChecked, checkedAt: nowChecked ? new Date() : null },
      });

      // Historique des achats (achat enregistré au cochage, retiré au décochage)
      if (nowChecked && existing.priceCents > 0) {
        try {
          await prisma.purchaseHistory.create({
            data: {
              householdId,
              itemName: existing.productName,
              category: existing.category,
              priceCents: existing.priceCents,
              barcode: existing.barcode,
            },
          });
        } catch {
          /* l'historique ne doit jamais bloquer un toggle */
        }
      } else if (!nowChecked) {
        try {
          const lastEntry = await prisma.purchaseHistory.findFirst({
            where: { householdId, itemName: existing.productName },
            orderBy: { boughtAt: "desc" },
          });
          if (lastEntry) await prisma.purchaseHistory.delete({ where: { id: lastEntry.id } });
        } catch {
          /* silent */
        }
      }

      // Réapprovisionnement du stock maison quand l'achat est coché
      if (nowChecked) {
        try {
          const pantryHit = await prisma.pantryProduct.findFirst({
            where: { householdId, name: { equals: existing.productName } },
          });
          if (pantryHit) {
            await prisma.pantryProduct.update({
              where: { id: pantryHit.id },
              data: { quantity: pantryHit.quantity + existing.quantity },
            });
          }
        } catch {
          /* silent */
        }
      }

      const spentCents = await recalcSpentCents(list.id);
      broadcast(householdId, {
        action: "item-toggled",
        listId: list.id,
        itemId: existing.id,
        isChecked: nowChecked,
        productName: existing.productName,
        spentCents,
        byName: actorName,
      });
      return NextResponse.json({ success: true, isChecked: nowChecked, spentCents });
    }

    if (action === "update-item") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      const itemId = typeof body.itemId === "string" ? body.itemId : "";
      if (!itemId) return fail(400, "itemId requis");

      const existing = await prisma.shoppingListItem.findFirst({
        where: { id: itemId, householdId },
      });
      if (!existing) return fail(404, "Article introuvable");
      if (existing.listId !== list.id) return fail(400, "Cet article n'appartient pas à cette liste");

      const updateData: { productName?: string; quantity?: number; unit?: string; notes?: string | null } = {};
      if (typeof body.productName === "string" && body.productName.trim()) {
        updateData.productName = body.productName.trim().slice(0, 80);
      }
      if (body.quantity !== undefined) {
        const q = Math.min(Math.max(Number(body.quantity) || 1, 1), 99);
        updateData.quantity = q;
      }
      if (typeof body.unit === "string" && body.unit.trim()) {
        updateData.unit = body.unit.trim().slice(0, 20);
      }
      if (typeof body.notes === "string") {
        updateData.notes = body.notes.trim().slice(0, 300) || null;
      }
      if (Object.keys(updateData).length === 0) return fail(400, "Aucune modification fournie");

      await prisma.shoppingListItem.update({ where: { id: existing.id }, data: updateData });
      const spentCents = await recalcSpentCents(list.id);
      broadcast(householdId, {
        action: "item-updated",
        listId: list.id,
        itemId: existing.id,
        spentCents,
        byName: actorName,
      });
      return NextResponse.json({ success: true, spentCents });
    }

    if (action === "delete-item") {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, "Liste introuvable");
      const itemId = typeof body.itemId === "string" ? body.itemId : "";
      if (!itemId) return fail(400, "itemId requis");

      const existing = await prisma.shoppingListItem.findFirst({
        where: { id: itemId, householdId },
      });
      if (!existing) return fail(404, "Article introuvable");
      if (existing.listId !== list.id) return fail(400, "Cet article n'appartient pas à cette liste");

      await prisma.shoppingListItem.delete({ where: { id: existing.id } });
      const spentCents = await recalcSpentCents(list.id);
      broadcast(householdId, {
        action: "item-deleted",
        listId: list.id,
        itemId: existing.id,
        productName: existing.productName,
        spentCents,
        byName: actorName,
      });
      return NextResponse.json({ success: true, spentCents });
    }

    return fail(400, "Action inconnue");
  } catch (err) {
    console.error("[SmartShopPortal] error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}
