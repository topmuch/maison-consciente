/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE V1 — Scan API Route
   
   Point d'entrée principal pour les QR codes.
   - Enregistre l'interaction
   - Génère la suggestion contextuelle (Moteur de Conscience)
   - Récupère la météo en temps réel (Open-Meteo)
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { db, parseJson } from "@/core/db";
import { getOptionalAuthUser } from "@/lib/server-auth";
import { generateContextSuggestion, fetchWeather } from "@/core/conscious-engine";
import { generateSuggestion } from "@/core/conscious-engine";
import { scanSchema } from "@/core/validations/schemas";
import type { InteractionContext } from "@/core/types";
import { decryptSecret } from "@/lib/aes-crypto";
import { getFamilyStatus, getMenuToday } from "@/lib/family-detection";

function getWeekday(date: Date): string {
  return ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][date.getDay()];
}

/* ── Config par zone : widgets + infos + multimédia ── */
interface ZoneScanConfig {
  displayMessage?: string;
  youtubeUrl?: string;
  youtubeLabel?: string;
  widgets?: string[]; // ex: ["weather","messages","courses","vault","recipes","ambiance","media","sos","postits"]
}

/* ── Widgets par défaut selon le type de pièce (matrice 8 pièces) ── */
function defaultWidgetsForZone(zoneName: string): string[] {
  const n = zoneName.toLowerCase();
  // "family" = carte "Famille à la maison" — présente dans toutes les pièces
  // Chambre d'enfants : films/ambiance + minuteur brossage dents + messages
  if (n.includes("enfant") || n.includes("children") || n.includes("kid"))
    return ["family", "media", "ambiance", "timers", "messages", "weather", "sos"];
  if (n.includes("cuisine"))
    return ["family", "weather", "recipes", "menu", "postits", "timers", "courses", "vault", "sos"];
  if (n.includes("chambre") || n.includes("bedroom"))
    return ["family", "ambiance", "media", "wellness", "weather", "messages", "sos"];
  if (n.includes("salon") || n.includes("séjour") || n.includes("sejour") || n.includes("living"))
    return ["family", "weather", "messages", "courses", "vault", "ambiance", "media", "playlists", "wellness", "sos"];
  if (n.includes("entr") || n.includes("hall") || n.includes("couloir"))
    return ["family", "vault", "weather", "messages", "courses", "sos"];
  if (n.includes("bain") || n.includes("bathroom") || n.includes("wc"))
    return ["family", "weather", "ambiance", "wellness", "timers", "sos"];
  if (n.includes("bureau") || n.includes("office"))
    return ["family", "weather", "messages", "timers", "ambiance", "courses", "sos"];
  if (n.includes("jardin") || n.includes("garage") || n.includes("terrasse") || n.includes("ext"))
    return ["family", "weather", "messages", "courses", "sos"];
  return ["family", "weather", "messages", "courses", "vault", "wellness", "sos"];
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = scanSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Validation échouée", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { slug } = parsed.data;

    // Trouver la zone par son QR code slug
    const zone = await db.zone.findUnique({
      where: { qrCode: slug },
      include: {
        _count: {
          select: { interactions: true },
        },
        household: {
          select: { id: true, name: true },
        },
      },
    });

    if (!zone) {
      return NextResponse.json(
        { success: false, error: "QR code non reconnu" },
        { status: 404 }
      );
    }

    // Auth optionnelle — scan anonyme possible
    let userId = "";
    try {
      const authUser = await getOptionalAuthUser();
      if (authUser) userId = authUser.user.id;
    } catch {
      // No session — anonymous scan
    }

    const householdId = zone.householdId;

    /* ── Config par zone (widgets, infos, YouTube) ── */
    const zoneConfig = parseJson<ZoneScanConfig>(zone.config, {});
    const displayInfo = {
      message: zoneConfig.displayMessage?.trim() || null,
    };
    const widgets = zoneConfig.widgets?.length
      ? zoneConfig.widgets
      : defaultWidgetsForZone(zone.name);
    const media = {
      youtubeUrl: zoneConfig.youtubeUrl?.trim() || null,
      youtubeLabel: zoneConfig.youtubeLabel?.trim() || null,
    };

    const now = new Date();
    const context: InteractionContext = {
      hour: now.getHours(),
      weekday: getWeekday(now),
    };

    /* ── Contenu famille (portail familial, pas invité) ── */
    const [
      contextSuggestion,
      fullSuggestion,
      weather,
      familyMessages,
      zonePostIts,
      activeList,
      publicSecrets,
      recipes,
      soundscapes,
      emergencyContacts,
    ] = await Promise.all([
      generateContextSuggestion(zone.name, householdId),
      generateSuggestion(zone.id, context).catch(() => ({ greeting: "Bienvenue" })),
      fetchWeather().catch(() => ({
        temperature: 20,
        condition: "N/A",
        icon: "🌡️",
        humidity: 50,
        windSpeed: 10,
      })),
      // Messages du Mur Familial (5 derniers)
      db.message
        .findMany({
          where: { householdId, zoneId: null },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            content: true,
            type: true,
            createdAt: true,
            sender: { select: { name: true, avatar: true } },
          },
        })
        .catch(() => []),
      // Post-its épinglés à cette zone
      db.message
        .findMany({
          where: { householdId, zoneId: zone.id },
          orderBy: { createdAt: "desc" },
          take: 8,
          select: {
            id: true,
            content: true,
            type: true,
            createdAt: true,
            sender: { select: { name: true, avatar: true } },
          },
        })
        .catch(() => []),
      // Liste de courses active + articles
      db.shoppingList
        .findFirst({
          where: { householdId, status: "active" },
          orderBy: { startedAt: "desc" },
          select: {
            id: true,
            name: true,
            storeName: true,
            items: {
              orderBy: { createdAt: "asc" },
              select: {
                id: true,
                productName: true,
                quantity: true,
                unit: true,
                isChecked: true,
                category: true,
              },
            },
          },
        })
        .catch(() => null),
      // Coffre-fort : secrets publics (Wi-Fi, codes…) — déchiffrés, sans mot de passe
      db.secretVault
        .findMany({
          where: { householdId, isPublic: true },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            title: true,
            username: true,
            password: true,
            type: true,
          },
        })
        .then((secrets) =>
          secrets.map((s) => {
            let plain = s.password;
            try {
              plain = decryptSecret(s.password);
            } catch {
              // valeur stockée en clair (MVP local)
            }
            return {
              id: s.id,
              title: s.title,
              username: s.username,
              password: plain,
              type: s.type,
            };
          })
        )
        .catch(() => []),
      // Recettes du foyer (3 dernières)
      db.recipe
        .findMany({
          where: { isActive: true, OR: [{ householdId }, { householdId: null }] },
          orderBy: { createdAt: "desc" },
          take: 3,
          select: {
            id: true,
            title: true,
            description: true,
            prepTimeMin: true,
            imageUrl: true,
            ingredients: true,
            steps: true,
          },
        })
        .then((rs) =>
          rs.map((r) => ({
            ...r,
            ingredients: parseJson<string[]>(r.ingredients, []),
            steps: parseJson<string[]>(r.steps, []),
          }))
        )
        .catch(() => []),
      // Ambiances sonores actives
      db.soundscape
        .findMany({
          where: { isActive: true, OR: [{ householdId }, { householdId: null }] },
          orderBy: { createdAt: "asc" },
          take: 8,
          select: {
            id: true,
            title: true,
            category: true,
            sourceType: true,
            url: true,
          },
        })
        .catch(() => []),
      // Contacts d'urgence / services
      db.emergencyContact
        .findMany({
          where: { householdId },
          orderBy: { createdAt: "asc" },
          take: 6,
          select: { id: true, name: true, phone: true, type: true },
        })
        .catch(() => []),
    ]);

    /* ── Playlists (si les widgets incluent "playlists") — items + votes + reprise ── */
    let playlists: unknown[] = [];
    if (widgets.includes("playlists")) {
      playlists = await db.playlist
        .findMany({
          where: { householdId },
          orderBy: { createdAt: "desc" },
          take: 12,
          select: {
            id: true,
            name: true,
            type: true,
            scheduleEnabled: true,
            scheduleDay: true,
            scheduleTime: true,
            recurring: true,
            plays: true,
            lastPlayedAt: true,
            items: {
              orderBy: { position: "asc" },
              select: {
                id: true,
                addedByName: true,
                media: {
                  select: {
                    id: true,
                    title: true,
                    type: true,
                    youtubeId: true,
                    posterUrl: true,
                    durationSec: true,
                    genre: true,
                    year: true,
                  },
                },
              },
            },
            votes: { select: { mediaId: true, memberName: true, value: true } },
          },
        })
        .catch(() => []);
    }

    /* ── Famille à la maison : présence + menu du jour (widget "family") ── */
    const [familyStatus, menuToday] = await Promise.all([
      getFamilyStatus(householdId).catch(() => ({ members: [], presentCount: 0, absentCount: 0 })),
      getMenuToday(householdId).catch(() => null),
    ]);

    // Enregistrer l'interaction (userId nullable — scans anonymes autorisés)
    const interaction = await db.interaction.create({
      data: {
        zoneId: zone.id,
        userId: userId || null,
        context: JSON.stringify(context),
        response: JSON.stringify(fullSuggestion),
      },
    });

    return NextResponse.json({
      success: true,
      interaction: {
        id: interaction.id,
        createdAt: interaction.createdAt,
      },
      zone: {
        id: zone.id,
        name: zone.name,
        icon: zone.icon,
        color: zone.color,
        householdName: zone.household.name,
        interactionCount: zone._count.interactions,
      },
      // Config par zone
      displayInfo,
      widgets,
      media,
      // Suggestion contextuelle simplifiée (compatible spec utilisateur)
      suggestion: contextSuggestion,
      // Suggestion complète avec greeting + recipe + soundscape
      fullSuggestion,
      // ── Contenu famille ──
      familyMessages,
      zonePostIts,
      shoppingList: activeList,
      publicSecrets,
      recipes,
      soundscapes,
      emergencyContacts,
      playlists,
      // Famille à la maison + menu du jour (détection QR)
      familyStatus,
      menuToday,
      // Membres de la famille (identification pour votes / playlists)
      familyMembers: await db.familyMember
        .findMany({
          where: { householdId, isActive: true },
          orderBy: { createdAt: "asc" },
          take: 10,
          select: { id: true, name: true, role: true, avatarColor: true },
        })
        .catch(() => []),
      // Météo temps réel
      weather,
      // Contexte de l'interaction
      context,
    });
  } catch (error) {
    console.error("[SCAN] Error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
