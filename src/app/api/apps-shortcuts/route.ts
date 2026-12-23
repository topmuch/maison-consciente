import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold, requireRole } from "@/core/auth/guards";
import { z } from "zod";
import { parseAppShortcuts } from "@/lib/apps-shortcuts";

/* ═══════════════════════════════════════════════════════════════
   APPS DU QR SALON — grandes tuiles configurables (Netflix, TikTok…)

   Stockage : JSON dans Household.settings.apps (aucune migration) :
     settings = { …, "apps": [ { "id":"netflix", "name":"Netflix",
       "scheme":"nflx://", "fallbackUrl":"https://…", "color":"#E50914" } ] }

   GET  — liste du foyer (dashboard ; repli : liste par défaut)
   PUT  — enregistrer la liste (owner, superadmin)
   ═══════════════════════════════════════════════════════════════ */

const appShortcutSchema = z.object({
  id: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(30),
  scheme: z.string().trim().max(200).default(""),
  fallbackUrl: z.string().trim().url().max(300),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Couleur invalide (ex: #E50914)")
    .default("#6366f1"),
  // Logo/image de la tuile — optionnel, doit être une URL http(s)
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .default("")
    .refine((v) => v === "" || /^https?:\/\//.test(v), "URL image invalide (https://…)"),
});

const appsSchema = z.object({
  apps: z.array(appShortcutSchema).max(24, "Maximum 24 applis"),
});

function parseSettings(raw: string | null): Record<string, unknown> {
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/* GET — liste des tuiles du foyer (repli : liste par défaut) */
export async function GET() {
  try {
    const { householdId } = await requireHousehold();
    const household = await db.household.findUnique({
      where: { id: householdId! },
      select: { settings: true },
    });
    const settings = parseSettings(household?.settings ?? null);
    return NextResponse.json({ success: true, apps: parseAppShortcuts(settings.apps) });
  } catch (error) {
    console.error("[APPS] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

/* PUT — enregistrer les tuiles (owner, superadmin) */
export async function PUT(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const body = await request.json();
    const parsed = appsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 }
      );
    }

    // Le scheme est optionnel à l'édition : repli sur l'URL
    // L'image est optionnelle : stockée seulement si renseignée
    const apps = parsed.data.apps.map((a) => ({
      ...a,
      scheme: a.scheme || a.fallbackUrl,
      ...(a.imageUrl ? { imageUrl: a.imageUrl } : {}),
    }));

    const household = await db.household.findUnique({
      where: { id: householdId! },
      select: { settings: true },
    });
    const settings = parseSettings(household?.settings ?? null);
    settings.apps = apps;

    await db.household.update({
      where: { id: householdId! },
      data: { settings: JSON.stringify(settings) },
    });

    return NextResponse.json({ success: true, apps });
  } catch (error) {
    console.error("[APPS] PUT error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
