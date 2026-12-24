/* ═══════════════════════════════════════════════════════════════
   AMINA — CENTRE DE NOTIFICATIONS VOCALES (Phase 2, v22.0)

   Génère et diffuse les notifications de Amina :
   • PROGRAMMÉES : briefing matin (date + météo + menu), point
     d'après-midi (courses, frigo, enfants), retour école,
     dimanche soir (semaine à venir), poubelles la veille.
   • AUTOMATIQUES : frigo J-3 (attention) / J-1 (urgence) / J-0
     (consomme aujourd'hui), arrivée d'invité, retard de sortie
     (seuil configurable par enfant).

   Diffusion : broadcast SSE `amina:speak` → tous les appareils
   ouverts lisent le message à voix haute (TTS navigateur) ;
   écriture dans Household.notificationLog (cloche) + table
   VoiceNotification (centre, anti-doublon par dedupKey unique).

   Heures respectées via Household.timezone (ex: Africa/Dakar).
   Heures silencieuses : les non-urgentes ne sont pas parlées,
   mais restent dans le centre.
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { broadcastEvent } from '@/lib/sse';
import { getReturnHabits, formatMinutes } from '@/lib/amina-habits';
import { parseHouseholdCoordinates } from '@/lib/geo-utils';
import { buildAminaContext, replaceAminaVariables } from '@/lib/amina-variables';
import { getPrayerContext, localDateKey } from '@/lib/amina-prayer';

/* ── Configuration par défaut ── */

export interface AminaVoiceConfig {
  morningTime: string;      // "07:30" (HH:MM local)
  afternoonTime: string;    // "18:00"
  schoolCheckEnabled: boolean;
  schoolCheckTime: string;  // "17:15"
  trashDay: string;         // "lundi" | "mardi" | …
  trashTime: string;        // "19:30"
  sundayTime: string;       // "19:00"
  quietStart: string;       // "22:00"
  quietEnd: string;         // "07:00"
  lateThresholdMin: number; // retard avant alerte vocale (minutes)
}

const DEFAULT_CONFIG: AminaVoiceConfig = {
  morningTime: '07:30',
  afternoonTime: '18:00',
  schoolCheckEnabled: false,
  schoolCheckTime: '17:15',
  trashDay: 'lundi',
  trashTime: '19:30',
  sundayTime: '19:00',
  quietStart: '22:00',
  quietEnd: '07:00',
  lateThresholdMin: 30,
};

const WEEKDAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/* ── Heure locale du foyer ── */

function localParts(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat('fr-FR', {
    timeZone: tz, weekday: 'long', day: 'numeric', month: 'long',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => (parts.find((p) => p.type === t)?.value ?? '').replace('24:', '00:');
  const weekdayLong = get('weekday');
  const hour = parseInt(get('hour'), 10);
  const minute = parseInt(get('minute'), 10);
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const dayIdx = WEEKDAYS_FR.findIndex((w) => weekdayLong.startsWith(w));
  return {
    weekdayLong, hour, minute, hhmm,
    dayOfWeek: dayIdx >= 0 ? dayIdx : date.getDay(),
    dateKey: `${get('day')}/${get('month')}`,
  };
}

const inQuietHours = (hhmm: string, cfg: AminaVoiceConfig): boolean => {
  if (cfg.quietStart <= cfg.quietEnd) return hhmm >= cfg.quietStart && hhmm < cfg.quietEnd;
  return hhmm >= cfg.quietStart || hhmm < cfg.quietEnd; // traverse minuit
};

/* ── Météo Open-Meteo (codes WMO → français) ── */

const WMO_FR: Record<number, string> = {
  0: 'ciel dégagé', 1: 'plutôt dégagé', 2: 'quelques nuages', 3: 'couvert',
  45: 'brouillard', 48: 'brouillard givrant', 51: 'bruine légère', 53: 'bruine',
  55: 'bruine dense', 61: 'pluie légère', 63: 'pluie', 65: 'fortes pluies',
  71: 'neige légère', 73: 'neige', 75: 'fortes neiges', 80: 'averses',
  81: 'averses', 82: 'fortes averses', 95: 'orage', 96: 'orage grêle', 99: 'orage grêle',
};

async function fetchWeather(lat: number, lon: number): Promise<{ temp: number; desc: string } | null> {
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&timezone=auto`,
      { signal: ctrl.signal },
    );
    const data = (await res.json()) as { current_weather?: { temperature: number; weathercode: number } };
    if (!data.current_weather) return null;
    return {
      temp: Math.round(data.current_weather.temperature),
      desc: WMO_FR[data.current_weather.weathercode] ?? 'temps variable',
    };
  } catch {
    return null;
  }
}

/* ── Création + diffusion d'une notification ── */

interface Draft {
  type: string;
  title: string;
  message: string;
  priority?: 'info' | 'normal' | 'urgent';
  trigger?: 'scheduled' | 'event';
  dedupKey?: string | null;
  data?: Record<string, unknown>;
}

async function emitDraft(householdId: string, d: Draft, speakAllowed: boolean): Promise<boolean> {
  // Pré-vérification (logs propres) + create silencieux (course entre ticks)
  if (d.dedupKey) {
    const exists = await db.voiceNotification.findUnique({
      where: { householdId_dedupKey: { householdId, dedupKey: d.dedupKey } },
      select: { id: true },
    });
    if (exists) return false;
  }
  const created = await db.voiceNotification.create({
    data: {
      householdId,
      type: d.type,
      title: d.title,
      message: d.message,
      priority: d.priority ?? 'normal',
      trigger: d.trigger ?? 'scheduled',
      dedupKey: d.dedupKey ?? null,
      data: JSON.stringify(d.data ?? {}),
      scheduledFor: new Date(),
    },
  }).catch(() => null);

  if (!created) return false;

  if (speakAllowed) {
    broadcastEvent(householdId, 'amina:speak', {
      id: created.id, type: d.type, title: d.title,
      message: d.message, priority: created.priority,
    });
    await db.voiceNotification.update({ where: { id: created.id }, data: { spokenAt: new Date() } });
  }

  // Cloche existante du dashboard (journal persistant)
  try {
    const hh = await db.household.findUnique({ where: { id: householdId }, select: { notificationLog: true } });
    const log = Array.isArray(hh?.notificationLog) ? (hh!.notificationLog as unknown[]) : [];
    log.unshift({ type: d.type, message: d.message, priority: created.priority, createdAt: new Date().toISOString(), consumed: false, consumedAt: null });
    await db.household.update({ where: { id: householdId }, data: { notificationLog: log.slice(0, 50) as never } });
  } catch { /* cloche non bloquante */ }

  return true;
}

/* ═══════════════════════════════════════════════════════════════
   TICK — à appeler toutes les 60 s par le scheduler (et manuellement
   via ?refresh=1 dans l'API du centre)
   ═══════════════════════════════════════════════════════════════ */

export async function runAminaNotificationsForHousehold(householdId: string, now = new Date()): Promise<number> {
  const hh = await db.household.findUnique({
    where: { id: householdId },
    select: { timezone: true, aminaVoiceConfig: true, coordinates: true, userPreferences: true },
  });
  if (!hh) return 0;

  const raw = (hh.aminaVoiceConfig && typeof hh.aminaVoiceConfig === 'object' ? hh.aminaVoiceConfig : {}) as Record<string, unknown>;
  const cfg: AminaVoiceConfig = {
    ...DEFAULT_CONFIG,
    ...Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== undefined)),
  } as AminaVoiceConfig;

  const tz = hh.timezone || 'Europe/Paris';
  const loc = localParts(now, tz);
  const quiet = inQuietHours(loc.hhmm, cfg);
  const todayKey = `${loc.dayOfWeek}-${loc.dateKey}`;
  let emitted = 0;

  const push = async (d: Draft, urgent = false) => {
    const ok = await emitDraft(householdId, d, urgent || !quiet);
    if (ok) emitted += 1;
  };

  const coords = parseHouseholdCoordinates(hh.coordinates);
  // Météo fetchée UNIQUEMENT si le briefing matin doit partir (1 appel/jour/foyer)

  /* ═══ PROGRAMMÉES ═══ */

  // ── Briefing matin ──
  if (loc.hhmm === cfg.morningTime) {
    const weather = coords ? await fetchWeather(coords.lat, coords.lon) : null;
    const menu = await db.weeklyMenu.findMany({ where: { householdId, dayOfWeek: loc.dayOfWeek }, select: { mealType: true, dishName: true } });
    const lunch = menu.find((m) => m.mealType === 'lunch')?.dishName;
    const dinner = menu.find((m) => m.mealType === 'dinner')?.dishName;
    const eventsToday = await db.calendarEvent.findMany({ where: { householdId, date: { gte: now } }, orderBy: { date: 'asc' }, take: 1, select: { title: true } });
    const parts: string[] = [`Bonjour ! Nous sommes le ${loc.weekdayLong} ${loc.dateKey}`];
    if (weather) parts.push(`il fait ${weather.temp} degrés et ${weather.desc}`);
    if (lunch) parts.push(`aujourd'hui au menu : ${lunch}${dinner ? ` et ce soir, ${dinner}` : ''}`);
    else if (dinner) parts.push(`ce soir au menu : ${dinner}`);
    if (eventsToday[0]) parts.push(`à ne pas oublier : ${eventsToday[0].title}`);
    // Habitudes apprises (Phase 3) : retours habituels du jour
    const habits = await getReturnHabits(householdId, loc.dayOfWeek);
    if (habits.length > 0) {
      parts.push(`au retour : ${habits.map((h) => `${h.name} rentre d'habitude vers ${formatMinutes(h.medianMinutes)}`).join(', ')}`);
    }
    parts.push('Bonne journée !');
    await push({
      type: 'morning_briefing', title: 'Briefing du matin', trigger: 'scheduled',
      message: parts.join(', ').replace(', Bonjour', ' — Bonjour') + '',
      priority: 'info', dedupKey: `briefing:${todayKey}`,
      data: { weather, lunch, dinner },
    }, false);
  }

  // ── Point d'après-midi ──
  if (loc.hhmm === cfg.afternoonTime) {
    const list = await db.shoppingList.findFirst({ where: { householdId, status: 'active' }, include: { items: { where: { isChecked: false }, select: { productName: true }, take: 8 } } });
    const items = list?.items ?? [];
    const menu = await db.weeklyMenu.findMany({ where: { householdId, dayOfWeek: loc.dayOfWeek }, select: { mealType: true, dishName: true } });
    const dinner = menu.find((m) => m.mealType === 'dinner')?.dishName;
    const parts: string[] = ['Bonsoir ! Petit point de la maison :'];
    if (dinner) parts.push(`ce soir au menu, ${dinner}`);
    if (items.length > 0) parts.push(`il reste ${items.length} articles sur la liste de courses : ${items.slice(0, 4).map((i) => i.productName).join(', ')}`);
    else parts.push('la liste de courses est à jour');
    // Habitudes apprises (Phase 3) : retours imminents (≤ 45 min) des membres absents
    const dueHabits = (await getReturnHabits(householdId, loc.dayOfWeek))
      .filter((h) => h.medianMinutes >= loc.hour * 60 + loc.minute && h.medianMinutes <= loc.hour * 60 + loc.minute + 45);
    if (dueHabits.length > 0) {
      const away = await db.familyMember.findMany({ where: { householdId, isActive: true, id: { in: dueHabits.map((h) => h.memberId) }, status: { notIn: ['home', 'offline'] } }, select: { id: true } });
      const awayIds = new Set(away.map((a) => a.id));
      const due = dueHabits.filter((h) => awayIds.has(h.memberId));
      if (due.length > 0) parts.push(`${due.map((h) => `${h.name} rentre d'habitude vers ${formatMinutes(h.medianMinutes)} — c'est bientôt l'heure`).join(', ')}`);
    }
    await push({
      type: 'afternoon_check', title: 'Point du soir', trigger: 'scheduled',
      message: parts.join('. ') + '.',
      priority: 'info', dedupKey: `afternoon:${todayKey}`, data: { dinner, remaining: items.length },
    }, false);
  }

  // ── Retour école ──
  if (cfg.schoolCheckEnabled && loc.hhmm === cfg.schoolCheckTime && loc.dayOfWeek >= 1 && loc.dayOfWeek <= 5) {
    const kids = await db.familyMember.findMany({ where: { householdId, isActive: true, role: 'Child' }, select: { name: true, status: true } });
    const missing = kids.filter((k) => k.status !== 'home');
    if (kids.length > 0 && missing.length > 0) {
      await push({
        type: 'school_check', title: 'Retour école', trigger: 'scheduled',
        message: `Vérification du retour d'école : ${missing.map((m) => m.name).join(' et ')} ne ${missing.length > 1 ? 'sont' : 'est'} pas encore ${missing.length > 1 ? 'rentrés' : 'rentré'}${missing.some((m) => m.status === 'school') ? " — encore à l'école" : ''}.`,
        priority: 'normal', dedupKey: `school:${todayKey}`, data: { missing: missing.map((m) => m.name) },
      }, false);
    }
  }

  // ── Dimanche soir : semaine à venir ──
  if (loc.dayOfWeek === 0 && loc.hhmm === cfg.sundayTime) {
    const next = new Date(now.getTime() + 7 * 86_400_000);
    const events = await db.calendarEvent.findMany({ where: { householdId, date: { gte: now, lte: next } }, orderBy: { date: 'asc' }, take: 5, select: { title: true, date: true } });
    const tomorrowTrash = cfg.trashDay === WEEKDAYS_FR[1];
    const parts: string[] = ['Bonsoir ! Voici la semaine à venir :'];
    if (events.length > 0) parts.push(events.map((e) => e.title).join(', '));
    else parts.push('aucun événement prévu');
    if (tomorrowTrash) parts.push('pensez à sortir les poubelles ce soir, ramassage demain');
    await push({
      type: 'sunday_evening', title: 'Semaine à venir', trigger: 'scheduled',
      message: parts.join('. ') + '. Bonne soirée !',
      priority: 'info', dedupKey: `sunday:${todayKey}`, data: { events: events.length },
    }, false);
  }

  // ── Poubelles la veille au soir ──
  if (loc.hhmm === cfg.trashTime) {
    const tomorrowIdx = (loc.dayOfWeek + 1) % 7;
    if (WEEKDAYS_FR[tomorrowIdx] === cfg.trashDay) {
      await push({
        type: 'trash_tomorrow', title: 'Poubelles', trigger: 'scheduled',
        message: 'Poubelles demain matin ! Pensez à les sortir ce soir.',
        priority: 'normal', dedupKey: `trash:${todayKey}`, data: { trashDay: cfg.trashDay },
      }, false);
    }
  }

  /* ═══ AUTOMATIQUES ═══ */

  // ── Frigo : J-3 attention, J-1 urgence, J-0 consomme aujourd'hui ──
  const fridgeItems = await db.fridgeItem.findMany({
    where: { householdId, expirationDate: { lte: new Date(now.getTime() + 3 * 86_400_000) } },
    select: { id: true, name: true, quantity: true, unit: true, expirationDate: true },
    take: 20,
  });
  for (const item of fridgeItems) {
    const daysLeft = Math.ceil((item.expirationDate.getTime() - now.getTime()) / 86_400_000);
    if (daysLeft > 3) continue;
    const level = daysLeft <= 0 ? 'j0' : daysLeft === 1 ? 'j1' : 'j3';
    const label = daysLeft <= 0 ? `expire aujourd'hui — consommez-le vite !`
      : daysLeft === 1 ? `expire demain !` : `expire dans ${daysLeft} jours`;
    await push({
      type: `fridge_${level}`,
      title: daysLeft <= 0 ? `Frigo : ${item.name} aujourd'hui` : `Frigo : ${item.name} J-${daysLeft}`,
      trigger: 'event',
      message: `Attention, ${item.name} (${item.quantity} ${item.unit}) ${label}`,
      priority: daysLeft <= 1 ? 'urgent' : 'info',
      dedupKey: `frigo:${item.id}:${level}`,
      data: { itemId: item.id, name: item.name, daysLeft },
    }, daysLeft <= 1);
  }

  // ── Rupture de stock (v29, Phase 2) : produit consommé sous 24 h ──
  //     Amina signale la rupture et CRÉE une suggestion « ajouter aux
  //     courses » (type shopping) visible dans le SmartShop ; produit
  //     déjà sur une liste active → aucune suggestion inutile.
  const recentConsumed = await db.fridgeItem.findMany({
    where: { householdId, consumed: true, consumedAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } },
    select: { id: true, name: true, category: true, quantity: true, unit: true, estimatedPriceCents: true, purchaseDate: true },
    take: 12,
    orderBy: { consumedAt: 'desc' },
  });
  if (recentConsumed.length > 0) {
    const activeLists = await db.shoppingList.findMany({ where: { householdId, status: 'active' }, select: { id: true } });
    const openNames = activeLists.length > 0
      ? await db.shoppingListItem.findMany({
          where: { listId: { in: activeLists.map((l) => l.id) }, isChecked: false },
          select: { productName: true },
        })
      : [];
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const inOpenLists = new Set(openNames.map((i) => norm(i.productName)));

    for (const item of recentConsumed) {
      if (inOpenLists.has(norm(item.name))) continue; // déjà prévu sur une liste
      const lastPurchase = item.purchaseDate
        ? ` (dernier achat le ${item.purchaseDate.toLocaleDateString('fr-FR')})`
        : '';
      await push({
        type: 'out_of_stock',
        title: `Rupture : ${item.name}`,
        trigger: 'event',
        message: `Il n'y a plus de ${item.name}${lastPurchase}. Je l'ajoute à la liste de courses ?`,
        priority: 'normal',
        dedupKey: `oos:${item.id}`,
        data: { itemId: item.id, name: item.name, category: item.category },
      }, false);

      // Suggestion pour le SmartShop (accepter → liste active, refuser → stop)
      const alreadySuggested = await db.aminaSuggestion.findUnique({
        where: { householdId_dedupKey: { householdId, dedupKey: `oos:${item.id}` } },
        select: { id: true },
      });
      if (!alreadySuggested) {
        await db.aminaSuggestion.create({
          data: {
            householdId,
            type: 'shopping',
            title: `Il n'y a plus de ${item.name}`,
            description: 'Rupture de stock détectée par le frigo — voulez-vous l\'ajouter à la liste de courses ?',
            payload: JSON.stringify({
              itemId: item.id,
              productName: item.name,
              category: item.category,
              quantity: Math.max(1, Math.round(item.quantity) || 1),
              unit: item.unit,
              priceCents: item.estimatedPriceCents ?? 0,
            }),
            suggestedBy: 'amina',
            status: 'pending',
            dedupKey: `oos:${item.id}`,
          },
        }).catch(() => { /* course entre ticks (dedupKey) → rien */ });
      }
    }
  }

  // ── Arrivée d'invité (salutation vocale) ──
  const recentGuestLogs = await db.guestLog.findMany({
    where: { householdId, createdAt: { gte: new Date(now.getTime() - 15 * 60_000) } },
    select: { id: true, type: true, payload: true, guestPass: { select: { guestName: true } } },
    take: 5,
  });
  for (const log of recentGuestLogs) {
    let guestName = log.guestPass?.guestName?.trim() || 'un invité';
    try {
      const p = JSON.parse(log.payload) as Record<string, string>;
      if (p.name || p.guestName) guestName = p.name ?? p.guestName;
    } catch { /* payload libre */ }
    await push({
      type: 'guest_arrival', title: 'Invité arrivé', trigger: 'event',
      message: `Bienvenue ${guestName} ! La maison est heureuse de vous recevoir.`,
      priority: 'normal', dedupKey: `guest:${log.id}`, data: { logId: log.id, logType: log.type },
    }, false);
  }

  // ── Retard de sortie (seuil configurable) — horaire attendu :
  //      l'horaire prévu du membre, sinon son HABITUDE apprise (Phase 3) ──
  const awayMembers = await db.familyMember.findMany({
    where: {
      householdId, isActive: true,
      status: { notIn: ['home', 'offline'] },
    },
    select: { id: true, name: true, status: true, expectedHomeBefore: true },
  });
  const todayHabits = new Map((await getReturnHabits(householdId, loc.dayOfWeek)).map((h) => [h.memberId, h]));
  const curMinutes = loc.hour * 60 + loc.minute;
  for (const m of awayMembers) {
    let lateMin: number | null = null;
    let source: 'prévu' | 'habitude' = 'prévu';
    if (m.expectedHomeBefore) {
      lateMin = Math.floor((now.getTime() - m.expectedHomeBefore.getTime()) / 60_000);
    } else {
      const habit = todayHabits.get(m.id);
      if (habit) {
        lateMin = curMinutes - habit.medianMinutes;
        source = 'habitude';
      }
    }
    if (lateMin === null || lateMin < cfg.lateThresholdMin) continue;
    const when = source === 'habitude'
      ? `devait rentrer vers ${formatMinutes(todayHabits.get(m.id)!.medianMinutes)} comme d'habitude`
      : 'devait rentrer';
    await push({
      type: 'late_return', title: `Retard : ${m.name}`, trigger: 'event',
      message: `Attention : ${m.name} ${when} — il y a ${lateMin} minutes et ${m.name} n'est pas encore à la maison.`,
      priority: 'urgent', dedupKey: `late:${m.id}:${loc.dateKey}`,
      data: { memberId: m.id, name: m.name, lateMin, source },
    }, true);
  }

  /* ═══ RÈGLES DE LA MAISON (v26.0 + v28 Phase 1) — rappels du catalogue ═══
     • PROGRAMMÉES : à son heure locale (HH:MM), le(s) jour(s) d'exécution,
       Amina émet la voix (customMessage sinon defaultMessage) — les
       VARIABLES DYNAMIQUES {member_name}, {weather.temp}, {menu.dinner},
       {prayer_name}, {time}, {day}… sont substituées avec le contexte RÉEL
       du foyer (météo chargée seulement si le message y fait référence).
     • AUTOMATIQUES : « prayer_times_geo » déclenche à chaque heure de
       prière géolocalisée (Aladhan, cache mémoire 1 appel/jour). Les
       autres conditions automatiques (capteurs physique) restent en
       attente d'intégrations dédiées.
     Dédupliquées par jour (dedupKey rule:{id}:{date} / :prayer:{name}:{date}). */
  const [scheduledRules, autoRules] = await Promise.all([
    db.houseRule.findMany({
      where: { householdId, isActive: true, triggerType: 'scheduled' },
      orderBy: { priority: 'asc' },
      select: {
        id: true, title: true, triggerTime: true, daysOfWeek: true,
        defaultMessage: true, customMessage: true, intensity: true, recipients: true,
      },
    }),
    db.houseRule.findMany({
      where: { householdId, isActive: true, triggerType: 'automatic' },
      orderBy: { priority: 'asc' },
      select: {
        id: true, title: true, triggerCondition: true,
        defaultMessage: true, customMessage: true, intensity: true, recipients: true,
      },
    }),
  ]);

  /* Contexte réel du foyer — construit une seule fois par tick si des règles
     existent ; la météo n'est fetchée que si un message y fait référence. */
  const rulesNeedCtx = scheduledRules.length > 0 || autoRules.length > 0;
  const prayerRulesWanted = autoRules.some((r) => r.triggerCondition === 'prayer_times_geo')
    || [...scheduledRules, ...autoRules].some((r) => (r.customMessage || r.defaultMessage || '').includes('{prayer'));
  const prayers = coords?.lat && coords?.lon && prayerRulesWanted
    ? await getPrayerContext(coords.lat, coords.lon, localDateKey(now, tz))
    : null;
  const baseCtx = rulesNeedCtx
    ? await buildAminaContext(householdId, now, {
        needWeather: [...scheduledRules, ...autoRules].some((r) => (r.customMessage || r.defaultMessage || '').includes('{weather')),
        prayerContext: prayers,
      })
    : null;

  // — PROGRAMMÉES
  for (const rule of scheduledRules) {
    if (!rule.triggerTime || rule.triggerTime !== loc.hhmm) continue;
    try {
      const days = JSON.parse(rule.daysOfWeek || '[0,1,2,3,4,5,6]') as number[];
      if (Array.isArray(days) && !days.includes(loc.dayOfWeek)) continue;
    } catch { /* jours invalides → exécuter */ }
    let message = rule.customMessage?.trim() || rule.defaultMessage || rule.title;
    if (baseCtx && message.includes('{')) {
      const member = await resolveRuleMember(householdId, rule.recipients);
      message = replaceAminaVariables(message, { ...baseCtx, memberName: member.name, memberRole: member.role });
    }
    await push({
      type: `rule:${rule.id.slice(0, 8)}`, title: rule.title, trigger: 'scheduled',
      message,
      priority: rule.intensity === 'insistant' ? 'urgent' : rule.intensity === 'doux' ? 'info' : 'normal',
      dedupKey: `rule:${rule.id}:${loc.dateKey}`,
      data: { ruleId: rule.id },
    }, false);
  }

  // — AUTOMATIQUES : prières géolocalisées (prayer_times_geo)
  const prayerAutoRules = autoRules.filter((r) => r.triggerCondition === 'prayer_times_geo');
  if (prayerAutoRules.length > 0 && baseCtx?.currentPrayer) {
    const current = baseCtx.currentPrayer;
    for (const rule of prayerAutoRules) {
      let message = rule.customMessage?.trim() || rule.defaultMessage || rule.title;
      if (message.includes('{')) {
        const member = await resolveRuleMember(householdId, rule.recipients);
        message = replaceAminaVariables(message, { ...baseCtx, memberName: member.name, memberRole: member.role });
      }
      await push({
        type: `rule:${rule.id.slice(0, 8)}`, title: `Prière : ${current.name}`, trigger: 'event',
        message,
        priority: rule.intensity === 'insistant' ? 'urgent' : rule.intensity === 'doux' ? 'info' : 'normal',
        dedupKey: `rule:${rule.id}:prayer:${current.name}:${loc.dateKey}`,
        data: { ruleId: rule.id, prayer: current.name, prayerTime: current.time },
      }, false);
    }
  }

  return emitted;
}

/* ── Destinataire nommé d'une règle : premier membre identifié (nom + rôle) ── */
async function resolveRuleMember(householdId: string, recipientsJson: string): Promise<{ name: string | null; role: string | null }> {
  try {
    const ids = JSON.parse(recipientsJson || '[]') as string[];
    const firstId = ids.find((r) => r && r !== 'all');
    if (!firstId) return { name: null, role: null };
    const m = await db.familyMember.findFirst({
      where: { id: firstId, householdId },
      select: { name: true, role: true },
    });
    if (m) return { name: m.name, role: m.role };
    return { name: firstId.length <= 24 ? firstId : null, role: null }; // fallback : prénom libre
  } catch {
    return { name: null, role: null };
  }
}

/* ═══════════════════════════════════════════════════════════════
   TEST D'UNE RÈGLE — v28.0 Phase 1 (endpoint /api/amina/test)
   Substitution des variables avec le contexte réel, diffusion
   immédiate via SSE (tous les appareils ouverts parlent) et
   écriture dans le centre de notifications (type « rule_test »).
   ═══════════════════════════════════════════════════════════════ */

export async function testAminaRule(householdId: string, ruleId: string, now = new Date()): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const rule = await db.houseRule.findFirst({
      where: { id: ruleId, householdId },
      select: {
        id: true, title: true, isActive: true, triggerType: true,
        defaultMessage: true, customMessage: true, recipients: true,
      },
    });
    if (!rule) return { ok: false, error: 'Règle introuvable dans ce foyer' };
    if (!rule.isActive) return { ok: false, error: 'Règle désactivée — activez-la avant de tester la voix' };

    const hh = await db.household.findUnique({ where: { id: householdId }, select: { timezone: true, coordinates: true } });
    if (!hh) return { ok: false, error: 'Foyer introuvable' };
    const tz = hh.timezone || 'Europe/Paris';
    const coords = parseHouseholdCoordinates(hh.coordinates);

    const member = await resolveRuleMember(householdId, rule.recipients);
    const rawMessage = rule.customMessage?.trim() || rule.defaultMessage || rule.title;
    const ctx = await buildAminaContext(householdId, now, {
      memberName: member.name,
      memberRole: member.role,
      needWeather: rawMessage.includes('{weather'),
      prayerContext: coords?.lat && coords?.lon
        ? await getPrayerContext(coords.lat, coords.lon, localDateKey(now, tz))
        : null,
    });
    if (!ctx) return { ok: false, error: 'Impossible de construire le contexte du foyer' };

    const message = rawMessage.includes('{') ? replaceAminaVariables(rawMessage, ctx) : rawMessage;

    const created = await db.voiceNotification.create({
      data: {
        householdId,
        type: 'rule_test',
        title: `[Test] ${rule.title}`,
        message,
        priority: 'normal',
        trigger: 'event',
        dedupKey: `ruletest:${rule.id}:${now.getTime()}`, // unique → passe toujours l'anti-doublon
        data: JSON.stringify({ ruleId: rule.id, test: true }),
        scheduledFor: new Date(),
      },
    });

    // Test explicite → parlé même pendant les heures silencieuses
    broadcastEvent(householdId, 'amina:speak', {
      id: created.id, type: 'rule_test', title: created.title,
      message, priority: 'normal',
    });
    await db.voiceNotification.update({ where: { id: created.id }, data: { spokenAt: new Date() } });

    return { ok: true, message };
  } catch (err) {
    console.error('[AMINA-TEST]', err);
    return { ok: false, error: err instanceof Error ? err.message : 'Erreur serveur' };
  }
}
