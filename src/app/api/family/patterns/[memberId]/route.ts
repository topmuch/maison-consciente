import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  detectAndUpdatePatterns,
  getPatterns,
  getThresholds,
  type TypicalPatterns,
  type AlertThresholds,
} from "@/lib/family-detection";
import { getAuthUser } from "@/lib/server-auth";
import { randomUUID } from "crypto";

/* ═══════════════════════════════════════════════════════
   FAMILY PATTERNS API — Habitudes d'un membre

   GET   /api/family/patterns/[memberId]  — analyse + patterns
   PATCH /api/family/patterns/[memberId]  — édition manuelle
           body: { typicalPatterns?, alertThresholds?, regenerateQr? }
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ memberId: string }> }) {
  try {
    const { householdId } = await getAuthUser();
    const { memberId } = await params;

    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, householdId },
      include: { memberScans: { orderBy: { createdAt: "desc" }, take: 5, include: { zone: { select: { name: true } } } } },
    });
    if (!member) {
      return NextResponse.json({ success: false, error: "Membre introuvable" }, { status: 404 });
    }

    const analysis = await detectAndUpdatePatterns(memberId);
    const fresh = await prisma.familyMember.findUnique({ where: { id: memberId } });

    return NextResponse.json({
      success: true,
      analysis,
      typicalPatterns: getPatterns(fresh ?? member),
      alertThresholds: getThresholds(member),
      hasQrToken: Boolean(fresh?.scanQrToken),
      email: fresh?.email ?? null,
      notifyMode: fresh?.notifyMode ?? "none",
      recentScans: member.memberScans.map((s) => ({
        id: s.id,
        zoneName: s.zone.name,
        source: s.source,
        message: s.message,
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[FamilyPatterns] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ memberId: string }> }) {
  try {
    const { householdId } = await getAuthUser();
    const { memberId } = await params;
    const body = await req.json();
    const { typicalPatterns, alertThresholds, regenerateQr, email, notifyMode } = body as {
      typicalPatterns?: TypicalPatterns;
      alertThresholds?: AlertThresholds;
      regenerateQr?: boolean;
      email?: string | null;
      notifyMode?: "all" | "summary" | "none";
    };

    const member = await prisma.familyMember.findFirst({ where: { id: memberId, householdId } });
    if (!member) {
      return NextResponse.json({ success: false, error: "Membre introuvable" }, { status: 404 });
    }

    const data: Record<string, unknown> = {};

    if (typicalPatterns !== undefined) {
      data.typicalPatterns = JSON.stringify(getPatterns({ typicalPatterns: JSON.stringify(typicalPatterns) }));
    }
    if (alertThresholds !== undefined) {
      const t = alertThresholds;
      const safe: AlertThresholds = {
        lateReturnMin: typeof t.lateReturnMin === "number" && t.lateReturnMin >= 15 && t.lateReturnMin <= 720 ? t.lateReturnMin : 120,
        noScanHours: typeof t.noScanHours === "number" && t.noScanHours >= 1 && t.noScanHours <= 12 ? t.noScanHours : 3,
        noCheckInHours: typeof t.noCheckInHours === "number" && t.noCheckInHours >= 6 && t.noCheckInHours <= 72 ? t.noCheckInHours : 24,
        childCheckInBy: typeof t.childCheckInBy === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.childCheckInBy) ? t.childCheckInBy : "17:30",
      };
      data.alertThresholds = JSON.stringify(safe);
    }
    if (regenerateQr === true) {
      data.scanQrToken = `MQLS-${randomUUID()}`;
    }

    // Email du membre + préférences de réception des emails du foyer
    if (email !== undefined) {
      const trimmed = typeof email === "string" ? email.trim() : "";
      if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        return NextResponse.json({ success: false, error: "Adresse email invalide" }, { status: 400 });
      }
      data.email = trimmed || null;
    }
    if (notifyMode !== undefined) {
      data.notifyMode = notifyMode === "all" || notifyMode === "summary" ? notifyMode : "none";
    }

    const updated = await prisma.familyMember.update({ where: { id: member.id }, data });

    return NextResponse.json({
      success: true,
      typicalPatterns: getPatterns(updated),
      alertThresholds: getThresholds(updated),
      hasQrToken: Boolean(updated.scanQrToken),
      scanQrToken: updated.scanQrToken ?? null, // renvoyé uniquement après édition (admin)
      email: updated.email ?? null,
      notifyMode: updated.notifyMode,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[FamilyPatterns] PATCH error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
