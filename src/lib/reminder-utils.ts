/* ═══════════════════════════════════════════════════════════════
   REMINDER UTILS — calcul des occurrences (API + scheduler)

   recurrenceRule : null/absent = ponctuel | "hourly" | "daily" |
   "weekly" | "monthly". `triggerAt` est TOUJOURS la prochaine
   occurrence ; le scheduler avance la date après chaque annonce.
   ═══════════════════════════════════════════════════════════════ */

export type RecurrenceRule = 'hourly' | 'daily' | 'weekly' | 'monthly';

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  hourly: 'Toutes les heures',
  daily: 'Chaque jour',
  weekly: 'Chaque semaine',
  monthly: 'Chaque mois',
};

export function isValidRecurrence(rule: unknown): rule is RecurrenceRule {
  return rule === 'hourly' || rule === 'daily' || rule === 'weekly' || rule === 'monthly';
}

/** Occurrence suivante après `from` selon la règle (ou null si ponctuel). */
export function computeNextFire(triggerAt: Date, rule: string | null): Date | null {
  if (!isValidRecurrence(rule)) return null;
  const next = new Date(triggerAt.getTime());
  switch (rule) {
    case 'hourly':
      next.setTime(next.getTime() + 3600 * 1000);
      break;
    case 'daily':
      next.setDate(next.getDate() + 1);
      break;
    case 'weekly':
      next.setDate(next.getDate() + 7);
      break;
    case 'monthly':
      // Même jour du mois suivant (gère les mois courts : clamp au dernier jour)
      const day = next.getDate();
      next.setMonth(next.getMonth() + 1);
      if (next.getDate() < day) next.setDate(0); // clamp fin de mois
      break;
  }
  return next;
}

/**
 * Occurrence suivante STRICTEMENT après `afterNow` — sert au
 * rattrapage : si un rappel quotidien a dû se déclencher plusieurs
 * fois pendant l'absence, on repart du prochain créneau futur.
 */
export function computeNextStrict(rule: RecurrenceRule, afterNow: Date, base: Date): Date {
  let next = computeNextFire(base, rule) as Date;
  let guard = 0;
  while (next.getTime() <= afterNow.getTime() && guard < 10000) {
    next = computeNextFire(next, rule) as Date;
    guard++;
  }
  return next;
}
