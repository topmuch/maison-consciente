import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { timingSafeEqual } from "crypto";
import { emitHouseholdEvent } from "@/lib/household-events";
import { daysLeft, shortFR, parseNotifFlags, FRIGO_CATEGORY_EMOJI, type FrigoCategory } from "@/lib/frigo";

/* ═══════════════════════════════════════════════════════════════
   CRON — FRIGO INTELLIGENT : surveillance des dates de péremption

   GET /api/cron/frigo-expirations?secret=<CRON_SECRET>

   Pour chaque foyer, vérifie les produits actifs du frigo :
   • J-3 → notification douce (« Le lait expire dans 3 jours »)
   • J-1 → alerte (« Le yaourt expire demain ! »)
   • J-0 (ou dépassé) → URGENT (« Le poulet expire aujourd'hui ! »)
   Les flags JSON {j3,j1,j0} de chaque produit évitent les doublons :
   chaque niveau n'est notifié qu'UNE fois par produit.

   Envoi : 1 email récapitulatif par foyer et par niveau (jamais 1
   email par produit — un frigo chargé ne doit pas spammer).
   Fréquence recommandée : toutes les heures (3600000 ms).
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

interface FlatItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  expirationDate: Date;
  notifications: string;
}

/** Ligne de notification pour un produit (emoji + nom + péremption) */
function itemLine(item: FlatItem, dLeft: number): string {
  const emoji = FRIGO_CATEGORY_EMOJI[item.category as FrigoCategory] ?? '📦';
  const qty = `${item.quantity} ${item.unit}`;
  if (dLeft < 0) return `${emoji} ${item.name} (${qty}) — dépassé depuis ${-dLeft} j (le ${shortFR(item.expirationDate)})`;
  if (dLeft === 0) return `${emoji} ${item.name} (${qty}) — expire AUJOURD'HUI`;
  if (dLeft === 1) return `${emoji} ${item.name} (${qty}) — expire DEMAIN (${shortFR(item.expirationDate)})`;
  return `${emoji} ${item.name} (${qty}) — expire dans ${dLeft} jours (${shortFR(item.expirationDate)})`;
}

/** Marque le flag du niveau donné sur le JSON notifications du produit */
async function markNotified(ids: string[], level: 'j3' | 'j1' | 'j0', rawItems: FlatItem[]) {
  for (const item of rawItems.filter((i) => ids.includes(i.id))) {
    const flags = parseNotifFlags(item.notifications);
    flags[level] = true;
    await prisma.fridgeItem
      .update({ where: { id: item.id }, data: { notifications: JSON.stringify(flags) } })
      .catch(() => null);
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const secret = url.searchParams.get("secret") ?? "";

  if (!process.env.CRON_SECRET) {
    console.error("[CRON] CRON_SECRET non configuré dans .env");
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 500 });
  }
  if (!safeCompare(secret, process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const households = await prisma.household.findMany({ select: { id: true, name: true } });
    let notificationsSent = 0;
    let productsFlagged = 0;
    const details: Array<{
      householdId: string;
      j3: number;
      j1: number;
      j0: number;
    }> = [];

    for (const h of households) {
      const items = await prisma.fridgeItem
        .findMany({
          where: { householdId: h.id, consumed: false },
          orderBy: { expirationDate: "asc" },
          select: {
            id: true,
            name: true,
            category: true,
            quantity: true,
            unit: true,
            expirationDate: true,
            notifications: true,
          },
        })
        .catch(() => [] as FlatItem[]);
      if (items.length === 0) continue;

      const j3: FlatItem[] = [];
      const j1: FlatItem[] = [];
      const j0: FlatItem[] = [];

      for (const item of items) {
        const dLeft = daysLeft(item.expirationDate);
        const flags = parseNotifFlags(item.notifications);
        if (dLeft === 3 && !flags.j3) j3.push(item);
        if (dLeft === 1 && !flags.j1) j1.push(item);
        if (dLeft <= 0 && !flags.j0) j0.push(item);
      }

      const count = { j3: j3.length, j1: j1.length, j0: j0.length };
      if (j3.length + j1.length + j0.length === 0) continue;

      /* J-3 — rappel doux */
      if (j3.length > 0) {
        await emitHouseholdEvent(h.id, "frigo_expiry", {
          title: `🧊 Rappel frigo — ${j3.length} produit${j3.length > 1 ? "s" : ""} expirent dans 3 jours`,
          lines: j3.map((i) => itemLine(i, daysLeft(i.expirationDate))),
          cta: { url: "/dashboard/frigo", text: "Voir le frigo" },
        });
        await markNotified(j3.map((i) => i.id), "j3", items);
        notificationsSent++;
        productsFlagged += j3.length;
      }

      /* J-1 — alerte */
      if (j1.length > 0) {
        await emitHouseholdEvent(h.id, "frigo_expiry", {
          title: `⚠️ Frigo — ${j1.length} produit${j1.length > 1 ? "s" : ""} expirent demain !`,
          lines: j1.map((i) => itemLine(i, daysLeft(i.expirationDate))),
          cta: { url: "/dashboard/frigo", text: "Voir le frigo" },
        });
        await markNotified(j1.map((i) => i.id), "j1", items);
        notificationsSent++;
        productsFlagged += j1.length;
      }

      /* J-0 — URGENT (email immédiat, gabarit alerte) */
      if (j0.length > 0) {
        await emitHouseholdEvent(h.id, "frigo_urgent", {
          title: `🚨 URGENT frigo — ${j0.length} produit${j0.length > 1 ? "s" : ""} à consommer aujourd'hui`,
          lines: j0.map((i) => itemLine(i, daysLeft(i.expirationDate))),
          cta: { url: "/dashboard/frigo", text: "Voir le frigo" },
        });
        await markNotified(j0.map((i) => i.id), "j0", items);
        notificationsSent++;
        productsFlagged += j0.length;
      }

      details.push({ householdId: h.id, ...count });
    }

    console.log(
      `[CRON] Frigo expirations: ${households.length} foyer(s), ${notificationsSent} notification(s), ${productsFlagged} produit(s) marqué(s)`
    );

    return NextResponse.json({
      success: true,
      households: households.length,
      notificationsSent,
      productsFlagged,
      details,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[CRON] Frigo expirations error:", error);
    return NextResponse.json({ error: "Erreur interne" }, { status: 500 });
  }
}
