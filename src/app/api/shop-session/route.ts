import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";
import { broadcastEvent } from "@/lib/sse";

export const dynamic = "force-dynamic";

/* ═══════════════════════════════════════════════════════════════
   SESSION DE COURSES — mode supermarché (Smart Shop × Scanner)

   Le panier vit CÔTÉ CLIENT (localStorage) → on scanne et saisit
   les prix même sans réseau. Ici on ne fait que :
   • GET    → reprendre la session ouverte du foyer
   • POST open  → ouvrir une session (évite les sessions fantômes :
                  les anciennes ouvertes sont clôturées)
   • POST sync  → sauvegarde périodique du panier (silencieuse)
   • POST close → CLÔTURE (Phase 3) :
        1. session archivée (ticket)
        2. PurchaseHistory : chaque article (+ prix unitaire, EAN)
        3. PriceHistory : prix par code-barres (tendance des prix)
        4. PantryProduct : stock mis à jour (quantité += , dernier prix,
           dernier achat) — création automatique des nouveaux produits
        5. ProductCatalog : dernier prix connu par code-barres
   ═══════════════════════════════════════════════════════════════ */

interface SessionItemInput {
  barcode?: string;
  name: string;
  brand?: string;
  imageUrl?: string;
  category?: string;
  quantity: number;
  unit?: string;
  unitPriceCents: number;
}

const PANTRY_CATS = new Set(["alimentaire", "hygiène", "entretien", "boissons", "autre"]);

function pantryCategory(cat?: string | null): string {
  const c = (cat || "").toLowerCase();
  if (c.includes("boisson")) return "boissons";
  if (c.includes("hygi")) return "hygiène";
  if (c.includes("entretien")) return "entretien";
  if (PANTRY_CATS.has(c)) return c;
  return "alimentaire";
}

function sanitizeItems(raw: unknown): SessionItemInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 300)
    .map((it) => {
      const o = (it || {}) as Partial<SessionItemInput>;
      const qty = Number(o.quantity);
      return {
        barcode: typeof o.barcode === "string" && o.barcode ? o.barcode.slice(0, 20) : undefined,
        name: String(o.name || "Produit").slice(0, 160),
        brand: typeof o.brand === "string" ? o.brand.slice(0, 60) : undefined,
        imageUrl: typeof o.imageUrl === "string" ? o.imageUrl.slice(0, 500) : undefined,
        category: typeof o.category === "string" ? o.category : undefined,
        quantity: Number.isFinite(qty) && qty > 0 ? Math.min(qty, 999) : 1,
        unit: typeof o.unit === "string" ? o.unit.slice(0, 20) : "pièce",
        unitPriceCents:
          Number.isFinite(Number(o.unitPriceCents)) && Number(o.unitPriceCents) > 0
            ? Math.round(Number(o.unitPriceCents))
            : 0,
      };
    })
    .filter((it) => it.name);
}

function authError(err: unknown): NextResponse | null {
  if (
    err instanceof Error &&
    (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")
  ) {
    return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
  }
  return null;
}

/* ── GET : reprendre la session ouverte ── */
export async function GET() {
  try {
    const { householdId } = await getAuthUser();
    const session = await prisma.shoppingSession.findFirst({
      where: { householdId, status: "open" },
      orderBy: { openedAt: "desc" },
    });
    return NextResponse.json({ success: true, session: session ?? null });
  } catch (err) {
    const unauthorized = authError(err);
    if (unauthorized) return unauthorized;
    console.error("[ShopSession] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { householdId, user } = await getAuthUser();
    const actorName = user?.name || "Un membre";
    const actorId = user?.id || "";
    const body = await req.json();
    const action = (body as { action?: string }).action;

    /* ── OPEN : nouvelle session ── */
    if (action === "open") {
      const currency = (body as { currency?: string }).currency === "EUR" ? "EUR" : "XOF";
      const storeName =
        typeof (body as { storeName?: string }).storeName === "string"
          ? (body as { storeName?: string }).storeName!.slice(0, 80)
          : null;
      // Les anciennes sessions ouvertes sont clôturées (jamais 2 actives)
      await prisma.shoppingSession.updateMany({
        where: { householdId, status: "open" },
        data: { status: "closed", closedAt: new Date() },
      });
      const session = await prisma.shoppingSession.create({
        data: { householdId, currency, storeName, status: "open" },
      });
      return NextResponse.json({ success: true, session });
    }

    /* ── SYNC : sauvegarde du panier (silencieuse, best-effort) ── */
    if (action === "sync") {
      const { sessionId, items, totalCents, currency, storeName } = body as {
        sessionId?: string;
        items?: unknown;
        totalCents?: number;
        currency?: string;
        storeName?: string;
      };
      const clean = sanitizeItems(items);
      const total = Number.isFinite(Number(totalCents))
        ? Math.max(0, Math.round(Number(totalCents)))
        : clean.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0);
      if (sessionId) {
        const existing = await prisma.shoppingSession.findFirst({
          where: { id: sessionId, householdId, status: "open" },
        });
        if (existing) {
          await prisma.shoppingSession.update({
            where: { id: sessionId },
            data: {
              items: clean as unknown as object[],
              totalCents: total,
              ...(currency === "EUR" || currency === "XOF" ? { currency } : {}),
              ...(storeName ? { storeName: storeName.slice(0, 80) } : {}),
            },
          });
          return NextResponse.json({ success: true });
        }
        return NextResponse.json({ success: false, error: "Session introuvable" }, { status: 404 });
      }
      // Pas encore de session côté serveur (offline jusqu'ici) → on la crée
      const session = await prisma.shoppingSession.create({
        data: {
          householdId,
          status: "open",
          currency: currency === "EUR" ? "EUR" : "XOF",
          storeName: storeName ? storeName.slice(0, 80) : null,
          items: clean as unknown as object[],
          totalCents: total,
        },
      });
      return NextResponse.json({ success: true, session });
    }

    /* ── CLOSE : clôture → ticket + stock + historiques ── */
    if (action === "close") {
      const { sessionId, items, totalCents, currency, storeName } = body as {
        sessionId?: string;
        items?: unknown;
        totalCents?: number;
        currency?: string;
        storeName?: string;
      };
      const clean = sanitizeItems(items);
      const total =
        Number.isFinite(Number(totalCents)) && Number(totalCents) > 0
          ? Math.round(Number(totalCents))
          : clean.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0);
      const safeStore = storeName && storeName.trim() ? storeName.trim().slice(0, 80) : null;
      const now = new Date();

      // 1. Session archivée (ticket consultable)
      if (sessionId) {
        const existing = await prisma.shoppingSession.findFirst({
          where: { id: sessionId, householdId },
        });
        if (existing && existing.status === "open") {
          await prisma.shoppingSession.update({
            where: { id: sessionId },
            data: {
              status: "closed",
              closedAt: now,
              items: clean as unknown as object[],
              totalCents: total,
              ...(safeStore ? { storeName: safeStore } : {}),
            },
          });
        } else {
          await prisma.shoppingSession.create({
            data: {
              householdId,
              status: "closed",
              currency: currency === "EUR" ? "EUR" : "XOF",
              items: clean as unknown as object[],
              totalCents: total,
              storeName: safeStore,
              openedAt: now,
              closedAt: now,
            },
          });
        }
      } else {
        await prisma.shoppingSession.create({
          data: {
            householdId,
            status: "closed",
            currency: currency === "EUR" ? "EUR" : "XOF",
            items: clean as unknown as object[],
            totalCents: total,
            storeName: safeStore,
            openedAt: now,
            closedAt: now,
          },
        });
      }

      if (clean.length === 0) {
        return NextResponse.json({
          success: true,
          ticket: { totalCents: total, itemCount: 0, pricesRecorded: 0, pantryUpdated: 0 },
        });
      }

      // 2 + 3 : historiques (achats + prix par code-barres)
      const priceRows = clean.filter((it) => it.barcode && it.unitPriceCents > 0);
      await prisma.$transaction(async (tx) => {
        await tx.purchaseHistory.createMany({
          data: clean.map((it) => ({
            householdId,
            itemName: it.name,
            boughtAt: now,
            category: pantryCategory(it.category),
            priceCents: it.unitPriceCents > 0 ? it.unitPriceCents : null,
            barcode: it.barcode ?? null,
          })),
        });
        if (priceRows.length > 0) {
          await tx.priceHistory.createMany({
            data: priceRows.map((it) => ({
              householdId,
              barcode: it.barcode!,
              productName: it.name,
              priceCents: it.unitPriceCents,
              storeName: safeStore,
              recordedAt: now,
            })),
          });
        }
      });

      // 4 : stock maison — regroupé par produit (barcode puis nom)
      type Group = {
        name: string;
        quantity: number;
        unit: string;
        category?: string;
        barcode?: string;
        lastPriceCents: number;
      };
      const groups = new Map<string, Group>();
      for (const it of clean) {
        const key = it.barcode || `name:${it.name.toLowerCase()}`;
        const g = groups.get(key);
        if (g) {
          g.quantity += it.quantity;
          if (it.unitPriceCents > 0) g.lastPriceCents = it.unitPriceCents;
          if (!g.barcode && it.barcode) g.barcode = it.barcode;
        } else {
          groups.set(key, {
            name: it.name,
            quantity: it.quantity,
            unit: it.unit || "pièce",
            category: it.category,
            barcode: it.barcode,
            lastPriceCents: it.unitPriceCents,
          });
        }
      }

      // SQLite : pas de filtrage insensible à la casse → comparaison en JS
      const pantry = await prisma.pantryProduct.findMany({ where: { householdId } });
      const pantryByName = new Map(pantry.map((p) => [p.name.toLowerCase(), p]));
      const pantryByBarcode = new Map(pantry.filter((p) => p.barcode).map((p) => [p.barcode!, p]));

      let pantryUpdated = 0;
      const toCreate: Group[] = [];
      for (const g of groups.values()) {
        const match = (g.barcode && pantryByBarcode.get(g.barcode)) || pantryByName.get(g.name.toLowerCase());
        if (match) {
          await prisma.pantryProduct.update({
            where: { id: match.id },
            data: {
              quantity: match.quantity + g.quantity,
              ...(g.lastPriceCents > 0 ? { lastPriceCents: g.lastPriceCents } : {}),
              lastBoughtAt: now,
              ...(g.barcode && !match.barcode ? { barcode: g.barcode } : {}),
            },
          });
          pantryUpdated++;
        } else {
          toCreate.push(g);
        }
      }
      if (toCreate.length > 0) {
        await prisma.pantryProduct.createMany({
          data: toCreate.map((g) => ({
            householdId,
            name: g.name,
            quantity: g.quantity,
            unit: g.unit,
            category: pantryCategory(g.category),
            barcode: g.barcode ?? null,
            lastPriceCents: g.lastPriceCents > 0 ? g.lastPriceCents : null,
            lastBoughtAt: now,
          })),
        });
        pantryUpdated += toCreate.length;
      }

      // 5 : catalogue — dernier prix connu par code-barres
      for (const g of groups.values()) {
        if (!g.barcode) continue;
        await prisma.productCatalog.upsert({
          where: { householdId_barcode: { householdId, barcode: g.barcode } },
          create: {
            householdId,
            barcode: g.barcode,
            name: g.name,
            lastPriceCents: g.lastPriceCents > 0 ? g.lastPriceCents : null,
            lastBoughtAt: now,
          },
          update: {
            ...(g.lastPriceCents > 0 ? { lastPriceCents: g.lastPriceCents } : {}),
            lastBoughtAt: now,
          },
        });
      }

      // SSE broadcast — « 🧾 session clôturée » vers tout le foyer (dashboard inclus)
      try {
        broadcastEvent(householdId, "smart-shop-update", {
          action: "session-closed",
          totalCents: total,
          itemCount: clean.length,
          storeName: safeStore,
          currency: currency === "EUR" ? "EUR" : "XOF",
          byUserId: actorId,
          byName: actorName,
        });
      } catch {
        /* silent */
      }

      return NextResponse.json({
        success: true,
        ticket: {
          totalCents: total,
          itemCount: clean.length,
          pricesRecorded: priceRows.length,
          pantryUpdated,
        },
      });
    }

    return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
  } catch (err) {
    const unauthorized = authError(err);
    if (unauthorized) return unauthorized;
    console.error("[ShopSession] POST error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
