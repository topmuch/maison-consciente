/* ═══════════════════════════════════════════════════════════════
   REMINDER SCHEDULER — cœur des annonces programmées (serveur)

   Lance toutes les 30 s (singleton via src/instrumentation.ts) :
   1. Trouve les rappels échus (nextFireAt <= maintenant, actifs)
   2. Broadcaste `reminder:fire` en SSE → tous les appareils ouverts
      du foyer annoncent à voix haute (page QR + dashboard)
   3. Écrit une notification écrite dans Household.notificationLog
      (visible dans la cloche, même quand le MUTE est actif)
   4. Avance la récurrence (hourly/daily/weekly/monthly) ou marque
      le rappel ponctuel comme déclenché — rattrapage automatique
      à la réouverture de l'app (missedReminders du briefing).

   Les annonces fonctionnent même quand l'app n'est pas ouverte :
   le serveur déclenche toujours ; l'app rattrape à la réouverture.
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/core/db';
import { broadcastEvent } from '@/lib/sse';
import { computeNextStrict, isValidRecurrence } from '@/lib/reminder-utils';

const TICK_MS = 30 * 1000;
const MAX_BATCH = 30;

/* ── Singleton : un seul scheduler par processus Node ── */
const globalForScheduler = globalThis as unknown as {
  mcReminderScheduler?: NodeJS.Timeout;
};

export function startReminderScheduler(): void {
  if (globalForScheduler.mcReminderScheduler) return; // déjà lancé
  console.log('[REMINDER-SCHEDULER] démarré (tick 30 s)');
  globalForScheduler.mcReminderScheduler = setInterval(() => {
    void tick().catch((err) => console.error('[REMINDER-SCHEDULER] tick error:', err));
  }, TICK_MS);
  // Premier tick rapide au démarrage du serveur
  void tick().catch(() => { /* silencieux */ });
}

async function tick(): Promise<void> {
  const now = new Date();

  const due = await db.reminder.findMany({
    where: {
      nextFireAt: { not: null, lte: now },
      NOT: { notified: true },
    },
    take: MAX_BATCH,
    orderBy: { nextFireAt: 'asc' },
  });
  if (!due.length) return;

  for (const reminder of due) {
    try {
      // 1. Annonce temps réel (SSE) — appareils ouverts
      broadcastEvent(reminder.householdId, 'reminder:fire', {
        id: reminder.id,
        text: reminder.text,
        type: reminder.type,
        recurring: reminder.isRecurring,
        triggerAt: (reminder.nextFireAt ?? now).toISOString(),
      });

      // 2. Notification écrite (toujours, même MUTE actif)
      await appendNotification(reminder.householdId, reminder.text);

      // 3. Récurrence ou clôture
      const rule = reminder.recurrenceRule;
      if (reminder.isRecurring && isValidRecurrence(rule)) {
        const base = reminder.nextFireAt ?? now;
        const next = computeNextStrict(rule, now, base);
        await db.reminder.update({
          where: { id: reminder.id },
          data: { lastFiredAt: now, nextFireAt: next, triggerAt: next, notified: false },
        });
      } else {
        // Ponctuel : déclenché une seule fois (l'utilisateur peut le réactiver)
        await db.reminder.update({
          where: { id: reminder.id },
          data: { lastFiredAt: now, notified: true, nextFireAt: null },
        });
      }
    } catch (err) {
      console.error(`[REMINDER-SCHEDULER] rappel ${reminder.id} :`, err);
    }
  }
}

/**
 * Ajoute l'annonce au journal de notifications du foyer (Json).
 * Structure alignée sur NotificationLogEntry (notification-config).
 */
async function appendNotification(householdId: string, text: string): Promise<void> {
  try {
    const household = await db.household.findUnique({
      where: { id: householdId },
      select: { notificationLog: true },
    });
    const log = Array.isArray(household?.notificationLog)
      ? (household!.notificationLog as unknown[])
      : [];
    const entry = {
      type: 'immediate',
      message: `⏰ Rappel : ${text}`,
      priority: 'high',
      createdAt: new Date().toISOString(),
      consumed: false,
      consumedAt: null,
    };
    const updated = [entry, ...log].slice(0, 50);
    await db.household.update({
      where: { id: householdId },
      data: { notificationLog: updated as unknown as never },
    });
  } catch (err) {
    console.error('[REMINDER-SCHEDULER] appendNotification:', err);
  }
}
