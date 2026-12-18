import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { parseJson } from "@/core/db";
import { fetchWeather } from "@/lib/conscious-engine";

/* ═══════════════════════════════════════════════════════
   MAISON PUBLIC API — Hub de navigation par zones

   GET /api/maison/{code}  (public, sans session)
     code = household.maisonCode (ex: "maison-x7k2p9q3")
     → { success, household: { name }, weather, family, zones: [...] }

   Utilisé par la page publique /maison/[code] affichée
   après scan du QRcode "Maison" (chevalet de table).
   Données réelles : météo du foyer (Open-Meteo via
   fetchWeather, coordonnées du foyer) + membres de la
   famille actifs avec leur statut de présence réel.
   ═══════════════════════════════════════════════════════ */

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await params;
    const maisonCode = decodeURIComponent(code);

    if (!maisonCode.startsWith("maison-")) {
      return NextResponse.json(
        { success: false, error: "Code maison invalide" },
        { status: 404 }
      );
    }

    const household = await db.household.findUnique({
      where: { maisonCode },
      select: {
        id: true,
        name: true,
        coordinates: true,
        zones: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            icon: true,
            color: true,
            qrCode: true,
            config: true,
            _count: { select: { interactions: true } },
          },
        },
        familyMembers: {
          where: { isActive: true },
          orderBy: { createdAt: "asc" },
          select: {
            name: true,
            avatarColor: true,
            status: true,
            role: true,
          },
        },
      },
    });

    if (!household) {
      return NextResponse.json(
        { success: false, error: "Maison non trouvée" },
        { status: 404 }
      );
    }

    /* ── Météo localisée : coordonnées du foyer si renseignées ──
       (même logique que /api/scan) */
    const rawCoords = household.coordinates as
      | { lat?: number; lon?: number; latitude?: number; longitude?: number }
      | string
      | null;
    const coords: { lat?: number; lon?: number; latitude?: number; longitude?: number } | null =
      typeof rawCoords === "string"
        ? parseJson<{ lat?: number; lon?: number; latitude?: number; longitude?: number } | null>(
            rawCoords,
            null,
          )
        : rawCoords;
    const lat = coords?.lat ?? coords?.latitude;
    const lon = coords?.lon ?? coords?.longitude;
    const weather = await fetchWeather(lat, lon).catch(() => null);

    return NextResponse.json({
      success: true,
      household: {
        name: household.name,
      },
      weather: weather
        ? {
            temp: weather.temp,
            condition: weather.condition,
            icon: weather.icon,
            humidity: weather.humidity,
            windSpeed: weather.windSpeed,
          }
        : null,
      family: household.familyMembers.map((m) => ({
        name: m.name,
        avatarColor: m.avatarColor,
        status: m.status,
        role: m.role,
      })),
      zones: household.zones.map((z) => ({
        id: z.id,
        name: z.name,
        icon: z.icon,
        color: z.color,
        qrCode: z.qrCode,
        displayMessage:
          parseJson<{ displayMessage?: string }>(z.config, {})
            .displayMessage || null,
        interactionCount: z._count.interactions,
      })),
    });
  } catch (error) {
    console.error("[Maison Public] error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
