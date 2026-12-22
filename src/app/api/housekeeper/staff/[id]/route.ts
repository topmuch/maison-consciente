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
   STAFF MAISON — modification / badge (dashboard, auth session)

   PATCH /api/housekeeper/staff/[id]
     body: { action: "update",     name?, phone?, role? }
         | { action: "revoke" }      → isActive=false (badge invalidé)
         | { action: "reactivate" }  → isActive=true
         | { action: "regenerate" }  → nouveau badgeToken
   DELETE /api/housekeeper/staff/[id]
     → suppression (logs → staffId=null via SetNull, notes en cascade)
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function findStaff(householdId: string, id: string) {
  return db.housekeeperStaff.findFirst({ where: { id, householdId } });
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { householdId } = await requireHousehold();
    const { id } = await params;
    const staff = await findStaff(householdId, id);
    if (!staff) {
      return NextResponse.json({ success: false, error: "Personnel introuvable" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }
    const { action } = body as { action?: string };

    switch (action) {
      case "update": {
        const b = body as { name?: string; phone?: string; role?: string };
        const data: { name?: string; phone: string | null; role?: string } = {
          phone: (b.phone || "").trim() || null,
        };
        if (b.name !== undefined) {
          const name = b.name.trim();
          if (!name || name.length > 80) {
            return NextResponse.json({ success: false, error: "Nom invalide (80 car. max)" }, { status: 400 });
          }
          data.name = name;
        }
        if (b.role !== undefined) {
          if (!isHousekeeperRole(b.role)) {
            return NextResponse.json(
              { success: false, error: `Rôle invalide (${HOUSEKEEPER_ROLES.join(", ")})` },
              { status: 400 },
            );
          }
          data.role = b.role;
        }
        const updated = await db.housekeeperStaff.update({ where: { id: staff.id }, data });
        return NextResponse.json({ success: true, staff: serializeStaff(updated) });
      }
      case "revoke": {
        const updated = await db.housekeeperStaff.update({
          where: { id: staff.id },
          data: { isActive: false },
        });
        return NextResponse.json({ success: true, staff: serializeStaff(updated) });
      }
      case "reactivate": {
        const updated = await db.housekeeperStaff.update({
          where: { id: staff.id },
          data: { isActive: true },
        });
        return NextResponse.json({ success: true, staff: serializeStaff(updated) });
      }
      case "regenerate": {
        const updated = await db.housekeeperStaff.update({
          where: { id: staff.id },
          data: { badgeToken: newBadgeToken() },
        });
        return NextResponse.json({ success: true, staff: serializeStaff(updated) });
      }
      default:
        return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER STAFF] PATCH :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { householdId } = await requireHousehold();
    const { id } = await params;
    const staff = await findStaff(householdId, id);
    if (!staff) {
      return NextResponse.json({ success: false, error: "Personnel introuvable" }, { status: 404 });
    }
    await db.housekeeperStaff.delete({ where: { id: staff.id } });
    return NextResponse.json({ success: true, deletedId: staff.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur";
    if (msg === "UNAUTHORIZED" || msg === "NO_HOUSEHOLD") {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[HOUSEKEEPER STAFF] DELETE :", err);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
