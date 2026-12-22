import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { emitHouseholdEvent } from "@/lib/household-events";
import { rateLimit } from "@/lib/rate-limit";
import { passInvalidReason, parseZoneIds } from "@/lib/guest-pass";

/* ═══════════════════════════════════════════════════════
   PASSES INVITÉS TEMPORAIRES — portail PUBLIC par token

   Le token « GPAS-<uuid> » EST l'autorisation (page /g/<token>,
   middleware public). Aucune session requise.

   GET  /api/guest-passes/portal?token=<GPAS-…>
     → 404 explicite si token inconnu / révoqué / expiré ;
       sinon état du pass : foyer, invité, compte à rebours,
       zones autorisées (qrCode/name/icon), journal du jour.
   POST /api/guest-passes/portal { token, action, note? }
       action: "arrival" | "departure" | "note"
     → arrival idempotent par jour (comme le pointage ménage),
       écrit un GuestLog et déclenche les événements foyer
       guest_arrival (email immédiat) / guest_departure (résumé).
       Rate-limit léger par IP + token.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

function loadPass(token: string) {
  if (!token || typeof token !== "string" || token.length > 120) return null;
  return prisma.guestPass.findUnique({
    where: { token },
    include: { household: { select: { id: true, name: true } } },
  });
}

/* Réponse 404 explicite : la page /g/[token] affiche « Ce pass n'est
   plus valable » avec le motif (inconnu / révoqué / expiré). */
function invalidPassResponse(reason: "unknown" | "revoked" | "expired") {
  const messages: Record<typeof reason, string> = {
    unknown: "Ce pass n'existe pas ou a été supprimé",
    revoked: "Ce pass a été révoqué par la famille",
    expired: "Ce pass a expiré — demandez un nouveau QR à la famille",
  };
  return NextResponse.json(
    { success: false, valid: false, reason, error: messages[reason] },
    { status: 404 },
  );
}

/* ── Journal du jour : dérivé des logs (aucun état à réinitialiser) ── */
async function todayJournal(guestPassId: string) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const logs = await prisma.guestLog.findMany({
    where: { guestPassId, createdAt: { gte: start } },
    orderBy: { createdAt: "asc" },
  });

  let arrivalAt: string | null = null;
  let departureAt: string | null = null;
  const notes: Array<{ note: string; at: string }> = [];

  for (const l of logs) {
    if (l.type === "arrival" && !arrivalAt) arrivalAt = l.createdAt.toISOString();
    if (l.type === "departure") departureAt = l.createdAt.toISOString();
    if (l.type === "note") {
      try {
        const p = JSON.parse(l.payload || "{}") as { note?: unknown };
        if (typeof p.note === "string" && p.note.trim()) {
          notes.push({ note: p.note, at: l.createdAt.toISOString() });
        }
      } catch {
        /* payload vide */
      }
    }
  }
  return { arrivalAt, departureAt, notes };
}

/* ── GET : état du pass ── */
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token") || "";
    const pass = await loadPass(token);
    if (!pass) return invalidPassResponse("unknown");

    const reason = passInvalidReason(pass);
    if (reason) return invalidPassResponse(reason);

    // Zones autorisées du foyer (parse JSON + fetch réel, scoping strict)
    const zoneIds = parseZoneIds(pass.allowedZoneIds);
    const zones = zoneIds.length
      ? await prisma.zone.findMany({
          where: { id: { in: zoneIds }, householdId: pass.householdId },
          select: { qrCode: true, name: true, icon: true },
          orderBy: { createdAt: "asc" },
        })
      : [];

    const journal = await todayJournal(pass.id);

    return NextResponse.json({
      success: true,
      valid: true,
      householdName: pass.household.name,
      guest: {
        name: pass.guestName,
        type: pass.guestType,
        company: pass.company,
      },
      expiresAt: pass.expiresAt.toISOString(),
      zones,
      today: journal,
    });
  } catch (err) {
    console.error("[GuestPortal] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

/* ── POST : actions de l'invité ── */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      token?: string;
      action?: string;
      note?: string;
    } | null;
    if (!body || typeof body.token !== "string" || typeof body.action !== "string") {
      return NextResponse.json({ success: false, error: "Requête invalide" }, { status: 400 });
    }

    // Rate-limit léger (IP + token) : 20 actions / minute
    const rl = rateLimit(`guest-portal:${clientIp(req)}:${body.token}`, 20, 60_000);
    if (rl.limited) {
      return NextResponse.json(
        { success: false, error: `Trop de requêtes — réessayez dans ${rl.retryAfter} s` },
        { status: 429 },
      );
    }

    const pass = await loadPass(body.token);
    if (!pass) return invalidPassResponse("unknown");

    const reason = passInvalidReason(pass);
    if (reason) return invalidPassResponse(reason);

    const now = new Date();
    const hhmm = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

    switch (body.action) {
      case "arrival": {
        // Idempotent par jour : un seul pointage d'arrivée par jour et par pass
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const already = await prisma.guestLog.findFirst({
          where: { guestPassId: pass.id, type: "arrival", createdAt: { gte: start } },
        });
        if (already) {
          return NextResponse.json({ success: true, already: true, at: already.createdAt });
        }

        const log = await prisma.guestLog.create({
          data: {
            householdId: pass.householdId,
            guestPassId: pass.id,
            type: "arrival",
            payload: JSON.stringify({ method: "qr" }),
          },
        });

        // Email IMMÉDIAT à la famille (« Ibrahima est entré à 14:32 »)
        emitHouseholdEvent(pass.householdId, "guest_arrival", {
          title: `${pass.guestName} est entré(e) à ${hhmm}`,
          lines: [
            `Arrivée enregistrée à ${hhmm} via son QR invité Maellis.`,
            pass.guestType !== "invite" || pass.company
              ? `Visiteur : ${pass.guestType}${pass.company ? ` (${pass.company})` : ""}`
              : "",
          ].filter(Boolean),
        }).catch(() => {});

        return NextResponse.json({ success: true, at: log.createdAt });
      }

      case "departure": {
        const log = await prisma.guestLog.create({
          data: {
            householdId: pass.householdId,
            guestPassId: pass.id,
            type: "departure",
            payload: JSON.stringify({ method: "qr" }),
          },
        });

        // Inclus au résumé du soir (urgent: false dans EVENT_META)
        emitHouseholdEvent(pass.householdId, "guest_departure", {
          title: `${pass.guestName} est sorti(e) à ${hhmm}`,
          lines: [`Départ enregistré à ${hhmm} via son QR invité Maellis.`],
        }).catch(() => {});

        return NextResponse.json({ success: true, at: log.createdAt });
      }

      case "note": {
        const note = (body.note || "").trim().slice(0, 500);
        if (!note) {
          return NextResponse.json(
            { success: false, error: "La note est vide" },
            { status: 400 },
          );
        }
        const log = await prisma.guestLog.create({
          data: {
            householdId: pass.householdId,
            guestPassId: pass.id,
            type: "note",
            payload: JSON.stringify({ note, method: "qr" }),
          },
        });
        return NextResponse.json({ success: true, at: log.createdAt });
      }

      default:
        return NextResponse.json({ success: false, error: "Action inconnue" }, { status: 400 });
    }
  } catch (err) {
    console.error("[GuestPortal] POST error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
