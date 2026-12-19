import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   WEEKLY MENU API — Menu de la semaine (7 jours × midi/soir)

   GET /api/menu/weekly              — les 14 créneaux
   PUT  /api/menu/weekly             — upsert d'un créneau
        body: { dayOfWeek, mealType, dishName, mealTime?, notes? }
        (dishName vide ou null → supprime le créneau)
   PUT  /api/menu/weekly (batch)     — body: { slots: [...] }
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const DAY_NAMES = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

function validateSlot(raw: {
  dayOfWeek?: number;
  mealType?: string;
  dishName?: string | null;
  mealTime?: string;
  notes?: string | null;
}): { ok: true; dayOfWeek: number; mealType: string; dishName: string | null; mealTime: string; notes: string | null } | { ok: false; error: string } {
  const dayOfWeek = raw.dayOfWeek;
  if (typeof dayOfWeek !== "number" || !Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6) {
    return { ok: false, error: "dayOfWeek doit être un entier 0 (dimanche) à 6 (samedi)" };
  }
  const mealType = raw.mealType;
  if (mealType !== "lunch" && mealType !== "dinner") {
    return { ok: false, error: 'mealType doit être "lunch" ou "dinner"' };
  }
  const mealTime =
    typeof raw.mealTime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.mealTime)
      ? raw.mealTime
      : mealType === "lunch"
        ? "12:30"
        : "20:00";
  const dishName =
    raw.dishName === null || raw.dishName === undefined || String(raw.dishName).trim() === ""
      ? null
      : String(raw.dishName).trim().slice(0, 120);
  const notes =
    raw.notes === null || raw.notes === undefined || String(raw.notes).trim() === ""
      ? null
      : String(raw.notes).trim().slice(0, 200);
  return { ok: true, dayOfWeek, mealType, dishName, mealTime, notes };
}

export async function GET() {
  try {
    const { householdId } = await getAuthUser();
    const rows = await prisma.weeklyMenu.findMany({
      where: { householdId },
      orderBy: [{ dayOfWeek: "asc" }, { mealType: "asc" }],
    });

    const grid: {
      dayOfWeek: number;
      dayName: string;
      lunch: { id: string | null; dishName: string | null; mealTime: string; notes: string | null; isReady: boolean } | null;
      dinner: { id: string | null; dishName: string | null; mealTime: string; notes: string | null; isReady: boolean } | null;
    }[] = [];

    for (let d = 0; d < 7; d++) {
      const lunch = rows.find((r) => r.dayOfWeek === d && r.mealType === "lunch");
      const dinner = rows.find((r) => r.dayOfWeek === d && r.mealType === "dinner");
      grid.push({
        dayOfWeek: d,
        dayName: DAY_NAMES[d],
        lunch: lunch
          ? { id: lunch.id, dishName: lunch.dishName, mealTime: lunch.mealTime, notes: lunch.notes, isReady: lunch.isReady }
          : null,
        dinner: dinner
          ? { id: dinner.id, dishName: dinner.dishName, mealTime: dinner.mealTime, notes: dinner.notes, isReady: dinner.isReady }
          : null,
      });
    }

    return NextResponse.json({ success: true, days: DAY_NAMES, grid });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[MenuWeekly] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const body = await req.json();
    const slots = Array.isArray(body?.slots) ? body.slots : [body];

    const results: unknown[] = [];
    for (const raw of slots) {
      const v = validateSlot(raw as never);
      if (!v.ok) {
        return NextResponse.json({ success: false, error: v.error }, { status: 400 });
      }

      if (v.dishName === null) {
        // Créneau vidé → suppression
        await prisma.weeklyMenu.deleteMany({
          where: { householdId, dayOfWeek: v.dayOfWeek, mealType: v.mealType },
        });
        results.push({ dayOfWeek: v.dayOfWeek, mealType: v.mealType, deleted: true });
        continue;
      }

      const saved = await prisma.weeklyMenu.upsert({
        where: {
          householdId_dayOfWeek_mealType: {
            householdId,
            dayOfWeek: v.dayOfWeek,
            mealType: v.mealType,
          },
        },
        create: {
          householdId,
          dayOfWeek: v.dayOfWeek,
          mealType: v.mealType,
          dishName: v.dishName,
          mealTime: v.mealTime,
          notes: v.notes,
        },
        update: {
          dishName: v.dishName,
          mealTime: v.mealTime,
          notes: v.notes,
        },
      });
      results.push(saved);
    }

    return NextResponse.json({ success: true, saved: results });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[MenuWeekly] PUT error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
