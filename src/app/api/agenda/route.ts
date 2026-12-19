/* ═════════════════════════════════════════════════════════
   AGENDA API — événements & anniversaires (module Dashboard)

   GET    /api/agenda    → prochains événements (60 jours) + anniversaires famille
   POST   /api/agenda    → { title, date, type?, isRecurring? }
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  title: z.string().trim().min(1, "Titre requis").max(120),
  date: z.string().min(4, "Date requise"), // ISO ou AAAA-MM-JJ
  type: z.enum(["birthday", "holiday", "reminder", "checkout"]).optional(),
  isRecurring: z.boolean().optional(),
});

export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const now = new Date();
    const horizon = new Date(now.getTime() + 60 * 86400000);
    const events = await db.calendarEvent.findMany({
      where: { householdId, date: { gte: new Date(now.getTime() - 86400000) } },
      orderBy: { date: "asc" },
      take: 40,
    });
    // Anniversaires des membres (birthDate) — les 60 prochains jours
    const members = await db.familyMember.findMany({
      where: { householdId, isActive: true, birthDate: { not: null } },
      select: { id: true, name: true, birthDate: true, avatarColor: true },
    });
    const birthdays = members
      .map((m) => {
        const bd = m.birthDate as Date;
        const next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate());
        if (next.getTime() < now.getTime() - 86400000) next.setFullYear(next.getFullYear() + 1);
        const days = Math.ceil((next.getTime() - now.getTime()) / 86400000);
        const age = next.getFullYear() - bd.getFullYear();
        return {
          id: m.id,
          name: m.name,
          avatarColor: m.avatarColor,
          date: next.toISOString(),
          turningAge: age,
          inDays: days,
        };
      })
      .filter((b) => b.inDays <= 60)
      .sort((a, b) => a.inDays - b.inDays);

    return NextResponse.json({
      success: true,
      events: events.filter((e) => e.date <= horizon),
      birthdays,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[AGENDA] list error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = createSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const date = new Date(parsed.data.date);
    if (Number.isNaN(date.getTime())) {
      return NextResponse.json({ success: false, error: "Date invalide" }, { status: 400 });
    }
    const event = await db.calendarEvent.create({
      data: {
        householdId,
        title: parsed.data.title,
        date,
        type: parsed.data.type ?? "reminder",
        isRecurring: parsed.data.isRecurring ?? false,
      },
    });
    return NextResponse.json({ success: true, event }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[AGENDA] create error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
