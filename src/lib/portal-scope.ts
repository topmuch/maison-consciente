import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";

/* ═══════════════════════════════════════════════════════════════
   PORTAL SCOPE (v42) — autorisation partagée des APIs de
   l'ÉCRAN DE VEILLE PREMIUM (météo, menu, RDV, photos, frigo).

   « Le token EST le portail » (même modèle que /api/calls, v39) :
   la tablette en veille connaît son zoneSlug (QR scanné) — chaque
   requête passe ?zone=<slug> et le serveur résout le foyer.

   Pour les routes à houseId dans le chemin
   (/api/menu/<houseId>/today …), le zoneSlug doit APPARTENIR au
   foyer demandé — sinon 403 : impossible de lire le menu d'un
   autre foyer en devinant son id.
   ═══════════════════════════════════════════════════════════════ */

export interface PortalScope {
  householdId: string;
  zoneId: string;
  zoneName: string;
  zoneSlug: string;
}

export function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

export function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

/** Limite le débit : 120 req/min/IP sur les APIs de lecture de veille. */
export function idleRateLimit(req: NextRequest, bucket: string): boolean {
  return !rateLimit(`${bucket}:${clientIp(req)}`, 120, 60000).limited;
}

/** Résout le foyer depuis ?zone=<slug> (QR de zone). */
export async function resolvePortalScope(
  req: NextRequest
): Promise<PortalScope | null> {
  const slug = req.nextUrl.searchParams.get("zone")?.trim() ?? "";
  if (!slug) return null;
  const zone = await prisma.zone.findUnique({
    where: { qrCode: slug },
    select: { id: true, householdId: true, name: true, qrCode: true },
  });
  if (!zone) return null;
  return {
    householdId: zone.householdId,
    zoneId: zone.id,
    zoneName: zone.name,
    zoneSlug: zone.qrCode,
  };
}

/** Vérifie que la zone appartient bien au foyer <houseId> du chemin. */
export function scopeMatchesHousehold(
  scope: PortalScope,
  houseId: string
): boolean {
  return scope.householdId === houseId;
}
