import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken } from "@/lib/qr-owner";
import { broadcastEvent } from "@/lib/sse";
import { FRIGO_CATEGORIES, FRIGO_LOCATIONS, daysLeft, frigoStatus } from "@/lib/frigo";

/* ═══════════════════════════════════════════════════════════════
   FRIGO PORTAL — API publique du Frigo Intelligent pour les QR
   (v29.0, Phase 2)

   Même modèle d'autorisation que /api/smart-shop/portal — le token
   EST le portail, vérifié à CHAQUE requête :
     • zoneSlug    → QR de zone (Cuisine, Salon…)
     • memberToken → QR personnel d'un membre actif (/m/<token>)

   POST /api/frigo-portal  { zoneSlug?|memberToken?, action, ... }
     get-fridge                → produits actifs + stats (3 sections)
     consume     { id, by? }   → ✅ Consommé (bascule out_of_stock)
     restore     { id }        → annuler « consommé »
     add         { name, category?, quantity?, unit?, expirationDate?, location?, priceFcfa? }
                                 → + produit (SmartShop, QR cuisine…)

   Chaque mutation diffuse « frigo:updated » (SSE) → synchro
   instantanée dashboard + portails. Rate-limit 60 req/min/IP.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

/* ── Autorisation : le token EST le portail (zone OU membre) ── */
async function resolveScope(
  zoneSlug: unknown,
  memberToken: unknown
): Promise<{ householdId: string; actorName: string } | null> {
  const slug = typeof zoneSlug === "string" ? zoneSlug.trim() : "";
  if (slug) {
    const zone = await prisma.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true, name: true },
    });
    if (!zone) return null;
    return { householdId: zone.householdId, actorName: `QR ${zone.name}` };
  }
  const token = typeof memberToken === "string" ? memberToken.trim() : "";
  if (token) {
    const member = await resolveMemberByToken(token);
    if (!member || !member.isActive) return null;
    return { householdId: member.householdId, actorName: member.name };
  }
  return null;
}

/* ── DTO identique à /api/fridge (jours restants + statut) ── */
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
  return {
    id: item.id,
    name: item.name,
    category: (FRIGO_CATEGORIES as readonly string[]).includes(item.category) ? item.category : "autre",
    quantity: item.quantity,
    unit: item.unit,
    purchaseDate: item.purchaseDate ? item.purchaseDate.toISOString() : null,
    expirationDate: item.expirationDate.toISOString(),
    barcode: item.barcode,
    location: (FRIGO_LOCATIONS as readonly string[]).includes(item.location) ? item.location : "frigo",
    addedBy: item.addedBy,
    addedFrom: item.addedFrom,
    estimatedPriceCents: item.estimatedPriceCents,
    consumed: item.consumed,
    consumedAt: item.consumedAt ? item.consumedAt.toISOString() : null,
    consumedBy: item.consumedBy,
    daysLeft: daysLeft(item.expirationDate),
    status: frigoStatus(item.expirationDate),
  };
}

const addSchema = z.object({
  action: z.literal("add"),
  name: z.string().trim().min(1, "Nom requis").max(80),
  category: z.enum(FRIGO_CATEGORIES).optional(),
  quantity: z.number().min(0.01).max(100000).optional(),
  unit: z.string().trim().max(20).optional(),
  expirationDate: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Péremption invalide")
    .optional(),
  location: z.enum(FRIGO_LOCATIONS).optional(),
  priceFcfa: z.number().int().min(0).max(100000000).optional(),
});

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("get-fridge"), zoneSlug: z.string().optional(), memberToken: z.string().optional() }),
  z.object({ action: z.literal("consume"), id: z.string().min(1), by: z.string().trim().max(60).optional(), zoneSlug: z.string().optional(), memberToken: z.string().optional() }),
  z.object({ action: z.literal("restore"), id: z.string().min(1), zoneSlug: z.string().optional(), memberToken: z.string().optional() }),
  addSchema.extend({ zoneSlug: z.string().optional(), memberToken: z.string().optional() }),
]);

export async function POST(request: NextRequest) {
  try {
    const limit = rateLimit(`frigo-portal:${clientIp(request)}`, 60, 60_000);
    if (limit.limited) {
      return fail(429, "Trop de requêtes — patientez une minute");
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return fail(400, parsed.error.issues[0]?.message ?? "Données invalides");
    }
    const body = parsed.data;

    const scope = await resolveScope(body.zoneSlug, body.memberToken);
    if (!scope) {
      return fail(401, "QR invalide ou expiré");
    }
    const { householdId, actorName } = scope;

    /* ── Lecture : produits actifs + stats (3 sections) ── */
    if (body.action === "get-fridge") {
      const items = await prisma.fridgeItem.findMany({
        where: { householdId, consumed: false },
        orderBy: { expirationDate: "asc" },
      });
      const dtos = items.map(toDTO);
      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      const consumedThisMonth = await prisma.fridgeItem.count({
        where: { householdId, consumed: true, consumedAt: { gte: monthStart } },
      });
      const consumedPrices = await prisma.fridgeItem.findMany({
        where: { householdId, consumed: true, consumedAt: { gte: monthStart } },
        select: { estimatedPriceCents: true },
      });
      return NextResponse.json({
        success: true,
        items: dtos,
        stats: {
          totalItems: dtos.length,
          urgentItems: dtos.filter((i) => i.status === "urgent").length,
          expiringSoon: dtos.filter((i) => i.status === "soon").length,
          freshItems: dtos.filter((i) => i.status === "fresh").length,
          consumedThisMonth,
          wastePreventedCents: consumedPrices.reduce((s, i) => s + (i.estimatedPriceCents ?? 0), 0),
        },
        lastSync: new Date().toISOString(),
      });
    }

    /* ── Mutations ciblées ── */
    if (body.action === "consume") {
      const existing = await prisma.fridgeItem.findFirst({ where: { id: body.id, householdId } });
      if (!existing) return fail(404, "Produit introuvable");
      const item = await prisma.fridgeItem.update({
        where: { id: existing.id },
        data: { consumed: true, consumedAt: new Date(), consumedBy: body.by?.trim() || actorName },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "consume", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) });
    }

    if (body.action === "restore") {
      const existing = await prisma.fridgeItem.findFirst({ where: { id: body.id, householdId } });
      if (!existing) return fail(404, "Produit introuvable");
      const item = await prisma.fridgeItem.update({
        where: { id: existing.id },
        data: { consumed: false, consumedAt: null, consumedBy: null },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "restore", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) });
    }

    /* ── add : SmartShop → Frigo ou ajout manuel depuis un QR ── */
    if (body.action === "add") {
      const expiry = body.expirationDate
        ? new Date(body.expirationDate)
        : (() => {
            const d = new Date();
            const days: Record<string, number> = {
              laitier: 7, viande: 3, fruits_legumes: 7, boulangerie: 2,
              conserves: 180, congele: 90, autre: 7,
            };
            d.setDate(d.getDate() + (days[body.category ?? "autre"] ?? 7));
            return d;
          })();
      const item = await prisma.fridgeItem.create({
        data: {
          householdId,
          name: body.name,
          category: body.category ?? "autre",
          quantity: body.quantity ?? 1,
          unit: body.unit?.trim() || "pièce",
          purchaseDate: new Date(),
          expirationDate: expiry,
          location: body.location ?? "frigo",
          addedBy: actorName,
          addedFrom: "smartshop",
          estimatedPriceCents: body.priceFcfa ? body.priceFcfa * 100 : null,
        },
      });
      broadcastEvent(householdId, "frigo:updated", { action: "add", id: item.id });
      return NextResponse.json({ success: true, item: toDTO(item) }, { status: 201 });
    }

    return fail(400, "Action inconnue");
  } catch (error) {
    console.error("[FRIGO-PORTAL]", error);
    return fail(500, "Erreur interne du serveur");
  }
}
