/* ═════════════════════════════════════════════════════════
   INFOS API — réglages « Infos » du QR (module Dashboard)

   Contient : ville météo, signe horoscope, liens épinglés.

   GET    /api/infos         → { city, horoscopeSign, links[], availableSources }
   PATCH  /api/infos         → maj ville / signe / sources RSS actives
          body: { cityName?, horoscopeSign?, activeSources? }
   POST   /api/infos         → épingler un lien
          body: { title, url, source? }
   ═════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/core/db";
import { requireRole } from "@/core/auth/guards";
import { authErrorResponse } from "@/lib/youtube-api";
import { normalizeSign } from "@/lib/horoscope";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  cityName: z.string().trim().max(80).nullable().optional(),
  horoscopeSign: z.string().trim().max(40).nullable().optional(),
  activeSources: z.array(z.string().trim().max(40)).optional(),
});

const linkSchema = z.object({
  title: z.string().trim().min(1, "Titre requis").max(120),
  url: z.string().trim().url("URL invalide").max(2048),
  source: z.string().trim().max(60).nullable().optional(),
});

export async function GET() {
  try {
    const { householdId } = await requireRole("owner", "superadmin", "adult", "child");
    const household = await db.household.findUnique({
      where: { id: householdId },
      select: { cityName: true, horoscopeSign: true, newsSettings: true },
    });
    const links = await db.newsLink.findMany({
      where: { householdId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    const newsSettings = (household?.newsSettings as { activeSources?: string[] } | null) ?? {};
    return NextResponse.json({
      success: true,
      cityName: household?.cityName ?? null,
      horoscopeSign: household?.horoscopeSign ?? null,
      activeSources: newsSettings.activeSources ?? ["aps", "senenews", "franceinfo"],
      links,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[INFOS] get error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const data: { cityName?: string | null; horoscopeSign?: string | null; newsSettings?: string } = {};
    if (parsed.data.cityName !== undefined) data.cityName = parsed.data.cityName?.trim() || null;
    if (parsed.data.horoscopeSign !== undefined) {
      const sign = normalizeSign(parsed.data.horoscopeSign);
      data.horoscopeSign = sign;
    }
    if (parsed.data.activeSources !== undefined) {
      const household = await db.household.findUnique({
        where: { id: householdId },
        select: { newsSettings: true },
      });
      const settings = (household?.newsSettings as Record<string, unknown> | null) ?? {};
      data.newsSettings = JSON.stringify({
        ...settings,
        activeSources: parsed.data.activeSources,
      });
    }
    const household = await db.household.update({ where: { id: householdId }, data });
    return NextResponse.json({
      success: true,
      cityName: household.cityName,
      horoscopeSign: household.horoscopeSign,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[INFOS] patch error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { householdId } = await requireRole("owner", "superadmin");
    const parsed = linkSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Données invalides", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const maxOrder = await db.newsLink.aggregate({
      where: { householdId },
      _max: { sortOrder: true },
    });
    const link = await db.newsLink.create({
      data: {
        householdId,
        title: parsed.data.title,
        url: parsed.data.url,
        source: parsed.data.source?.trim() || null,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });
    return NextResponse.json({ success: true, link }, { status: 201 });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error("[INFOS] create link error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
