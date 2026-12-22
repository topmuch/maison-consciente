import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/server-auth";
import { prisma } from "@/lib/db";
import {
  getEmailStatus,
  getHouseholdEmailSettings,
  saveHouseholdEmailSettings,
  SMTP_PRESETS,
} from "@/lib/household-mailer";

/* ═══════════════════════════════════════════════════════
   HOUSEHOLD EMAIL SETTINGS (SaaS)

   GET  /api/household/email-settings — réglages + statut + destinataires
   PUT  /api/household/email-settings — enregistre serveur + fréquence
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const putSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(["gmail", "brevo", "custom"]).optional(),
  email: z.string().trim().max(200).optional(),
  newPassword: z.string().max(300).optional(),
  fromName: z.string().trim().max(80).optional(),
  immediate: z.boolean().optional(),
  summary: z.boolean().optional(),
  weeklyReport: z.boolean().optional(),
  host: z.string().trim().max(200).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  secure: z.boolean().optional(),
});

async function requireOwner() {
  const { householdId, user } = await getAuthUser();
  const role = (user.role || "").toLowerCase();
  if (role !== "owner" && role !== "superadmin") {
    throw new Error("FORBIDDEN");
  }
  return { householdId };
}

export async function GET() {
  try {
    const { householdId } = await requireOwner();

    const [settings, status, household, members] = await Promise.all([
      getHouseholdEmailSettings(householdId),
      getEmailStatus(householdId),
      prisma.household.findUnique({
        where: { id: householdId },
        select: { name: true, contactEmail: true },
      }),
      prisma.familyMember.findMany({
        where: { householdId, isActive: true },
        select: { id: true, name: true, email: true, notifyMode: true },
        orderBy: { name: "asc" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      settings: {
        enabled: settings.enabled,
        provider: settings.provider,
        email: settings.email,
        fromName: settings.fromName,
        immediate: settings.immediate,
        summary: settings.summary,
        weeklyReport: settings.weeklyReport,
        hasPassword: Boolean(settings.passEnc),
        lastSummaryAt: settings.lastSummaryAt,
        lastWeeklyAt: settings.lastWeeklyAt,
      },
      status,
      ownerEmail: household?.contactEmail ?? null,
      householdName: household?.name ?? "",
      members: members.map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        notifyMode: m.notifyMode,
      })),
      presets: SMTP_PRESETS,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, error: "Réservé au propriétaire" }, { status: 403 });
    }
    console.error("[EmailSettings] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur serveur" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { householdId } = await requireOwner();
    const body = await req.json();
    const parsed = putSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Données invalides" },
        { status: 400 },
      );
    }
    const d = parsed.data;

    if (d.enabled && d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) {
      return NextResponse.json({ success: false, error: "Adresse email invalide" }, { status: 400 });
    }
    if (d.enabled && d.provider === "custom" && (!d.host || !d.email)) {
      return NextResponse.json(
        { success: false, error: "SMTP personnalisé : hôte et email requis" },
        { status: 400 },
      );
    }

    const saved = await saveHouseholdEmailSettings(householdId, {
      enabled: d.enabled,
      provider: d.provider,
      email: d.email !== undefined ? d.email.toLowerCase() : undefined,
      newPassword: d.newPassword,
      fromName: d.fromName,
      immediate: d.immediate,
      summary: d.summary,
      weeklyReport: d.weeklyReport,
      host: d.host,
      port: d.port,
      secure: d.secure,
    });

    const status = await getEmailStatus(householdId);
    return NextResponse.json({
      success: true,
      status,
      settings: {
        enabled: saved.enabled,
        provider: saved.provider,
        email: saved.email,
        fromName: saved.fromName,
        immediate: saved.immediate,
        summary: saved.summary,
        weeklyReport: saved.weeklyReport,
        hasPassword: Boolean(saved.passEnc),
        lastWeeklyAt: saved.lastWeeklyAt,
      },
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    if (err instanceof Error && err.message === "FORBIDDEN") {
      return NextResponse.json({ success: false, error: "Réservé au propriétaire" }, { status: 403 });
    }
    console.error("[EmailSettings] PUT error:", err);
    return NextResponse.json({ success: false, error: "Erreur serveur" }, { status: 500 });
  }
}
