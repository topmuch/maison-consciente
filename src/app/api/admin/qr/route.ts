import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { resolveMemberByToken, isOwnerMember } from "@/lib/qr-owner";

/* ═══════════════════════════════════════════════════════════════
   ADMIN QR — gestion du système depuis le QR personnel du
   PROPRIÉTAIRE (bouton « Mode Admin » de la page /m/<token>)

   Autorisation : le token QR personnel du membre EST le portail,
   mais les actions admin exigent en plus le statut propriétaire
   (compte owner/superadmin lié au membre, ou email propriétaire).
   Voir src/lib/qr-owner.ts — vérification à CHAQUE requête.

   GET  /api/admin/qr?token=<scanQrToken>
     → foyer + zones (+ compteurs) + membres + stats

   POST /api/admin/qr?token=<scanQrToken>  { action, ... }
     → rename-zone        { zoneId, name }
     → rename-member      { memberId, name, role? }
     → toggle-member      { memberId, isActive }
     → regen-member-qr    { memberId }      → nouveau token QR
     → update-household   { name?, contactEmail?, contactPhone?,
                            templateSlug?, isQuietMode? }

   Aucune suppression destructive depuis le téléphone : renommer,
   activer/désactiver, régénérer — le dashboard reste l'outil des
   opérations lourdes (suppression zone/membre, facturation…).
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const ALLOWED_TEMPLATES = new Set(["nexus-modern", "dark"]);
const MEMBER_ROLES = new Set(["Parent", "Child", "Elderly", "Other"]);

/* Origine PUBLIQUE (proxy Coolify/Traefik) — même logique que
   /api/family/member-qr : les QR imprimés doivent pointer vers
   le domaine public, pas l'adresse interne du conteneur. */
function publicOrigin(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (
    host &&
    !host.startsWith("0.0.0.0") &&
    !host.startsWith("localhost") &&
    !host.startsWith("127.")
  ) {
    const proto = req.headers.get("x-forwarded-proto") ?? "https";
    return `${proto}://${host}`;
  }
  const envUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  if (envUrl) return envUrl.replace(/\/+$/, "");
  return req.nextUrl.origin;
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ success: false, error, ...extra }, { status });
}

/** Authentifie le propriétaire par token QR personnel — renvoie
    soit la réponse d'erreur, soit le membre + son foyer. */
async function requireQrOwner(req: NextRequest, maxPerMinute: number) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) {
    return { error: fail(400, "token requis") };
  }

  const limit = rateLimit(`qr-admin:${clientIp(req)}`, maxPerMinute, 60_000);
  if (limit.limited) {
    return {
      error: fail(429, "Trop de requêtes — réessayez dans un instant", {
        retryAfter: limit.retryAfter,
      }),
    };
  }

  const member = await resolveMemberByToken(token);
  if (!member || !member.isActive) {
    return { error: fail(404, "QR personnel non reconnu") };
  }

  const isOwner = await isOwnerMember(member).catch(() => false);
  if (!isOwner) {
    return { error: fail(403, "Accès réservé au propriétaire du foyer") };
  }

  return { member };
}

/* ──────────────────────────────  GET  ────────────────────────── */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireQrOwner(req, 60);
    if ("error" in auth) return auth.error;
    const { member } = auth;
    const householdId = member.householdId;

    const [household, zones, members] = await Promise.all([
      prisma.household.findUnique({
        where: { id: householdId },
        select: {
          id: true,
          name: true,
          contactEmail: true,
          contactPhone: true,
          templateSlug: true,
          isQuietMode: true,
          subscriptionPlan: true,
          _count: { select: { messages: true, zones: true } },
        },
      }),
      prisma.zone.findMany({
        where: { householdId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          qrCode: true,
          icon: true,
          color: true,
          createdAt: true,
          _count: { select: { messages: true, memberScans: true } },
        },
      }),
      prisma.familyMember.findMany({
        where: { householdId },
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          name: true,
          role: true,
          avatarColor: true,
          email: true,
          isActive: true,
          scanQrToken: true,
        },
      }),
    ]);

    if (!household) {
      return fail(404, "Foyer introuvable");
    }

    const membersActive = members.filter((m) => m.isActive).length;

    return NextResponse.json({
      success: true,
      owner: { memberId: member.id, name: member.name },
      household: {
        id: household.id,
        name: household.name,
        contactEmail: household.contactEmail,
        contactPhone: household.contactPhone,
        templateSlug: household.templateSlug,
        isQuietMode: household.isQuietMode,
        subscriptionPlan: household.subscriptionPlan,
        messageCount: household._count.messages,
      },
      zones: zones.map((z) => ({
        id: z.id,
        name: z.name,
        qrCode: z.qrCode,
        icon: z.icon,
        color: z.color,
        createdAt: z.createdAt.toISOString(),
        messageCount: z._count.messages,
        scanCount: z._count.memberScans,
      })),
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        role: m.role,
        avatarColor: m.avatarColor,
        email: m.email,
        isActive: m.isActive,
        hasQrToken: Boolean(m.scanQrToken),
        isMe: m.id === member.id,
      })),
      stats: {
        zones: zones.length,
        membersTotal: members.length,
        membersActive,
        messages: household._count.messages,
      },
    });
  } catch (err) {
    console.error("[AdminQR] GET error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}

/* ──────────────────────────────  POST  ───────────────────────── */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireQrOwner(req, 30);
    if ("error" in auth) return auth.error;
    const { member } = auth;
    const householdId = member.householdId;

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return fail(400, "Corps JSON invalide");
    }
    const action = typeof body.action === "string" ? body.action : "";

    /* ── Renommer une zone (les QR imprimés continuent de marcher :
           seul le nom d'affichage change, le slug qrCode ne bouge pas) ── */
    if (action === "rename-zone") {
      const zoneId = typeof body.zoneId === "string" ? body.zoneId : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!zoneId || !name) {
        return fail(400, "zoneId et name requis");
      }
      if (name.length > 50) {
        return fail(400, "Le nom doit faire 50 caractères maximum");
      }
      const zone = await prisma.zone.findFirst({ where: { id: zoneId, householdId } });
      if (!zone) return fail(404, "Zone introuvable");
      const updated = await prisma.zone.update({
        where: { id: zone.id },
        data: { name },
        select: { id: true, name: true },
      });
      return NextResponse.json({ success: true, zone: updated });
    }

    /* ── Renommer un membre (+ rôle optionnel) ── */
    if (action === "rename-member") {
      const memberId = typeof body.memberId === "string" ? body.memberId : "";
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const role = typeof body.role === "string" ? body.role : undefined;
      if (!memberId || !name) {
        return fail(400, "memberId et name requis");
      }
      if (name.length > 50) {
        return fail(400, "Le nom doit faire 50 caractères maximum");
      }
      if (role !== undefined && !MEMBER_ROLES.has(role)) {
        return fail(400, "Rôle invalide");
      }
      const target = await prisma.familyMember.findFirst({
        where: { id: memberId, householdId },
      });
      if (!target) return fail(404, "Membre introuvable");
      const updated = await prisma.familyMember.update({
        where: { id: target.id },
        data: { name, ...(role !== undefined ? { role } : {}) },
        select: { id: true, name: true, role: true },
      });
      return NextResponse.json({ success: true, member: updated });
    }

    /* ── Activer / désactiver un membre (QR personnel instantanément
           refusé si désactivé — le membre ne peut plus s'identifier) ── */
    if (action === "toggle-member") {
      const memberId = typeof body.memberId === "string" ? body.memberId : "";
      const isActive = typeof body.isActive === "boolean" ? body.isActive : null;
      if (!memberId || isActive === null) {
        return fail(400, "memberId et isActive requis");
      }
      if (!isActive && memberId === member.id) {
        return fail(400, "Impossible de désactiver votre propre carte");
      }
      const target = await prisma.familyMember.findFirst({
        where: { id: memberId, householdId },
      });
      if (!target) return fail(404, "Membre introuvable");
      const updated = await prisma.familyMember.update({
        where: { id: target.id },
        data: { isActive },
        select: { id: true, name: true, isActive: true },
      });
      return NextResponse.json({ success: true, member: updated });
    }

    /* ── Régénérer le QR personnel d'un membre (QR perdu / compromis —
           l'ancien token devient immédiatement invalide) ── */
    if (action === "regen-member-qr") {
      const memberId = typeof body.memberId === "string" ? body.memberId : "";
      if (!memberId) return fail(400, "memberId requis");
      const target = await prisma.familyMember.findFirst({
        where: { id: memberId, householdId },
      });
      if (!target) return fail(404, "Membre introuvable");
      const { randomUUID } = await import("crypto");
      const newToken = `MQLS-${randomUUID()}`;
      await prisma.familyMember.update({
        where: { id: target.id },
        data: { scanQrToken: newToken },
      });
      return NextResponse.json({
        success: true,
        member: { id: target.id, name: target.name },
        token: newToken,
        qrUrl: `${publicOrigin(req)}/m/${newToken}`,
      });
    }

    /* ── Réglages du foyer ── */
    if (action === "update-household") {
      const data: Record<string, unknown> = {};

      if (body.name !== undefined) {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (!name || name.length > 100) {
          return fail(400, "Nom du foyer invalide (1-100 caractères)");
        }
        data.name = name;
      }
      if (body.contactEmail !== undefined) {
        const email = typeof body.contactEmail === "string" ? body.contactEmail.trim() : "";
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return fail(400, "Adresse email invalide");
        }
        data.contactEmail = email || null;
      }
      if (body.contactPhone !== undefined) {
        const phone = typeof body.contactPhone === "string" ? body.contactPhone.trim() : "";
        if (phone.length > 30) {
          return fail(400, "Numéro de téléphone trop long");
        }
        data.contactPhone = phone || null;
      }
      if (body.templateSlug !== undefined) {
        const slug = typeof body.templateSlug === "string" ? body.templateSlug : "";
        if (!ALLOWED_TEMPLATES.has(slug)) {
          return fail(400, "Template invalide");
        }
        data.templateSlug = slug;
      }
      if (body.isQuietMode !== undefined) {
        if (typeof body.isQuietMode !== "boolean") {
          return fail(400, "isQuietMode doit être un booléen");
        }
        data.isQuietMode = body.isQuietMode;
      }

      if (Object.keys(data).length === 0) {
        return fail(400, "Aucun champ à mettre à jour");
      }

      const updated = await prisma.household.update({
        where: { id: householdId },
        data,
        select: {
          id: true,
          name: true,
          contactEmail: true,
          contactPhone: true,
          templateSlug: true,
          isQuietMode: true,
        },
      });
      return NextResponse.json({ success: true, household: updated });
    }

    return fail(400, "Action inconnue");
  } catch (err) {
    console.error("[AdminQR] POST error:", err);
    return fail(500, "Erreur interne du serveur");
  }
}
