import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { db } from "@/core/db";

/* ═══════════════════════════════════════════════════════
   STAFF MAISON — helpers partagés (routes /api/housekeeper/*)

   Next interdit les exports extra dans les route handlers :
   toute logique commune (rôles, résolution badge, origine
   publique des QR, sanitization photos) vit ici.
   ═══════════════════════════════════════════════════════ */

/* ── Rôles du staff maison ── */
export const HOUSEKEEPER_ROLES = ["menage", "cuisine", "jardin", "gardien", "autre"] as const;
export type HousekeeperRole = (typeof HOUSEKEEPER_ROLES)[number];

export const HOUSEKEEPER_ROLE_LABELS: Record<HousekeeperRole, string> = {
  menage: "Ménage",
  cuisine: "Cuisine",
  jardin: "Jardin",
  gardien: "Gardien",
  autre: "Autre",
};

export function isHousekeeperRole(role: unknown): role is HousekeeperRole {
  return typeof role === "string" && (HOUSEKEEPER_ROLES as readonly string[]).includes(role);
}

/* ── JSON sûr (payloads stockés en TEXT) ── */
export function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    return (v ?? fallback) as T;
  } catch {
    return fallback;
  }
}

/* ── Badge staff : « HKST-<uuid> », actif + appartenant au foyer ── */
export function newBadgeToken(): string {
  return `HKST-${randomUUID()}`;
}

export function looksLikeBadgeToken(token: unknown): token is string {
  return typeof token === "string" && token.startsWith("HKST-") && token.length > 10;
}

/** Résout un badgeToken en staff ACTIF du foyer (ou null). */
export async function resolveStaffByToken(householdId: string, staffToken: unknown) {
  if (!looksLikeBadgeToken(staffToken)) return null;
  return db.housekeeperStaff.findFirst({
    where: { badgeToken: staffToken, householdId, isActive: true },
    select: { id: true, name: true, role: true },
  });
}

/** Liste des staff actifs d'un foyer (écran « Qui êtes-vous ? »). */
export async function activeStaffList(householdId: string) {
  const rows = await db.housekeeperStaff.findMany({
    where: { householdId, isActive: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, role: true, badgeToken: true },
  });
  return rows;
}

/* ── Photos dataURL (garde-fous portail) ── */
export function cleanPhotoList(photos: unknown, max = 4): string[] {
  return Array.isArray(photos)
    ? (photos as unknown[])
        .filter((p): p is string => typeof p === "string" && p.startsWith("data:image/"))
        .slice(0, max)
    : [];
}

/* ── Origine PUBLIQUE (même logique que family/member-qr) :
   derrière un proxy, req.nextUrl.origin vaut l'adresse interne
   du conteneur → on reconstruit depuis x-forwarded-host,
   puis NEXT_PUBLIC_APP_URL, puis l'origine de la requête. ── */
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

/** URL encodée dans le badge QR d'un staff : <origine>/menage/<slug>?staff=<token> */
export function staffBadgeUrl(origin: string, qrSlug: string, badgeToken: string): string {
  return `${origin}/menage/${qrSlug}?staff=${badgeToken}`;
}

/* ── Mois de performance « YYYY-MM » ── */
export const PERIOD_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentPeriodMonth(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/* ── Sérialisation staff (réponse API) ── */
export function serializeStaff(s: {
  id: string;
  name: string;
  phone: string | null;
  role: string;
  badgeToken: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  stats?: { daysWorked30d: number; lastVisit: string | null };
}) {
  return {
    id: s.id,
    name: s.name,
    phone: s.phone,
    role: s.role,
    roleLabel: isHousekeeperRole(s.role) ? HOUSEKEEPER_ROLE_LABELS[s.role] : s.role,
    badgeToken: s.badgeToken,
    isActive: s.isActive,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    ...(s.stats ? { stats: s.stats } : {}),
  };
}

/* ── Sérialisation note de performance ── */
export function serializeReview(r: {
  id: string;
  staffId: string;
  periodMonth: string;
  rating: number;
  punctuality: number | null;
  quality: number | null;
  comment: string | null;
  createdAt: Date;
  updatedAt: Date;
  staff?: { name: string; role: string } | null;
}) {
  return {
    id: r.id,
    staffId: r.staffId,
    periodMonth: r.periodMonth,
    rating: r.rating,
    punctuality: r.punctuality,
    quality: r.quality,
    comment: r.comment,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    ...(r.staff ? { staffName: r.staff.name, staffRole: r.staff.role } : {}),
  };
}

/* ── Note entière bornée 1-5 (ou null) ── */
export function score1to5(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}
