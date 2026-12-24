import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { pantryStatus } from "@/lib/pantry-utils";
import { daysLeft } from "@/lib/frigo";
import { resolveMemberByToken, isOwnerMember } from "@/lib/qr-owner";

/* ═══════════════════════════════════════════════════════════
   FAMILY SCAN ZONES — listing public pour le QR personnel

   GET /api/family/scan-zones?token=<scanQrToken>
   → { member: { name, avatarColor, avatarUrl, hasPhoto }, zones: [{ qrCode, name }],
       smartShop: { zoneSlug, list, pantry, budget, history } }

   Public (comme /api/family/scan) : le token personnel EST
   l'autorisation — il révèle le prénom du membre, les noms de
   pièces du foyer et le module SmartShop (liste de courses
   commune + stock maison), comme sur le portail du salon.
   Consommé par la page d'identification /m/[token].
   ═══════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) {
      return NextResponse.json({ success: false, error: "token requis" }, { status: 400 });
    }

    const member = await resolveMemberByToken(token);
    if (!member || !member.isActive) {
      return NextResponse.json(
        { success: false, error: "QR personnel non reconnu" },
        { status: 404 }
      );
    }
    const householdId = member.householdId;

    /* MODE ADMIN — le QR personnel du propriétaire donne accès au
       bouton « Mode Admin » (gestion du système par téléphone).
       Vérification serveur systématique (compte owner lié, email
       propriétaire…) — voir src/lib/qr-owner.ts. */
    const isAdmin = await isOwnerMember(member).catch(() => false);

    /* Photo du membre (MediaItem réservé « membre-avatar-<id> », même stockage
       que la carte Famille). URL publique /api/media?id=…&v=… — même mécanisme
       que les portails QR (getMemberAvatarUrls) : /api/family-members/<id>/avatar
       est derrière la session dashboard, inaccessible depuis la page publique. */
    const avatarItem = await prisma.mediaItem
      .findFirst({
        where: { householdId, name: `membre-avatar-${member.id}` },
        orderBy: { createdAt: "desc" },
        select: { id: true, createdAt: true },
      })
      .catch(() => null);
    const avatarUrl = avatarItem
      ? `/api/media?id=${avatarItem.id}&v=${avatarItem.createdAt.getTime()}`
      : null;

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [zones, activeList, activeLists, pantryProducts, purchaseHistory, monthlyLists, fridgeItems, completedLists] = await Promise.all([
      prisma.zone.findMany({
        where: { householdId },
        select: { qrCode: true, name: true },
        orderBy: { name: "asc" },
      }),
      // Liste de courses active + articles (SmartShop)
      prisma.shoppingList
        .findFirst({
          where: { householdId, status: "active" },
          orderBy: { startedAt: "desc" },
          select: {
            id: true,
            name: true,
            storeName: true,
            budgetCents: true,
            spentCents: true,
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
        })
        .catch(() => null),
      // Stock maison (SmartShop)
      // TOUTES les listes actives du foyer (SmartShop synchronisé v25.0)
      prisma.shoppingList
        .findMany({
          where: { householdId, status: "active" },
          orderBy: { startedAt: "desc" },
          take: 20,
          select: {
            id: true,
            name: true,
            storeName: true,
            budgetCents: true,
            spentCents: true,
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
        })
        .catch(() => []),
      prisma.pantryProduct
        .findMany({
          where: { householdId },
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            quantity: true,
            minQuantity: true,
            unit: true,
            category: true,
          },
        })
        .catch(() => []),
      // Historique des achats (10 derniers)
      prisma.purchaseHistory
        .findMany({
          where: { householdId },
          orderBy: { boughtAt: "desc" },
          take: 10,
          select: { id: true, itemName: true, boughtAt: true, category: true },
        })
        .catch(() => []),
      // Dépenses du mois (listes complétées) pour le budget
      prisma.shoppingList
        .findMany({
          where: { householdId, completedAt: { gte: monthStart } },
          select: { spentCents: true },
        })
        .catch(() => [] as Array<{ spentCents: number }>),
      // FRIGO INTELLIGENT — produits actifs qui expirent sous 7 jours
      // (résumé compact pour la carte du QR personnel)
      prisma.fridgeItem
        .findMany({
          where: { householdId, consumed: false },
          orderBy: { expirationDate: "asc" },
          take: 12,
          select: {
            id: true,
            name: true,
            category: true,
            quantity: true,
            unit: true,
            expirationDate: true,
            location: true,
          },
        })
        .catch(() => [] as Array<{
          id: string;
          name: string;
          category: string;
          quantity: number;
          unit: string;
          expirationDate: Date;
          location: string;
        }>),
      // HISTORIQUE DES LISTES — listes complétées/archivées conservées
      // (SmartShop centralisé v27 : consultable depuis le QR personnel)
      prisma.shoppingList
        .findMany({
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
        })
        .catch(() => [] as Array<{
          id: string;
          name: string;
          status: string;
          spentCents: number;
          completedAt: Date | null;
          _count: { items: number };
        }>),
    ]);

    /* Slug de zone servant d'autorisation aux actions publiques du
       SmartShop (/api/scan-actions) : une pièce de vie de préférence
       (salon / séjour), sinon la première zone du foyer. */
    const livingZone = zones.find((z) =>
      /salon|s[eé]jour|living|pi[eè]ce de vie/i.test(z.name)
    );
    const actionZoneSlug = livingZone?.qrCode ?? zones[0]?.qrCode ?? null;

    const monthlySpentCents = monthlyLists.reduce((sum, l) => sum + (l.spentCents || 0), 0);

    /* FRIGO — produits qui expirent sous 7 jours, les plus urgents d'abord */
    const frigoSummary = fridgeItems
      .map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        location: i.location,
        expirationDate: i.expirationDate.toISOString(),
        daysLeft: daysLeft(i.expirationDate),
      }))
      .filter((i) => i.daysLeft <= 7)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 6);

    return NextResponse.json({
      success: true,
      member: {
        id: member.id,
        name: member.name,
        avatarColor: member.avatarColor || "#d4a853",
        avatarUrl,
        hasPhoto: Boolean(avatarItem),
        isAdmin,
      },
      zones: zones.map((z) => ({ qrCode: z.qrCode, name: z.name })),
      // Règles de la maison activées (consultation membres, v26.0)
      houseRules: (await prisma.houseRule.findMany({
        where: { householdId, isActive: true },
        orderBy: { priority: "asc" },
        select: { id: true, title: true, category: true, triggerTime: true, triggerCondition: true, recipients: true },
        take: 60,
      })).map((r) => ({ ...r, recipients: JSON.parse(r.recipients || "[]") })),
      frigo: frigoSummary,
      // SmartShop centralisé v27 — TOUJOURS fourni (même sans zone QR) :
      // le QR personnel doit permettre de consulter/cocher les listes
      // du foyer au supermarché. memberToken = autorisation des mutations.
      smartShop: {
        zoneSlug: actionZoneSlug,
        list: activeList,
        lists: activeLists,
        completedLists: completedLists.map((l) => ({
          id: l.id,
          name: l.name,
          status: l.status,
          spentCents: l.spentCents,
          completedAt: l.completedAt ? l.completedAt.toISOString() : null,
          itemCount: l._count.items,
        })),
        pantry: pantryProducts.map((p) => ({
          id: p.id,
          name: p.name,
          quantity: p.quantity,
          minQuantity: p.minQuantity,
          unit: p.unit,
          category: p.category,
          status: pantryStatus(p.quantity, p.minQuantity),
        })),
        budget: {
          monthlySpentCents,
          listBudgetCents: activeList?.budgetCents ?? 0,
          listSpentCents: activeList?.spentCents ?? 0,
        },
        history: purchaseHistory.map((h) => ({
          id: h.id,
          itemName: h.itemName,
          boughtAt: h.boughtAt.toISOString(),
          category: h.category,
        })),
      },
    });
  } catch (err) {
    console.error("[FamilyScanZones] error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
