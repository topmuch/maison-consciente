import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { parseJson } from "@/core/db";
import { fetchWeather } from "@/lib/conscious-engine";
import { resolveCoords } from "@/lib/weather-geocode";
import { decryptSecret } from "@/lib/aes-crypto";
import { getFamilyStatus } from "@/lib/family-detection";

/* ═══════════════════════════════════════════════════════
   MAISON PUBLIC API — Hub de navigation par zones

   GET /api/maison/{code}  (public, sans session)
     code = household.maisonCode (ex: "maison-x7k2p9q3")
     → { success, household: { name }, weather, family, wifi, zones }

   Utilisé par la page publique /maison/[code] affichée
   après scan du QRcode "Maison" (chevalet de table).
   Données réelles : météo du foyer (Open-Meteo — coordonnées
   ou ville du foyer), membres de la famille actifs avec leur
   statut de présence réel, WiFi de la maison (mot de passe
   révélé seulement au clic, copiable).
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
        cityName: true,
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
      },
    });

    if (!household) {
      return NextResponse.json(
        { success: false, error: "Maison non trouvée" },
        { status: 404 }
      );
    }

    /* ── Météo localisée : coordonnées du foyer, sinon géocodage de sa ville ──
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
    const resolved = await resolveCoords(
      coords?.lat ?? coords?.latitude,
      coords?.lon ?? coords?.longitude,
      household.cityName,
    );
    const weather = await fetchWeather(resolved.lat, resolved.lon).catch(() => null);

    /* ── WiFi de la maison (secret public type wifi — mot de passe déchiffré,
          révélé seulement au clic côté client) ── */
    const wifiRow = await db.secretVault
      .findFirst({
        where: { householdId: household.id, type: "wifi", isPublic: true },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, username: true, password: true },
      })
      .catch(() => null);
    const wifi = wifiRow
      ? {
          id: wifiRow.id,
          ssid: wifiRow.title,
          note: wifiRow.username,
          password: decryptSecret(wifiRow.password),
        }
      : null;

    /* ── Présence unifiée : mêmes statuts que le portail (getFamilyStatus,
          scans réels) au lieu du champ statique FamilyMember.status ──
          Répond « Qui est à la maison ? » avec state + statusText + photo. */
    const presence = await getFamilyStatus(household.id).catch(() => ({
      members: [],
      presentCount: 0,
      absentCount: 0,
    }));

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
      family: presence.members.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        avatarColor: m.avatarColor,
        avatarUrl: m.avatarUrl,
        state: m.state,
        statusText: m.statusText,
        lastZoneName: m.lastZoneName,
        minutesSinceLastScan: m.minutesSinceLastScan,
      })),
      wifi,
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
