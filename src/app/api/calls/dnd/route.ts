import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken } from "@/lib/qr-owner";
import { parseDnd, writeDnd, DndConfig, DEFAULT_DND } from "@/lib/quick-messages";

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — NE PAS DÉRANGER

   Chaque membre gère SON mode depuis son QR personnel (/m/<token>) :
     GET  /api/calls/dnd?memberToken=<token> → config actuelle
     POST /api/calls/dnd { memberToken, dnd: { night, meeting, nap } }

   • Mode Nuit (22 h – 7 h)   : seuls les messages URGENT sonnent
   • Mode Réunion             : notifications silencieuses (visuel)
   • Mode Sieste              : notification visuelle uniquement
   • Exception serveur (resolveDelivery) : un ENFANT peut TOUJOURS
     appeler un PARENT — le bypass est appliqué à l'envoi, pas ici.

   Seul le membre lui-même (SON token) peut modifier SA config.
   Rate-limit 60/min/IP.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

/* ═══ GET — config DND du membre (via son QR personnel) ═══ */
export async function GET(req: NextRequest) {
  try {
    const limited = rateLimit(clientIp(req), 60, 60_000);
    if (limited.limited) {
      return fail(429, `Trop de requêtes — réessayez dans ${limited.retryAfter} s`);
    }
    const token = req.nextUrl.searchParams.get("memberToken")?.trim() || "";
    const member = token ? await resolveMemberByToken(token) : null;
    if (!member?.isActive) return fail(401, "QR personnel requis");

    return NextResponse.json({
      success: true,
      dnd: parseDnd(await memberPreferencesOf(member.id)),
      member: { id: member.id, name: member.name, role: member.role },
    });
  } catch (err) {
    console.error("[CallsDnd] GET error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}

/* ═══ POST — mise à jour de la config DND ═══ */
export async function POST(req: NextRequest) {
  try {
    const limited = rateLimit(clientIp(req), 60, 60_000);
    if (limited.limited) {
      return fail(429, `Trop de requêtes — réessayez dans ${limited.retryAfter} s`);
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return fail(400, "Corps de requête JSON invalide");
    }

    const token = typeof body.memberToken === "string" ? body.memberToken.trim() : "";
    const member = token ? await resolveMemberByToken(token) : null;
    if (!member?.isActive) return fail(401, "QR personnel requis");

    const raw = (body.dnd ?? {}) as Record<string, unknown>;
    const dnd: DndConfig = {
      night: Boolean(raw.night),
      meeting: Boolean(raw.meeting),
      nap: Boolean(raw.nap),
    };
    // Cohérence : Nuit + Réunion + Sieste simultanés n'a pas de sens —
    // on garde la priorité Nuit > Sieste > Réunion en désactivant les autres.
    if (dnd.night) dnd.nap = false;
    if (dnd.nap) dnd.meeting = false;

    const current = (await memberPreferencesOf(member.id)) ?? "{}";
    await prisma.familyMember.update({
      where: { id: member.id },
      data: { memberPreferences: writeDnd(current, dnd) },
    });

    return NextResponse.json({ success: true, dnd, dndDefault: DEFAULT_DND });
  } catch (err) {
    console.error("[CallsDnd] POST error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}

/** memberPreferences est exclu du select de resolveMemberByToken — relit la ligne */
async function memberPreferencesOf(memberId: string): Promise<string | null> {
  const row = await prisma.familyMember.findUnique({
    where: { id: memberId },
    select: { memberPreferences: true },
  });
  return row?.memberPreferences ?? null;
}
