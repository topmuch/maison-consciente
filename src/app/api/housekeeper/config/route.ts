import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import crypto from "crypto";
import { HOUSEKEEPER_ROLE_LABELS } from "@/lib/housekeeper-staff";

/* ═══════════════════════════════════════════════════════
   QR FEMME DE MÉNAGE — API de paramétrage (dashboard)

   GET  /api/housekeeper/config
     → { success, config, logs, staff[], reviews[] }  (config = null si non activé)
   PUT  /api/housekeeper/config   (upsert complet)
     body: { housekeeperName, dailyNotes[], checklist{}, supplies{},
             stockItems[], whatsappAlerts, departure[], contactName,
             contactPhone, contactWhatsapp, isActive }
   POST /api/housekeeper/config   (activation 1er coup : crée la config + slug)
   ═══════════════════════════════════════════════════════ */

const TAKE_LOGS = 60;

/* ── Valeurs pré-remplies (proposition du foyer, modifiable) ── */
const DEFAULT_HOUSEKEEPER = {
  dailyNotes: [
    "Changer les draps de la chambre 2 aujourd'hui",
    "Nettoyer l'intérieur du frigo",
    "Ne pas toucher au bureau",
  ],
  checklist: {
    "entrée_salon": [
      "Balayer / aspirer",
      "Serpillière",
      "Poussière sur les meubles / TV",
      "Vitres si besoin",
      "Vider les poubelles",
    ],
    "chambre": [
      "Faire le lit (changer les draps si indiqué)",
      "Aérer la chambre",
      "Ranger / essuyer les surfaces",
      "Sols",
    ],
    "salle_de_bain": [
      "Lavabo",
      "Douche / baignoire",
      "Miroir",
      "Toilettes",
      "Remplacer les serviettes",
      "Remettre papier toilette et savon",
    ],
    "cuisine": [
      "Plan de travail",
      "Évier",
      "Cuisinière / plaque",
      "Extérieur des placards",
      "Poubelle et tri",
      "Sol",
    ],
  },
  supplies: {
    equipment:
      "Balai et serpillière : placard du couloir · Chiffons microfibres : tiroir de la cuisine · Aspirateur : entrée du garage",
    productSheets: [
      { icon: "🔵", title: "Spray bleu", text: "Vitres et miroirs uniquement" },
      { icon: "⛔", title: "Pas d'eau de javel", text: "Ni sur le marbre, ni sur l'inox" },
      { icon: "🟤", title: "Produit bois", text: "Uniquement sur la table du salon" },
    ],
    colorCodes: [
      { color: "Rouge", usage: "Toilettes" },
      { color: "Bleu", usage: "Vitres" },
      { color: "Jaune", usage: "Cuisine" },
    ],
  },
  stockItems: ["Lessive", "Eau de javel", "Sacs poubelle", "Papier toilette", "Liquide vaisselle"],
  departure: [
    "Fenêtres fermées",
    "Climatisation éteinte",
    "Lumières éteintes",
    "Gaz fermé",
    "Porte bien verrouillée",
  ],
};

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function serializeConfig(c: {
  id: string;
  householdId: string;
  qrSlug: string;
  isActive: boolean;
  housekeeperName: string | null;
  dailyNotes: string;
  checklist: string;
  supplies: string;
  stockItems: string;
  whatsappAlerts: boolean;
  departure: string;
  contactName: string | null;
  contactPhone: string | null;
  contactWhatsapp: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: c.id,
    householdId: c.householdId,
    qrSlug: c.qrSlug,
    isActive: c.isActive,
    housekeeperName: c.housekeeperName,
    dailyNotes: safeParse<string[]>(c.dailyNotes, []),
    checklist: safeParse<Record<string, string[]>>(c.checklist, {}),
    supplies: safeParse<Record<string, unknown>>(c.supplies, {}),
    stockItems: safeParse<string[]>(c.stockItems, []),
    whatsappAlerts: c.whatsappAlerts,
    departure: safeParse<string[]>(c.departure, []),
    contactName: c.contactName,
    contactPhone: c.contactPhone,
    contactWhatsapp: c.contactWhatsapp,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

/* ── GET : config du foyer + journal récent + staff + notes mensuelles ── */
export async function GET() {
  try {
    const { householdId } = await requireHousehold();
    const config = await db.housekeeperConfig.findUnique({
      where: { householdId },
    });
    const [logs, staff, reviews] = await Promise.all([
      db.housekeeperLog.findMany({
        where: { householdId },
        orderBy: { createdAt: "desc" },
        take: TAKE_LOGS,
      }),
      db.housekeeperStaff.findMany({
        where: { householdId },
        orderBy: { createdAt: "asc" },
      }),
      db.housekeeperReview.findMany({
        where: { householdId },
        orderBy: [{ periodMonth: "desc" }, { updatedAt: "desc" }],
        include: { staff: { select: { name: true, role: true } } },
        take: 100,
      }),
    ]);
    return NextResponse.json({
      success: true,
      config: config ? serializeConfig(config) : null,
      logs: logs.map((l) => ({
        id: l.id,
        type: l.type,
        staffId: l.staffId,
        payload: safeParse<Record<string, unknown>>(l.payload, {}),
        createdAt: l.createdAt,
      })),
      staff: staff.map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        role: s.role,
        roleLabel: HOUSEKEEPER_ROLE_LABELS[s.role] ?? s.role,
        badgeToken: s.badgeToken,
        isActive: s.isActive,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        staffId: r.staffId,
        periodMonth: r.periodMonth,
        rating: r.rating,
        punctuality: r.punctuality,
        quality: r.quality,
        comment: r.comment,
        staffName: r.staff?.name ?? null,
        staffRole: r.staff?.role ?? null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER CONFIG] GET :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

/* ── POST : première activation (crée config + slug public) ── */
export async function POST() {
  try {
    const { householdId } = await requireHousehold();
    const existing = await db.housekeeperConfig.findUnique({ where: { householdId } });
    if (existing) {
      return NextResponse.json({ success: true, config: serializeConfig(existing) });
    }
    const created = await db.housekeeperConfig.create({
      data: {
        householdId,
        qrSlug: `menage-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
        dailyNotes: JSON.stringify(DEFAULT_HOUSEKEEPER.dailyNotes),
        checklist: JSON.stringify(DEFAULT_HOUSEKEEPER.checklist),
        supplies: JSON.stringify(DEFAULT_HOUSEKEEPER.supplies),
        stockItems: JSON.stringify(DEFAULT_HOUSEKEEPER.stockItems),
        departure: JSON.stringify(DEFAULT_HOUSEKEEPER.departure),
      },
    });
    return NextResponse.json({ success: true, config: serializeConfig(created) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER CONFIG] POST :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

/* ── PUT : enregistrement du paramétrage ── */
export async function PUT(request: NextRequest) {
  try {
    const { householdId } = await requireHousehold();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }

    const b = body as {
      housekeeperName?: string;
      dailyNotes?: string[];
      checklist?: Record<string, string[]>;
      supplies?: Record<string, unknown>;
      stockItems?: string[];
      whatsappAlerts?: boolean;
      departure?: string[];
      contactName?: string;
      contactPhone?: string;
      contactWhatsapp?: string;
      isActive?: boolean;
    };

    const data = {
      housekeeperName: (b.housekeeperName ?? "").trim() || null,
      dailyNotes: JSON.stringify(Array.isArray(b.dailyNotes) ? b.dailyNotes.filter(Boolean) : []),
      checklist: JSON.stringify(
        b.checklist && typeof b.checklist === "object" ? b.checklist : {},
      ),
      supplies: JSON.stringify(b.supplies && typeof b.supplies === "object" ? b.supplies : {}),
      stockItems: JSON.stringify(Array.isArray(b.stockItems) ? b.stockItems.filter(Boolean) : []),
      whatsappAlerts: b.whatsappAlerts !== false,
      departure: JSON.stringify(Array.isArray(b.departure) ? b.departure.filter(Boolean) : []),
      contactName: (b.contactName ?? "").trim() || null,
      contactPhone: (b.contactPhone ?? "").trim() || null,
      contactWhatsapp: (b.contactWhatsapp ?? "").trim() || null,
      isActive: b.isActive !== false,
    };

    const config = await db.housekeeperConfig.upsert({
      where: { householdId },
      update: data,
      create: {
        ...data,
        householdId,
        qrSlug: `menage-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
      },
    });

    return NextResponse.json({ success: true, config: serializeConfig(config) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER CONFIG] PUT :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
