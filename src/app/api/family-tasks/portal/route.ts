import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { z } from "zod";

/* ═══════════════════════════════════════════════════════════════
   TÂCHES FAMILIALES — PORTAIL QR (public, autorisé par zoneSlug)

   Même modèle de confiance que /api/scan-actions : le slug du QR
   physique autorise les actions anonymes des membres de la famille.

   POST { action, zoneSlug, taskId?, memberId?, memberName? } :
   • list    — tâches ouvertes du foyer (pour l'onglet Tâches QR cuisine)
   • claim   — « Je prends » : taskId + identité du membre
   • unclaim — libérer la tâche (annuler la prise)
   • done    — « Fait » en un tap : taskId + nom du membre
   • reset   — remettre une tâche disponible (blocage)
   ═══════════════════════════════════════════════════════════════ */

const actionSchema = z.object({
  action: z.enum(["list", "claim", "unclaim", "done", "reset"]),
  zoneSlug: z.string().trim().min(1).max(120),
  taskId: z.string().trim().max(60).optional(),
  memberId: z.string().trim().max(60).optional(),
  memberName: z.string().trim().max(60).optional(),
});

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 }
      );
    }
    const { action, zoneSlug, taskId, memberId, memberName } = parsed.data;

    const zone = await db.zone.findUnique({
      where: { qrCode: zoneSlug },
      select: { householdId: true },
    });
    if (!zone?.householdId) {
      return NextResponse.json({ success: false, error: "QR code non reconnu" }, { status: 404 });
    }
    const householdId = zone.householdId;

    /* ── LIST ── */
    if (action === "list") {
      const tasks = await db.familyTask.findMany({
        where: { householdId },
        orderBy: [{ doneAt: "asc" }, { createdAt: "desc" }],
        take: 60,
      });
      return NextResponse.json({ success: true, tasks });
    }

    if (!taskId) {
      return NextResponse.json({ success: false, error: "taskId requis" }, { status: 400 });
    }
    const task = await db.familyTask.findFirst({ where: { id: taskId, householdId } });
    if (!task) {
      return NextResponse.json({ success: false, error: "Tâche introuvable" }, { status: 404 });
    }

    /* ── CLAIM — « Je prends » ── */
    if (action === "claim") {
      if (!memberName) {
        return NextResponse.json({ success: false, error: "Indiquez votre nom pour prendre la tâche" }, { status: 400 });
      }
      if (task.claimedById && task.claimedById !== (memberId || memberName)) {
        return NextResponse.json(
          { success: false, error: `Déjà prise par ${task.claimedByName}` },
          { status: 409 }
        );
      }
      const updated = await db.familyTask.update({
        where: { id: task.id },
        data: {
          claimedById: memberId || memberName,
          claimedByName: memberName,
          claimedAt: new Date(),
          doneByName: null,
          doneAt: null,
        },
      });
      return NextResponse.json({ success: true, task: updated });
    }

    /* ── UNCLAIM — libérer ── */
    if (action === "unclaim") {
      const updated = await db.familyTask.update({
        where: { id: task.id },
        data: { claimedById: null, claimedByName: null, claimedAt: null, doneByName: null, doneAt: null },
      });
      return NextResponse.json({ success: true, task: updated });
    }

    /* ── DONE — « Fait » en un tap ── */
    if (action === "done") {
      const who = memberName || task.claimedByName || "Quelqu'un";
      const updated = await db.familyTask.update({
        where: { id: task.id },
        data: { doneByName: who, doneAt: new Date() },
      });
      return NextResponse.json({ success: true, task: updated });
    }

    /* ── RESET — remettre disponible ── */
    const updated = await db.familyTask.update({
      where: { id: task.id },
      data: {
        claimedById: null,
        claimedByName: null,
        claimedAt: null,
        doneByName: null,
        doneAt: null,
      },
    });
    return NextResponse.json({ success: true, task: updated });
  } catch (error) {
    console.error("[FAMILY-TASKS PORTAL] error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
