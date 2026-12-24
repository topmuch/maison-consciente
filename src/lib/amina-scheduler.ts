/* ═══════════════════════════════════════════════════════════════
   AMINA SCHEDULER — tick du Centre de Notifications Vocales

   Toutes les 60 s (singleton, démarré par src/instrumentation.ts) :
   parcourt chaque foyer et appelle runAminaNotificationsForHousehold.
   Les notifications programmées partent à leur heure locale (foyer),
   les automatiques sont évaluées à chaque tick — anti-doublon via
   dedupKey unique, heures silencieuses respectées.
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { runAminaNotificationsForHousehold } from '@/lib/amina-notifications';

const TICK_MS = 60 * 1000;
const MAX_BATCH = 50;

const globalForAminaScheduler = globalThis as unknown as {
  mcAminaScheduler?: NodeJS.Timeout;
  mcAminaSchedulerRunning?: boolean;
};

export function startAminaScheduler(): void {
  if (globalForAminaScheduler.mcAminaScheduler) return; // déjà lancé
  console.log('[AMINA-SCHEDULER] démarré (tick 60 s)');
  globalForAminaScheduler.mcAminaScheduler = setInterval(() => {
    void aminaTick().catch((err) => console.error('[AMINA-SCHEDULER] tick error:', err));
  }, TICK_MS);
  void aminaTick().catch(() => { /* silencieux au boot */ });
}

async function aminaTick(): Promise<void> {
  // Un seul tick à la fois (le précédent peut dépasser 60 s avec la météo)
  if (globalForAminaScheduler.mcAminaSchedulerRunning) return;
  globalForAminaScheduler.mcAminaSchedulerRunning = true;
  try {
    const households = await db.household.findMany({ select: { id: true }, take: MAX_BATCH, orderBy: { createdAt: 'asc' } });
    let total = 0;
    for (const hh of households) {
      try {
        total += await runAminaNotificationsForHousehold(hh.id);
      } catch (err) {
        console.error(`[AMINA-SCHEDULER] foyer ${hh.id}:`, err instanceof Error ? err.message : err);
      }
    }
    if (total > 0) console.log(`[AMINA-SCHEDULER] ${total} notification(s) vocale(s) émise(s)`);

    // AMINA — apprentissage des habitudes (Phase 3) : auto-throttlé à 30 min
    const { learnAllHabits } = await import('@/lib/amina-habits');
    await learnAllHabits().catch((err) => console.error('[AMINA-HABITS] tick:', err));

    // AMINA — génération des suggestions de règles (v30, Phase 3) : auto-throttlé à 60 min
    const { generateAllSuggestions } = await import('@/lib/amina-suggestions');
    await generateAllSuggestions().catch((err) => console.error('[AMINA-SUGGEST] tick:', err));
  } finally {
    globalForAminaScheduler.mcAminaSchedulerRunning = false;
  }
}
