import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { emitHouseholdEvent } from "@/lib/household-events";
import {
  activeStaffList,
  cleanPhotoList,
  resolveStaffByToken,
  safeParseJson,
} from "@/lib/housekeeper-staff";

/* ═══════════════════════════════════════════════════════
   QR FEMME DE MÉNAGE — Portail public (page /menage/[slug])

   GET  /api/housekeeper/portal?slug=menage-xxxx[&staff=HKST-…]
     → config publique + état du jour (pointage, tâches, alertes
       stocks, anomalies, checklist de départ)
     + identification staff :
       • ?staff=<token valide>  → staff: { id, name, role }
       • ?staff=<token invalide>→ staff: null
       • foyer avec staff actifs non identifié → staffRequired: true
         + staffList (écran « Qui êtes-vous ? »)
       • foyer sans staff → comportement inchangé (staffRequired: false)
   POST /api/housekeeper/portal
     body: { slug, action, staffToken?, ...payload }
       action: "arrival" | "departure" | "task" | "supply"
               | "issue" | "done" | "departure_task"
               | "photo_before" | "photo_after"   { zone, photos[] }
               | "identify_staff"                  { staffToken }
     → chaque action attribue staffId + payload.staffName si le
       badge fourni est valide (actif + foyer du QR).
   ═══════════════════════════════════════════════════════ */

const MAX_BODY_BYTES = 12 * 1024 * 1024; // photos compressées côté client

async function findConfigBySlug(slug: string) {
  if (!slug || typeof slug !== "string") return null;
  return db.housekeeperConfig.findUnique({
    where: { qrSlug: slug },
    include: { household: { select: { name: true } } },
  });
}

/* ── État du jour : dérivé des logs (aucun état à réinitialiser) ── */
async function todayState(configId: string, householdId: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const logs = await db.housekeeperLog.findMany({
    where: { householdId, configId, createdAt: { gte: start } },
    orderBy: { createdAt: "asc" },
  });

  let arrivalAt: string | null = null;
  let departureAt: string | null = null;
  const tasks: Record<string, boolean> = {};
  const departureTasks: Record<string, boolean> = {};
  const supplies: Array<{ item: string; at: string }> = [];
  const issues: Array<{ note: string; photos: string[]; at: string }> = [];
  const zonePhotos: Array<{ zone: string; phase: "avant" | "apres"; photos: string[]; at: string }> = [];
  let doneAt: string | null = null;
  let donePhotos: string[] = [];

  for (const l of logs) {
    const p = safeParseJson<Record<string, unknown>>(l.payload, {});
    switch (l.type) {
      case "arrival":
        if (!arrivalAt) arrivalAt = l.createdAt.toISOString();
        break;
      case "departure":
        departureAt = l.createdAt.toISOString();
        break;
      case "task": {
        const key = `${p.zone || ""}::${p.task || ""}`;
        if (key !== "::") tasks[key] = p.done !== false;
        break;
      }
      case "departure_task": {
        const task = String(p.task || "");
        if (task) departureTasks[task] = p.done !== false;
        break;
      }
      case "supply":
        supplies.push({ item: String(p.item || "?"), at: l.createdAt.toISOString() });
        break;
      case "issue":
        issues.push({
          note: String(p.note || ""),
          photos: Array.isArray(p.photos) ? (p.photos as string[]) : [],
          at: l.createdAt.toISOString(),
        });
        break;
      case "photo_before":
      case "photo_after":
        zonePhotos.push({
          zone: String(p.zone || ""),
          phase: l.type === "photo_before" ? "avant" : "apres",
          photos: Array.isArray(p.photos) ? (p.photos as string[]) : [],
          at: l.createdAt.toISOString(),
        });
        break;
      case "done":
        doneAt = l.createdAt.toISOString();
        donePhotos = Array.isArray(p.photos) ? (p.photos as string[]) : [];
        break;
    }
  }
  return {
    arrivalAt,
    departureAt,
    tasks,
    departureTasks,
    supplies,
    issues,
    zonePhotos,
    doneAt,
    donePhotos,
  };
}

/* ── GET : portail public ── */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug") || "";
  const staffParam = request.nextUrl.searchParams.get("staff");
  const config = await findConfigBySlug(slug);
  if (!config || !config.isActive) {
    return NextResponse.json({ success: false, error: "QR introuvable" }, { status: 404 });
  }

  /* ── Identification staff (badge QR ou localStorage du téléphone) ── */
  const staff = await resolveStaffByToken(config.householdId, staffParam);
  let staffRequired = false;
  let staffList: Array<{ id: string; name: string; role: string; badgeToken: string }> = [];
  if (!staff) {
    const actives = await activeStaffList(config.householdId);
    if (actives.length > 0) {
      staffRequired = true;
      staffList = actives;
    }
  }

  const state = await todayState(config.id, config.householdId);
  return NextResponse.json({
    success: true,
    householdName: config.household.name,
    config: {
      housekeeperName: config.housekeeperName,
      dailyNotes: safeParseJson<string[]>(config.dailyNotes, []),
      checklist: safeParseJson<Record<string, string[]>>(config.checklist, {}),
      supplies: safeParseJson<Record<string, unknown>>(config.supplies, {}),
      stockItems: safeParseJson<string[]>(config.stockItems, []),
      whatsappAlerts: config.whatsappAlerts,
      departure: safeParseJson<string[]>(config.departure, []),
      contactName: config.contactName,
      contactPhone: config.contactPhone,
      contactWhatsapp: config.contactWhatsapp,
    },
    today: state,
    staff: staff ? { id: staff.id, name: staff.name, role: staff.role } : null,
    staffRequired,
    staffList,
  });
}

/* ── POST : actions de la femme de ménage / du staff maison ── */
export async function POST(request: NextRequest) {
  const contentLength = request.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: "Photos trop lourdes" }, { status: 413 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
  }
  const { slug, action } = body as { slug?: string; action?: string };
  const config = await findConfigBySlug(slug || "");
  if (!config || !config.isActive) {
    return NextResponse.json({ success: false, error: "QR introuvable" }, { status: 404 });
  }

  const b = body as {
    zone?: string;
    task?: string;
    done?: boolean;
    item?: string;
    note?: string;
    photos?: string[];
    staffToken?: string;
  };

  /* ── Staff identifié par badge (optionnel sur chaque action) ── */
  const staff = await resolveStaffByToken(config.householdId, b.staffToken);
  const staffId = staff?.id ?? null;
  const staffPayload = () => (staff ? { staffName: staff.name } : {});

  // Sanitize photos (dataURL base64 uniquement, max 4)
  const cleanPhotos = (photos: unknown): string[] => cleanPhotoList(photos, 4);

  try {
    switch (action) {
      case "identify_staff": {
        if (!staff) {
          return NextResponse.json(
            { success: false, error: "Badge invalide ou révoqué", staff: null },
            { status: 404 },
          );
        }
        return NextResponse.json({
          success: true,
          staff: { id: staff.id, name: staff.name, role: staff.role },
        });
      }
      case "arrival": {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        // Idempotence journalière : par staff quand un badge est fourni,
        // globale sinon (rétrocompatible foyer sans staff).
        const already = await db.housekeeperLog.findFirst({
          where: {
            configId: config.id,
            type: "arrival",
            createdAt: { gte: start },
            ...(staffId ? { staffId } : {}),
          },
        });
        if (already) {
          return NextResponse.json({ success: true, at: already.createdAt });
        }
        const who = staff?.name || config.housekeeperName || config.household.name;
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "arrival",
            payload: JSON.stringify({ ...staffPayload() }),
          },
        });
        emitHouseholdEvent(config.householdId, "housekeeper_arrival", {
          title: `🧹 Ménage — ${who} est arrivé(e)`,
          lines: [`Pointage d'arrivée enregistré à ${log.createdAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`],
        }).catch(() => {});
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      case "departure": {
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "departure",
            payload: JSON.stringify({ ...staffPayload() }),
          },
        });
        const who = staff?.name || config.housekeeperName || config.household.name;
        emitHouseholdEvent(config.householdId, "housekeeper_departure", {
          title: `🧹 Ménage — ${who} a terminé`,
          lines: [`Pointage de départ enregistré à ${log.createdAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`],
        }).catch(() => {});
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      case "task": {
        if (!b.zone || !b.task) {
          return NextResponse.json({ success: false, error: "Tâche invalide" }, { status: 400 });
        }
        await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "task",
            payload: JSON.stringify({ zone: b.zone, task: b.task, done: b.done !== false, ...staffPayload() }),
          },
        });
        return NextResponse.json({ success: true });
      }
      case "departure_task": {
        if (!b.task) {
          return NextResponse.json({ success: false, error: "Tâche invalide" }, { status: 400 });
        }
        await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "departure_task",
            payload: JSON.stringify({ task: b.task, done: b.done !== false, ...staffPayload() }),
          },
        });
        return NextResponse.json({ success: true });
      }
      case "supply": {
        const item = (b.item || "").trim();
        if (!item) {
          return NextResponse.json({ success: false, error: "Produit invalide" }, { status: 400 });
        }
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "supply",
            payload: JSON.stringify({ item, ...staffPayload() }),
          },
        });
        // Ajout automatique à la liste de courses active du foyer
        let addedToList = false;
        try {
          const activeList = await db.shoppingList.findFirst({
            where: { householdId: config.householdId, status: "active" },
            orderBy: { startedAt: "desc" },
          });
          if (activeList) {
            await db.shoppingListItem.create({
              data: {
                householdId: config.householdId,
                listId: activeList.id,
                productName: item,
                quantity: 1,
                unit: "pièce",
                category: "hygiène",
                suggestedBy: "voice",
                notes: "Signalé via QR Femme de ménage",
              },
            });
            addedToList = true;
          }
        } catch (listErr) {
          console.error("[HOUSEKEEPER PORTAL] Ajout liste de courses :", listErr);
        }
        return NextResponse.json({
          success: true,
          at: log.createdAt,
          addedToList,
          whatsapp: config.whatsappAlerts ? config.contactWhatsapp : null,
          contactWhatsapp: config.contactWhatsapp,
        });
      }
      case "issue": {
        const note = (b.note || "").trim();
        const photos = cleanPhotos(b.photos);
        if (!note && photos.length === 0) {
          return NextResponse.json({ success: false, error: "Signalement vide" }, { status: 400 });
        }
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "issue",
            payload: JSON.stringify({ note, photos, ...staffPayload() }),
          },
        });
        emitHouseholdEvent(config.householdId, "housekeeper_alert", {
          title: `🧹 Ménage — anomalie signalée${staff ? ` par ${staff.name}` : ""}`,
          lines: [
            note ? `Note : ${note}` : "Note : (photos uniquement)",
            `${photos.length} photo${photos.length > 1 ? "s" : ""} jointe${photos.length > 1 ? "s" : ""} (visible dans le dashboard).`,
          ],
        }).catch(() => {});
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      case "photo_before":
      case "photo_after": {
        const zone = (b.zone || "").trim();
        const photos = cleanPhotos(b.photos);
        if (!zone) {
          return NextResponse.json({ success: false, error: "Zone requise" }, { status: 400 });
        }
        if (photos.length === 0) {
          return NextResponse.json({ success: false, error: "Photo requise" }, { status: 400 });
        }
        const phase = action === "photo_before" ? "avant" : "apres";
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: action,
            payload: JSON.stringify({ zone, phase, photos, ...staffPayload() }),
          },
        });
        return NextResponse.json({ success: true, at: log.createdAt, phase, zone });
      }
      case "done": {
        const photos = cleanPhotos(b.photos);
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            staffId,
            type: "done",
            payload: JSON.stringify({ photos, ...staffPayload() }),
          },
        });
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      default:
        return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
    }
  } catch (err) {
    console.error("[HOUSEKEEPER PORTAL] POST :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
