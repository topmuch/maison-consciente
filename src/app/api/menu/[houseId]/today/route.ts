import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fail,
  idleRateLimit,
  resolvePortalScope,
  scopeMatchesHousehold,
} from "@/lib/portal-scope";

/* ═══════════════════════════════════════════════════════════════
   MENU DU JOUR — ÉCRAN DE VEILLE PREMIUM (v42)

   GET /api/menu/<houseId>/today?zone=<slug>

   Lit le WeeklyMenu du foyer (module maison — midi/soir saisis
   dans le dashboard) pour le jour ACTUEL dans le fuseau du foyer
   (Africa/Dakar). Autorisation : le QR de zone doit appartenir
   au foyer demandé (le token EST le portail).

   Retour : { success, date, dayOfWeek, lunch, dinner, hasMenu }
     slot = { dishName, mealTime, isReady, notes }
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function dayOfWeekInTimezone(tz: string, now: Date): { day: number; iso: string } {
  // Le WeeklyMenu est indexé par jour de semaine (0 = dimanche) ;
  // la tablette veille la nuit — le « jour » doit être celui du
  // FOYER, pas celui du serveur (UTC vs Dakar = +0/+1 h de décalage).
  try {
    const iso = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    // en-CA → YYYY-MM-DD ; jour de semaine depuis la date ISO
    const [y, m, d] = iso.split("-").map(Number);
    const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return { day, iso };
  } catch {
    return { day: now.getDay(), iso: now.toISOString().slice(0, 10) };
  }
}

function slot(row: {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}) {
  return {
    dishName: row.dishName,
    mealTime: row.mealTime,
    isReady: row.isReady,
    notes: row.notes,
  };
}

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ houseId: string }> },
) {
  if (!idleRateLimit(req, "menu")) {
    return fail(429, "Trop de requêtes — réessayez dans une minute.");
  }

  const { houseId } = await ctx.params;
  if (!houseId) return fail(400, "houseId requis.");

  const scope = await resolvePortalScope(req);
  if (!scope) return fail(401, "QR de zone requis (?zone=<slug>).");
  if (!scopeMatchesHousehold(scope, houseId)) {
    return fail(403, "Cette pièce n'appartient pas à ce foyer.");
  }

  const household = await prisma.household.findUnique({
    where: { id: houseId },
    select: { timezone: true },
  });
  if (!household) return fail(404, "Foyer introuvable.");

  const { day, iso } = dayOfWeekInTimezone(household.timezone || "Africa/Dakar", new Date());
  const rows = await prisma.weeklyMenu.findMany({
    where: { householdId: houseId, dayOfWeek: day },
    orderBy: { mealType: "asc" },
  });

  const lunch = rows.find((r) => r.mealType === "lunch") ?? null;
  const dinner = rows.find((r) => r.mealType === "dinner") ?? null;

  return NextResponse.json({
    success: true,
    date: iso,
    dayOfWeek: day,
    lunch: lunch ? slot(lunch) : null,
    dinner: dinner ? slot(dinner) : null,
    hasMenu: Boolean(lunch || dinner),
  });
}
