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
import { getCachedHeadlines, DEFAULT_NEWS_SOURCES } from "@/lib/news-service";
import { youTubeThumb } from "@/lib/youtube-utils";

function getWeekday(date: Date): string {
  return ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][date.getDay()];
}

/* ── Module YouTube (façon Netflix) : payload scan ── */
interface ScanYouTubeItemPayload {
  id: string;
  title: string;
  url: string;
  youtubeId: string | null;
  thumbnail: string | null;
}

interface ScanYouTubeCategoryPayload {
  id: string;
  title: string;
  imageUrl: string | null;
  fallbackThumbnail: string | null;
  items: ScanYouTubeItemPayload[];
}

interface ScanYouTubeCategoryRow {
  id: string;
  kind: string;
  title: string;
  imageUrl: string | null;
  items: Array<{ id: string; title: string; url: string; youtubeId: string | null }>;
}

function buildYouTubePayload(categories: ScanYouTubeCategoryRow[]): {
  video: ScanYouTubeCategoryPayload[];
  music: ScanYouTubeCategoryPayload[];
} {
  const payload: {
    video: ScanYouTubeCategoryPayload[];
    music: ScanYouTubeCategoryPayload[];
  } = { video: [], music: [] };
  for (const cat of categories) {
    if (!cat.items.length) continue;
    const items = cat.items.map((item) => ({
      id: item.id,
      title: item.title,
      url: item.url,
      youtubeId: item.youtubeId,
      thumbnail: item.youtubeId ? youTubeThumb(item.youtubeId) : null,
    }));
    const bucket = cat.kind === "music" ? payload.music : payload.video;
    bucket.push({
      id: cat.id,
      title: cat.title,
      imageUrl: cat.imageUrl,
      fallbackThumbnail: items.find((i) => i.thumbnail)?.thumbnail || null,
      items,
    });
  }
  return payload;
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
  // Chambre d'enfants : films/ambiance + minuteur brossage dents + messages
  if (n.includes("enfant") || n.includes("children") || n.includes("kid"))
    return ["media", "ambiance", "timers", "messages", "weather", "sos"];
  if (n.includes("cuisine"))
    return ["weather", "recipes", "news", "postits", "timers", "courses", "vault", "sos"];
  if (n.includes("chambre") || n.includes("bedroom"))
    return ["ambiance", "media", "medialib", "wellness", "weather", "messages", "sos"];
  if (n.includes("salon") || n.includes("séjour") || n.includes("sejour") || n.includes("living"))
    return ["weather", "news", "messages", "courses", "vault", "ambiance", "media", "medialib", "wellness", "sos"];
  if (n.includes("entr") || n.includes("hall") || n.includes("couloir"))
    return ["vault", "weather", "news", "messages", "courses", "sos"];
  if (n.includes("bain") || n.includes("bathroom") || n.includes("wc"))
    return ["weather", "ambiance", "wellness", "timers", "sos"];
  if (n.includes("bureau") || n.includes("office"))
    return ["weather", "news", "messages", "timers", "ambiance", "courses", "sos"];
  if (n.includes("jardin") || n.includes("garage") || n.includes("terrasse") || n.includes("ext"))
    return ["weather", "news", "messages", "courses", "sos"];
  return ["weather", "news", "messages", "courses", "vault", "wellness", "sos"];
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
          select: { id: true, name: true, newsSettings: true, scanAccessCode: true },
        },
      },
    });

    if (!zone) {
      return NextResponse.json(
        { success: false, error: "QR code non reconnu" },
        { status: 404 }
      );
    }

    // ── Ext. 1 : code d'accès foyer optionnel ──
    // Si un code est défini, le scan exige le bon accessCode
    // (mémorisé côté client dans sessionStorage).
    const accessCode = (zone.household.scanAccessCode || "").trim();
    if (accessCode) {
      const provided = String(body.accessCode || "").trim();
      if (provided !== accessCode) {
        return NextResponse.json(
          { success: false, error: "CODE_REQUIS", householdName: zone.household.name },
          { status: 401 }
        );
      }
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
    // ── Widgets de la zone ──
    // Une vidéo YouTube configurée s'affiche TOUJOURS au scan :
    // on injecte le widget 'media' en tête même si le foyer ne l'a
    // pas coché (sinon le lien ajouté dans les réglages n'apparaît jamais).
    let widgets = zoneConfig.widgets?.length
      ? [...zoneConfig.widgets]
      : defaultWidgetsForZone(zone.name);
    const youtubeUrl = zoneConfig.youtubeUrl?.trim() || null;
    if (youtubeUrl && !widgets.includes('media')) {
      widgets = ['media', ...widgets];
    }
    const media = {
      youtubeUrl,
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
      news,
      mediaLibrary,
      youtubeCats,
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
      // Flux RSS du foyer (Bug 6 — news affichées sur les QR)
      getCachedHeadlines(
        (zone.household.newsSettings as { activeSources?: string[] } | null)
          ?.activeSources ?? DEFAULT_NEWS_SOURCES,
        6,
      ).catch(() => []),
      // Bibliothèque multimédia du foyer (12 derniers — Phase 2)
      db.mediaItem
        .findMany({
          where: { householdId },
          orderBy: { createdAt: "desc" },
          take: 12,
          select: { id: true, name: true, mimeType: true, createdAt: true },
        })
        .catch(() => []),
      // Module YouTube : rubriques + contenus associés à cette zone (façon Netflix)
      db.youTubeCategory
        .findMany({
          where: { householdId },
          orderBy: { createdAt: "asc" },
          include: {
            items: {
              where: { zones: { some: { zoneId: zone.id } } },
              orderBy: { createdAt: "asc" },
            },
          },
        })
        .catch(() => [] as ScanYouTubeCategoryRow[]),
    ]);

    // ── Module YouTube (façon Netflix) : contenus de cette zone ──
    // Le module centralisé remplace le widget « media » legacy
    // (URL unique par zone) dès qu'il propose du contenu ici.
    const youtube = buildYouTubePayload(youtubeCats ?? []);
    const hasYouTubeContent = youtube.video.length > 0 || youtube.music.length > 0;

    let finalWidgets = [...widgets];
    if (hasYouTubeContent) {
      finalWidgets = finalWidgets.filter((w) => w !== "media");
    } else if (youtubeUrl && !finalWidgets.includes("media")) {
      finalWidgets = ["media", ...finalWidgets];
    }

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
      widgets: finalWidgets,
      media,
      // Module YouTube centralisé (rubriques + contenus de la zone)
      youtube,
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
      // Flux RSS du foyer (widget News)
      news,
      // Bibliothèque multimédia (widget Medialib)
      mediaLibrary,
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
