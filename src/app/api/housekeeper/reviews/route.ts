import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import {
  PERIOD_MONTH_RE,
  currentPeriodMonth,
  safeParseJson,
  score1to5,
  serializeReview,
} from "@/lib/housekeeper-staff";

/* ═══════════════════════════════════════════════════════
   NOTES DE PERFORMANCE MENSUELLES — staff maison (auth session)

   GET /api/housekeeper/reviews
     → { success, reviews: [...] } toutes les notes du foyer
   GET /api/housekeeper/reviews?staffId=X&periodMonth=YYYY-MM
     → { success, review: {...}|null,
         auto: { daysWorked, tasksDone, issues, arrivalDays, photoCount } }
       auto = calcul automatique depuis les logs du mois
   PUT  /api/housekeeper/reviews
     body: { staffId, periodMonth, rating 1-5, punctuality?, quality?, comment? }
     → upsert (@@unique staffId+periodMonth)
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

/* ── Stats automatiques d'un staff sur un mois, depuis les logs ── */
async function autoStats(householdId: string, staffId: string, periodMonth: string) {
  const [year, month] = periodMonth.split("-").map(Number);
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const end = new Date(year, month, 1, 0, 0, 0, 0);

  const logs = await db.housekeeperLog.findMany({
    where: { householdId, staffId, createdAt: { gte: start, lt: end } },
    orderBy: { createdAt: "asc" },
    select: { type: true, payload: true, createdAt: true },
  });

  const arrivalDaysSet = new Set<string>();
  let tasksDone = 0;
  let issues = 0;
  let photoCount = 0;

  for (const l of logs) {
    if (l.type === "arrival") {
      const y = l.createdAt.getFullYear();
      const m = String(l.createdAt.getMonth() + 1).padStart(2, "0");
      const d = String(l.createdAt.getDate()).padStart(2, "0");
      arrivalDaysSet.add(`${y}-${m}-${d}`);
      continue;
    }
    if (l.type === "task" || l.type === "departure_task") {
      const p = safeParseJson<{ done?: unknown }>(l.payload, {});
      if (p.done !== false) tasksDone += 1;
      continue;
    }
    if (l.type === "issue") {
      issues += 1;
    }
    if (["issue", "done", "photo_before", "photo_after"].includes(l.type)) {
      const p = safeParseJson<{ photos?: unknown }>(l.payload, {});
      if (Array.isArray(p.photos)) photoCount += p.photos.length;
    }
  }

  return {
    daysWorked: arrivalDaysSet.size,
    tasksDone,
    issues,
    arrivalDays: Array.from(arrivalDaysSet).sort(),
    photoCount,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { householdId } = await requireHousehold();
    const staffId = request.nextUrl.searchParams.get("staffId");
    const periodMonth = request.nextUrl.searchParams.get("periodMonth") || currentPeriodMonth();

    /* ── Sans staffId : toutes les notes du foyer (onglet) ── */
    if (!staffId) {
      const reviews = await db.housekeeperReview.findMany({
        where: { householdId },
        orderBy: [{ periodMonth: "desc" }, { updatedAt: "desc" }],
        include: { staff: { select: { name: true, role: true } } },
        take: 200,
      });
      return NextResponse.json({ success: true, reviews: reviews.map(serializeReview) });
    }

    const staff = await db.housekeeperStaff.findFirst({ where: { id: staffId, householdId } });
    if (!staff) {
      return NextResponse.json({ success: false, error: "Personnel introuvable" }, { status: 404 });
    }
    if (!PERIOD_MONTH_RE.test(periodMonth)) {
      return NextResponse.json({ success: false, error: "Mois invalide (format YYYY-MM)" }, { status: 400 });
    }

    const review = await db.housekeeperReview.findUnique({
      where: { staffId_periodMonth: { staffId, periodMonth } },
    });
    const auto = await autoStats(householdId, staffId, periodMonth);

    return NextResponse.json({
      success: true,
      review: review ? serializeReview(review) : null,
      auto,
      periodMonth,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER REVIEWS] GET :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { householdId } = await requireHousehold();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }
    const b = body as {
      staffId?: string;
      periodMonth?: string;
      rating?: unknown;
      punctuality?: unknown;
      quality?: unknown;
      comment?: unknown;
    };

    const staffId = (b.staffId || "").trim();
    const periodMonth = (b.periodMonth || "").trim();
    if (!staffId) {
      return NextResponse.json({ success: false, error: "staffId requis" }, { status: 400 });
    }
    if (!PERIOD_MONTH_RE.test(periodMonth)) {
      return NextResponse.json({ success: false, error: "Mois invalide (format YYYY-MM)" }, { status: 400 });
    }
    const rating = score1to5(b.rating);
    if (rating === null) {
      return NextResponse.json({ success: false, error: "Note globale requise (1 à 5 étoiles)" }, { status: 400 });
    }
    const punctuality = b.punctuality == null ? null : score1to5(b.punctuality);
    const quality = b.quality == null ? null : score1to5(b.quality);
    if ((b.punctuality != null && punctuality === null) || (b.quality != null && quality === null)) {
      return NextResponse.json({ success: false, error: "Notes intermédiaires invalides (1 à 5)" }, { status: 400 });
    }
    const comment = typeof b.comment === "string" ? b.comment.trim().slice(0, 1000) || null : null;

    const staff = await db.housekeeperStaff.findFirst({ where: { id: staffId, householdId } });
    if (!staff) {
      return NextResponse.json({ success: false, error: "Personnel introuvable" }, { status: 404 });
    }

    const review = await db.housekeeperReview.upsert({
      where: { staffId_periodMonth: { staffId, periodMonth } },
      update: { rating, punctuality, quality, comment },
      create: { householdId, staffId, periodMonth, rating, punctuality, quality, comment },
    });

    return NextResponse.json({ success: true, review: serializeReview(review) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER REVIEWS] PUT :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
