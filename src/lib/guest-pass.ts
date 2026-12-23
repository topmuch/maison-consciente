import type { NextRequest } from "next/server";

/* ═══════════════════════════════════════════════════════
   PASSES INVITÉS TEMPORAIRES — helpers partagés (API routes)

   Utilisé par /api/guest-passes, /api/guest-passes/[id] et
   /api/guest-passes/portal. Aucune dépendance côté client.
   ═══════════════════════════════════════════════════════ */

export type PassStatus = "actif" | "expire" | "revoque";

/** État dérivé du pass : révoqué > expiré > actif (aucun champ stocké). */
export function passStatus(pass: { revokedAt: Date | null; expiresAt: Date }): PassStatus {
  if (pass.revokedAt) return "revoque";
  if (pass.expiresAt.getTime() < Date.now()) return "expire";
  return "actif";
}

/** Un pass est-il encore utilisable (ni révoqué, ni expiré) ? */
export function isPassValid(pass: { revokedAt: Date | null; expiresAt: Date }): boolean {
  return passStatus(pass) === "actif";
}

/** Raison d'invalidité d'un pass (pour les messages explicites du portail). */
export function passInvalidReason(pass: { revokedAt: Date | null; expiresAt: Date }): "revoked" | "expired" | null {
  if (pass.revokedAt) return "revoked";
  if (pass.expiresAt.getTime() < Date.now()) return "expired";
  return null;
}

export function parseZoneIds(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Sérialisation homogène d'un pass pour les réponses JSON. */
export function serializePass(pass: {
  id: string;
  token: string;
  guestName: string;
  guestType: string;
  company: string | null;
  phone: string | null;
  allowedZoneIds: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: pass.id,
    token: pass.token,
    guestName: pass.guestName,
    guestType: pass.guestType,
    company: pass.company,
    phone: pass.phone,
    allowedZoneIds: parseZoneIds(pass.allowedZoneIds),
    expiresAt: pass.expiresAt.toISOString(),
    revokedAt: pass.revokedAt ? pass.revokedAt.toISOString() : null,
    createdAt: pass.createdAt.toISOString(),
    status: passStatus(pass),
  };
}

/* Origine PUBLIQUE : derrière un proxy (Coolify/Traefik), req.nextUrl.origin
   vaut l'adresse interne du conteneur → on reconstruit depuis les en-têtes
   forwarded, puis NEXT_PUBLIC_APP_URL, puis l'origine de la requête.
   (Même technique que /api/family/member-qr.) */
export function publicOrigin(req: NextRequest): string {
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
