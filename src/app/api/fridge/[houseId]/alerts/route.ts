import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fail,
  idleRateLimit,
  resolvePortalScope,
  scopeMatchesHousehold,
} from "@/lib/portal-scope";

/* ═══════════════════════════════════════════════════════════════
   ALERTES FRIGO — ÉCRAN DE VEILLE PREMIUM (v42)

   GET /api/fridge/<houseId>/alerts?zone=<slug>

   Widget 🧊 FRIGO de la veille : produits ACTIFS (non consommés)
   du foyer, du plus proche de la péremption au plus loin :
     • expired   — date passée              → 🔴 « Périmé » / « Expire aujourd'hui »
     • today     — expire le jour même      → 🔴
     • tomorrow  — J-1                      → 🟠 « Expire demain »
     • soon      — J+2 / J+3                → 🟠
     • fresh     — le reste du stock actif  → 🟢 « N produits frais »
   (source réelle = FridgeItem du module Frigo Intelligent v29)
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

interface FridgeAlert {
  id: string;
  name: string;
  category: string;
  location: string;
  expiresAt: string;
  daysLeft: number;
  level: "expired" | "today" | "tomorrow" | "soon" | "fresh";
  label: string;
}

function levelFor(daysLeft: number): { level: FridgeAlert["level"]; label: string } {
  if (daysLeft < 0) return { level: "expired", label: "Périmé" };
  if (daysLeft === 0) return { level: "today", label: "Expire aujourd'hui" };
  if (daysLeft === 1) return { level: "tomorrow", label: "Expire demain" };
  if (daysLeft <= 3) return { level: "soon", label: `Expire dans ${daysLeft} jours` };
  return { level: "fresh", label: "Frais" };
}

/** Écart en JOURS CALENDRIERS (minuit local Dakar) — un produit qui
 *  expire « demain à 8 h » doit afficher J-1 même à 23 h ce soir. */
function calendarDaysLeft(expiresAt: Date, now: Date): number {
  const strip = (d: Date) =>
    Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((strip(expiresAt) - strip(now)) / 86400000);
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ houseId: string }> },
) {
  if (!idleRateLimit(req, "fridge")) {
    return fail(429, "Trop de requêtes — réessayez dans une minute.");
  }

  const { houseId } = await ctx.params;
  if (!houseId) return fail(400, "houseId requis.");

  const scope = await resolvePortalScope(req);
  if (!scope) return fail(401, "QR de zone requis (?zone=<slug>).");
  if (!scopeMatchesHousehold(scope, houseId)) {
    return fail(403, "Cette pièce n'appartient pas à ce foyer.");
  }

  const now = new Date();
  const items = await prisma.fridgeItem
    .findMany({
      where: { householdId: houseId, consumed: false },
      orderBy: { expirationDate: "asc" },
      take: 60,
      select: {
        id: true,
        name: true,
        category: true,
        location: true,
        expirationDate: true,
      },
    })
    .catch(() => []);

  const alerts: FridgeAlert[] = items.map((it) => {
    const daysLeft = calendarDaysLeft(it.expirationDate, now);
    const { level, label } = levelFor(daysLeft);
    return {
      id: it.id,
      name: it.name,
      category: it.category,
      location: it.location,
      expiresAt: it.expirationDate.toISOString(),
      daysLeft,
      level,
      label,
    };
  });

  // Widget : les 4 plus urgents d'abord, puis le compte « frais »
  const urgent = alerts.filter((a) => a.level !== "fresh").slice(0, 4);
  const freshCount = alerts.filter((a) => a.level === "fresh").length;

  return NextResponse.json({
    success: true,
    urgent,
    freshCount,
    totalActive: alerts.length,
  });
}
