/* ═══════════════════════════════════════════════════════════════
   REMINDER SCHEDULER — cœur des annonces programmées (serveur)

   Lance toutes les 30 s (singleton via src/instrumentation.ts) :
   1. Trouve les rappels échus (nextFireAt <= maintenant, actifs)
   1b. Annonce les RDV (Appointment.reminderSent) et les événements
       de l'agenda (CalendarEvent.announced) arrivés à échéance
   2. Broadcaste `reminder:fire` en SSE → tous les appareils ouverts
      du foyer annoncent à voix haute (page QR + dashboard)
   3. Écrit une notification écrite dans Household.notificationLog
      (visible dans la cloche, même quand le MUTE est actif)
   4. Avance la récurrence (hourly/daily/weekly/monthly/everyN) ou
      marque le rappel ponctuel comme déclenché — rattrapage automatique
      à la réouverture de l'app (missedReminders du briefing).

   Les annonces fonctionnent même quand l'app n'est pas ouverte :
   le serveur déclenche toujours ; l'app rattrape à la réouverture.
   ═══════════════════════════════════════════════════════════════ */

import crypto from 'crypto';
import { db } from '@/core/db';
import { broadcastEvent } from '@/lib/sse';
import { computeNextStrict, isValidEveryNDays, isValidRecurrence } from '@/lib/reminder-utils';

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

  // Colonnes agenda garanties avant toute requête de ce tick
  await ensureAgendaColumns().catch(() => {});

  const due = await db.reminder.findMany({
    where: {
      nextFireAt: { not: null, lte: now },
      NOT: { notified: true },
    },
    take: MAX_BATCH,
    orderBy: { nextFireAt: 'asc' },
  });

  // RDV et événements de l'agenda, annoncés à leur heure — TOUJOURS
  // (pas seulement quand un rappel est aussi échu)
  await announceAgenda(now);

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
      // Règle "everyN" : avance de everyNDays jours (requis avec la règle)
      const everyNReady =
        rule === 'everyN' && isValidEveryNDays(reminder.everyNDays);
      if (reminder.isRecurring && isValidRecurrence(rule) && everyNReady) {
        const base = reminder.nextFireAt ?? now;
        const next = computeNextStrict(rule, now, base, reminder.everyNDays);
        await db.reminder.update({
          where: { id: reminder.id },
          data: { lastFiredAt: now, nextFireAt: next, triggerAt: next, notified: false },
        });
      } else if (reminder.isRecurring && isValidRecurrence(rule)) {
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

/* ── Self-heal : garantit les colonnes d'annonce de l'agenda ──
   En production, si `prisma db push` n'a pas pu s'exécuter au
   démarrage (volume persistant avec drift, lock…), les colonnes
   `CalendarEvent.announced` et `Appointment.reminderSent` peuvent
   manquer → Prisma 500 à chaque tick. Ce fallback les ajoute à la
   demande (une seule exécution par process, résultat en cache). */
let agendaColumnsReady: Promise<boolean> | null = null;

function ensureAgendaColumns(): Promise<boolean> {
  if (!agendaColumnsReady) {
    agendaColumnsReady = (async () => {
      const fixes: Array<[string, string]> = [
        ['CalendarEvent', 'announced'],
        ['Appointment', 'reminderSent'],
      ];
      let ok = true;
      for (const [table, column] of fixes) {
        try {
          await db.$queryRawUnsafe(`SELECT "${column}" FROM "${table}" LIMIT 1`);
        } catch {
          try {
            await db.$executeRawUnsafe(
              `ALTER TABLE "${table}" ADD COLUMN "${column}" BOOLEAN NOT NULL DEFAULT false`
            );
            console.info(`[REMINDER-SCHEDULER] colonne ${table}.${column} ajoutée (self-heal)`);
          } catch (alterError) {
            console.error(`[REMINDER-SCHEDULER] self-heal ${table}.${column} :`, alterError);
            ok = false;
          }
        }
      }
      return ok;
    })();
  }
  return agendaColumnsReady;
}

/* ── RDV & événements de l'agenda : annoncer à l'heure ──
   - Appointment : annoncé une fois (reminderSent) à sa date, avec
     rattrapage même si l'app était fermée (le serveur déclenche).
   - CalendarEvent : annoncé une fois (announced) si l'échéance date
     de moins de 2 h (au-delà, marqué sans annonce pour éviter le
     rappel d'un vieux rendez-vous à la réouverture). */
const AGENDA_CATCHUP_MS = 2 * 60 * 60 * 1000;

function agendaText(type: string, title: string): string {
  if (type === 'birthday') return `🎉 Anniversaire aujourd'hui : ${title}`;
  if (type === 'holiday') return `🌴 Événement aujourd'hui : ${title}`;
  return `📅 Rendez-vous : ${title}`;
}

async function announceAgenda(now: Date): Promise<void> {
  if (!(await ensureAgendaColumns())) return;

  /* ── RDV (Appointment) ── */
  const dueAppointments = await db.appointment.findMany({
    where: { reminderSent: false, date: { lte: now } },
    take: MAX_BATCH,
    orderBy: { date: 'asc' },
  });
  for (const appt of dueAppointments) {
    try {
      // Annonce vocale seulement si l'échéance est récente (< 2 h) :
      // au-delà, on marque sans annoncer pour éviter le déluge au
      // premier tick après une longue absence ou un import de démo.
      const overdueMs = now.getTime() - appt.date.getTime();
      if (overdueMs <= AGENDA_CATCHUP_MS) {
        broadcastEvent(appt.householdId, 'appointment:fire', {
          id: appt.id,
          title: appt.title,
          location: appt.location,
          date: appt.date.toISOString(),
          kind: 'appointment',
        });
        await appendNotification(
          appt.householdId,
          `📅 Rendez-vous : ${appt.title}${appt.location ? ` — ${appt.location}` : ''}`,
        );
      }
      await db.appointment.update({
        where: { id: appt.id },
        data: { reminderSent: true },
      });
    } catch (err) {
      console.error(`[REMINDER-SCHEDULER] RDV ${appt.id} :`, err);
    }
  }

  /* ── Événements de l'agenda (CalendarEvent) ── */
  const dueEvents = await db.calendarEvent.findMany({
    where: { announced: false, date: { lte: now } },
    take: MAX_BATCH,
    orderBy: { date: 'asc' },
  });
  for (const event of dueEvents) {
    try {
      const overdueMs = now.getTime() - event.date.getTime();
      if (overdueMs <= AGENDA_CATCHUP_MS) {
        broadcastEvent(event.householdId, 'appointment:fire', {
          id: event.id,
          title: event.title,
          location: null,
          date: event.date.toISOString(),
          kind: event.type,
        });
        await appendNotification(event.householdId, agendaText(event.type, event.title));
      }
      await db.calendarEvent.update({
        where: { id: event.id },
        data: { announced: true },
      });
    } catch (err) {
      console.error(`[REMINDER-SCHEDULER] événement ${event.id} :`, err);
    }
  }
}

/**
 * Ajoute l'annonce au journal de notifications du foyer (Json).
 * Structure alignée sur NotificationLogEntry (notification-config).
 */
async function appendNotification(householdId: string, message: string): Promise<void> {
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
      message,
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
