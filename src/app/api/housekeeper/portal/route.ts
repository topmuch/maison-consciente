import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { emitHouseholdEvent } from "@/lib/household-events";

/* ═══════════════════════════════════════════════════════
   QR FEMME DE MÉNAGE — Portail public (page /menage/[slug])

   GET  /api/housekeeper/portal?slug=menage-xxxx
     → config publique + état du jour (pointage, tâches,
       alertes stocks, anomalies, checklist de départ)
   POST /api/housekeeper/portal
     body: { slug, action, ...payload }
       action: "arrival" | "departure" | "task" | "supply"
               | "issue" | "done" | "departure_task"
   ═══════════════════════════════════════════════════════ */

const MAX_BODY_BYTES = 12 * 1024 * 1024; // photos compressées côté client

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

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
  let doneAt: string | null = null;
  let donePhotos: string[] = [];

  for (const l of logs) {
    const p = safeParse<Record<string, unknown>>(l.payload, {});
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
      case "done":
        doneAt = l.createdAt.toISOString();
        donePhotos = Array.isArray(p.photos) ? (p.photos as string[]) : [];
        break;
    }
  }
  return { arrivalAt, departureAt, tasks, departureTasks, supplies, issues, doneAt, donePhotos };
}

/* ── GET : portail public ── */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug") || "";
  const config = await findConfigBySlug(slug);
  if (!config || !config.isActive) {
    return NextResponse.json({ success: false, error: "QR introuvable" }, { status: 404 });
  }
  const state = await todayState(config.id, config.householdId);
  return NextResponse.json({
    success: true,
    householdName: config.household.name,
    config: {
      housekeeperName: config.housekeeperName,
      dailyNotes: safeParse<string[]>(config.dailyNotes, []),
      checklist: safeParse<Record<string, string[]>>(config.checklist, {}),
      supplies: safeParse<Record<string, unknown>>(config.supplies, {}),
      stockItems: safeParse<string[]>(config.stockItems, []),
      whatsappAlerts: config.whatsappAlerts,
      departure: safeParse<string[]>(config.departure, []),
      contactName: config.contactName,
      contactPhone: config.contactPhone,
      contactWhatsapp: config.contactWhatsapp,
    },
    today: state,
  });
}

/* ── POST : actions de la femme de ménage ── */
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
  };

  // Sanitize photos (dataURL base64 uniquement, max 4)
  const cleanPhotos = (photos: unknown): string[] =>
    Array.isArray(photos)
      ? (photos as string[])
          .filter((p) => typeof p === "string" && p.startsWith("data:image/"))
          .slice(0, 4)
      : [];

  try {
    switch (action) {
      case "arrival": {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const already = await db.housekeeperLog.findFirst({
          where: { configId: config.id, type: "arrival", createdAt: { gte: start } },
        });
        if (already) {
          return NextResponse.json({ success: true, at: already.createdAt });
        }
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            type: "arrival",
            payload: JSON.stringify({}),
          },
        });
        emitHouseholdEvent(config.householdId, "housekeeper_arrival", {
          title: `🧹 Ménage — ${config.housekeeperName || config.household.name} est arrivée`,
          lines: [`Pointage d'arrivée enregistré à ${log.createdAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`],
        }).catch(() => {});
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      case "departure": {
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            type: "departure",
            payload: JSON.stringify({}),
          },
        });
        emitHouseholdEvent(config.householdId, "housekeeper_departure", {
          title: `🧹 Ménage — ${config.housekeeperName || config.household.name} a terminé`,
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
            type: "task",
            payload: JSON.stringify({ zone: b.zone, task: b.task, done: b.done !== false }),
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
            type: "departure_task",
            payload: JSON.stringify({ task: b.task, done: b.done !== false }),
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
            type: "supply",
            payload: JSON.stringify({ item }),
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
            type: "issue",
            payload: JSON.stringify({ note, photos }),
          },
        });
        emitHouseholdEvent(config.householdId, "housekeeper_alert", {
          title: `🧹 Ménage — anomalie signalée`,
          lines: [
            note ? `Note : ${note}` : "Note : (photos uniquement)",
            `${photos.length} photo${photos.length > 1 ? "s" : ""} jointe${photos.length > 1 ? "s" : ""} (visible dans le dashboard).`,
          ],
        }).catch(() => {});
        return NextResponse.json({ success: true, at: log.createdAt });
      }
      case "done": {
        const photos = cleanPhotos(b.photos);
        const log = await db.housekeeperLog.create({
          data: {
            householdId: config.householdId,
            configId: config.id,
            type: "done",
            payload: JSON.stringify({ photos }),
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
