/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE V1 — Scan API Route

   Point d'entrée principal pour les QR codes.
   - Enregistre l'interaction
   - Génère la suggestion contextuelle (Moteur de Conscience)
   - Récupère la météo en temps réel (Open-Meteo)
   - Détection famille (présence, menu du jour, playlists)
   - Portail invité : news, agenda, stocks, YouTube, radio…
   ═══════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from "next/server";
import { db, parseJson } from "@/core/db";
import { getOptionalAuthUser } from "@/lib/server-auth";
import { generateContextSuggestion, fetchWeather } from "@/core/conscious-engine";
import { generateSuggestion } from "@/core/conscious-engine";
import { scanSchema } from "@/core/validations/schemas";
import type { InteractionContext } from "@/core/types";
import { decryptSecret } from "@/lib/aes-crypto";
import { getFamilyStatus, getMenuToday, getMemberAvatarUrls } from "@/lib/family-detection";
import { resolveCoords } from "@/lib/weather-geocode";
import { getCachedHeadlines, DEFAULT_NEWS_SOURCES } from "@/lib/news-service";
import { youTubeThumb } from "@/lib/youtube-utils";
import { getDailyHoroscope } from "@/lib/horoscope";
import { getEphemerides, type EphemerisEvent } from "@/lib/ephemerides";
import { pantryStatus } from "@/lib/pantry-utils";
import { daysLeft } from "@/lib/frigo";
import { findEntranceZoneIds, ENTRY_ZONE_REGEX } from "@/lib/scan-entry";
import { DEFAULT_SENEGAL_STATIONS } from "@/lib/radio-defaults";
import { parseAppShortcuts } from "@/lib/apps-shortcuts";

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
  // "family" = carte "Famille à la maison" — présente dans toutes les pièces
  // "news" = flux RSS du foyer (module maison)
  // Chambre d'enfants : films/ambiance + minuteur brossage dents + messages
  if (n.includes("enfant") || n.includes("children") || n.includes("kid"))
    return ["family", "media", "ambiance", "timers", "messages", "weather", "sos"];
  if (n.includes("cuisine"))
    return ["family", "weather", "recipes", "menu", "news", "postits", "timers", "courses", "vault", "sos"];
  if (n.includes("chambre") || n.includes("bedroom"))
    return ["family", "ambiance", "media", "medialib", "wellness", "weather", "messages", "sos"];
  if (n.includes("salon") || n.includes("séjour") || n.includes("sejour") || n.includes("living"))
    return ["family", "weather", "news", "messages", "courses", "vault", "ambiance", "media", "medialib", "playlists", "wellness", "sos"];
  if (n.includes("entr") || n.includes("hall") || n.includes("couloir"))
    // Portail invité : WiFi + message vocal + infos + SOS — JAMAIS de
    // données famille privées (mur, coffre-fort complet, courses).
    return ["weather", "news", "wifi", "messages", "sos"];
  if (n.includes("bain") || n.includes("bathroom") || n.includes("wc"))
    return ["family", "weather", "ambiance", "wellness", "timers", "sos"];
  if (n.includes("bureau") || n.includes("office"))
    return ["family", "weather", "news", "messages", "timers", "ambiance", "courses", "sos"];
  if (n.includes("jardin") || n.includes("garage") || n.includes("terrasse") || n.includes("ext"))
    return ["family", "weather", "news", "messages", "courses", "sos"];
  return ["family", "weather", "news", "messages", "courses", "vault", "wellness", "sos"];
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
          select: {
            id: true,
            name: true,
            maisonCode: true,
            newsSettings: true,
            scanAccessCode: true,
            cityName: true,
            horoscopeSign: true,
            coordinates: true,
            displayConfig: true,
            settings: true,
            timezone: true,
            templateSlug: true,
          },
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

    /* ── Zone « entrée » : portail INVITÉ ──
       Le scan d'une entrée/hall est par définition un scan invité :
       on filtrera le payload en sortie (pas de mur familial, pas de
       statuts privés, pas de secrets hors WiFi, pas de courses). */
    const isEntranceZone = ENTRY_ZONE_REGEX.test(zone.name);

    /* ── Radio : seed automatique idempotent ──
       Un foyer sans aucune station reçoit les flux Sénégal prévérifiés
       (RFM, Sud FM, Zik FM…) pour que l'onglet Radio ne soit jamais vide.
       Jamais bloquant pour la réponse du scan. */
    try {
      const radioCount = await db.radioStation.count({ where: { householdId } });
      if (radioCount === 0) {
        await db.radioStation.createMany({
          data: DEFAULT_SENEGAL_STATIONS.map((s, i) => ({
            householdId,
            name: s.name,
            streamUrl: s.streamUrl,
            genre: s.genre,
            isActive: true,
            sortOrder: i,
          })),
        });
      }
    } catch (seedErr) {
      console.error("[SCAN] Seed radio automatique :", seedErr);
    }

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

    /* ── Météo localisée : coordonnées du foyer si renseignées ── */
    const rawCoords = zone.household.coordinates as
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
    // Coordonnées du foyer, sinon géocodage de sa VILLE (météo du bon lieu)
    const resolved = await resolveCoords(
      coords?.lat ?? coords?.latitude,
      coords?.lon ?? coords?.longitude,
      zone.household.cityName,
    );
    const lat = resolved.lat;
    const lon = resolved.lon;

    /* ── Menu de la semaine (module maison — demandé par le foyer) ──
       L'admin saisit midi/soir pour 7 jours dans le dashboard ; la
       carte Menu s'affiche dans le QR Cuisine (accueil + recettes). */
    const hhSettings = parseJson<
      Record<string, Record<string, { midi?: string; soir?: string }>> & { apps?: unknown[] }
    >(
      (zone.household.settings as string) || "{}",
      {},
    );
    const menuByDay = hhSettings.menu ?? {};
    const menuTz = zone.household.timezone || "Europe/Paris";
    const isoFmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: menuTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const labelFmt = new Intl.DateTimeFormat("fr-FR", {
      timeZone: menuTz,
      weekday: "long",
      day: "numeric",
      month: "short",
    });
    const menuTodayIso = isoFmt.format(now);
    const menuWeek: Array<{
      date: string;
      label: string;
      midi: string;
      soir: string;
      today: boolean;
    }> = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(now.getTime() + i * 86400000);
      const iso = isoFmt.format(day);
      const entry = menuByDay[iso] ?? {};
      menuWeek.push({
        date: iso,
        label: labelFmt.format(day),
        midi: entry.midi ?? "",
        soir: entry.soir ?? "",
        today: i === 0,
      });
    }
    const menuTodayEntry = menuByDay[menuTodayIso] ?? null;
    const menu = {
      today: menuTodayEntry
        ? { midi: menuTodayEntry.midi ?? "", soir: menuTodayEntry.soir ?? "" }
        : null,
      week: menuWeek,
    };

    /* ── Bug 5 : pochettes/covers exclus de l'onglet Photos ──
       Les images des rubriques YouTube (module divertissement) sont
       stockées dans la même bibliothèque MediaItem que les photos de
       famille ; on exclut celles référencées comme imageUrl d'une
       rubrique pour que l'onglet Photos ne montre que les vraies
       photos (le filtre mimeType image/ écarte déjà vidéos/audios/PDF). */
    const ytCategoryImages = await db.youTubeCategory
      .findMany({ where: { householdId }, select: { imageUrl: true } })
      .catch(() => [] as Array<{ imageUrl: string | null }>);
    const coverMediaIds = Array.from(
      new Set(
        (ytCategoryImages ?? [])
          .map((c) => c.imageUrl?.match(/[?&]id=([a-zA-Z0-9_-]+)/)?.[1] ?? null)
          .filter((id): id is string => !!id),
      ),
    );

    /* ── Contenu famille (portail familial, pas invité) ── */
    const [
      contextSuggestion,
      fullSuggestion,
      weather,
      familyMessages,
      zonePostIts,
      activeList,
      activeLists,
      publicSecrets,
      recipes,
      soundscapes,
      emergencyContacts,
      news,
      mediaLibrary,
      tvVideos,
      entryUnreadCount,
      youtubeCats,
      radioStations,
      agendaEvents,
      reminderEvents,
      birthdayMembers,
      housekeeperBadge,
      pantryProducts,
      purchaseHistory,
      pinnedNewsLinks,
      ephemerides,
      familyPresence,
      lifeData,
    ] = await Promise.all([
      generateContextSuggestion(zone.name, householdId),
      generateSuggestion(zone.id, context).catch(() => ({ greeting: "Bienvenue" })),
      fetchWeather(lat, lon).catch(() => ({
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
            budgetCents: true,
            spentCents: true,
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
      // TOUTES les listes actives du foyer (SmartShop synchronisé v25.0 :
      // dashboard, QR Salon et QR Personnel partagent la même source)
      db.shoppingList
        .findMany({
          where: { householdId, status: "active" },
          orderBy: { startedAt: "desc" },
          take: 20,
          select: {
            id: true,
            name: true,
            storeName: true,
            budgetCents: true,
            spentCents: true,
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
        .catch(() => []),
      // Coffre-fort : secrets publics (Wi-Fi, codes…) — déchiffrés, sans mot de passe
      db.secretVault
        .findMany({
          // Wi-Fi toujours visible sur le QR (usage invité) + secrets marqués publics
          where: { householdId, OR: [{ isPublic: true }, { type: "wifi" }] },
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
      // Recettes du foyer (12 dernières)
      db.recipe
        .findMany({
          where: { isActive: true, OR: [{ householdId }, { householdId: null }] },
          orderBy: { createdAt: "desc" },
          take: 12,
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
      // Bibliothèque multimédia du foyer — PHOTOS UNIQUEMENT (Bug 5)
      // 1. mimeType image/ : les vidéos/audios/PDF ne mangent plus les slots
      //    (ils partent dans mediaVideos pour le Mode TV) ;
      // 2. pochettes/covers nommées écartées (pochette, cover, affiche…) ;
      // 3. images de rubriques YouTube exclues via leur référence /api/media?id=.
      db.mediaItem
        .findMany({
          where: {
            householdId,
            mimeType: { startsWith: "image/" },
            AND: [
              { name: { not: { contains: "pochette" } } },
              { name: { not: { contains: "cover" } } },
              { name: { not: { contains: "affiche" } } },
              { name: { not: { contains: "poster" } } },
              { name: { not: { contains: "jaquette" } } },
              { name: { not: { contains: "artwork" } } },
              { name: { not: { contains: "thumbnail" } } },
              { name: { not: { contains: "membre-avatar" } } },
              ...(coverMediaIds.length ? [{ id: { notIn: coverMediaIds } }] : []),
            ],
          },
          orderBy: { createdAt: "desc" },
          take: 12,
          select: { id: true, name: true, mimeType: true, createdAt: true },
        })
        .catch(() => []),
      // Vidéos du foyer (Mode TV — cast depuis le portail) — séparées des
      // photos depuis le fix « covers dans l'onglet Photo »
      db.mediaItem
        .findMany({
          where: { householdId, mimeType: { startsWith: "video/" } },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: { id: true, name: true, mimeType: true, createdAt: true },
        })
        .catch(() => []),
      // Messages laissés sur le QR de l'entrée encore non lus
      // (badge visuel de l'onglet Messages du portail salon)
      findEntranceZoneIds(householdId)
        .then((ids) =>
          ids.length
            ? db.message.count({
                where: { householdId, zoneId: { in: ids }, isRead: false },
              })
            : 0,
        )
        .catch(() => 0),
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
      // Radio : stations actives diffusées dans cette zone (liste de zones vide = partout)
      db.radioStation
        .findMany({
          where: {
            householdId,
            isActive: true,
            OR: [{ zones: { none: {} } }, { zones: { some: { id: zone.id } } }],
          },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, streamUrl: true, logoUrl: true, genre: true },
        })
        .catch(() => []),
      // Agenda : prochains événements du foyer + rappels programmés à venir
      db.calendarEvent
        .findMany({
          where: { householdId, date: { gte: new Date(now.getTime() - 12 * 3600000) } },
          orderBy: { date: "asc" },
          take: 10,
          select: { id: true, title: true, date: true, type: true, isRecurring: true },
        })
        .catch(() => []),
      db.reminder
        .findMany({
          where: {
            householdId,
            nextFireAt: { not: null, gte: now },
            NOT: { notified: true },
          },
          orderBy: { nextFireAt: "asc" },
          take: 5,
          select: { id: true, text: true, nextFireAt: true, type: true },
        })
        .catch(() => []),
      // Anniversaires famille (birthDate des membres actifs)
      db.familyMember
        .findMany({
          where: { householdId, isActive: true, birthDate: { not: null } },
          select: { id: true, name: true, birthDate: true, avatarColor: true },
        })
        .catch(() => []),
      // Badge « Infos ménage » (Module 2) — mouvements majeurs de la femme
      // de ménage (arrivée/départ/terminé/anomalie) non encore vus par la
      // famille sur le QR salon (marquage lu via mark-housekeeper-read)
      db.housekeeperConfig
        .findUnique({ where: { householdId }, select: { familyReadAt: true } })
        .then((cfg) =>
          cfg
            ? db.housekeeperLog
                .count({
                  where: {
                    householdId,
                    type: { in: ["arrival", "departure", "done", "issue"] },
                    createdAt: { gt: cfg.familyReadAt ?? new Date(0) },
                  },
                })
                .catch(() => 0)
            : 0,
        )
        .catch(() => 0),
      // Stock maison (SmartShop)
      db.pantryProduct
        .findMany({
          where: { householdId },
          orderBy: { name: "asc" },
          select: { id: true, name: true, quantity: true, minQuantity: true, unit: true, category: true },
        })
        .catch(() => []),
      // Historique des achats (10 derniers)
      db.purchaseHistory
        .findMany({
          where: { householdId },
          orderBy: { boughtAt: "desc" },
          take: 10,
          select: { id: true, itemName: true, boughtAt: true, category: true },
        })
        .catch(() => []),
      // Liens d'actualité épinglés par le foyer
      db.newsLink
        .findMany({
          where: { householdId, isActive: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          take: 6,
          select: { id: true, title: true, url: true, source: true },
        })
        .catch(() => []),
      // Éphémérides du jour (Wikipédia FR)
      getEphemerides(now).catch(() => [] as EphemerisEvent[]),
      // Famille à la maison : statuts de présence réels (hub + chips du portail)
      db.familyMember
        .findMany({
          where: { householdId, isActive: true },
          orderBy: { createdAt: "asc" },
          select: { name: true, avatarColor: true, status: true },
        })
        .catch(() => []),
      // Vie pratique (QR salon / chambres / cuisine) : adresses, FAQ
      // dépannage, checklists des pièces, favoris courses, péremption
      Promise.all([
        db.proximityPlace.findMany({
          where: { householdId },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        }),
        db.troubleshootingTip.findMany({
          where: { householdId },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        }),
        db.roomTask.findMany({
          where: { householdId },
          orderBy: [{ zoneName: "asc" }, { sortOrder: "asc" }],
        }),
        db.shoppingFavorite.findMany({
          where: { householdId },
          orderBy: { sortOrder: "asc" },
        }),
        db.pantryProduct.findMany({
          where: {
            householdId,
            expiresAt: { not: null, lte: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) },
          },
          orderBy: { expiresAt: "asc" },
          take: 20,
        }),
        // Appareils & garanties (QR salon — Vie pratique, alerte fin de garantie)
        db.householdAppliance.findMany({
          where: { householdId },
          orderBy: { createdAt: "asc" },
        }),
      ])
        .then(([places, tips, tasks, favorites, expiring, appliances]) => ({
          places,
          tips,
          tasks,
          favorites,
          expiring,
          appliances,
        }))
        .catch(() => null),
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
    const [familyStatus, menuToday, avatarUrls] = await Promise.all([
      getFamilyStatus(householdId).catch(() => ({ members: [], presentCount: 0, absentCount: 0 })),
      getMenuToday(householdId).catch(() => null),
      getMemberAvatarUrls(householdId),
    ]);

    /* ── QR Salon : onglets « Santé » et « Activités » (sous Messages) ──
       Santé : rappels du foyer (médicaments / RDV) non encore notifiés,
       triés par heure de déclenchement (les récurrents inclus).
       Activités : recommandations & partenaires de la conciergerie. */
    const [healthReminders, activityList] = await Promise.all([
      db.reminder
        .findMany({
          where: {
            householdId,
            OR: [{ notified: false }, { isRecurring: true }],
          },
          orderBy: { triggerAt: "asc" },
          take: 12,
          select: {
            id: true,
            text: true,
            triggerAt: true,
            type: true,
            isRecurring: true,
            notified: true,
          },
        })
        .catch(() => []),
      db.activity
        .findMany({
          where: { householdId },
          orderBy: [{ isPartner: "desc" }, { updatedAt: "desc" }],
          take: 20,
          select: {
            id: true,
            title: true,
            category: true,
            description: true,
            distance: true,
            link: true,
            isPartner: true,
            whatsappNumber: true,
            image: true,
            priceHint: true,
            hoursHint: true,
            address: true,
          },
        })
        .catch(() => []),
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
    // Cuisine : les recettes du foyer sont toujours proposées dans le portail
    const zoneNameLower = zone.name.toLowerCase();
    const isKitchen =
      zoneNameLower.includes("cuisine") || zoneNameLower.includes("kitchen");
    // Minuteur réservé à la cuisine (demande du foyer) : retiré des autres
    // pièces même si un toggle global du module Widgets l'avait ajouté partout.
    if (!isKitchen) {
      finalWidgets = finalWidgets.filter((w) => w !== "timers");
    }
    if (isKitchen && !finalWidgets.includes("recipes")) {
      finalWidgets.push("recipes");
    }
    // Post-its de la pièce (texte + MESSAGE VOCAL) : disponibles dans
    // toutes les pièces — c'est le support de l'enregistreur du portail
    // (hors entrée : le portail invité n'expose pas les post-its famille)
    if (!isEntranceZone && !finalWidgets.includes("postits")) {
      finalWidgets.push("postits");
    }

    // ── Fusion avec les toggles du module Widgets du dashboard ──
    // Le module /dashboard/widgets enregistre household.displayConfig :
    //  - dashboardWidgets: [{ type, enabled, order }] (liste du portail) ;
    //  - widgets: { clé: true/false } (ancien format kiosque tablette).
    // Un widget désactivé est retiré du QR ET de la tablette, un widget
    // activé est ajouté. Les anciennes clés kiosque sont converties
    // (emergency → sos, weather/news/messages identiques).
    const displayPrefs = parseJson<{
      widgets?: Record<string, boolean>;
      dashboardWidgets?: { type?: string; enabled?: boolean }[];
    }>(zone.household.displayConfig, {});

    const PORTAL_KEYS = [
      "weather", "messages", "postits", "courses", "vault", "recipes",
      "ambiance", "media", "medialib", "news", "wellness", "timers", "sos",
    ];
    const LEGACY_KEY_MAP: Record<string, string> = {
      weather: "weather",
      news: "news",
      messages: "messages",
      emergency: "sos",
    };

    const applyToggle = (key: string, on: boolean) => {
      if (!PORTAL_KEYS.includes(key)) return;
      if (!on) {
        finalWidgets = finalWidgets.filter((k) => k !== key);
      } else if (!finalWidgets.includes(key)) {
        finalWidgets.push(key);
      }
    };

    // 1. Ancien format kiosque { widgets: Record<string, boolean> }
    if (displayPrefs.widgets) {
      for (const [rawKey, on] of Object.entries(displayPrefs.widgets)) {
        applyToggle(LEGACY_KEY_MAP[rawKey] ?? rawKey, on);
      }
    }

    // 2. Format actuel du module Widgets (liste du portail)
    if (Array.isArray(displayPrefs.dashboardWidgets)) {
      for (const w of displayPrefs.dashboardWidgets) {
        if (!w?.type || typeof w.enabled !== "boolean") continue;
        applyToggle(LEGACY_KEY_MAP[w.type] ?? w.type, w.enabled);
      }
    }



    /* ── Portail QR : agenda, anniversaires, stocks, budget, horoscope ── */
    // Anniversaires : prochaine occurrence + compte à rebours (J-7 → rappel)
    const birthdays = (birthdayMembers ?? [])
      .map((m) => {
        const bd = m.birthDate as Date;
        const next = new Date(now.getFullYear(), bd.getMonth(), bd.getDate());
        if (next.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
          next.setFullYear(next.getFullYear() + 1);
        }
        const inDays = Math.ceil(
          (next.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000
        );
        return {
          id: m.id,
          name: m.name,
          avatarColor: m.avatarColor,
          date: next.toISOString(),
          turningAge: next.getFullYear() - bd.getFullYear(),
          inDays,
        };
      })
      .filter((b) => b.inDays <= 60)
      .sort((a, b) => a.inDays - b.inDays);

    // Budget courses : liste active + dépenses du mois (listes complétées)
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthlyLists = await db.shoppingList
      .findMany({
        where: { householdId, completedAt: { gte: monthStart } },
        select: { spentCents: true },
      })
      .catch(() => [] as Array<{ spentCents: number }>);
    const monthlySpentCents = monthlyLists.reduce((sum, l) => sum + (l.spentCents || 0), 0);

    /* FRIGO INTELLIGENT — produits qui expirent sous 7 jours (carte compacte
       du portail cuisine ; masqué au portail invité entrée ci-dessous). */
    const fridgeExpiring = await db.fridgeItem
      .findMany({
        where: { householdId, consumed: false },
        orderBy: { expirationDate: "asc" },
        take: 12,
        select: {
          id: true,
          name: true,
          category: true,
          quantity: true,
          unit: true,
          expirationDate: true,
        },
      })
      .catch(() => [] as Array<{
        id: string;
        name: string;
        category: string;
        quantity: number;
        unit: string;
        expirationDate: Date;
      }>);
    const frigoSummary = fridgeExpiring
      .map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        expirationDate: i.expirationDate.toISOString(),
        daysLeft: daysLeft(i.expirationDate),
      }))
      .filter((i) => i.daysLeft <= 7)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 6);

    const portal = {
      horoscope: getDailyHoroscope(zone.household.horoscopeSign, now),
      cityName: zone.household.cityName ?? null,
      ephemerides: ephemerides ?? ([] as EphemerisEvent[]),
      agenda: [
        ...(agendaEvents ?? []).map((e) => ({
          id: e.id,
          title: e.title,
          date: e.date.toISOString(),
          type: e.type,
          isRecurring: e.isRecurring,
          kind: "event" as const,
        })),
        ...(reminderEvents ?? []).map((r) => ({
          id: r.id,
          title: r.text,
          date: (r.nextFireAt ?? new Date(now)).toISOString(),
          type: r.type,
          isRecurring: true,
          kind: "reminder" as const,
        })),
      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(0, 12),
      birthdays,
      pantry: (pantryProducts ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        quantity: p.quantity,
        minQuantity: p.minQuantity,
        unit: p.unit,
        category: p.category,
        status: pantryStatus(p.quantity, p.minQuantity),
      })),
      frigo: frigoSummary,
      budget: {
        monthlySpentCents,
        listBudgetCents: activeList?.budgetCents ?? 0,
        listSpentCents: activeList?.spentCents ?? 0,
      },
      purchaseHistory: (purchaseHistory ?? []).map((h) => ({
        id: h.id,
        itemName: h.itemName,
        boughtAt: h.boughtAt.toISOString(),
        category: h.category,
      })),
      pinnedNewsLinks: pinnedNewsLinks ?? [],
    };

    // Enregistrer l'interaction (userId nullable — scans anonymes autorisés)
    const interaction = await db.interaction.create({
      data: {
        zoneId: zone.id,
        userId: userId || null,
        context: JSON.stringify(context),
        response: JSON.stringify(fullSuggestion),
      },
    });

    /* ── Défense serveur « portail invité » (zone entrée) ──
       Même si un ancien réglage du dashboard réinjecte des widgets
       famille, le payload ne doit JAMAIS exposer les données privées
       aux invités : secrets hors WiFi, mur familial, post-its,
       statuts de présence, courses, playlists. */
    const guestSafeSecrets = isEntranceZone
      ? publicSecrets.filter((s) => s.type === "wifi")
      : publicSecrets;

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
        householdId: zone.householdId,
        householdName: zone.household.name,
        interactionCount: zone._count.interactions,
      },
      // Portail invité (entrée) : true → onglets restreints côté client
      isEntrance: isEntranceZone,
      // Template QR du foyer : « nexus-modern » (ancien, avec images de
      // fond) ou « dark » (même architecture, fond noir sans images)
      templateSlug: zone.household.templateSlug || "nexus-modern",
      // Config par zone
      displayInfo,
      widgets: finalWidgets,
      media,
      // Module YouTube centralisé (rubriques + contenus de la zone)
      youtube,
      // Radio en direct (stations de la zone)
      radio: (radioStations ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        streamUrl: s.streamUrl,
        logoUrl: s.logoUrl,
        genre: s.genre,
      })),
      // Portail QR : Infos / Agenda / SmartShop enrichis
      portal,
      // Suggestion contextuelle simplifiée (compatible spec utilisateur)
      suggestion: contextSuggestion,
      // Suggestion complète avec greeting + recipe + soundscape
      fullSuggestion,
      // ── Contenu famille (filtré sur l'entrée : portail invité) ──
      familyMessages: isEntranceZone ? [] : familyMessages,
      zonePostIts: isEntranceZone ? [] : zonePostIts,
      shoppingList: isEntranceZone ? null : activeList,
      shoppingLists: isEntranceZone ? [] : activeLists,
      publicSecrets: guestSafeSecrets,
      recipes,
      // Menu de la semaine (module maison → QR Cuisine)
      menu,
      soundscapes,
      emergencyContacts,
      // Vie pratique (adresses, FAQ dépannage, checklists, favoris, péremption)
      life: lifeData,
      // QR Salon — onglets Santé + Activités (sous Messages) ; masqués au portail invité
      health: isEntranceZone
        ? []
        : (healthReminders ?? []).map((r) => ({
            id: r.id,
            text: r.text,
            triggerAt: r.triggerAt.toISOString(),
            type: r.type,
            isRecurring: r.isRecurring,
            notified: r.notified,
          })),
      activities: isEntranceZone
        ? []
        : (activityList ?? []).map((a) => ({
            id: a.id,
            title: a.title,
            category: a.category,
            description: a.description,
            distance: a.distance,
            link: a.link,
            isPartner: a.isPartner,
            whatsappNumber: a.whatsappNumber,
            image: a.image,
            priceHint: a.priceHint,
            hoursHint: a.hoursHint,
            address: a.address,
          })),
      playlists: isEntranceZone ? [] : playlists,
      // Famille à la maison + menu du jour (détection QR) — masqués aux invités
      familyStatus: isEntranceZone
        ? { members: [], presentCount: 0, absentCount: 0 }
        : familyStatus,
      menuToday,
      // Membres de la famille (identification pour votes / playlists)
      familyMembers: (
        await db.familyMember
          .findMany({
            where: { householdId, isActive: true },
            orderBy: { createdAt: "asc" },
            take: 10,
            select: { id: true, name: true, role: true, avatarColor: true },
          })
          .catch(() => [])
      ).map((m) => ({
        ...m,
        // Photo réelle du membre — URL publique /api/media?id= versionnée si la
        // photo existe ; null sinon (initiale en repli, pas de requête condamnée)
        avatarUrl: avatarUrls.get(m.id) ?? null,
      })),
      // Flux RSS du foyer (widget News)
      news,
      // Bibliothèque multimédia (widget Medialib) — URL inline PUBLIC pour le cast TV
      mediaLibrary: (mediaLibrary ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        mimeType: m.mimeType,
        createdAt: m.createdAt,
        url: `/api/media?id=${m.id}`,
      })),
      // Vidéos du foyer (Mode TV) — séparées des photos (Bug 5)
      mediaVideos: (tvVideos ?? []).map((m) => ({
        id: m.id,
        name: m.name,
        mimeType: m.mimeType,
        createdAt: m.createdAt,
        url: `/api/media?id=${m.id}`,
      })),
      // Badge de l'onglet Messages (messages non lus laissés sur le QR entrée)
      entryUnread: entryUnreadCount ?? 0,
      // Badge « Infos ménage » (Module 2) — journal femme de ménage non vu
      housekeeperUnread: housekeeperBadge ?? 0,
      // Message d'urgence pré-rempli (module Panique du dashboard) — utilisé
      // par le bouton panique des QR entrée & chambre
      panicMessage:
        typeof (hhSettings as { panicMessage?: unknown }).panicMessage === "string"
          ? ((hhSettings as { panicMessage?: string }).panicMessage as string)
          : null,
      // Météo temps réel
      weather,
      // Famille à la maison (statuts de présence réels) — masqués aux invités
      family: isEntranceZone ? [] : (familyPresence ?? []),
      // Code maître du foyer (retour au hub « Contrôle de la Maison »)
      householdMaisonCode: zone.household.maisonCode,
      // Grandes tuiles Apps du QR salon (config foyer, repli liste par défaut)
      apps: parseAppShortcuts(hhSettings.apps),
      // Tâches familiales « Je prends / Fait » (QR cuisine — onglet Tâches)
      familyTasks: (
        await db.familyTask
          .findMany({
            where: { householdId },
            orderBy: [{ doneAt: "asc" }, { createdAt: "desc" }],
            take: 60,
          })
          .catch(() => [])
      ).map((t) => ({
        id: t.id,
        title: t.title,
        emoji: t.emoji,
        frequency: t.frequency,
        dueDate: t.dueDate ? t.dueDate.toISOString() : null,
        claimedById: t.claimedById,
        claimedByName: t.claimedByName,
        claimedAt: t.claimedAt ? t.claimedAt.toISOString() : null,
        doneByName: t.doneByName,
        doneAt: t.doneAt ? t.doneAt.toISOString() : null,
      })),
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
