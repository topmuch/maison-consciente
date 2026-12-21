import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { emitHouseholdEvent } from "@/lib/household-events";

/* ═══════════════════════════════════════════════════════
   PORTAL EVENTS — Événements du portail QR (public, autorisé
   par zoneSlug comme les autres actions du portail)

   POST { zoneSlug, kind: "panic" | "night_checklist", payload? }
   • panic           → 🚨 email immédiat au foyer
   • night_checklist → 🌙 checklist de nuit cochée sur le QR
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const schema = z.object({
  zoneSlug: z.string().trim().min(1).max(120),
  kind: z.enum(["panic", "night_checklist"]),
  payload: z
    .object({
      memberName: z.string().trim().max(80).optional(),
      items: z
        .object({
          windows: z.boolean().optional(),
          lights: z.boolean().optional(),
          ac: z.boolean().optional(),
          door: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
});

const ITEM_LABELS: Record<string, string> = {
  windows: "Fenêtres fermées",
  lights: "Lumières éteintes",
  ac: "Clim éteinte",
  door: "Porte verrouillée",
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 },
      );
    }
    const { zoneSlug, kind, payload } = parsed.data;

    const zone = await prisma.zone.findUnique({
      where: { qrCode: zoneSlug },
      select: { householdId: true, name: true, household: { select: { name: true } } },
    });
    if (!zone?.householdId) {
      return NextResponse.json({ success: false, error: "QR code non reconnu" }, { status: 404 });
    }
    const householdId = zone.householdId;
    const memberName = payload?.memberName || "";

    // Anti-doublon simple : même type < 90 s → on ne renvoie pas d'email
    const recent = await prisma.householdEvent.findFirst({
      where: {
        householdId,
        type: kind,
        createdAt: { gt: new Date(Date.now() - 90 * 1000) },
      },
      select: { id: true },
    });

    if (kind === "panic") {
      if (recent) {
        return NextResponse.json({ success: true, deduped: true });
      }
      const who = memberName ? `${memberName} a utilisé le bouton panique` : "Bouton panique activé";
      const res = await emitHouseholdEvent(householdId, "panic", {
        title: `🚨 ${who} — ${zone.name}`,
        lines: [
          `Pièce : ${zone.name}`,
          "Un message WhatsApp pré-rempli (position GPS) est prêt sur le téléphone de la personne.",
          memberName ? `Identité portail : ${memberName}` : "Visiteur non identifié (portail public).",
        ],
        memberName: memberName || undefined,
      });
      return NextResponse.json({ success: true, ...res });
    }

    // night_checklist
    const items = payload?.items ?? {};
    const doneLabels = Object.entries(items)
      .filter(([, v]) => v === true)
      .map(([k]) => ITEM_LABELS[k] ?? k);
    if (doneLabels.length === 0) {
      return NextResponse.json({ success: false, error: "Checklist vide" }, { status: 400 });
    }
    if (recent) {
      return NextResponse.json({ success: true, deduped: true });
    }
    const res = await emitHouseholdEvent(householdId, "night_checklist", {
      title: `🌙 Checklist de nuit vérifiée — ${zone.name}`,
      lines: [
        doneLabels.join(" · "),
        memberName ? `Vérifié par ${memberName}` : "Vérifié depuis le QR",
      ],
      memberName: memberName || undefined,
    });
    return NextResponse.json({ success: true, ...res });
  } catch (err) {
    console.error("[PortalEvents] error:", err);
    return NextResponse.json({ success: false, error: "Erreur serveur" }, { status: 500 });
  }
}
