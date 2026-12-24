/* ═══════════════════════════════════════════════════════════════
   AMINA — APPRENTISSAGE DES HABITUDES (Phase 3, v23.0)

   Apprend de l'historique RÉEL du foyer l'heure de retour
   habituelle de chaque membre, par jour de semaine :
   • SafeArrival.arrivedAt     → confirmations explicites
   • LocationLog               → transitions « rentre à la maison »
     (sort du périmètre 150 m puis y revient = arrivée)

   Sortie : HabitPattern (médiane des minutes locales, nombre
   d'échantillons, confiance 0→1). Alimente le briefing matin,
   le point du soir et l'alerte de retard adaptative (si aucun
   horaire prévu n'est défini sur le membre, l'habitude devient
   l'horaire attendu).
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { haversineDistance, parseHouseholdCoordinates } from '@/lib/geo-utils';

const WEEKDAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const HOME_RADIUS_M = 150;      // périmètre « à la maison »
const LOOKBACK_DAYS = 60;       // fenêtre d'apprentissage
const MIN_SAMPLES = 2;          // minimum pour un pattern fiable
const CONFIDENCE_DIVISOR = 5;   // 5 arrivées → confiance 1
const MAX_LOGS_PER_MEMBER = 2500;

/* ── Jour de semaine + minutes depuis minuit, dans le fuseau du foyer ── */

function localWeekdayMinutes(date: Date, tz: string): { weekday: number; minutes: number } | null {
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz, weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false,
    });
    const parts = fmt.formatToParts(date);
    const get = (t: string) => (parts.find((p) => p.type === t)?.value ?? '').replace('24:', '00:');
    const weekday = WEEKDAYS_FR.findIndex((w) => get('weekday').startsWith(w));
    const h = parseInt(get('hour'), 10);
    const m = parseInt(get('minute'), 10);
    if (weekday < 0 || Number.isNaN(h) || Number.isNaN(m)) return null;
    return { weekday, minutes: h * 60 + m };
  } catch {
    return null;
  }
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

/* ═══════════════════════════════════════════════════════════════
   APPRENTISSAGE — un foyer
   ═══════════════════════════════════════════════════════════════ */

interface Arrival { memberId: string; name: string; at: Date }

export async function learnHabitsForHousehold(householdId: string, now = new Date()): Promise<number> {
  const hh = await db.household.findUnique({
    where: { id: householdId },
    select: { timezone: true, coordinates: true },
  });
  if (!hh) return 0;
  const tz = hh.timezone || 'Europe/Paris';
  const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000);
  const members = await db.familyMember.findMany({
    where: { householdId, isActive: true },
    select: { id: true, name: true },
  });
  if (members.length === 0) return 0;
  const memberNames = new Map(members.map((m) => [m.id, m.name]));

  const arrivals: Arrival[] = [];

  /* ── Source 1 : confirmations d'arrivée (SafeArrival) ── */
  const confirmed = await db.safeArrival.findMany({
    where: { householdId, arrivedAt: { not: null, gte: since } },
    select: { memberId: true, memberName: true, arrivedAt: true },
  });
  for (const sa of confirmed) {
    if (sa.arrivedAt) arrivals.push({ memberId: sa.memberId, name: sa.memberName, at: sa.arrivedAt });
  }

  /* ── Source 2 : transitions LocationLog → rentre à la maison ── */
  const coords = parseHouseholdCoordinates(hh.coordinates);
  if (coords?.lat && coords?.lon) {
    const memberIds = members.map((m) => m.id);
    const logs = await db.locationLog.findMany({
      where: { householdId, memberId: { in: memberIds }, createdAt: { gte: since } },
      select: { memberId: true, lat: true, lng: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
      take: memberIds.length * MAX_LOGS_PER_MEMBER > 20000 ? 20000 : memberIds.length * MAX_LOGS_PER_MEMBER,
    });
    // Grouper par membre (les logs sont globalement chronologiques)
    const byMember = new Map<string, { lat: number; lng: number; at: Date }[]>();
    for (const log of logs) {
      const list = byMember.get(log.memberId) ?? [];
      list.push({ lat: log.lat, lng: log.lng, at: log.createdAt });
      byMember.set(log.memberId, list);
    }
    for (const [memberId, points] of byMember) {
      let wasInside = points.length > 0 &&
        haversineDistance(points[0].lat, points[0].lng, coords.lat, coords.lon) <= HOME_RADIUS_M;
      for (const p of points) {
        const inside = haversineDistance(p.lat, p.lng, coords.lat, coords.lon) <= HOME_RADIUS_M;
        if (inside && !wasInside) arrivals.push({ memberId, name: memberNames.get(memberId) ?? 'Membre', at: p.at });
        wasInside = inside;
      }
    }
  }

  /* ── Agrégation : médiane par (membre, jour de semaine) ── */
  const groups = new Map<string, { memberId: string; name: string; weekday: number; minutes: number[]; last: Date }>();
  for (const a of arrivals) {
    const loc = localWeekdayMinutes(a.at, tz);
    if (!loc) continue;
    const key = `${a.memberId}:${loc.weekday}`;
    const g = groups.get(key) ?? { memberId: a.memberId, name: memberNames.get(a.memberId) ?? a.name, weekday: loc.weekday, minutes: [], last: a.at };
    g.minutes.push(loc.minutes);
    if (a.at > g.last) g.last = a.at;
    groups.set(key, g);
  }

  let learned = 0;
  for (const g of groups.values()) {
    if (g.minutes.length < MIN_SAMPLES) continue;
    const med = median(g.minutes);
    await db.habitPattern.upsert({
      where: { householdId_subjectId_category_weekday: { householdId, subjectId: g.memberId, category: 'return_time', weekday: g.weekday } },
      update: { subjectName: g.name, medianMinutes: med, sampleCount: g.minutes.length, confidence: Math.min(1, g.minutes.length / CONFIDENCE_DIVISOR), lastObservedAt: g.last },
      create: {
        householdId, subjectId: g.memberId, subjectName: g.name, category: 'return_time',
        weekday: g.weekday, medianMinutes: med, sampleCount: g.minutes.length,
        confidence: Math.min(1, g.minutes.length / CONFIDENCE_DIVISOR), lastObservedAt: g.last,
      },
    });
    learned += 1;
  }

  /* ── Sources 3 & 4 : scans de présence (v30, Phase 3) ──
     Réveil  : PREMIER scan du membre avant 10h00 locale
     Coucher : DERNIER scan du membre après 20h00 locale
     Médiane par (membre, jour de semaine) — mêmes règles de fiabilité. */
  const scans = await db.memberScan.findMany({
    where: { householdId, memberId: { in: members.map((m) => m.id) }, createdAt: { gte: since } },
    select: { memberId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
    take: MAX_LOGS_PER_MEMBER * members.length > 20000 ? 20000 : MAX_LOGS_PER_MEMBER * members.length,
  });
  const scanGroups = new Map<string, { memberId: string; name: string; weekday: number; minutes: number[]; last: Date; kind: 'wake_up' | 'bed_time' }>();
  // Regrouper les scans par membre + jour local (1er du jour = réveil, dernier = coucher)
  const dayScans = new Map<string, { memberId: string; weekday: number; minutes: number[]; last: Date }>();
  for (const s of scans) {
    const loc = localWeekdayMinutes(s.createdAt, tz);
    if (!loc) continue;
    const dayKey = `${s.memberId}:${s.createdAt.toISOString().slice(0, 10)}`;
    const entry = dayScans.get(dayKey) ?? { memberId: s.memberId, weekday: loc.weekday, minutes: [], last: s.createdAt };
    entry.minutes.push(loc.minutes);
    if (s.createdAt > entry.last) entry.last = s.createdAt;
    dayScans.set(dayKey, entry);
  }
  for (const entry of dayScans.values()) {
    const memberId = entry.memberId;
    const name = memberNames.get(memberId) ?? 'Membre';
    const first = Math.min(...entry.minutes);
    const last = Math.max(...entry.minutes);
    if (first < 10 * 60) {
      const key = `wu:${memberId}:${entry.weekday}`;
      const g = scanGroups.get(key) ?? { memberId, name, weekday: entry.weekday, minutes: [], last: entry.last, kind: 'wake_up' as const };
      g.minutes.push(first);
      if (entry.last > g.last) g.last = entry.last;
      scanGroups.set(key, g);
    }
    if (last > 20 * 60) {
      const key = `bt:${memberId}:${entry.weekday}`;
      const g = scanGroups.get(key) ?? { memberId, name, weekday: entry.weekday, minutes: [], last: entry.last, kind: 'bed_time' as const };
      g.minutes.push(last);
      if (entry.last > g.last) g.last = entry.last;
      scanGroups.set(key, g);
    }
  }
  for (const g of scanGroups.values()) {
    if (g.minutes.length < MIN_SAMPLES) continue;
    const med = median(g.minutes);
    await db.habitPattern.upsert({
      where: { householdId_subjectId_category_weekday: { householdId, subjectId: g.memberId, category: g.kind, weekday: g.weekday } },
      update: { subjectName: g.name, medianMinutes: med, sampleCount: g.minutes.length, confidence: Math.min(1, g.minutes.length / CONFIDENCE_DIVISOR), lastObservedAt: g.last },
      create: {
        householdId, subjectId: g.memberId, subjectName: g.name, category: g.kind,
        weekday: g.weekday, medianMinutes: med, sampleCount: g.minutes.length,
        confidence: Math.min(1, g.minutes.length / CONFIDENCE_DIVISOR), lastObservedAt: g.last,
      },
    });
    learned += 1;
  }

  // Nettoyage : patterns qui n'ont plus assez d'échantillons frais (incohérence, membre parti)
  await db.habitPattern.deleteMany({ where: { householdId, subjectId: { notIn: members.map((m) => m.id) } } });

  return learned;
}

/* ── Throttle global : l'apprentissage complet au plus toutes les 30 min ── */

const globalForHabits = globalThis as unknown as { mcAminaHabitLearnAt?: number };
const LEARN_EVERY_MS = 30 * 60 * 1000;

export async function learnAllHabits(): Promise<number> {
  const last = globalForHabits.mcAminaHabitLearnAt ?? 0;
  if (Date.now() - last < LEARN_EVERY_MS) return 0;
  globalForHabits.mcAminaHabitLearnAt = Date.now();
  const households = await db.household.findMany({ select: { id: true }, take: 50, orderBy: { createdAt: 'asc' } });
  let total = 0;
  for (const hh of households) {
    try {
      total += await learnHabitsForHousehold(hh.id);
    } catch (err) {
      console.error(`[AMINA-HABITS] foyer ${hh.id}:`, err instanceof Error ? err.message : err);
    }
  }
  if (total > 0) console.log(`[AMINA-HABITS] ${total} pattern(s) appris`);
  return total;
}

/* ═══════════════════════════════════════════════════════════════
   LECTURE — pour les annonces et l'alerte adaptative
   ═══════════════════════════════════════════════════════════════ */

export interface ReturnHabit {
  memberId: string;
  name: string;
  weekday: number;
  medianMinutes: number;
  sampleCount: number;
  confidence: number;
}

const MIN_CONFIDENCE = 0.4; // au moins 2 arrivées

export async function getReturnHabits(householdId: string, weekday: number): Promise<ReturnHabit[]> {
  const rows = await db.habitPattern.findMany({
    where: { householdId, category: 'return_time', weekday, confidence: { gte: MIN_CONFIDENCE } },
    orderBy: { medianMinutes: 'asc' },
  });
  return rows.map((r) => ({ memberId: r.subjectId, name: r.subjectName, weekday: r.weekday, medianMinutes: r.medianMinutes, sampleCount: r.sampleCount, confidence: r.confidence }));
}

/** « 17h45 » à partir des minutes depuis minuit */
export const formatMinutes = (min: number): string => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
