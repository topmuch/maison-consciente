/* ═════════════════════════════════════════════════════════
   AGENDA API — modification / suppression d'un événement

   PATCH  /api/agenda/[id]   body: { title?, date?, type?, isRecurring? }
   DELETE /api/agenda/[id]
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

const updateSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  date: z.string().min(4).optional(),
  type: z.enum(["birthday", "holiday", "reminder", "checkout"]).optional(),
  isRecurring: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const existing = await db.calendarEvent.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Événement introuvable" }, { status: 404 });
    }
    const data: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.date !== undefined) {
      const date = new Date(parsed.data.date);
      if (Number.isNaN(date.getTime())) {
        return NextResponse.json({ success: false, error: "Date invalide" }, { status: 400 });
      }
      data.date = date;
    }
    if (parsed.data.type !== undefined) data.type = parsed.data.type;
    if (parsed.data.isRecurring !== undefined) data.isRecurring = parsed.data.isRecurring;
    const event = await db.calendarEvent.update({ where: { id }, data });
    return NextResponse.json({ success: true, event });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[AGENDA] update error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const { id } = await params;
    const existing = await db.calendarEvent.findFirst({ where: { id, householdId } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Événement introuvable" }, { status: 404 });
    }
    await db.calendarEvent.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[AGENDA] delete error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
