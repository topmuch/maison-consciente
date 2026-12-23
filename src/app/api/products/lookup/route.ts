import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";

export const dynamic = "force-dynamic";

/* ═══════════════════════════════════════════════════════════════
   LOOKUP PRODUIT par code-barres (Smart Shop — fusion Scanner)

   Ordre de résolution :
   1. Base du FOYER (ProductCatalog) — instantané, la base s'enrichit
      à chaque scan du foyer ;
   2. Dernier prix connu (PriceHistory) — pré-remplit la caisse ;
   3. OpenFoodFacts (gratuit, sans clé) — fiche produit apprise puis
      mémorisée dans la base du foyer ;
   4. Introuvable → saisie manuelle (le foyer complète, la base apprend).

   GET /api/products/lookup?ean=<code>
   ═══════════════════════════════════════════════════════════════ */

const OFF_TIMEOUT_MS = 8000;

function normalizeEan(raw: string | null): string | null {
  if (!raw) return null;
  const ean = raw.replace(/\s+/g, "");
  return /^[0-9]{6,14}$/.test(ean) ? ean : null;
}

/* Catégorie Smart Shop déduite des catégories OpenFoodFacts */
function mapCategory(categories: string | undefined): string {
  const c = (categories || "").toLowerCase();
  if (/(boisson|soda|jus de|bière|vin |eau minérale|café|thé)/.test(c)) return "boissons";
  if (/(hygiène|hygiene|savon|shampooing|shampoo|dentifrice|cosmétic|gel douche)/.test(c))
    return "hygiène";
  if (/(entretien|ménager|detergent|détergent|lessive|nettoyant|javel)/.test(c))
    return "entretien";
  return "alimentaire";
}

export async function GET(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const ean = normalizeEan(req.nextUrl.searchParams.get("ean"));
    if (!ean) {
      return NextResponse.json(
        { success: false, error: "Code-barres invalide" },
        { status: 400 }
      );
    }

    // 1. Base du foyer + 2. dernier prix connu (en parallèle)
    const [catalog, lastPrice] = await Promise.all([
      prisma.productCatalog.findFirst({ where: { householdId, barcode: ean } }),
      prisma.priceHistory.findFirst({
        where: { householdId, barcode: ean },
        orderBy: { recordedAt: "desc" },
        select: { priceCents: true },
      }),
    ]);

    if (catalog) {
      return NextResponse.json({
        success: true,
        found: true,
        source: "catalog",
        barcode: ean,
        product: {
          name: catalog.name,
          brand: catalog.brand,
          imageUrl: catalog.imageUrl,
          category: catalog.category,
        },
        lastPriceCents: catalog.lastPriceCents ?? lastPrice?.priceCents ?? null,
      });
    }

    // 3. OpenFoodFacts — produit inconnu du foyer
    try {
      const res = await fetch(
        `https://world.openfoodfacts.org/api/v0/product/${ean}.json`,
        {
          signal: AbortSignal.timeout(OFF_TIMEOUT_MS),
          headers: { "User-Agent": "MaisonConsciente - Smart Shop - v1" },
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.status === 1 && data?.product) {
          const p = data.product;
          const name = (p.product_name_fr || p.product_name || p.generic_name || "")
            .trim()
            .slice(0, 120);
          if (name) {
            const product = {
              name,
              brand: ((p.brands || "").split(",")[0] || "").trim().slice(0, 60) || null,
              imageUrl: p.image_front_small_url || p.image_front_url || null,
              category: mapCategory(p.categories),
            };
            // Apprentissage : mémorisé dans la base du foyer
            await prisma.productCatalog.upsert({
              where: { householdId_barcode: { householdId, barcode: ean } },
              create: { householdId, barcode: ean, ...product },
              update: { ...product },
            });
            return NextResponse.json({
              success: true,
              found: true,
              source: "openfoodfacts",
              barcode: ean,
              product,
              lastPriceCents: lastPrice?.priceCents ?? null,
            });
          }
        }
      }
    } catch {
      // OpenFoodFacts indisponible (réseau lent/absent) → saisie manuelle
    }

    // 4. Introuvable → le foyer complète la fiche (la base apprendra)
    return NextResponse.json({
      success: true,
      found: false,
      barcode: ean,
      lastPriceCents: lastPrice?.priceCents ?? null,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[ProductsLookup] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
