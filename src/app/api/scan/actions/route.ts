import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { z } from "zod";
import { recommendForHousehold } from "@/lib/playlist-recommend";
import { broadcastNewMessage } from "@/lib/sse";
import { emitHouseholdEvent } from "@/lib/household-events";
import { ENTRY_ZONE_REGEX, findEntranceZoneIds } from "@/lib/scan-entry";

/* ═══════════════════════════════════════════════════════
   SCAN ACTIONS — Actions famille depuis une page de scan
   (QR collé dans la maison, scan sans compte requis)

   POST /api/scan/actions
     - post-message       : Laisser un message / post-it sur le Mur Familial
     - post-voice-message : Laisser un MESSAGE VOCAL dans une pièce
     - toggle-list-item   : Cocher/décocher un article de la liste de courses
     - add-list-item      : Ajouter un article à la liste de courses active
     - playlist-play      : Lancer une playlist (stats + notification mur)
     - playlist-vote      : Voter 👍/👎 pour un film de la playlist
     - playlist-add-item  : Ajouter un média à une playlist commune (+ notification)
     - watch-progress     : Sauver la position de lecture (continue watching)
     - playlist-recommend : "Maellis, quel film ce soir ?" (IA, 3 propositions)

   Toutes les actions sont rattachées à un foyer via le slug QR
   de la zone (le QR est physique, scanné à l'intérieur de la maison)
   ou directement via l'objet foyer de la playlist / du média.
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const actionsSchema = z.object({
  action: z.enum([
    "post-message",
    "post-voice-message",
    "mark-entry-messages-read",
    "mark-housekeeper-read",
    "toggle-list-item",
    "add-list-item",
    "playlist-play",
    "playlist-vote",
    "playlist-add-item",
    "watch-progress",
    "playlist-recommend",
  ]),
  zoneSlug: z.string().min(1).max(120).optional(),
  content: z.string().trim().min(1).max(1000).optional(),
  // Message vocal : base64 (audio/webm ~30-60 s ≈ 300-450 Ko encodés)
  audio: z.string().min(32).max(700_000).optional(),
  itemId: z.string().min(1).max(100).optional(),
  productName: z.string().trim().min(1).max(120).optional(),
  pinned: z.boolean().optional(), // true = post-it épinglé à la zone ; false = Mur Familial général
  // ── Playlists & médias ──
  playlistId: z.string().min(1).max(100).optional(),
  mediaId: z.string().min(1).max(100).optional(),
  memberName: z.string().trim().min(1).max(60).optional(),
  voteValue: z.number().int().refine((v) => v === 1 || v === -1).optional(),
  positionSec: z.number().min(0).max(86400).optional(),
  durationSec: z.number().min(0).max(86400).optional(),
  deviceLabel: z.string().max(60).optional(),
  // ── Recommandations ──
  mode: z.enum(["tonight", "similar", "auto"]).optional(),
  similarTo: z.string().max(160).optional(),
  genre: z.string().max(60).optional(),
  maxDurationMin: z.number().min(1).max(600).optional(),
});

async function resolveZone(zoneSlug: string) {
  return db.zone.findUnique({
    where: { qrCode: zoneSlug },
    select: { id: true, householdId: true, name: true },
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = actionsSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Validation échouée" },
        { status: 400 }
      );
    }

    const {
      action,
      zoneSlug,
      content,
      itemId,
      productName,
      pinned,
      audio,
      // ── Playlists & médias ──
      playlistId,
      mediaId,
      memberName,
      voteValue,
      positionSec,
      durationSec,
      deviceLabel,
      // ── Recommandations ──
      mode,
      similarTo,
      genre,
      maxDurationMin,
    } = parsed.data;

    /* ── Laisser un message / post-it sur le Mur Familial ── */
    if (action === "post-message") {
      if (!content?.trim()) {
        return NextResponse.json(
          { success: false, error: "Message requis" },
          { status: 400 }
        );
      }

      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise pour envoyer un message" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const message = await db.message.create({
        data: {
          householdId: zone.householdId,
          senderId: null, // Scan anonyme — un membre de la famille
          zoneId: pinned ? zone.id : null, // post-it épinglé OU mur familial général
          content: content.trim(),
          type: "note",
        },
      });

      // Notification temps réel (SSE) — uniquement pour un message laissé
      // sur le QR de l'entrée : il alimente le badge de l'onglet Messages
      // du portail salon (Feature 3).
      if (ENTRY_ZONE_REGEX.test(zone.name)) {
        broadcastNewMessage(zone.householdId, {
          id: message.id,
          type: "note",
          zoneId: message.zoneId,
          createdAt: message.createdAt,
        });
      }

      return NextResponse.json({ success: true, message }, { status: 201 });
    }

    /* ── Laisser un MESSAGE VOCAL dans une pièce (salon, cuisine, chambre…) ──
       L'audio (base64, ≤ ~60 s) est stocké dans le contenu du message avec
       le préfixe MAELLIS_AUDIO:<mime>:<base64> ; le portail sait le rejouer. */
    if (action === "post-voice-message") {
      if (!audio || !audio.startsWith("data:audio/")) {
        return NextResponse.json(
          { success: false, error: "Audio vocal requis" },
          { status: 400 }
        );
      }

      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise pour laisser un message vocal" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      // Le message vocal est épinglé à la pièce scannée (visible par la famille)
      const message = await db.message.create({
        data: {
          householdId: zone.householdId,
          senderId: null,
          zoneId: zone.id,
          content: `MAELLIS_AUDIO:${audio}`,
          type: "voice",
        },
      });

      // Notification temps réel (SSE) — badge Onglet Messages du salon
      if (ENTRY_ZONE_REGEX.test(zone.name)) {
        broadcastNewMessage(zone.householdId, {
          id: message.id,
          type: "voice",
          zoneId: message.zoneId,
          createdAt: message.createdAt,
        });

        // ✉️ Email au foyer — un invité a laissé un message vocal à l'entrée
        emitHouseholdEvent(zone.householdId, "guest_message", {
          title: `Message vocal d'un invité — ${zone.name}`,
          lines: [
            "Un visiteur a laissé un message vocal depuis le QR de l'entrée.",
            "Écoutez-le dans le dashboard (onglet Messages) ou sur le QR salon.",
          ],
        }).catch(() => {
          /* email non configuré — silencieux */
        });
      }

      return NextResponse.json({ success: true, message }, { status: 201 });
    }

    /* ── Marquer tous les messages de l'entrée comme lus ──
       Appelé par l'onglet Messages du portail salon quand l'utilisateur
       ouvre la liste : le badge visuel repasse à zéro. */
    if (action === "mark-entry-messages-read") {
      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const entranceIds = await findEntranceZoneIds(zone.householdId);
      if (!entranceIds.length) {
        return NextResponse.json({ success: true, updated: 0 });
      }

      const updated = await db.message.updateMany({
        where: {
          householdId: zone.householdId,
          zoneId: { in: entranceIds },
          type: { in: ["note", "voice"] },
          isRead: false,
        },
        data: { isRead: true },
      });

      return NextResponse.json({ success: true, updated: updated.count });
    }

    /* ── Marquer le journal ménage comme vu par la famille ──
       Appelé par le sous-onglet « Infos ménage » de l'onglet Messages
       du portail salon : le badge ménage repasse à zéro (Module 2). */
    if (action === "mark-housekeeper-read") {
      if (!zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Zone requise" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      // La config existe dès que la femme de ménage a pointé (sinon rien à lire)
      await db.housekeeperConfig
        .updateMany({
          where: { householdId: zone.householdId },
          data: { familyReadAt: new Date() },
        })
        .catch(() => null);

      return NextResponse.json({ success: true });
    }

    /* ── Cocher / décocher un article de la liste de courses ── */
    if (action === "toggle-list-item") {
      if (!itemId) {
        return NextResponse.json(
          { success: false, error: "Article requis" },
          { status: 400 }
        );
      }

      const item = await db.shoppingListItem.findUnique({
        where: { id: itemId },
        select: { id: true, isChecked: true, priceCents: true, listId: true },
      });

      if (!item) {
        return NextResponse.json(
          { success: false, error: "Article introuvable" },
          { status: 404 }
        );
      }

      const newChecked = !item.isChecked;
      await db.shoppingListItem.update({
        where: { id: item.id },
        data: { isChecked: newChecked, checkedAt: newChecked ? new Date() : null },
      });

      // Recalculer le total dépensé de la liste (items cochés)
      const agg = await db.shoppingListItem.aggregate({
        where: { listId: item.listId, isChecked: true },
        _sum: { priceCents: true },
      });
      await db.shoppingList.update({
        where: { id: item.listId },
        data: { spentCents: agg._sum.priceCents || 0 },
      });

      return NextResponse.json({ success: true, isChecked: newChecked });
    }

    /* ── Ajouter un article à la liste de courses active ── */
    if (action === "add-list-item") {
      if (!productName?.trim() || !zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Nom d'article et zone requis" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const activeList = await db.shoppingList.findFirst({
        where: { householdId: zone.householdId, status: "active" },
        orderBy: { startedAt: "desc" },
        select: { id: true },
      });

      let listId = activeList?.id;
      if (!listId) {
        const created = await db.shoppingList.create({
          data: { householdId: zone.householdId, name: "Mes courses" },
          select: { id: true },
        });
        listId = created.id;
      }

      const item = await db.shoppingListItem.create({
        data: {
          householdId: zone.householdId,
          listId,
          productName: productName.trim(),
          quantity: 1,
        },
      });

      return NextResponse.json({ success: true, item }, { status: 201 });
    }

    /* ── Lancer une playlist (stats + notification Mur Familial) ── */
    if (action === "playlist-play") {
      if (!playlistId) {
        return NextResponse.json(
          { success: false, error: "Playlist requise" },
          { status: 400 }
        );
      }

      const playlist = await db.playlist.findUnique({
        where: { id: playlistId },
        select: { id: true, name: true, householdId: true },
      });
      if (!playlist) {
        return NextResponse.json(
          { success: false, error: "Playlist introuvable" },
          { status: 404 }
        );
      }

      const updated = await db.playlist.update({
        where: { id: playlist.id },
        data: { plays: { increment: 1 }, lastPlayedAt: new Date() },
        select: { id: true, plays: true, lastPlayedAt: true },
      });

      return NextResponse.json({ success: true, playlist: updated });
    }

    /* ── Voter 👍 / 👎 pour le film du soir ── */
    if (action === "playlist-vote") {
      if (!playlistId || !mediaId || !voteValue) {
        return NextResponse.json(
          { success: false, error: "Playlist, média et vote requis" },
          { status: 400 }
        );
      }

      const playlist = await db.playlist.findUnique({
        where: { id: playlistId },
        select: { id: true, householdId: true },
      });
      if (!playlist) {
        return NextResponse.json(
          { success: false, error: "Playlist introuvable" },
          { status: 404 }
        );
      }

      const member = (memberName || "Famille").slice(0, 60);
      const existing = await db.playlistVote.findUnique({
        where: {
          playlistId_mediaId_memberName: {
            playlistId: playlist.id,
            mediaId,
            memberName: member,
          },
        },
        select: { id: true, value: true },
      });

      let vote: unknown = null;
      if (existing && existing.value === voteValue) {
        // Re-voter le même sens = retirer le vote (toggle)
        await db.playlistVote.delete({ where: { id: existing.id } });
      } else if (existing) {
        vote = await db.playlistVote.update({
          where: { id: existing.id },
          data: { value: voteValue },
        });
      } else {
        vote = await db.playlistVote.create({
          data: { playlistId: playlist.id, mediaId, memberName: member, value: voteValue },
        });
      }

      const tally = await db.playlistVote.groupBy({
        by: ["mediaId", "value"],
        where: { playlistId: playlist.id },
        _count: { _all: true },
      });

      return NextResponse.json({ success: true, vote, tally });
    }

    /* ── Ajouter un média à une playlist commune (+ notification) ── */
    if (action === "playlist-add-item") {
      if (!playlistId || !mediaId || !zoneSlug) {
        return NextResponse.json(
          { success: false, error: "Playlist, média et zone requis" },
          { status: 400 }
        );
      }

      const zone = await resolveZone(zoneSlug);
      if (!zone) {
        return NextResponse.json(
          { success: false, error: "Zone inconnue" },
          { status: 404 }
        );
      }

      const playlist = await db.playlist.findFirst({
        where: { id: playlistId, householdId: zone.householdId },
        select: { id: true, name: true },
      });
      if (!playlist) {
        return NextResponse.json(
          { success: false, error: "Playlist introuvable" },
          { status: 404 }
        );
      }

      const media = await db.mediaAsset.findFirst({
        where: { id: mediaId, householdId: zone.householdId },
        select: { id: true, title: true },
      });
      if (!media) {
        return NextResponse.json(
          { success: false, error: "Média introuvable" },
          { status: 404 }
        );
      }

      const who = (memberName || "Un membre de la famille").slice(0, 60);
      const dup = await db.playlistItem.findFirst({
        where: { playlistId: playlist.id, mediaId: media.id },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json(
          { success: false, error: "Déjà dans cette playlist" },
          { status: 409 }
        );
      }

      const last = await db.playlistItem.findFirst({
        where: { playlistId: playlist.id },
        orderBy: { position: "desc" },
        select: { position: true },
      });

      await db.playlistItem.create({
        data: {
          playlistId: playlist.id,
          mediaId: media.id,
          position: (last?.position ?? -1) + 1,
          addedByName: who,
        },
      });

      // Notification famille : "Aminata a ajouté Inception à Soirée Famille"
      await db.message.create({
        data: {
          householdId: zone.householdId,
          senderId: null,
          zoneId: null,
          content: `${who} a ajouté « ${media.title} » à la playlist ${playlist.name}`,
          type: "note",
        },
      });

      return NextResponse.json({ success: true }, { status: 201 });
    }

    /* ── Continue watching — position de lecture partagée foyer ── */
    if (action === "watch-progress") {
      if (!mediaId || positionSec === undefined) {
        return NextResponse.json(
          { success: false, error: "Média et position requis" },
          { status: 400 }
        );
      }

      const media = await db.mediaAsset.findUnique({
        where: { id: mediaId },
        select: { id: true, householdId: true, durationSec: true },
      });
      if (!media) {
        return NextResponse.json(
          { success: false, error: "Média introuvable" },
          { status: 404 }
        );
      }

      const pos = Math.max(0, Math.round(positionSec));
      const dur = Math.max(0, Math.round(durationSec ?? media.durationSec ?? 0));

      const progress = await db.watchProgress.upsert({
        where: { mediaId: media.id },
        update: {
          positionSec: pos,
          durationSec: dur,
          deviceLabel: (deviceLabel || "").slice(0, 60),
          memberName: (memberName || "").slice(0, 60),
        },
        create: {
          householdId: media.householdId,
          mediaId: media.id,
          positionSec: pos,
          durationSec: dur,
          deviceLabel: (deviceLabel || "").slice(0, 60),
          memberName: (memberName || "").slice(0, 60),
        },
      });

      return NextResponse.json({ success: true, progress });
    }

    /* ── "Maellis, quel film ce soir ?" — recommandations IA ── */
    if (action === "playlist-recommend") {
      let householdId: string | null = null;

      if (zoneSlug) {
        const zone = await resolveZone(zoneSlug);
        householdId = zone?.householdId ?? null;
      }
      if (!householdId && playlistId) {
        const pl = await db.playlist.findUnique({
          where: { id: playlistId },
          select: { householdId: true },
        });
        householdId = pl?.householdId ?? null;
      }
      if (!householdId) {
        return NextResponse.json(
          { success: false, error: "Zone ou playlist requise" },
          { status: 400 }
        );
      }

      const result = await recommendForHousehold({
        householdId,
        mode: mode || "tonight",
        genre,
        maxDurationMin,
        similarToTitle: similarTo,
        limit: 3,
      });

      return NextResponse.json({ success: true, ...result });
    }

    return NextResponse.json(
      { success: false, error: "Action inconnue" },
      { status: 400 }
    );
  } catch (error) {
    console.error("[Scan Actions] Error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
