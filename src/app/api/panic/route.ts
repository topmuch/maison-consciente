import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";

export const dynamic = "force-dynamic";

/* ═══════════════════════════════════════════════════════════════
   MODULE PANIQUE — Dashboard

   Lien entre le bouton panique des QR (Entrée / Chambre) et le foyer :

   GET  → dernières alertes panique (HouseholdEvent type "panic"),
          contacts d'urgence WhatsApp + message pré-rempli actuel.
   POST → enregistre le message d'urgence pré-rempli (stocké dans
          Household.settings JSON « panicMessage ») ; le bouton panique
          des portails l'utilise comme 1ʳᵉ ligne du message WhatsApp.

   Les contacts eux-mêmes sont gérés via /api/life-hub (save-contact /
   delete-contact) — le module Panique les réutilise pour rester la
   même source de vérité que Vie pratique → Urgence.
   ═══════════════════════════════════════════════════════════════ */

const postSchema = z.object({
  panicMessage: z.string().trim().max(300).nullable(),
});

interface PanicEventDto {
  id: string;
  title: string;
  lines: string[];
  memberName: string | null;
  createdAt: string;
}

function parseSettings(raw: string | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const [events, contacts, household] = await Promise.all([
      db.householdEvent
        .findMany({
          where: { householdId, type: "panic" },
          orderBy: { createdAt: "desc" },
          take: 30,
          select: { id: true, title: true, body: true, createdAt: true },
        })
        .catch(() => []),
      db.emergencyContact
        .findMany({ where: { householdId }, orderBy: { createdAt: "asc" } })
        .catch(() => []),
      db.household
        .findUnique({ where: { id: householdId }, select: { name: true, settings: true } })
        .catch(() => null),
    ]);

    const settings = parseSettings(household?.settings);
    const panicMessage = typeof settings.panicMessage === "string" ? settings.panicMessage : null;

    const eventDtos: PanicEventDto[] = events.map((e) => {
      const body = (e.body && typeof e.body === "object" ? e.body : {}) as {
        lines?: unknown;
        memberName?: unknown;
      };
      return {
        id: e.id,
        title: e.title,
        lines: Array.isArray(body.lines) ? (body.lines as string[]).map(String) : [],
        memberName: typeof body.memberName === "string" ? body.memberName : null,
        createdAt: e.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      success: true,
      householdName: household?.name ?? null,
      panicMessage,
      contacts,
      events: eventDtos,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[PANIC] GET error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const parsed = postSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Message invalide (max 300 caractères)" },
        { status: 400 }
      );
    }

    const household = await db.household
      .findUnique({ where: { id: householdId }, select: { settings: true } })
      .catch(() => null);
    const settings = parseSettings(household?.settings);

    const msg = parsed.data.panicMessage;
    if (msg && msg.length > 0) {
      settings.panicMessage = msg;
    } else {
      delete settings.panicMessage; // retour au message par défaut
    }

    await db.household.update({
      where: { id: householdId },
      data: { settings: JSON.stringify(settings) },
    });

    return NextResponse.json({ success: true, panicMessage: msg || null });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[PANIC] POST error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
