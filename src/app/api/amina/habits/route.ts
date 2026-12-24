import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { learnHabitsForHousehold, formatMinutes } from '@/lib/amina-habits';

/* ═══════════════════════════════════════════════════════════════
   AMINA — API du Centre des Habitudes (Phase 3)

   GET /api/amina/habits           → patterns appris, groupés par membre
   GET /api/amina/habits?learn=1   → relance l'apprentissage d'abord
        (bouton « Apprendre maintenant »), puis renvoie la liste
   ═══════════════════════════════════════════════════════════════ */

const WEEKDAY_LABELS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    const learn = req.nextUrl.searchParams.get('learn') === '1';

    let learned = 0;
    if (learn) {
      learned = await learnHabitsForHousehold(auth.householdId).catch(() => 0);
    }

    const rows = await db.habitPattern.findMany({
      where: { householdId: auth.householdId, category: 'return_time' },
      orderBy: [{ subjectName: 'asc' }, { weekday: 'asc' }],
    });

    // Groupage par membre, 7 jours dans l'ordre lun→dim
    const byMember = new Map<string, { memberId: string; name: string; days: Array<{ weekday: number; label: string; time: string | null; confidence: number; samples: number }>; totalSamples: number }>();
    for (const r of rows) {
      const entry = byMember.get(r.subjectId) ?? { memberId: r.subjectId, name: r.subjectName, days: [], totalSamples: 0 };
      entry.days.push({ weekday: r.weekday, label: WEEKDAY_LABELS[r.weekday], time: formatMinutes(r.medianMinutes), confidence: Math.round(r.confidence * 100), samples: r.sampleCount });
      entry.totalSamples += r.sampleCount;
      byMember.set(r.subjectId, entry);
    }
    // Jours sans donnée, dans l'ordre lundi → dimanche
    const patterns = [...byMember.values()].map((m) => ({
      ...m,
      days: [1, 2, 3, 4, 5, 6, 0].map((wd) => m.days.find((d) => d.weekday === wd) ?? { weekday: wd, label: WEEKDAY_LABELS[wd], time: null, confidence: 0, samples: 0 }),
    }));

    return NextResponse.json({ success: true, learned, patterns });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Session expirée ou erreur serveur' },
      { status: 401 },
    );
  }
}
