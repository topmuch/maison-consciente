/* ═══════════════════════════════════════════════════════════════
   HEALTH PROFILE API — carnet santé par membre du foyer

   GET /api/health-profile?memberId=…  → profil complet + documents
                                         (métadonnées, sans binaire)
   GET /api/health-profile             → résumé de tous les membres
                                         du foyer (avec/sans profil)
   PUT /api/health-profile { memberId, bloodType?, allergies?,
         conditions?, doctorName?, doctorPhone?, insurance?, notes? }

   Scoping strict : session obligatoire + membre validé comme
   appartenant au foyer. allergies/conditions sont stockées en JSON
   stringifié (contrat Prisma), renvoyées en tableaux JSON.
   ═══════════════════════════════════════════════════════════════ */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/core/db';
import { requireRole } from '@/core/auth/guards';
import { authErrorResponse } from '@/lib/youtube-api';

export const dynamic = 'force-dynamic';

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

const upsertSchema = z.object({
  memberId: z.string().trim().min(1, 'memberId requis'),
  bloodType: z.enum(BLOOD_TYPES).nullable().optional(),
  allergies: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  conditions: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
  doctorName: z.string().trim().max(120).nullable().optional(),
  doctorPhone: z.string().trim().max(30).nullable().optional(),
  insurance: z.string().trim().max(150).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

/* ── helpers ── */
function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

async function verifyMember(householdId: string, memberId: string) {
  return db.familyMember.findFirst({
    where: { id: memberId, householdId },
    select: { id: true, name: true, role: true, avatarColor: true },
  });
}

/* ═══ GET — profil d'un membre OU résumé de tous les profils ═══ */
export async function GET(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const memberId = request.nextUrl.searchParams.get('memberId');

    /* ── Détail d'un membre : profil + documents (sans binaire) ── */
    if (memberId) {
      const member = await verifyMember(householdId, memberId);
      if (!member) {
        return NextResponse.json(
          { success: false, error: 'Membre introuvable dans ce foyer' },
          { status: 404 },
        );
      }
      const profile = await db.healthProfile.findUnique({
        where: { memberId },
        include: {
          documents: {
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              title: true,
              category: true,
              mediaItemId: true,
              expiresAt: true,
              createdAt: true,
            },
          },
        },
      });

      return NextResponse.json({
        success: true,
        member,
        profile: profile
          ? {
              ...profile,
              allergies: parseJsonArray(profile.allergies),
              conditions: parseJsonArray(profile.conditions),
            }
          : null,
        // Champ de commodité pour l'UI (profil vide par défaut)
        defaultProfile: {
          bloodType: null,
          allergies: [] as string[],
          conditions: [] as string[],
          doctorName: null,
          doctorPhone: null,
          insurance: null,
          notes: null,
          documents: [] as unknown[],
        },
      });
    }

    /* ── Résumé : tous les membres du foyer, avec ou sans profil ── */
    const members = await db.familyMember.findMany({
      where: { householdId, isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, role: true, avatarColor: true },
    });

    const profiles = await db.healthProfile.findMany({
      where: { householdId },
      include: {
        documents: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            title: true,
            category: true,
            mediaItemId: true,
            expiresAt: true,
            createdAt: true,
          },
        },
      },
    });

    // Prochain vaccin planifié par membre (rappels type "vaccine")
    const nextVaccines = await db.reminder.findMany({
      where: { householdId, type: 'vaccine', memberId: { in: members.map((m) => m.id) } },
      orderBy: { triggerAt: 'asc' },
      select: { memberId: true, triggerAt: true, text: true, notified: true },
    });

    const summary = members.map((member) => {
      const profile = profiles.find((p) => p.memberId === member.id) ?? null;
      const nextVaccine = nextVaccines.find((v) => v.memberId === member.id) ?? null;
      return {
        member,
        profile: profile
          ? {
              id: profile.id,
              bloodType: profile.bloodType,
              allergies: parseJsonArray(profile.allergies),
              conditions: parseJsonArray(profile.conditions),
              doctorName: profile.doctorName,
              doctorPhone: profile.doctorPhone,
              insurance: profile.insurance,
              notes: profile.notes,
            }
          : null,
        documentsCount: profile ? profile.documents.length : 0,
        documents: profile
          ? profile.documents.map((d) => ({
              id: d.id,
              title: d.title,
              category: d.category,
              mediaItemId: d.mediaItemId,
              expiresAt: d.expiresAt,
              createdAt: d.createdAt,
            }))
          : [],
        nextVaccine: nextVaccine
          ? { triggerAt: nextVaccine.triggerAt, text: nextVaccine.text }
          : null,
      };
    });

    return NextResponse.json({ success: true, profiles: summary });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-PROFILE] get error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}

/* ═══ PUT — upsert du profil santé d'un membre ═══ */
export async function PUT(request: NextRequest) {
  try {
    const { householdId } = await requireRole('owner', 'superadmin', 'adult', 'child');
    const parsed = upsertSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }
    const { memberId, allergies, conditions } = parsed.data;
    const member = await verifyMember(householdId, memberId);
    if (!member) {
      return NextResponse.json(
        { success: false, error: 'Membre introuvable dans ce foyer' },
        { status: 404 },
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.bloodType !== undefined) data.bloodType = parsed.data.bloodType;
    if (allergies !== undefined) data.allergies = JSON.stringify(allergies);
    if (conditions !== undefined) data.conditions = JSON.stringify(conditions);
    if (parsed.data.doctorName !== undefined) data.doctorName = parsed.data.doctorName || null;
    if (parsed.data.doctorPhone !== undefined) data.doctorPhone = parsed.data.doctorPhone || null;
    if (parsed.data.insurance !== undefined) data.insurance = parsed.data.insurance || null;
    if (parsed.data.notes !== undefined) data.notes = parsed.data.notes || null;

    const profile = await db.healthProfile.upsert({
      where: { memberId },
      create: { householdId, memberId, ...data },
      update: data,
    });

    return NextResponse.json({
      success: true,
      profile: {
        ...profile,
        allergies: parseJsonArray(profile.allergies),
        conditions: parseJsonArray(profile.conditions),
      },
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    console.error('[HEALTH-PROFILE] upsert error:', error);
    return NextResponse.json({ success: false, error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
