/* ═══════════════════════════════════════════════════════
   YOUTUBE API — helpers partagés entre les routes du module
   ═══════════════════════════════════════════════════════ */

import { NextResponse } from "next/server";
import { db } from "@/core/db";

/** Erreurs levées par les guards d'authentification. */
export function authErrorResponse(error: unknown): NextResponse | null {
  if (!(error instanceof Error)) return null;
  if (error.message === "UNAUTHORIZED" || error.message === "NO_HOUSEHOLD") {
    return NextResponse.json({ success: false, error: "Non authentifié" }, { status: 401 });
  }
  if (error.message === "FORBIDDEN") {
    return NextResponse.json({ success: false, error: "Accès refusé" }, { status: 403 });
  }
  return null;
}

/**
 * Récupère le titre officiel d'une vidéo via l'oEmbed YouTube
 * (best effort — en cas d'échec on garde le titre fourni/suggestion).
 */
export async function fetchYouTubeTitle(youtubeId: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${youtubeId}`
      )}&format=json`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string };
    return data.title?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Valide les ids de zones transmis : ne garde que ceux qui
 * appartiennent réellement au foyer (isolation multi-foyers).
 */
export async function resolveZoneIds(householdId: string, zoneIds: unknown): Promise<string[]> {
  if (!Array.isArray(zoneIds)) return [];
  const wanted = [
    ...new Set(zoneIds.filter((z): z is string => typeof z === "string" && z.trim() !== "")),
  ];
  if (!wanted.length) return [];
  const zones = await db.zone.findMany({
    where: { householdId, id: { in: wanted } },
    select: { id: true },
  });
  return zones.map((z) => z.id);
}
