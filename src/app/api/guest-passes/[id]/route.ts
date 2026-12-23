import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";
import { serializePass } from "@/lib/guest-pass";

/* ═══════════════════════════════════════════════════════
   PASSES INVITÉS TEMPORAIRES — action sur un pass (auth session)

   PATCH  /api/guest-passes/:id  { action: "revoke" }
          → pose revokedAt (idempotent).
          { action: "extend", hours: N }
          → prolonge expiresAt d'une passe non révoquée
            (base = max(maintenant, expiresAt)).
   DELETE /api/guest-passes/:id
          → supprime le pass (les GuestLog sont supprimés en
            cascade par la base).
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const MAX_EXTEND_HOURS = 336; // 14 jours max par prolongation

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await getAuthUser();
    const { id } = await params;

    const pass = await prisma.guestPass.findFirst({ where: { id, householdId } });
    if (!pass) {
      return NextResponse.json({ success: false, error: "Pass introuvable" }, { status: 404 });
    }

    const body = (await req.json().catch(() => null)) as {
      action?: string;
      hours?: number;
    } | null;
    if (!body || typeof body.action !== "string") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }

    if (body.action === "revoke") {
      if (!pass.revokedAt) {
        const updated = await prisma.guestPass.update({
          where: { id: pass.id },
          data: { revokedAt: new Date() },
        });
        return NextResponse.json({ success: true, pass: serializePass(updated) });
      }
      // Déjà révoqué — idempotent
      return NextResponse.json({ success: true, pass: serializePass(pass) });
    }

    if (body.action === "extend") {
      if (pass.revokedAt) {
        return NextResponse.json(
          { success: false, error: "Pass révoqué — la prolongation est impossible" },
          { status: 400 },
        );
      }
      const hours = Number(body.hours);
      if (!Number.isFinite(hours) || hours < 1 || hours > MAX_EXTEND_HOURS) {
        return NextResponse.json(
          { success: false, error: `Durée invalide — entre 1 et ${MAX_EXTEND_HOURS} heures` },
          { status: 400 },
        );
      }
      // Base = maintenant si le pass a déjà expiré, sinon l'échéance actuelle
      const base = Math.max(Date.now(), pass.expiresAt.getTime());
      const updated = await prisma.guestPass.update({
        where: { id: pass.id },
        data: { expiresAt: new Date(base + hours * 3600_000) },
      });
      return NextResponse.json({ success: true, pass: serializePass(updated) });
    }

    return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[GuestPasses] PATCH error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { householdId } = await getAuthUser();
    const { id } = await params;

    const pass = await prisma.guestPass.findFirst({ where: { id, householdId } });
    if (!pass) {
      return NextResponse.json({ success: false, error: "Pass introuvable" }, { status: 404 });
    }

    await prisma.guestPass.delete({ where: { id: pass.id } });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[GuestPasses] DELETE error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
