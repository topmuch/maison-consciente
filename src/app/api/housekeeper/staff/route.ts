import { NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import {
  HOUSEKEEPER_ROLES,
  HOUSEKEEPER_ROLE_LABELS,
  isHousekeeperRole,
  newBadgeToken,
  serializeStaff,
} from "@/lib/housekeeper-staff";

/* ═══════════════════════════════════════════════════════
   STAFF MAISON — liste + création (dashboard, auth session)

   GET  /api/housekeeper/staff
     → { success, staff: [{ id, name, phone, role, roleLabel,
         badgeToken, isActive, stats: { daysWorked30d, lastVisit } }] }
       stats calculées depuis les logs « arrival » (30 derniers
       jours + dernière visite).
   POST /api/housekeeper/staff  { name, phone?, role? }
     → crée le staff avec badgeToken « HKST-<uuid> »
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { householdId } = await requireHousehold();

    const staff = await db.housekeeperStaff.findMany({
      where: { householdId },
      orderBy: { createdAt: "asc" },
    });

    /* ── Stats par staff : jours travaillés 30 j + dernière visite ── */
    const arrivalLogs = await db.housekeeperLog.findMany({
      where: { householdId, staffId: { not: null }, type: "arrival" },
      orderBy: { createdAt: "desc" },
      select: { staffId: true, createdAt: true },
      take: 5000,
    });

    const since30 = new Date();
    since30.setDate(since30.getDate() - 30);
    since30.setHours(0, 0, 0, 0);

    const days30ByStaff = new Map<string, Set<string>>();
    const lastVisitByStaff = new Map<string, Date>();
    for (const l of arrivalLogs) {
      if (!l.staffId) continue;
      // jour local « YYYY-MM-DD »
      const y = l.createdAt.getFullYear();
      const m = String(l.createdAt.getMonth() + 1).padStart(2, "0");
      const d = String(l.createdAt.getDate()).padStart(2, "0");
      const day = `${y}-${m}-${d}`;
      if (!lastVisitByStaff.has(l.staffId)) lastVisitByStaff.set(l.staffId, l.createdAt);
      if (l.createdAt >= since30) {
        let set = days30ByStaff.get(l.staffId);
        if (!set) {
          set = new Set<string>();
          days30ByStaff.set(l.staffId, set);
        }
        set.add(day);
      }
    }

    return NextResponse.json({
      success: true,
      roles: HOUSEKEEPER_ROLES,
      roleLabels: HOUSEKEEPER_ROLE_LABELS,
      staff: staff.map((s) =>
        serializeStaff({
          ...s,
          stats: {
            daysWorked30d: days30ByStaff.get(s.id)?.size ?? 0,
            lastVisit: lastVisitByStaff.get(s.id)?.toISOString() ?? null,
          },
        }),
      ),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER STAFF] GET :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { householdId } = await requireHousehold();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }
    const b = body as { name?: string; phone?: string; role?: string };

    const name = (b.name || "").trim();
    if (!name || name.length > 80) {
      return NextResponse.json({ success: false, error: "Nom du personnel requis (80 car. max)" }, { status: 400 });
    }
    const role = isHousekeeperRole(b.role) ? b.role : "menage";
    const phone = (b.phone || "").trim() || null;

    const created = await db.housekeeperStaff.create({
      data: {
        householdId,
        name,
        phone,
        role,
        badgeToken: newBadgeToken(),
      },
    });

    return NextResponse.json({ success: true, staff: serializeStaff(created) }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER STAFF] POST :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
