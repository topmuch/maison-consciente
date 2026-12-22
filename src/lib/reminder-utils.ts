/* ═══════════════════════════════════════════════════════════════
   REMINDER UTILS — calcul des occurrences (API + scheduler)

   recurrenceRule : null/absent = ponctuel | "hourly" | "daily" |
   "weekly" | "monthly" | "everyN". `triggerAt` est TOUJOURS la
   prochaine occurrence ; le scheduler avance la date après chaque
   annonce.

   Convention « everyN » (rappels santé — vaccins, bilans) :
   recurrenceRule = "everyN" + champ everyNDays (1-3650) = tous les
   N jours. La prochaine occurrence = base + N jours (setDate, donc
   fuseau sûr : l'heure locale de la journée est préservée, comme
   pour les règles daily/weekly/monthly). Chaque écriture d'un
   rappel "everyN" DOIT s'accompagner de everyNDays valide.
   ═══════════════════════════════════════════════════════════════ */

export type RecurrenceRule = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'everyN';

export const RECURRENCE_LABELS: Record<RecurrenceRule, string> = {
  hourly: 'Toutes les heures',
  daily: 'Chaque jour',
  weekly: 'Chaque semaine',
  monthly: 'Chaque mois',
  everyN: 'Tous les N jours',
};

/** bornes du champ everyNDays (récurrence santé « tous les N jours ») */
export const EVERY_N_DAYS_MIN = 1;
export const EVERY_N_DAYS_MAX = 3650;

export function isValidEveryNDays(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= EVERY_N_DAYS_MIN &&
    value <= EVERY_N_DAYS_MAX
  );
}

export function isValidRecurrence(rule: unknown): rule is RecurrenceRule {
  return (
    rule === 'hourly' ||
    rule === 'daily' ||
    rule === 'weekly' ||
    rule === 'monthly' ||
    rule === 'everyN'
  );
}

/** Occurrence suivante après `from` selon la règle (ou null si ponctuel).
 *  `everyNDays` est requis quand rule = "everyN". */
export function computeNextFire(
  triggerAt: Date,
  rule: string | null,
  everyNDays?: number | null,
): Date | null {
  if (rule === 'everyN') {
    if (!isValidEveryNDays(everyNDays)) return null;
    const next = new Date(triggerAt.getTime());
    // setDate préserve l'heure locale (fuseau sûr, DST inclus)
    next.setDate(next.getDate() + everyNDays);
    return next;
  }
  if (!isValidRecurrence(rule) || rule === 'everyN') return null;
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
 * rattrapage : si un rappel quotidien (ou everyN) a dû se déclencher
 * plusieurs fois pendant l'absence, on repart du prochain créneau
 * futur. `everyNDays` est transmis à computeNextFire pour "everyN".
 */
export function computeNextStrict(
  rule: RecurrenceRule,
  afterNow: Date,
  base: Date,
  everyNDays?: number | null,
): Date {
  let next = computeNextFire(base, rule, everyNDays);
  if (!next) throw new Error(`Règle de récurrence invalide : ${String(rule)}`);
  let guard = 0;
  while (next.getTime() <= afterNow.getTime() && guard < 10000) {
    const step = computeNextFire(next, rule, everyNDays);
    if (!step) throw new Error(`Règle de récurrence invalide : ${String(rule)}`);
    next = step;
    guard++;
  }
  return next;
}
