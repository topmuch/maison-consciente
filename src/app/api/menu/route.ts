import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold, requireRole } from "@/core/auth/guards";
import { z } from "zod";

/* ═══════════════════════════════════════════════════════════════
   MENU DE LA SEMAINE — module maison (demande du foyer)

   L'admin renseigne les MENUS MIDI et SOIR pour une semaine ;
   ils s'affichent dans le QR CUISINE (onglet Recettes + Accueil).

   Stockage : JSON dans Household.settings.menu (aucune migration) :
     settings = { "lang":"fr", …, "menu": { "2026-12-22": {
       "midi": "Thiéboudienne", "soir": "Yassa poulet" } } }
   ═══════════════════════════════════════════════════════════════ */

const dayMenuSchema = z.object({
  midi: z.string().trim().max(200).optional().default(""),
  soir: z.string().trim().max(200).optional().default(""),
});

const menuSchema = z.object({
  menu: z
    .record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide (YYYY-MM-DD)"), dayMenuSchema)
    .refine((m) => Object.keys(m).length <= 31, "Maximum 31 jours"),
});

function parseSettings(raw: string | null): Record<string, unknown> {
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/* GET — menu du foyer (dashboard) */
export async function GET() {
  try {
    const { householdId } = await requireHousehold();
    const household = await db.household.findUnique({
      where: { id: householdId! },
      select: { settings: true },
    });
    const settings = parseSettings(household?.settings ?? null);
    return NextResponse.json({ success: true, menu: settings.menu ?? {} });
  } catch (error) {
    console.error("[MENU] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

/* PUT — enregistrer le menu (owner, superadmin) */
export async function PUT(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const body = await request.json();
    const parsed = menuSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 }
      );
    }

    const household = await db.household.findUnique({
      where: { id: householdId! },
      select: { settings: true },
    });
    const settings = parseSettings(household?.settings ?? null);
    settings.menu = parsed.data.menu;

    await db.household.update({
      where: { id: householdId! },
      data: { settings: JSON.stringify(settings) },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[MENU] PUT error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
