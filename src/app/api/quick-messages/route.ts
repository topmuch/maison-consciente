import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken } from "@/lib/qr-owner";
import {
  CALL_CATEGORIES,
  DEFAULT_QUICK_MESSAGES,
  CallCategoryId,
} from "@/lib/quick-messages";

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — MESSAGES RAPIDES PERSONNALISÉS

   GET  /api/quick-messages?zoneSlug=<slug>|memberToken=<token>
        → list : défauts (5 catégories, lib/quick-messages.ts) +
          messages personnalisés du foyer (Prisma QuickMessage)
        → stats : usage réel 30 j (dérivé des InternalCall)

   POST /api/quick-messages { zoneSlug?|memberToken?, action, ... }
     create { category, text, icon? }  → ajouter un message du foyer
     update { id, text?, icon?, category? } → modifier
     delete { id }                     → supprimer

   Les défauts ne sont PAS modifiables (isDefault — ils vivent dans
   la lib et restent disponibles pour tous les foyers).
   Rate-limit 60/min/IP ; le token EST le portail.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const CATEGORIES = ["repas", "maison", "routine", "urgent", "affection"] as const;
const MAX_TEXT_LEN = 120;

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 404 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

async function resolveHousehold(
  zoneSlug: unknown,
  memberToken: unknown
): Promise<string | null> {
  const slug = typeof zoneSlug === "string" ? zoneSlug.trim() : "";
  if (slug) {
    const zone = await prisma.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true },
    });
    return zone?.householdId ?? null;
  }
  const token = typeof memberToken === "string" ? memberToken.trim() : "";
  if (token) {
    const member = await resolveMemberByToken(token);
    if (member?.isActive) return member.householdId;
  }
  return null;
}

/* ═══ GET — liste fusionnée (défauts + personnalisés) ou stats ═══ */
export async function GET(req: NextRequest) {
  try {
    const limited = rateLimit(clientIp(req), 60, 60_000);
    if (limited.limited) {
      return fail(429, `Trop de requêtes — réessayez dans ${limited.retryAfter} s`);
    }
    const householdId = await resolveHousehold(
      req.nextUrl.searchParams.get("zoneSlug"),
      req.nextUrl.searchParams.get("memberToken")
    );
    if (!householdId) return fail(401, "QR de zone ou token membre requis");

    if (req.nextUrl.searchParams.get("view") === "stats") {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const byCategory = await prisma.internalCall.groupBy({
        by: ["categoryId"],
        where: { householdId, createdAt: { gte: since } },
        _count: { _all: true },
      });
      return NextResponse.json({
        success: true,
        last30d: byCategory.map((c) => ({
          categoryId: c.categoryId,
          label:
            CALL_CATEGORIES.find((cat) => cat.id === c.categoryId)?.label ?? c.categoryId,
          count: c._count._all,
        })),
      });
    }

    const custom = await prisma.quickMessage.findMany({
      where: { householdId },
      orderBy: [{ category: "asc" }, { createdAt: "desc" }],
    });

    const list = CALL_CATEGORIES.map((cat) => ({
      category: cat.id,
      label: cat.label,
      icon: cat.icon,
      color: cat.color,
      messages: [
        ...(DEFAULT_QUICK_MESSAGES[cat.id as CallCategoryId] ?? []).map((m) => ({
          ...m,
          isCustom: false,
          usageCount: 0,
        })),
        ...custom
          .filter((m) => m.category === cat.id)
          .map((m) => ({
            id: m.id,
            text: m.text,
            icon: m.icon,
            isDefault: false,
            isCustom: true,
            usageCount: m.usageCount,
          })),
      ],
    }));

    return NextResponse.json({ success: true, categories: list });
  } catch (err) {
    console.error("[QuickMessages] GET error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}

/* ═══ POST — CRUD des messages personnalisés du foyer ═══ */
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

    const householdId = await resolveHousehold(body.zoneSlug, body.memberToken);
    if (!householdId) return fail(401, "QR de zone ou token membre requis");

    const action = typeof body.action === "string" ? body.action : "";

    if (action === "create") {
      const category = CATEGORIES.includes(String(body.category) as (typeof CATEGORIES)[number])
        ? String(body.category)
        : null;
      const text = typeof body.text === "string" ? body.text.trim() : "";
      const icon = typeof body.icon === "string" && body.icon.trim() ? body.icon.trim().slice(0, 4) : "🔔";
      if (!category) return fail(400, "Catégorie invalide (repas/maison/routine/urgent/affection)");
      if (!text) return fail(400, "Texte du message vide");
      if (text.length > MAX_TEXT_LEN) {
        return fail(400, `Message trop long (${text.length}/${MAX_TEXT_LEN} caractères)`);
      }
      const count = await prisma.quickMessage.count({ where: { householdId } });
      if (count >= 30) {
        return fail(400, "Maximum de 30 messages personnalisés atteint — supprimez-en un");
      }
      const created = await prisma.quickMessage.create({
        data: { householdId, category, text, icon },
      });
      return NextResponse.json({ success: true, message: created });
    }

    if (action === "update") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id) return fail(400, "id requis");
      const existing = await prisma.quickMessage.findFirst({ where: { id, householdId } });
      if (!existing) return fail(404, "Message personnalisé introuvable");
      const text = typeof body.text === "string" && body.text.trim() ? body.text.trim() : existing.text;
      if (text.length > MAX_TEXT_LEN) {
        return fail(400, `Message trop long (${text.length}/${MAX_TEXT_LEN} caractères)`);
      }
      const icon =
        typeof body.icon === "string" && body.icon.trim() ? body.icon.trim().slice(0, 4) : existing.icon;
      const category = CATEGORIES.includes(String(body.category) as (typeof CATEGORIES)[number])
        ? String(body.category)
        : existing.category;
      const updated = await prisma.quickMessage.update({
        where: { id },
        data: { text, icon, category },
      });
      return NextResponse.json({ success: true, message: updated });
    }

    if (action === "delete") {
      const id = typeof body.id === "string" ? body.id.trim() : "";
      if (!id) return fail(400, "id requis");
      const existing = await prisma.quickMessage.findFirst({ where: { id, householdId } });
      if (!existing) return fail(404, "Message personnalisé introuvable");
      await prisma.quickMessage.delete({ where: { id } });
      return NextResponse.json({ success: true });
    }

    return fail(400, "Action inconnue");
  } catch (err) {
    console.error("[QuickMessages] POST error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}
