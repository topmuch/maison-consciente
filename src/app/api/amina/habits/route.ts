import { NextRequest, NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/server-auth';
import { db } from '@/lib/db';
import { learnHabitsForHousehold, formatMinutes } from '@/lib/amina-habits';

/* ═══════════════════════════════════════════════════════════════
   AMINA — API du Centre des Habitudes (Phase 3, v30)

   GET /api/amina/habits           → patterns appris, groupés par
                                     membre et par catégorie
                                     (retour / réveil / coucher)
   GET /api/amina/habits?learn=1   → relance l'apprentissage d'abord
        (bouton « Apprendre maintenant »), puis renvoie la liste
   ═══════════════════════════════════════════════════════════════ */

const WEEKDAY_LABELS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

const HABIT_CATEGORY_LABELS: Record<string, string> = {
  return_time: 'Heure de retour',
  wake_up: 'Heure de réveil',
  bed_time: 'Heure de coucher',
};

export async function GET(req: NextRequest) {
  try {
    const auth = await getAuthUser();
    const learn = req.nextUrl.searchParams.get('learn') === '1';

    let learned = 0;
    if (learn) {
      learned = await learnHabitsForHousehold(auth.householdId).catch(() => 0);
    }

    const rows = await db.habitPattern.findMany({
      where: { householdId: auth.householdId },
      orderBy: [{ subjectName: 'asc' }, { category: 'asc' }, { weekday: 'asc' }],
    });

    // Groupage par (membre, catégorie), 7 jours dans l'ordre lun→dim
    const byKey = new Map<string, {
      memberId: string;
      name: string;
      category: string;
      categoryLabel: string;
      days: Array<{ weekday: number; label: string; time: string | null; confidence: number; samples: number }>;
      totalSamples: number;
    }>();
    for (const r of rows) {
      const key = `${r.subjectId}:${r.category}`;
      const entry = byKey.get(key) ?? {
        memberId: r.subjectId,
        name: r.subjectName,
        category: r.category,
        categoryLabel: HABIT_CATEGORY_LABELS[r.category] ?? r.category,
        days: [],
        totalSamples: 0,
      };
      entry.days.push({ weekday: r.weekday, label: WEEKDAY_LABELS[r.weekday], time: formatMinutes(r.medianMinutes), confidence: Math.round(r.confidence * 100), samples: r.sampleCount });
      entry.totalSamples += r.sampleCount;
      byKey.set(key, entry);
    }
    // Jours sans donnée, dans l'ordre lundi → dimanche
    const patterns = [...byKey.values()].map((m) => ({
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
