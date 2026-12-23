import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold, requireRole } from "@/core/auth/guards";
import { z } from "zod";

/* ═══════════════════════════════════════════════════════════════
   TÂCHES FAMILIALES — répartition « Je prends / Fait » (QR cuisine)

   Demandé par le foyer : une répartition transparente où chaque
   membre peut prendre une tâche (sortir les poubelles, acheter le
   pain, arroser les plantes) et la marquer faite en un tap, pour
   éviter les « qui devait le faire ? ».

   GET    — liste du foyer (dashboard)
   POST   — créer une tâche (owner, superadmin)
   DELETE — supprimer une tâche ?id=… (owner, superadmin)
   ═══════════════════════════════════════════════════════════════ */

const createSchema = z.object({
  title: z.string().trim().min(1, "Titre requis").max(120),
  emoji: z.string().trim().max(8).optional().nullable(),
  frequency: z.enum(["once", "daily", "weekly"]).default("once"),
  dueDate: z.string().datetime().optional().nullable(),
});

export async function GET() {
  try {
    const { householdId } = await requireHousehold();
    const tasks = await db.familyTask.findMany({
      where: { householdId: householdId! },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    });
    return NextResponse.json({ success: true, tasks });
  } catch (error) {
    console.error("[FAMILY-TASKS] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 }
      );
    }
    const task = await db.familyTask.create({
      data: {
        householdId: householdId!,
        title: parsed.data.title,
        emoji: parsed.data.emoji || null,
        frequency: parsed.data.frequency,
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
      },
    });
    return NextResponse.json({ success: true, task });
  } catch (error) {
    console.error("[FAMILY-TASKS] POST error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const id = request.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ success: false, error: "id requis" }, { status: 400 });
    }
    await db.familyTask.deleteMany({ where: { id, householdId: householdId! } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[FAMILY-TASKS] DELETE error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
