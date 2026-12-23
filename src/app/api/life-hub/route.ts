import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

export const dynamic = "force-dynamic";

/* ═══════════════════════════════════════════════════════════════
   VIE PRATIQUE — module dashboard (rempli par le foyer)

   GET  → tout : adresses, contacts d'urgence, FAQ dépannage,
          checklists des pièces, favoris courses (+ zones pour
          rattacher les tâches). FAQ + favoris pré-remplis au
          premier appel (le foyer n'a rien à saisir pour démarrer).

   POST actions :
     save-place | delete-place          → bonnes adresses
     save-contact | delete-contact      → contacts d'urgence
                                          (propriétaire, gardien…)
     save-tip | delete-tip | reset-tips → FAQ dépannage
     save-task | delete-task | done-task → checklists des pièces
     save-favorite | delete-favorite | reset-favorites → favoris courses
   ═══════════════════════════════════════════════════════════════ */

const PLACE_CATS = ["restaurant", "pharmacie", "livraison", "taxi", "supermarché", "autre"];

/* ── FAQ dépannage pré-remplie (éditable ensuite) ── */
const DEFAULT_TIPS: Array<{ problem: string; steps: string; category: string }> = [
  {
    problem: "Plus d'image sur la TV ?",
    steps:
      "Vérifie que la TV est sur la bonne source HDMI (bouton Source / INPUT).\nDébranche la box TV 10 secondes, rebranche, attends 1 minute.\nToujours rien ? Redémarre la box Internet (débrancher 30 s, rallumer).",
    category: "tv",
  },
  {
    problem: "Le Wi-Fi est lent ou coupé ?",
    steps:
      "Approche-toi de la box : si ça remarche, c'est la distance.\nRedémarre la box Internet (débrancher 30 secondes, rallumer).\nTrop d'appareils connectés (TV, tablettes, téléphones) ? Déconnecte ceux qui ne servent pas.",
    category: "wifi",
  },
  {
    problem: "Plus de courant dans une pièce ?",
    steps:
      "Vérifie le disjoncteur de la pièce dans le tableau électrique (réenclencher).\nTeste un autre appareil sur la même prise.\nSi seule une prise est morte : ne pas forcer, préviens le propriétaire.",
    category: "courant",
  },
  {
    problem: "Pas d'eau ou une fuite ?",
    steps:
      "Ferme le robinet d'arrêt (sous l'évier ou près du compteur).\nPlace un seau ou une serviette sous la fuite.\nPréviens immédiatement le propriétaire ou le gardien (contacts d'urgence).",
    category: "eau",
  },
  {
    problem: "La clim ou le gaz ne marche pas ?",
    steps:
      "Commence par changer les piles de la télécommande.\nFiltres encrassés = air faible : demande le nettoyage des filtres.\nGaz : vérifie la bouteille et le raccord — ne JAMAIS forcer une valve bloquée.",
    category: "clim",
  },
];

/* ── Favoris courses pré-remplis ── */
const DEFAULT_FAVORITES: Array<{ name: string; unit: string; category: string }> = [
  { name: "Huile", unit: "litre", category: "alimentaire" },
  { name: "Sel", unit: "pièce", category: "alimentaire" },
  { name: "Épices", unit: "pièce", category: "alimentaire" },
  { name: "Eau (pack)", unit: "pack", category: "boissons" },
  { name: "Gaz (bouteille)", unit: "pièce", category: "autre" },
  { name: "Riz", unit: "kg", category: "alimentaire" },
  { name: "Sucre", unit: "kg", category: "alimentaire" },
];

async function seedIfEmpty(householdId: string) {
  const [tipCount, favCount] = await Promise.all([
    db.troubleshootingTip.count({ where: { householdId } }),
    db.shoppingFavorite.count({ where: { householdId } }),
  ]);
  if (tipCount === 0) {
    await db.troubleshootingTip.createMany({
      data: DEFAULT_TIPS.map((t, i) => ({ ...t, householdId, sortOrder: i })),
    });
  }
  if (favCount === 0) {
    await db.shoppingFavorite.createMany({
      data: DEFAULT_FAVORITES.map((f, i) => ({ ...f, householdId, sortOrder: i })),
    });
  }
}

const placeSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  category: z.enum(PLACE_CATS as [string, ...string[]]).default("autre"),
  address: z.string().trim().max(300).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  hours: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

const contactSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(3).max(30),
  type: z.enum(["emergency", "service", "family"]).default("emergency"),
});

const tipSchema = z.object({
  id: z.string().min(1).optional(),
  problem: z.string().trim().min(1).max(200),
  steps: z.string().trim().min(1).max(2000),
  category: z.enum(["tv", "wifi", "courant", "eau", "clim", "autre"]).default("autre"),
});

const taskSchema = z.object({
  id: z.string().min(1).optional(),
  zoneId: z.string().min(1).nullable().optional(),
  zoneName: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  frequency: z.enum(["daily", "weekly", "custom"]).default("weekly"),
  customDays: z.number().int().min(1).max(365).nullable().optional(),
});

const favoriteSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  unit: z.string().trim().max(20).default("pièce"),
  category: z.string().trim().max(40).default("alimentaire"),
});

const applianceSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  brand: z.string().trim().max(60).nullable().optional(),
  purchaseDate: z.string().nullable().optional(), // ISO ou vide
  serialNumber: z.string().trim().max(80).nullable().optional(),
  savName: z.string().trim().max(60).nullable().optional(),
  savPhone: z.string().trim().max(30).nullable().optional(),
  warrantyEnd: z.string().nullable().optional(), // ISO ou vide
  notes: z.string().trim().max(400).nullable().optional(),
});

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save-place"), data: placeSchema }),
  z.object({ action: z.literal("delete-place"), id: z.string().min(1) }),
  z.object({ action: z.literal("save-contact"), data: contactSchema }),
  z.object({ action: z.literal("delete-contact"), id: z.string().min(1) }),
  z.object({ action: z.literal("save-tip"), data: tipSchema }),
  z.object({ action: z.literal("delete-tip"), id: z.string().min(1) }),
  z.object({ action: z.literal("reset-tips") }),
  z.object({ action: z.literal("save-task"), data: taskSchema }),
  z.object({ action: z.literal("delete-task"), id: z.string().min(1) }),
  z.object({ action: z.literal("done-task"), id: z.string().min(1) }),
  z.object({ action: z.literal("save-favorite"), data: favoriteSchema }),
  z.object({ action: z.literal("delete-favorite"), id: z.string().min(1) }),
  z.object({ action: z.literal("reset-favorites") }),
  z.object({ action: z.literal("save-appliance"), data: applianceSchema }),
  z.object({ action: z.literal("delete-appliance"), id: z.string().min(1) }),
]);

/* ── GET : tout le contenu Vie pratique ── */
export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    await seedIfEmpty(householdId);
    const [places, contacts, tips, tasks, favorites, zones, appliances] = await Promise.all([
      db.proximityPlace.findMany({ where: { householdId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
      db.emergencyContact.findMany({ where: { householdId }, orderBy: { createdAt: "asc" } }),
      db.troubleshootingTip.findMany({ where: { householdId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
      db.roomTask.findMany({ where: { householdId }, orderBy: [{ zoneName: "asc" }, { sortOrder: "asc" }] }),
      db.shoppingFavorite.findMany({ where: { householdId }, orderBy: { sortOrder: "asc" } }),
      db.zone.findMany({ where: { householdId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
      db.householdAppliance.findMany({ where: { householdId }, orderBy: { createdAt: "asc" } }),
    ]);
    return NextResponse.json({ success: true, places, contacts, tips, tasks, favorites, zones, appliances });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[LIFE-HUB] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const body = parsed.data;

    /* ── Bonnes adresses ── */
    if (body.action === "save-place") {
      const d = body.data;
      const data = {
        name: d.name,
        category: d.category,
        address: d.address ?? null,
        phone: d.phone ?? null,
        hours: d.hours ?? null,
        note: d.note ?? null,
        ...(d.sortOrder !== undefined ? { sortOrder: d.sortOrder } : {}),
      };
      const place = d.id
        ? await db.proximityPlace.update({ where: { id: d.id, householdId }, data })
        : await db.proximityPlace.create({ data: { ...data, householdId } });
      return NextResponse.json({ success: true, place });
    }
    if (body.action === "delete-place") {
      await db.proximityPlace.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }

    /* ── Contacts d'urgence ── */
    if (body.action === "save-contact") {
      const d = body.data;
      const contact = d.id
        ? await db.emergencyContact.update({
            where: { id: d.id, householdId },
            data: { name: d.name, phone: d.phone, type: d.type },
          })
        : await db.emergencyContact.create({
            data: { householdId, name: d.name, phone: d.phone, type: d.type },
          });
      return NextResponse.json({ success: true, contact });
    }
    if (body.action === "delete-contact") {
      await db.emergencyContact.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }

    /* ── FAQ dépannage ── */
    if (body.action === "save-tip") {
      const d = body.data;
      const data = { problem: d.problem, steps: d.steps, category: d.category };
      const tip = d.id
        ? await db.troubleshootingTip.update({ where: { id: d.id, householdId }, data })
        : await db.troubleshootingTip.create({ data: { ...data, householdId } });
      return NextResponse.json({ success: true, tip });
    }
    if (body.action === "delete-tip") {
      await db.troubleshootingTip.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }
    if (body.action === "reset-tips") {
      await db.troubleshootingTip.deleteMany({ where: { householdId } });
      await db.troubleshootingTip.createMany({
        data: DEFAULT_TIPS.map((t, i) => ({ ...t, householdId, sortOrder: i })),
      });
      return NextResponse.json({ success: true });
    }

    /* ── Checklists des pièces ── */
    if (body.action === "save-task") {
      const d = body.data;
      const data = {
        zoneId: d.zoneId ?? null,
        zoneName: d.zoneName,
        title: d.title,
        frequency: d.frequency,
        customDays: d.frequency === "custom" ? d.customDays ?? 7 : null,
      };
      const task = d.id
        ? await db.roomTask.update({ where: { id: d.id, householdId }, data })
        : await db.roomTask.create({ data: { ...data, householdId } });
      return NextResponse.json({ success: true, task });
    }
    if (body.action === "delete-task") {
      await db.roomTask.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }
    if (body.action === "done-task") {
      const task = await db.roomTask.update({
        where: { id: body.id, householdId },
        data: { lastDoneAt: new Date() },
      });
      return NextResponse.json({ success: true, task });
    }

    /* ── Favoris courses ── */
    if (body.action === "save-favorite") {
      const d = body.data;
      const data = { name: d.name, unit: d.unit, category: d.category };
      const favorite = d.id
        ? await db.shoppingFavorite.update({ where: { id: d.id, householdId }, data })
        : await db.shoppingFavorite.create({ data: { ...data, householdId } });
      return NextResponse.json({ success: true, favorite });
    }
    if (body.action === "delete-favorite") {
      await db.shoppingFavorite.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }
    if (body.action === "reset-favorites") {
      await db.shoppingFavorite.deleteMany({ where: { householdId } });
      await db.shoppingFavorite.createMany({
        data: DEFAULT_FAVORITES.map((f, i) => ({ ...f, householdId, sortOrder: i })),
      });
      return NextResponse.json({ success: true });
    }

    /* ── Appareils & garanties ── */
    if (body.action === "save-appliance") {
      const d = body.data;
      const parse = (raw?: string | null) => {
        if (!raw) return null;
        const date = new Date(raw);
        return isNaN(date.getTime()) ? null : date;
      };
      const data = {
        name: d.name,
        brand: d.brand || null,
        purchaseDate: parse(d.purchaseDate),
        serialNumber: d.serialNumber || null,
        savName: d.savName || null,
        savPhone: d.savPhone || null,
        warrantyEnd: parse(d.warrantyEnd),
        notes: d.notes || null,
      };
      const appliance = d.id
        ? await db.householdAppliance.update({ where: { id: d.id, householdId }, data })
        : await db.householdAppliance.create({ data: { ...data, householdId } });
      return NextResponse.json({ success: true, appliance });
    }
    if (body.action === "delete-appliance") {
      await db.householdAppliance.deleteMany({ where: { id: body.id, householdId } });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[LIFE-HUB] POST error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
