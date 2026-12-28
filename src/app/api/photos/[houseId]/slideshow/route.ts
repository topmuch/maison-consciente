import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fail,
  idleRateLimit,
  resolvePortalScope,
  scopeMatchesHousehold,
} from "@/lib/portal-scope";

/* ═══════════════════════════════════════════════════════════════
   SLIDESHOW PHOTOS — ÉCRAN DE VEILLE PREMIUM (v42)

   GET /api/photos/<houseId>/slideshow?zone=<slug>&limit=30

   Le FOND de l'écran de veille = les photos de la famille. Elles
   sont déjà stockées LOCALEMENT dans MediaItem (module Google
   Photos Picker v41 : la famille choisit ses photos dans
   l'interface Google, l'app les télécharge — l'affichage ne
   fait AUCUN appel Google et fonctionne HORS-LIGNE ; MediaItem
   EST le cache photo persistant du foyer).

   Exclusions (même règle que l'onglet Photos du portail) :
     • non-image (vidéos / audios / PDF)
     • pochettes des rubriques YouTube (imageUrl → ?id=…)
     • avatars des membres (membre-avatar-…)
   Retour : { success, photos: [{ id, url, filename }] }
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ houseId: string }> },
) {
  if (!idleRateLimit(req, "photos")) {
    return fail(429, "Trop de requêtes — réessayez dans une minute.");
  }

  const { houseId } = await ctx.params;
  if (!houseId) return fail(400, "houseId requis.");

  const scope = await resolvePortalScope(req);
  if (!scope) return fail(401, "QR de zone requis (?zone=<slug>).");
  if (!scopeMatchesHousehold(scope, houseId)) {
    return fail(403, "Cette pièce n'appartient pas à ce foyer.");
  }

  const limitRaw = Number(req.nextUrl.searchParams.get("limit") ?? "30");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 60) : 30;

  const [items, ytCovers] = await Promise.all([
    prisma.mediaItem.findMany({
      where: { householdId: houseId, mimeType: { startsWith: "image/" } },
      orderBy: { createdAt: "desc" },
      take: 120,
      select: { id: true, name: true, mimeType: true, createdAt: true },
    }),
    prisma.youTubeCategory
      .findMany({ where: { householdId: houseId }, select: { imageUrl: true } })
      .catch(() => [] as Array<{ imageUrl: string | null }>),
  ]);

  const coverIds = new Set(
    ytCovers
      .map((c) => c.imageUrl?.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] ?? null)
      .filter((id): id is string => Boolean(id)),
  );

  const photos = items
    .filter((m) => !m.name.startsWith("membre-avatar-"))
    .filter((m) => !coverIds.has(m.id))
    .slice(0, limit)
    .map((m) => ({
      id: m.id,
      url: `/api/media?id=${m.id}`,
      filename: m.name,
    }));

  return NextResponse.json({ success: true, photos, count: photos.length });
}
