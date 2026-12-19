import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   FAMILY SCANS API — Journal d'activité (historique filtrable)

   GET /api/family/scans?memberId=&zoneId=&from=&to=&take=&skip=

   Qui, quand, quelle pièce, quel message.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const sp = req.nextUrl.searchParams;

    const memberId = sp.get("memberId") || undefined;
    const zoneId = sp.get("zoneId") || undefined;
    const from = sp.get("from") ? new Date(sp.get("from") as string) : undefined;
    const to = sp.get("to") ? new Date(sp.get("to") as string) : undefined;
    const take = Math.min(Math.max(parseInt(sp.get("take") ?? "50", 10) || 50, 1), 200);
    const skip = Math.max(parseInt(sp.get("skip") ?? "0", 10) || 0, 0);

    const where: Record<string, unknown> = { householdId };
    if (memberId) where.memberId = memberId;
    if (zoneId) where.zoneId = zoneId;
    if (from || to) {
      where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
    }

    const [scans, total] = await Promise.all([
      prisma.memberScan.findMany({
        where: where as never,
        orderBy: { createdAt: "desc" },
        take,
        skip,
        include: {
          member: { select: { name: true, avatarColor: true, role: true } },
          zone: { select: { name: true, icon: true } },
        },
      }),
      prisma.memberScan.count({ where: where as never }),
    ]);

    return NextResponse.json({
      success: true,
      total,
      scans: scans.map((s) => ({
        id: s.id,
        memberName: s.member.name,
        memberColor: s.member.avatarColor,
        memberRole: s.member.role,
        zoneName: s.zone.name,
        zoneIcon: s.zone.icon,
        source: s.source,
        message: s.message,
        createdAt: s.createdAt,
      })),
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[FamilyScans] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
