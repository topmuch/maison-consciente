import { prisma } from '@/lib/db';
import { sendPushToHousehold } from '@/lib/push-service';
import { emitHouseholdEvent, type HouseholdEventType } from '@/lib/household-events';
import { getAssistantName } from '@/lib/assistant-name';

/* ═══════════════════════════════════════════════════════════════
   MAELLIS — Family Detection System (Prompt 2)

   Détection des membres de la famille via QR / sélection avatar :
   1. handleMemberScan      → enregistre le scan + message contextuel
   2. generateContextualMessage → messages par plage horaire + menu
   3. detectAndUpdatePatterns   → analyse historique (habitudes)
   4. getFamilyStatus       → qui est présent / absent / en route
   5. checkFamilyAlerts     → anomalies + notifications familiales
   6. anonymizeOldScans     → RGPD purge 30 jours
   ═══════════════════════════════════════════════════════════════ */

/* ═══ TYPES ═══ */

export interface TypicalPatterns {
  weekdays: { returnHome?: string | null; leaveHome?: string | null };
  weekends: { returnHome?: string | null; leaveHome?: string | null };
  frequentRooms?: string[];
  scanFrequency?: number; // scans / jour (moyenne)
}

export interface AlertThresholds {
  lateReturnMin?: number;   // minutes après l'heure typique de retour
  noScanHours?: number;     // heures sans scan pendant la journée
  noCheckInHours?: number;  // heures d'absence totale → email + push
  childCheckInBy?: string;  // "17:30" — heure limite de check-in enfant
}

export type PresenceState = 'present' | 'recent' | 'absent' | 'en_route';

export interface FamilyStatusMember {
  id: string;
  name: string;
  role: string;
  avatarColor: string;
  /** Photo réelle du membre (MediaItem « membre-avatar-<id> ») — null = initiale en repli. */
  avatarUrl: string | null;
  state: PresenceState;
  statusText: string;
  minutesSinceLastScan: number | null;
  lastZoneName: string | null;
  lastScanAt: string | null;
}

export interface MenuSlot {
  dishName: string;
  mealTime: string;
  isReady: boolean;
  notes: string | null;
}

/* ── Photos des membres sur les QR (FIX 8) ──
   La photo d'un membre est stockée dans MediaItem sous le nom réservé
   « membre-avatar-<memberId> ». L'endpoint /api/family-members/<id>/avatar
   la sert MAIS il est bloqué par le middleware pour les sessions
   anonymes (portails QR) — on préfère donc l'URL publique
   /api/media?id=<mediaItemId> (GET inline public, même contenu)
   dès que la photo existe ; sinon on garde l'endpoint membre
   (utile en session connectée) et l'UI replie sur l'initiale. */
export const MEMBER_AVATAR_PREFIX = 'membre-avatar-';

/**
 * memberId → URL d'avatar (photo publique si disponible).
 * Une seule requête pour tout le foyer — réutilisée par /api/scan.
 */
export async function getMemberAvatarUrls(
  householdId: string,
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  try {
    const items = await prisma.mediaItem.findMany({
      where: { householdId, name: { startsWith: MEMBER_AVATAR_PREFIX } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, createdAt: true },
    });
    for (const item of items) {
      const memberId = item.name.slice(MEMBER_AVATAR_PREFIX.length);
      // Premier hit = plus récent (orderBy desc) — on écrase jamais
      if (memberId && !urls.has(memberId)) {
        // ?v=<createdAt> : casse le cache HTTP (immutable 24 h de /api/media)
        // sinon un avatar modifié reste l'ancienne image côté navigateur.
        // (l'upload delete+create → le createdAt du MediaItem change à chaque photo)
        urls.set(memberId, `/api/media?id=${item.id}&v=${item.createdAt.getTime()}`);
      }
    }
  } catch {
    // pas de photos — repli : initiale côté UI
  }
  return urls;
}

export interface MenuToday {
  dayOfWeek: number;
  lunch: MenuSlot | null;
  dinner: MenuSlot | null;
}

export interface ContextualMessage {
  message: string;
  kind: 'morning' | 'lunch' | 'evening' | 'night' | 'anomaly' | 'personal';
}

/* ═══ HELPERS — parsing JSON avec valeurs par défaut ═══ */

export function getPatterns(member: { typicalPatterns: string }): TypicalPatterns {
  try {
    const parsed = JSON.parse(member.typicalPatterns || '{}') as Partial<TypicalPatterns>;
    return {
      weekdays: parsed.weekdays ?? {},
      weekends: parsed.weekends ?? {},
      frequentRooms: Array.isArray(parsed.frequentRooms) ? parsed.frequentRooms : [],
      scanFrequency: typeof parsed.scanFrequency === 'number' ? parsed.scanFrequency : undefined,
    };
  } catch {
    return { weekdays: {}, weekends: {}, frequentRooms: [] };
  }
}

export function getThresholds(member: { alertThresholds: string }): Required<AlertThresholds> {
  try {
    const t = JSON.parse(member.alertThresholds || '{}') as AlertThresholds;
    return {
      lateReturnMin: typeof t.lateReturnMin === 'number' ? t.lateReturnMin : 120,
      noScanHours: typeof t.noScanHours === 'number' ? t.noScanHours : 3,
      noCheckInHours: typeof t.noCheckInHours === 'number' ? t.noCheckInHours : 24,
      childCheckInBy: t.childCheckInBy || '17:30',
    };
  } catch {
    return { lateReturnMin: 120, noScanHours: 3, noCheckInHours: 24, childCheckInBy: '17:30' };
  }
}

/* ═══ MENU DU JOUR ═══ */

export async function getMenuToday(householdId: string, now: Date = new Date()): Promise<MenuToday> {
  const dayOfWeek = now.getDay(); // 0 = dimanche
  const rows = await prisma.weeklyMenu.findMany({
    where: { householdId, dayOfWeek },
    orderBy: { mealType: 'asc' },
  });

  const lunch = rows.find((r) => r.mealType === 'lunch');
  const dinner = rows.find((r) => r.mealType === 'dinner');

  return {
    dayOfWeek,
    lunch: lunch
      ? { dishName: lunch.dishName, mealTime: lunch.mealTime, isReady: lunch.isReady, notes: lunch.notes }
      : null,
    dinner: dinner
      ? { dishName: dinner.dishName, mealTime: dinner.mealTime, isReady: dinner.isReady, notes: dinner.notes }
      : null,
  };
}

/* ═══ GÉNÉRATEUR DE MESSAGES CONTEXTUELS ═══ */

function minutesBetween(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / 60000);
}

function humanDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} h ${m}` : `${h} h`;
}

function minutesFromHHmm(hhmm: string, now: Date): number | null {
  const m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const target = new Date(now);
  target.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 60000);
}

/** Extrait le prénom du membre mentionné dans les notes du menu (ex: "spécial Léa"). */
function personalNote(memberName: string, menu: MenuToday): MenuSlot | null {
  const first = memberName.split(' ')[0].toLowerCase();
  if (!first) return null;
  for (const slot of [menu.lunch, menu.dinner]) {
    if (slot?.notes && slot.notes.toLowerCase().includes(first)) return slot;
  }
  return null;
}

/**
 * Message contextuel selon l'heure, la pièce, le menu du jour et les habitudes.
 * Plages : 6-9h bonjour · 12-14h déjeuner · 17-20h retour · 22h+ nuit · anomalie prioritaire.
 */
export function generateContextualMessage(params: {
  memberName: string;
  zoneName: string;
  now: Date;
  menu: MenuToday | null;
  minutesSinceLastScan: number | null;
  patterns: TypicalPatterns;
  thresholds: Required<AlertThresholds>;
}): ContextualMessage {
  const { memberName, zoneName, now, menu, minutesSinceLastScan, patterns, thresholds } = params;
  const hour = now.getHours();
  const isWeekendDay = now.getDay() === 0 || now.getDay() === 6;

  // ── Anomalie : pas de scan depuis X h (entre 8h et 22h) — prioritaire
  if (
    minutesSinceLastScan !== null &&
    minutesSinceLastScan >= thresholds.noScanHours * 60 &&
    hour >= 8 &&
    hour < 22
  ) {
    return {
      message: `${memberName}, tu n'as pas scanné depuis ${humanDuration(minutesSinceLastScan)}. Tout va bien ?`,
      kind: 'anomaly',
    };
  }

  // ── Note personnelle dans le menu ("spécial Léa — smoothie fraise")
  if (menu) {
    const personal = personalNote(memberName, menu);
    if (personal && personal.isReady) {
      return {
        message: `${memberName}, ton ${personal.dishName.toLowerCase()} est prêt !`,
        kind: 'personal',
      };
    }
  }

  // ── Nuit (22h+ ou avant 6h)
  if (hour >= 22 || hour < 6) {
    return { message: 'Bonne nuit, volets fermés, alarme activée.', kind: 'night' };
  }

  // ── Matin (6-9h) : bonjour + départ éventuel des enfants
  if (hour < 9) {
    const schedule = isWeekendDay ? patterns.weekends : patterns.weekdays;
    const leave = schedule?.leaveHome;
    if (!isWeekendDay && leave && memberIsChildish(patterns)) {
      return { message: `Bonjour ${memberName}, petit-déjeuner prêt. École à ${leave}.`, kind: 'morning' };
    }
    return { message: `Bonjour ${memberName}, petit-déjeuner prêt.`, kind: 'morning' };
  }

  // ── Déjeuner (12-14h)
  if (hour >= 12 && hour < 14) {
    if (menu?.lunch) {
      return { message: `Bon appétit ! Le déjeuner c'est ${menu.lunch.dishName}.`, kind: 'lunch' };
    }
    return { message: `Bon appétit ${memberName} !`, kind: 'lunch' };
  }

  // ── Après-midi (14-17h)
  if (hour < 17) {
    if (menu?.dinner) {
      return { message: `Bon après-midi ${memberName}. Ce soir : ${menu.dinner.dishName}.`, kind: 'evening' };
    }
    return { message: `Bon après-midi ${memberName} !`, kind: 'evening' };
  }

  // ── Soir (17-22h) : retour + dîner (+ annonce "prêt dans X min")
  if (menu?.dinner) {
    const until = minutesFromHHmm(menu.dinner.mealTime, now);
    let dinnerLine = `Dîner : ${menu.dinner.dishName}`;
    if (menu.dinner.isReady) dinnerLine += ' — c\'est prêt !';
    else if (until !== null && until > 0 && until <= 60) dinnerLine += `, prêt dans ${humanDuration(until)}`;
    return { message: `Bonsoir ${memberName}, bonne journée ? ${dinnerLine}.`, kind: 'evening' };
  }
  return { message: `Bonsoir ${memberName}, bonne journée ?`, kind: 'evening' };
}

/** Heuristique : l'enfant suit un rythme scolaire (part le matin). */
function memberIsChildish(patterns: TypicalPatterns): boolean {
  return Boolean(patterns.weekdays?.leaveHome);
}

/* ═══ SCAN D'UN MEMBRE ═══ */

export interface MemberScanResult {
  success: boolean;
  deduped?: boolean;
  message: string;
  kind: ContextualMessage['kind'];
  member: { id: string; name: string; avatarColor: string; role: string };
  zoneName: string;
  status: PresenceState;
  scanId: string | null;
  notifiedOthers: boolean;
}

/**
 * Point d'entrée principal : un membre s'identifie dans une pièce.
 * Enregistre le scan, génère le message contextuel, met à jour le statut,
 * notifie les autres membres présents ("Ousmane est arrivé au salon").
 */
export async function handleMemberScan(params: {
  zoneId: string;
  householdId: string;
  memberId: string;
  source?: string;
  now?: Date;
}): Promise<MemberScanResult> {
  const now = params.now ?? new Date();

  const [member, zone, lastScan] = await Promise.all([
    prisma.familyMember.findUnique({ where: { id: params.memberId } }),
    prisma.zone.findUnique({ where: { id: params.zoneId } }),
    prisma.memberScan.findFirst({
      where: { memberId: params.memberId },
      orderBy: { createdAt: 'desc' },
      include: { zone: { select: { name: true } } },
    }),
  ]);

  if (!member || !zone || member.householdId !== params.householdId || zone.householdId !== params.householdId) {
    throw new Error('MEMBER_OR_ZONE_INVALID');
  }

  const minutesSinceLastScan = lastScan ? minutesBetween(now, lastScan.createdAt) : null;

  // Anti-spam : ignorer les scans répétés à moins de 60 s
  if (minutesSinceLastScan !== null && minutesSinceLastScan < 1) {
    return {
      success: true,
      deduped: true,
      message: lastScan?.message || `À bientôt ${member.name} !`,
      kind: 'evening',
      member: { id: member.id, name: member.name, avatarColor: member.avatarColor, role: member.role },
      zoneName: zone.name,
      status: 'present',
      scanId: lastScan?.id ?? null,
      notifiedOthers: false,
    };
  }

  const menu = await getMenuToday(params.householdId, now).catch(() => null);
  const patterns = getPatterns(member);
  const thresholds = getThresholds(member);
  const cm = generateContextualMessage({
    memberName: member.name,
    zoneName: zone.name,
    now,
    menu,
    minutesSinceLastScan,
    patterns,
    thresholds,
  });

  const scan = await prisma.memberScan.create({
    data: {
      householdId: params.householdId,
      memberId: member.id,
      zoneId: zone.id,
      source: params.source === 'qr_personnel' ? 'qr_personnel' : 'avatar',
      message: cm.message,
      status: 'home',
      createdAt: now,
    },
  });

  await prisma.familyMember.update({
    where: { id: member.id },
    data: { status: 'home' },
  });

  // ── Notification aux autres : "Ousmane est arrivé au salon" (si absence > 30 min)
  let notifiedOthers = false;
  const isArrival = minutesSinceLastScan === null || minutesSinceLastScan >= 30;
  if (isArrival) {
    notifyFamilyArrival(params.householdId, member.name, zone.name).catch(() => {});
    notifiedOthers = true;
  }

  return {
    success: true,
    message: cm.message,
    kind: cm.kind,
    member: { id: member.id, name: member.name, avatarColor: member.avatarColor, role: member.role },
    zoneName: zone.name,
    status: 'present',
    scanId: scan.id,
    notifiedOthers,
  };
}

/** Push interne : "Ousmane est arrivé au salon" */
export async function notifyFamilyArrival(
  householdId: string,
  memberName: string,
  zoneName: string,
): Promise<void> {
  try {
    await sendPushToHousehold(householdId, 'Maellis — Famille', `${memberName} est arrivé(e) au ${zoneName.toLowerCase()}.`);
  } catch {
    // Push non configuré — silencieux
  }
}

/* ═══ STATUT DE PRÉSENCE (carte "Famille à la maison") ═══ */

/**
 * Qui est à la maison ?
 * - teal   "present"  : scan < 2 h
 * - orange "en_route" : GPS actif avec statut en_route (consentement requis)
 * - gris   "absent"   : > 4 h sans scan ou jamais vu aujourd'hui
 * - "recent" (2-4 h)  : vu récemment mais plus là
 */
export async function getFamilyStatus(householdId: string, now: Date = new Date()): Promise<{
  members: FamilyStatusMember[];
  presentCount: number;
  absentCount: number;
}> {
  const members = await prisma.familyMember.findMany({
    where: { householdId, isActive: true },
    orderBy: { createdAt: 'asc' },
    include: {
      memberScans: { orderBy: { createdAt: 'desc' }, take: 1, include: { zone: { select: { name: true } } } },
    },
  });

  const geoFences = await prisma.geoFence.findMany({ where: { householdId } });
  const avatarUrls = await getMemberAvatarUrls(householdId);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const result: FamilyStatusMember[] = [];
  let presentCount = 0;
  let absentCount = 0;

  for (const m of members) {
    const lastScan = m.memberScans[0] ?? null;
    const minutes = lastScan ? minutesBetween(now, lastScan.createdAt) : null;
    const scannedToday = lastScan ? lastScan.createdAt >= startOfToday : false;

    let state: PresenceState;
    let statusText: string;

    const gpsEnRoute =
      m.consentGiven && m.status === 'en_route' && m.lastKnownAt !== null &&
      minutesBetween(now, m.lastKnownAt) < 60;

    if (gpsEnRoute) {
      state = 'en_route';
      statusText = 'En route';
    } else if (minutes !== null && minutes < 120 && scannedToday) {
      state = 'present';
      statusText = lastScan.zone.name;
    } else if (minutes !== null && minutes < 240 && scannedToday) {
      state = 'recent';
      statusText = `Vu il y a ${humanDuration(minutes)}`;
    } else {
      state = 'absent';
      // École / Bureau si géofence GPS récent
      if (m.consentGiven && (m.status === 'school' || m.status === 'work') && m.lastKnownAt && minutesBetween(now, m.lastKnownAt) < 120) {
        const fence = geoFences.find((f) => f.id === m.currentGeoFenceId);
        statusText = m.status === 'school' ? (fence?.name || 'École') : (fence?.name || 'Bureau');
      } else if (!scannedToday && minutes === null) {
        statusText = 'Jamais vu aujourd\'hui';
      } else if (!scannedToday && lastScan) {
        statusText = `Vu hier — ${lastScan.zone.name}`;
      } else {
        statusText = 'Absent';
      }
    }

    if (state === 'present' || state === 'en_route') presentCount++;
    if (state === 'absent') absentCount++;

    result.push({
      id: m.id,
      name: m.name,
      role: m.role,
      avatarColor: m.avatarColor || '#d4a853',
      avatarUrl: avatarUrls.get(m.id) ?? null,
      state,
      statusText,
      minutesSinceLastScan: minutes,
      lastZoneName: lastScan?.zone.name ?? null,
      lastScanAt: lastScan?.createdAt.toISOString() ?? null,
    });
  }

  return { members: result, presentCount, absentCount };
}

/* ═══ DÉTECTION DE PATTERNS (habitudes) ═══ */

export interface PatternAnalysis {
  weekdayReturn: string | null;   // "19:45" — heure moyenne de 1er scan (lun-ven)
  weekendReturn: string | null;
  frequentRooms: string[];        // top pièces
  scanFrequency: number;          // scans / jour
  daysAnalyzed: number;
  totalScans: number;
}

function avgMinutes(times: number[]): number | null {
  if (times.length === 0) return null;
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const h = Math.floor(avg / 60);
  const m = Math.round((avg % 60) / 5) * 5;
  const hh = m === 60 ? h + 1 : h;
  const mm = m === 60 ? 0 : m;
  return hh * 60 + mm;
}

function toHHmm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Analyse l'historique des scans (30 jours) et met à jour typicalPatterns.
 * Répond à : "à quelle heure Ousmane rentre-t-il habituellement ?"
 */
export async function detectAndUpdatePatterns(memberId: string): Promise<PatternAnalysis> {
  const member = await prisma.familyMember.findUnique({ where: { id: memberId } });
  if (!member) throw new Error('MEMBER_NOT_FOUND');

  const since = new Date();
  since.setDate(since.getDate() - 30);
  since.setHours(0, 0, 0, 0);

  const scans = await prisma.memberScan.findMany({
    where: { memberId, createdAt: { gte: since } },
    orderBy: { createdAt: 'asc' },
    include: { zone: { select: { name: true } } },
  });

  const weekdayFirst: number[] = [];
  const weekendFirst: number[] = [];
  const roomCounts: Record<string, number> = {};
  const daySet = new Set<string>();

  let previousDay = '';
  for (const scan of scans) {
    const d = scan.createdAt;
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const mins = d.getHours() * 60 + d.getMinutes();
    const isWeekendDay = d.getDay() === 0 || d.getDay() === 6;

    daySet.add(dayKey);
    roomCounts[scan.zone.name] = (roomCounts[scan.zone.name] || 0) + 1;

    if (dayKey !== previousDay) {
      // Premier scan du jour ≈ heure d'arrivée / de retour
      if (mins >= 15 * 60) {
        // uniquement les "retours" plausibles (après 15h)
        if (isWeekendDay) weekendFirst.push(mins);
        else weekdayFirst.push(mins);
      }
      previousDay = dayKey;
    }
  }

  const weekdayAvg = avgMinutes(weekdayFirst);
  const weekendAvg = avgMinutes(weekendFirst);
  const frequentRooms = Object.entries(roomCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  const analysis: PatternAnalysis = {
    weekdayReturn: weekdayAvg !== null ? toHHmm(weekdayAvg) : null,
    weekendReturn: weekendAvg !== null ? toHHmm(weekendAvg) : null,
    frequentRooms,
    scanFrequency: daySet.size > 0 ? Math.round((scans.length / daySet.size) * 10) / 10 : 0,
    daysAnalyzed: daySet.size,
    totalScans: scans.length,
  };

  const current = getPatterns(member);
  const updated: TypicalPatterns = {
    weekdays: { ...current.weekdays, returnHome: analysis.weekdayReturn ?? current.weekdays?.returnHome ?? null },
    weekends: { ...current.weekends, returnHome: analysis.weekendReturn ?? current.weekends?.returnHome ?? null },
    frequentRooms: frequentRooms.length ? frequentRooms : current.frequentRooms ?? [],
    scanFrequency: analysis.scanFrequency,
  };

  await prisma.familyMember.update({
    where: { id: memberId },
    data: { typicalPatterns: JSON.stringify(updated) },
  });

  return analysis;
}

/* ═══ ALERTES FAMILIALES ═══ */

export interface FamilyAlert {
  type: 'child_no_checkin' | 'no_scan_too_long' | 'absence_prolonged' | 'late_return';
  memberId: string;
  memberName: string;
  severity: 'warning' | 'urgent';
  message: string;
  minutesSinceScan: number | null;
  notified: boolean;
}

/** Anti-répétition en mémoire (TTL 3 h par foyer+membre+type). */
const alertMemory = new Map<string, number>();
const ALERT_TTL_MS = 3 * 60 * 60 * 1000;

function shouldSendAlert(householdId: string, memberId: string, type: string): boolean {
  const key = `${householdId}:${memberId}:${type}`;
  const last = alertMemory.get(key) ?? 0;
  if (Date.now() - last < ALERT_TTL_MS) return false;
  alertMemory.set(key, Date.now());
  return true;
}

/**
 * Détecte les anomalies et déclenche les notifications :
 * 1. Enfant sans check-in après l'heure limite (17h30 par défaut)
 * 2. Pas de scan depuis X h pendant la journée
 * 3. Absence prolongée > 24 h → push + email
 * 4. Retard vs heure typique de retour
 */
export async function checkFamilyAlerts(householdId: string, now: Date = new Date()): Promise<{
  alerts: FamilyAlert[];
  checked: number;
}> {
  const members = await prisma.familyMember.findMany({
    where: { householdId, isActive: true },
    include: {
      memberScans: { orderBy: { createdAt: 'desc' }, take: 1 },
    },
  });

  const household = await prisma.household.findUnique({
    where: { id: householdId },
    select: { contactEmail: true, name: true },
  });

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const hour = now.getHours();
  const alerts: FamilyAlert[] = [];

  for (const m of members) {
    const thresholds = getThresholds(m);
    const patterns = getPatterns(m);
    const lastScan = m.memberScans[0] ?? null;
    const minutes = lastScan ? minutesBetween(now, lastScan.createdAt) : null;
    const scannedToday = lastScan ? lastScan.createdAt >= startOfToday : false;

    const push = (type: FamilyAlert['type'], severity: FamilyAlert['severity'], message: string) => {
      if (!shouldSendAlert(householdId, m.id, type)) return;
      alerts.push({
        type,
        memberId: m.id,
        memberName: m.name,
        severity,
        message,
        minutesSinceScan: minutes,
        notified: false,
      });
    };

    // 1. Enfant sans check-in
    if (m.role === 'Child' && !scannedToday && hour >= 17) {
      const limitMin = minutesFromHHmm(thresholds.childCheckInBy, now);
      if (limitMin !== null && limitMin < 0) {
        push('child_no_checkin', 'urgent', `${m.name} n'a pas fait son check-in aujourd'hui (limite ${thresholds.childCheckInBy}).`);
      }
    }

    // 2. Pas de scan trop longtemps (journée active, membre vu aujourd'hui ou hier)
    if (
      minutes !== null &&
      minutes >= thresholds.noScanHours * 60 &&
      hour >= 8 && hour < 22 &&
      (scannedToday || minutes < 20 * 60)
    ) {
      push('no_scan_too_long', 'warning', `${m.name} n'a pas scanné depuis ${humanDuration(minutes)}. Tout va bien ?`);
    }

    // 3. Absence prolongée > 24 h
    if (minutes !== null && minutes >= thresholds.noCheckInHours * 60) {
      push('absence_prolonged', 'urgent', `${m.name} n'a donné aucun signe de vie depuis ${humanDuration(minutes)}.`);
    }

    // 4. Retard vs heure typique de retour (semaine)
    const returnHome = patterns.weekdays?.returnHome;
    if (
      returnHome &&
      now.getDay() >= 1 && now.getDay() <= 5 &&
      !scannedToday &&
      hour >= 15
    ) {
      const returnMinutes = minutesFromHHmm(returnHome, now);
      const late = returnMinutes === null ? null : -returnMinutes; // positif si passé
      if (late !== null && late >= thresholds.lateReturnMin) {
        push('late_return', 'warning', `${m.name} n'est pas rentré(e) — retour habituel vers ${returnHome}.`);
      }
    }
  }

  // ── Envoi des notifications (push foyer + EMAIL du foyer — SaaS :
  // serveur du foyer → plateforme ; urgent = immédiat, sinon résumé du soir)
  const assistantName = await getAssistantName(householdId);
  for (const alert of alerts) {
    try {
      await sendPushToHousehold(householdId, `${assistantName} — Alerte famille`, alert.message);
      alert.notified = true; // notifié même sans push configuré (SSE interne)
    } catch {
      alert.notified = true;
    }

    const eventType: HouseholdEventType =
      alert.type === 'absence_prolonged'
        ? 'absence_prolonged'
        : alert.type === 'late_return'
          ? 'late_return'
          : alert.type === 'child_no_checkin'
            ? 'no_checkin'
            : 'no_scan';
    const dur =
      alert.type === 'absence_prolonged' && alert.minutesSinceScan !== null
        ? humanDuration(alert.minutesSinceScan)
        : null;
    await emitHouseholdEvent(householdId, eventType, {
      title: `${alert.memberName} — ${alert.message}`,
      lines: [
        dur ? `Durée d'absence : ${dur}` : 'Alerte automatique du suivi familial.',
        'Si tout est normal, ignorez ce message. Dans le cas contraire, vérifiez son bien-être.',
      ],
      memberName: alert.memberName,
    }).catch(() => {
      /* email non configuré — silencieux */
    });
  }

  return { alerts, checked: members.length };
}

/* ═══ RGPD — ANONYMISATION DES SCANS > 30 JOURS ═══ */

export async function anonymizeOldScans(days: number = 30): Promise<number> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const res = await prisma.memberScan.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return res.count;
}

/* ═══ STATISTIQUES (journal d'activité) ═══ */

export interface FamilyStats {
  scansPerZone: { zoneName: string; count: number; avgMinutesInRoom: number | null }[];
  peakHours: { hour: number; count: number }[];
  totalScans: number;
  uniqueDays: number;
}

/**
 * Stats du journal : temps moyen par pièce (durée entre scan et scan suivant),
 * heures de pointe, volume total.
 */
export async function getFamilyStats(householdId: string, days: number = 30): Promise<FamilyStats> {
  const since = new Date();
  since.setDate(since.getDate() - days);
  since.setHours(0, 0, 0, 0);

  const scans = await prisma.memberScan.findMany({
    where: { householdId, createdAt: { gte: since } },
    orderBy: { createdAt: 'asc' },
    include: { zone: { select: { name: true } } },
  });

  const zoneDurations: Record<string, number[]> = {};
  const hourCounts = new Array(24).fill(0) as number[];
  const daySet = new Set<string>();

  for (let i = 0; i < scans.length; i++) {
    const scan = scans[i];
    const next = scans[i + 1];
    const d = scan.createdAt;
    daySet.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    hourCounts[d.getHours()]++;

    // Durée estimée dans la pièce = écart vers le scan suivant du même membre (max 4 h)
    if (next && next.memberId === scan.memberId) {
      const gap = minutesBetween(next.createdAt, d);
      if (gap > 0 && gap < 240) {
        (zoneDurations[scan.zone.name] ||= []).push(gap);
      }
    }
  }

  const scansPerZone = Object.entries(zoneDurations)
    .map(([zoneName, durations]) => ({
      zoneName,
      count: durations.length,
      avgMinutesInRoom: durations.length
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : null,
    }))
    .sort((a, b) => b.count - a.count);

  const peakHours = hourCounts
    .map((count, hour) => ({ hour, count }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    scansPerZone,
    peakHours,
    totalScans: scans.length,
    uniqueDays: daySet.size,
  };
}
