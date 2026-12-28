import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken } from "@/lib/qr-owner";
import { broadcastEvent } from "@/lib/sse";
import { sendPushToHousehold } from "@/lib/push-service";
import {
  findQuickMessage,
  resolveDelivery,
  parseDnd,
  callCategory,
  InternalCallPayload,
} from "@/lib/quick-messages";

/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — API des appels entre pièces

   POST /api/calls  { zoneSlug? | memberToken?, action, ... }
     send     { toMemberId, kind, categoryId?, messageId?, text,
                audioBase64?, audioDuration? }
              → InternalCall créée + broadcast SSE « internal-call »
                (ding dong + annonce Amina sur les tablettes) +
                push OneSignal en repli (app fermée).
     received { callId }  → status=delivered (écran d'appel affiché)
     answer   { callId, answerText } → status=answered + SSE
     later    { callId }  → status=read (« Plus tard ») + SSE
     resend   { callId }  → ré-émission à l'identique (nouvelle ligne)
     history  { limit? }  → derniers appels du foyer (défaut 10)
     pending  { toMemberId? } → appels non traités (24 h)
     stats    → usage réel par catégorie (30 derniers jours)

   GET /api/calls?zoneSlug=<slug>&action=history|pending
        (lecture seule pour les portails — même autorisation)

   Le token EST le portail (modèle frigo-portal / smart-shop) :
     • zoneSlug    → QR de zone (Salon, Cuisine…)
     • memberToken → QR personnel d'un membre actif (/m/<token>)
   Chaque requête est validée côté serveur ; rate-limit 60/min/IP.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const CATEGORIES = ["repas", "maison", "routine", "urgent", "affection"] as const;
const KINDS = ["quick", "custom", "voice"] as const;
const MAX_TEXT_LEN = 200;
const MAX_AUDIO_CHARS = 3_000_000; // ~30 s d'Opus/WebM en base64 (< 2,2 Mo)

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

/* ── Autorisation : le token EST le portail (zone OU membre) ── */
async function resolveScope(
  zoneSlug: unknown,
  memberToken: unknown
): Promise<{
  householdId: string;
  fromMemberId: string | null;
  fromName: string;
  fromRole: string;
  fromZoneId: string | null;
  fromRoomLabel: string;
} | null> {
  const slug = typeof zoneSlug === "string" ? zoneSlug.trim() : "";
  if (slug) {
    const zone = await prisma.zone.findUnique({
      where: { qrCode: slug },
      select: { householdId: true, id: true, name: true },
    });
    if (!zone) return null;
    return {
      householdId: zone.householdId,
      fromMemberId: null,
      fromName: zone.name,
      fromRole: "Other",
      fromZoneId: zone.id,
      fromRoomLabel: zone.name,
    };
  }
  const token = typeof memberToken === "string" ? memberToken.trim() : "";
  if (token) {
    const member = await resolveMemberByToken(token);
    if (!member || !member.isActive) return null;
    // Dernier scan du membre = sa pièce actuelle (même logique que la présence)
    const lastScan = await prisma.memberScan.findFirst({
      where: { memberId: member.id },
      orderBy: { createdAt: "desc" },
      include: { zone: { select: { id: true, name: true } } },
    });
    return {
      householdId: member.householdId,
      fromMemberId: member.id,
      fromName: member.name,
      fromRole: member.role,
      fromZoneId: lastScan?.zone.id ?? null,
      fromRoomLabel: lastScan?.zone.name ?? "la maison",
    };
  }
  return null;
}

/* ── Destinataire : membre actif du MÊME foyer + sa pièce actuelle ── */
async function resolveRecipient(householdId: string, toMemberId: unknown) {
  const id = typeof toMemberId === "string" ? toMemberId.trim() : "";
  if (!id) return null;
  const member = await prisma.familyMember.findFirst({
    where: { id, householdId, isActive: true },
    include: {
      memberScans: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: { zone: { select: { id: true, name: true } } },
      },
    },
  });
  if (!member) return null;
  return {
    id: member.id,
    name: member.name,
    role: member.role,
    dnd: parseDnd(member.memberPreferences),
    toZoneId: member.memberScans[0]?.zone.id ?? null,
    toRoomLabel: member.memberScans[0]?.zone.name ?? null,
  };
}

/* ── Payload SSE propre (sans champs internes) ── */
function toPayload(
  call: {
    id: string;
    fromMemberId: string | null;
    fromName: string;
    fromRoomLabel: string;
    toMemberId: string;
    toName: string;
    toRoomLabel: string | null;
    kind: string;
    categoryId: string | null;
    messageId: string | null;
    text: string;
    audioBase64: string | null;
    audioDuration: number;
    urgent: boolean;
    createdAt: Date;
  },
  silent: boolean
): InternalCallPayload {
  return {
    id: call.id,
    fromMemberId: call.fromMemberId,
    fromName: call.fromName,
    fromRoomLabel: call.fromRoomLabel,
    toMemberId: call.toMemberId,
    toName: call.toName,
    toRoomLabel: call.toRoomLabel,
    kind: (KINDS as readonly string[]).includes(call.kind)
      ? (call.kind as InternalCallPayload["kind"])
      : "quick",
    categoryId: call.categoryId,
    messageId: call.messageId,
    text: call.text,
    audioBase64: call.audioBase64,
    audioDuration: call.audioDuration,
    urgent: call.urgent,
    silent,
    createdAt: call.createdAt.toISOString(),
  };
}

/* ═══ POST ═══ */
export async function POST(req: NextRequest) {
  try {
    const limited = rateLimit(clientIp(req), 60, 60_000);
    if (limited.limited) {
      return fail(429, `Trop de requêtes — réessayez dans ${limited.retryAfter} s`);
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return fail(400, "Corps de requête JSON invalide");
    }

    const scope = await resolveScope(body.zoneSlug, body.memberToken);
    if (!scope) {
      return fail(401, "QR de zone ou token membre requis (portail non reconnu)");
    }

    const action = typeof body.action === "string" ? body.action : "";

    /* ── ENVOI D'UN APPEL ── */
    if (action === "send") {
      const recipient = await resolveRecipient(scope.householdId, body.toMemberId);
      if (!recipient) {
        return fail(404, "Destinataire introuvable dans ce foyer");
      }
      if (recipient.id === scope.fromMemberId) {
        return fail(400, "Impossible de s'appeler soi-même");
      }

      const kind = (KINDS as readonly string[]).includes(String(body.kind))
        ? (String(body.kind) as (typeof KINDS)[number])
        : "quick";
      const categoryId = CATEGORIES.includes(String(body.categoryId) as (typeof CATEGORIES)[number])
        ? String(body.categoryId)
        : null;
      const messageId = typeof body.messageId === "string" ? body.messageId.trim() : null;

      // Résolution du texte selon le type de message
      let text = typeof body.text === "string" ? body.text.trim() : "";
      let audioBase64: string | null = null;
      let audioDuration = Number(body.audioDuration) || 0;

      if (kind === "quick") {
        if (!categoryId || !messageId) {
          return fail(400, "Message rapide : categoryId et messageId requis");
        }
        const tpl = findQuickMessage(categoryId, messageId);
        if (!tpl) {
          // Peut-être un message personnalisé du foyer avec ce couple catégorie/id
          const custom = await prisma.quickMessage.findFirst({
            where: { householdId: scope.householdId, category: categoryId, id: messageId },
          });
          if (!custom) return fail(404, "Message rapide inconnu");
          text = custom.text;
          await prisma.quickMessage.update({
            where: { id: custom.id },
            data: { usageCount: { increment: 1 } },
          });
        } else {
          text = tpl.text;
        }
      } else if (kind === "custom") {
        if (!text) return fail(400, "Message personnalisé vide");
        if (text.length > MAX_TEXT_LEN) {
          return fail(400, `Message trop long (${text.length}/${MAX_TEXT_LEN} caractères)`);
        }
        if (typeof body.audioBase64 === "string" && body.audioBase64.length > 0) {
          return fail(400, "Un message texte ne peut pas contenir d'audio");
        }
      } else {
        // voice — audio obligatoire, texte optionnel (légende)
        const audio = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
        if (!audio.startsWith("data:audio/")) {
          return fail(400, "Message vocal : audio invalide (data:audio/… requis)");
        }
        if (audio.length > MAX_AUDIO_CHARS) {
          return fail(400, "Message vocal trop long (30 s maximum)");
        }
        audioBase64 = audio;
        audioDuration = Math.min(Math.max(audioDuration, 1), 30);
        text = text || "Message vocal";
        if (text.length > MAX_TEXT_LEN) text = text.slice(0, MAX_TEXT_LEN);
      }

      const urgent = categoryId === "urgent";

      // DND du destinataire + bypass enfant → parent
      const delivery = resolveDelivery({
        dnd: recipient.dnd,
        urgent,
        fromRole: scope.fromRole,
        toRole: recipient.role,
      });

      const call = await prisma.internalCall.create({
        data: {
          householdId: scope.householdId,
          fromMemberId: scope.fromMemberId,
          fromName: scope.fromName,
          fromZoneId: scope.fromZoneId,
          fromRoomLabel: scope.fromRoomLabel,
          toMemberId: recipient.id,
          toName: recipient.name,
          toZoneId: recipient.toZoneId,
          toRoomLabel: recipient.toRoomLabel,
          kind,
          categoryId,
          messageId: kind === "quick" ? messageId : null,
          text, // v40 : texte STOCKÉ PROPRE (jamais d\u2019icône ni de préfixe — Amina lit le texte tel quel)
          audioBase64,
          audioDuration,
          urgent,
          status: "sent",
        },
      });

      if (delivery.blocked) {
        // Mode Nuit : l'appel est archivé mais n'interrompt personne
        return NextResponse.json({
          success: true,
          blocked: true,
          reason: delivery.reason,
          callId: call.id,
          message: `${recipient.name} est en mode Nuit (22 h – 7 h) — seul un message URGENT passe.`,
        });
      }

      const payload = toPayload(call, delivery.silent);
      broadcastEvent(scope.householdId, "internal-call", payload);

      // Repli push (app fermée) — OneSignal si configuré, jamais en silencieux
      if (!delivery.silent || urgent) {
        void sendPushToHousehold(
          scope.householdId,
          urgent ? `🚨 URGENT — Appel pour ${recipient.name}` : `🔔 Appel pour ${recipient.name}`,
          `${scope.fromName} (${scope.fromRoomLabel}) : ${call.text}`,
          {
            url: "/",
            data: { callId: call.id, type: "internal_call", toMemberId: recipient.id },
            priority: urgent ? 10 : 8,
          }
        ).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        blocked: false,
        silent: delivery.silent,
        callId: call.id,
        toRoomLabel: recipient.toRoomLabel,
        message: delivery.silent
          ? `Appel envoyé à ${recipient.name} (mode silencieux — notification visuelle uniquement)`
          : `Appel envoyé à ${recipient.name}`,
      });
    }

    /* ── RÉPONSE DU DESTINATAIRE ── */
    if (action === "answer" || action === "later") {
      const callId = typeof body.callId === "string" ? body.callId.trim() : "";
      if (!callId) return fail(400, "callId requis");
      const call = await prisma.internalCall.findFirst({
        where: { id: callId, householdId: scope.householdId },
      });
      if (!call) return fail(404, "Appel introuvable");

      let answerText = "";
      if (action === "answer") {
        answerText = typeof body.answerText === "string" ? body.answerText.trim() : "";
        if (!answerText) answerText = "J'arrive";
        if (answerText.length > MAX_TEXT_LEN) {
          return fail(400, `Réponse trop longue (${MAX_TEXT_LEN} caractères max)`);
        }
      } else {
        answerText = "Plus tard";
      }

      const updated = await prisma.internalCall.update({
        where: { id: callId },
        data: {
          status: action === "answer" ? "answered" : "read",
          answerText,
          answeredAt: action === "answer" ? new Date() : null,
          readAt: action === "later" ? new Date() : call.readAt,
        },
      });

      broadcastEvent(scope.householdId, "internal-call-answered", {
        callId: updated.id,
        toName: updated.toName,
        fromMemberId: updated.fromMemberId,
        answerText,
        answeredAt: new Date().toISOString(),
        kind: action === "answer" ? "answered" : "later",
      });

      return NextResponse.json({ success: true, status: updated.status, answerText });
    }

    /* ── ACCUSÉS D'AFFICHAGE ── */
    if (action === "received" || action === "read") {
      const callId = typeof body.callId === "string" ? body.callId.trim() : "";
      if (!callId) return fail(400, "callId requis");
      const call = await prisma.internalCall.findFirst({
        where: { id: callId, householdId: scope.householdId },
      });
      if (!call) return fail(404, "Appel introuvable");
      const updated = await prisma.internalCall.update({
        where: { id: callId },
        data:
          action === "received"
            ? {
                status: call.status === "answered" ? "answered" : "delivered",
                deliveredAt: call.deliveredAt ?? new Date(),
              }
            : {
                status: call.status === "answered" ? "answered" : "read",
                readAt: call.readAt ?? new Date(),
              },
      });
      broadcastEvent(scope.householdId, "internal-call-status", {
        callId: updated.id,
        status: updated.status,
      });
      return NextResponse.json({ success: true, status: updated.status });
    }

    /* ── RENVOI D'UN APPEL (bouton « 🔄 Renvoyer » de l'historique) ── */
    if (action === "resend") {
      const callId = typeof body.callId === "string" ? body.callId.trim() : "";
      if (!callId) return fail(400, "callId requis");
      const original = await prisma.internalCall.findFirst({
        where: { id: callId, householdId: scope.householdId },
      });
      if (!original) return fail(404, "Appel introuvable");

      const recipient = await resolveRecipient(scope.householdId, original.toMemberId);
      if (!recipient) return fail(404, "Destinataire n'est plus actif dans ce foyer");

      const delivery = resolveDelivery({
        dnd: recipient.dnd,
        urgent: original.urgent,
        fromRole: scope.fromRole,
        toRole: recipient.role,
      });

      const call = await prisma.internalCall.create({
        data: {
          householdId: scope.householdId,
          fromMemberId: scope.fromMemberId,
          fromName: scope.fromName,
          fromZoneId: scope.fromZoneId,
          fromRoomLabel: scope.fromRoomLabel,
          toMemberId: recipient.id,
          toName: recipient.name,
          toZoneId: recipient.toZoneId,
          toRoomLabel: recipient.toRoomLabel,
          kind: original.kind,
          categoryId: original.categoryId,
          messageId: original.messageId,
          text: original.text,
          audioBase64: original.audioBase64,
          audioDuration: original.audioDuration,
          urgent: original.urgent,
          status: "sent",
        },
      });

      if (delivery.blocked) {
        return NextResponse.json({
          success: true,
          blocked: true,
          reason: delivery.reason,
          callId: call.id,
          message: `${recipient.name} est en mode Nuit — l'appel est archivé sans sonner.`,
        });
      }

      broadcastEvent(scope.householdId, "internal-call", toPayload(call, delivery.silent));
      if (!delivery.silent || original.urgent) {
        void sendPushToHousehold(
          scope.householdId,
          `🔔 Appel pour ${recipient.name}`,
          `${scope.fromName} (${scope.fromRoomLabel}) : ${call.text}`,
          { url: "/", data: { callId: call.id, type: "internal_call" }, priority: 8 }
        ).catch(() => {});
      }
      return NextResponse.json({
        success: true,
        blocked: false,
        silent: delivery.silent,
        callId: call.id,
        message: `Appel renvoyé à ${recipient.name}`,
      });
    }

    /* ── HISTORIQUE ── */
    if (action === "history") {
      const limit = Math.min(Math.max(Number(body.limit) || 10, 1), 50);
      const calls = await prisma.internalCall.findMany({
        where: { householdId: scope.householdId },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          fromName: true,
          fromRoomLabel: true,
          toName: true,
          toRoomLabel: true,
          kind: true,
          categoryId: true,
          text: true,
          audioBase64: true,
          audioDuration: true,
          urgent: true,
          status: true,
          answerText: true,
          createdAt: true,
        },
      });
      return NextResponse.json({ success: true, calls });
    }

    /* ── APPELS EN ATTENTE (24 h, non traités) ──
       Scope membre → SES appels par défaut ; scope zone → tout le foyer */
    if (action === "pending") {
      const since = new Date(Date.now() - 24 * 3600 * 1000);
      const requestedMember = typeof body.toMemberId === "string" ? body.toMemberId.trim() : "";
      const filterMember = requestedMember || scope.fromMemberId || "";
      const calls = await prisma.internalCall.findMany({
        where: {
          householdId: scope.householdId,
          createdAt: { gte: since },
          status: { in: ["sent", "delivered"] },
          ...(filterMember ? { toMemberId: filterMember } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          fromName: true,
          fromRoomLabel: true,
          toMemberId: true,
          toName: true,
          toRoomLabel: true, // v40 — filtre par pièce côté portails (sonnerie ciblée)
          kind: true,
          categoryId: true,
          text: true,
          audioBase64: true,
          audioDuration: true,
          urgent: true,
          status: true,
          createdAt: true,
        },
      });
      return NextResponse.json({ success: true, calls });
    }

    /* ── STATS D'USAGE (Phase 3) ── */
    if (action === "stats") {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const [byCategory, byMessage, total] = await Promise.all([
        prisma.internalCall.groupBy({
          by: ["categoryId"],
          where: { householdId: scope.householdId, createdAt: { gte: since } },
          _count: { _all: true },
        }),
        prisma.internalCall.groupBy({
          by: ["messageId"],
          where: {
            householdId: scope.householdId,
            createdAt: { gte: since },
            messageId: { not: null },
          },
          _count: { _all: true },
        }),
        prisma.internalCall.count({ where: { householdId: scope.householdId } }),
      ]);
      return NextResponse.json({
        success: true,
        totalCalls: total,
        last30d: byCategory.map((c) => ({
          categoryId: c.categoryId,
          label: callCategory(c.categoryId).label,
          count: c._count._all,
        })),
        byMessage: byMessage.map((m) => ({ messageId: m.messageId, count: m._count._all })),
      });
    }

    return fail(400, "Action inconnue");
  } catch (err) {
    console.error("[Calls] POST error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}

/* ═══ GET — lecture simple pour les portails (history / pending) ═══ */
export async function GET(req: NextRequest) {
  try {
    const limited = rateLimit(clientIp(req), 60, 60_000);
    if (limited.limited) {
      return fail(429, `Trop de requêtes — réessayez dans ${limited.retryAfter} s`);
    }
    const scope = await resolveScope(
      req.nextUrl.searchParams.get("zoneSlug"),
      req.nextUrl.searchParams.get("memberToken")
    );
    if (!scope) {
      return fail(401, "QR de zone ou token membre requis");
    }
    const action = req.nextUrl.searchParams.get("action") || "history";

    if (action === "history") {
      const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit")) || 10, 1), 50);
      const calls = await prisma.internalCall.findMany({
        where: { householdId: scope.householdId },
        orderBy: { createdAt: "desc" },
        take: limit,
        select: {
          id: true,
          fromName: true,
          fromRoomLabel: true,
          toName: true,
          toRoomLabel: true,
          kind: true,
          categoryId: true,
          text: true,
          audioBase64: true,
          audioDuration: true,
          urgent: true,
          status: true,
          answerText: true,
          createdAt: true,
        },
      });
      return NextResponse.json({ success: true, calls });
    }

    if (action === "pending") {
      const since = new Date(Date.now() - 24 * 3600 * 1000);
      const requestedMember = req.nextUrl.searchParams.get("toMemberId")?.trim() || "";
      const filterMember = requestedMember || scope.fromMemberId || "";
      const calls = await prisma.internalCall.findMany({
        where: {
          householdId: scope.householdId,
          createdAt: { gte: since },
          status: { in: ["sent", "delivered"] },
          ...(filterMember ? { toMemberId: filterMember } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          fromName: true,
          fromRoomLabel: true,
          toMemberId: true,
          toName: true,
          toRoomLabel: true, // v40 — filtre par pièce côté portails (sonnerie ciblée)
          kind: true,
          categoryId: true,
          text: true,
          audioBase64: true,
          audioDuration: true,
          urgent: true,
          status: true,
          createdAt: true,
        },
      });
      return NextResponse.json({ success: true, calls });
    }

    if (action === "stats") {
      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const byCategory = await prisma.internalCall.groupBy({
        by: ["categoryId"],
        where: { householdId: scope.householdId, createdAt: { gte: since } },
        _count: { _all: true },
      });
      return NextResponse.json({
        success: true,
        last30d: byCategory.map((c) => ({
          categoryId: c.categoryId,
          label: callCategory(c.categoryId).label,
          count: c._count._all,
        })),
      });
    }

    return fail(400, "Action inconnue");
  } catch (err) {
    console.error("[Calls] GET error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}
