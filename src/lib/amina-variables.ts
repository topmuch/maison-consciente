/* ═══════════════════════════════════════════════════════════════
   AMINA — VARIABLES DYNAMIQUES (v28.0, Phase 1)

   Construit le contexte réel du foyer puis substitue les variables
   {…} dans les messages des règles et notifications :
     {member_name} {member_role}
     {weather.temp} {weather.condition} {weather.humidity}
     {menu.lunch} {menu.dinner}
     {prayer_name} {prayer_time}          → prochaine prière
     {current_prayer} {current_prayer_time} → prière à l'heure exacte
     {product.name} {expiration}          → produit du frigo le plus urgent
     {shopping.pending_items}             → articles restants (liste active)
     {time} {day} {house_name}
   Variables non résolues → repli français honnête (jamais « ? » brut).
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { getPrayerContext, nextPrayer, prayerAtTime, type PrayerContext, type PrayerInfo } from '@/lib/amina-prayer';
import { parseHouseholdCoordinates } from '@/lib/geo-utils';

const WEEKDAYS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/* ── Météo (Open-Meteo, températures + humidité) ── */

const WMO_FR: Record<number, string> = {
  0: 'ciel dégagé', 1: 'plutôt dégagé', 2: 'quelques nuages', 3: 'couvert',
  45: 'brouillard', 48: 'brouillard givrant', 51: 'bruine légère', 53: 'bruine',
  55: 'bruine dense', 61: 'pluie légère', 63: 'pluie', 65: 'fortes pluies',
  71: 'neige légère', 73: 'neige', 75: 'fortes neiges', 80: 'averses',
  81: 'averses', 82: 'fortes averses', 95: 'orage', 96: 'orage grêle', 99: 'orage grêle',
};

export interface WeatherCtx { temp: number; desc: string; humidity: number }

const globalForWeather = globalThis as unknown as {
  mcAminaWeatherCtx?: Map<string, { value: WeatherCtx; at: number }>;
};

export async function getWeatherContext(lat: number, lon: number): Promise<WeatherCtx | null> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cache = (globalForWeather.mcAminaWeatherCtx ??= new Map());
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value; // 30 min
  try {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code`,
      { signal: ctrl.signal, cache: 'no-store' },
    );
    const data = (await res.json()) as {
      current?: { temperature_2m?: number; relative_humidity_2m?: number; weather_code?: number };
    };
    const c = data.current;
    if (!c || c.temperature_2m === undefined) throw new Error('Réponse Open-Meteo incomplète');
    const value: WeatherCtx = {
      temp: Math.round(c.temperature_2m),
      desc: WMO_FR[c.weather_code ?? -1] ?? 'temps variable',
      humidity: Math.round(c.relative_humidity_2m ?? 0),
    };
    cache.set(key, { value, at: Date.now() });
    return value;
  } catch (err) {
    console.error('[AMINA-VARIABLES] météo:', err instanceof Error ? err.message : err);
    return hit ? hit.value : null;
  }
}

/* ── Contexte ── */

export interface AminaContext {
  houseName: string;
  time: string;           // "19:45" (heure locale du foyer)
  day: string;            // "mercredi"
  dayIndex: number;       // 0 = dimanche
  weather: WeatherCtx | null;
  menu: { lunch: string | null; dinner: string | null };
  prayer: PrayerInfo | null;        // prochaine prière
  currentPrayer: PrayerInfo | null; // prière exactement à l'heure du tick (null sinon)
  memberName: string | null;        // premier destinataire nommé de la règle
  memberRole: string | null;
  product: { name: string; expiration: string; quantity: number; unit: string } | null;
  shoppingPendingItems: number;
}

export interface ContextOptions {
  /** Destinataire nommé (nom du membre pour {member_name}) */
  memberName?: string | null;
  memberRole?: string | null;
  /** Charge la météo uniquement si le message la référence (1 appel réseau / 30 min) */
  needWeather?: boolean;
  /** Contexte de prière déjà fetché par le scheduler (évite un 2e appel) */
  prayerContext?: PrayerContext | null;
}

const ROLE_FR: Record<string, string> = {
  Owner: 'propriétaire', owner: 'propriétaire',
  Adult: 'adulte', adult: 'adulte',
  Child: 'enfant', child: 'enfant',
  Guest: 'invité', guest: 'invité',
};

function localHHMMAndDay(date: Date, tz: string): { hhmm: string; day: string; dayIndex: number; dateKey: string } {
  try {
    const fmt = new Intl.DateTimeFormat('fr-FR', {
      timeZone: tz, weekday: 'long', day: 'numeric', month: 'numeric', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false,
    });
    const parts = fmt.formatToParts(date);
    const get = (t: string) => (parts.find((p) => p.type === t)?.value ?? '').replace('24:', '00:');
    const dayLong = get('weekday');
    const dayIndex = WEEKDAYS_FR.findIndex((w) => dayLong.startsWith(w));
    return {
      hhmm: `${get('hour').padStart(2, '0')}:${get('minute')}`,
      day: dayLong,
      dayIndex: dayIndex >= 0 ? dayIndex : date.getDay(),
      dateKey: `${get('day')}/${get('month')}/${get('year')}`,
    };
  } catch {
    return {
      hhmm: `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`,
      day: WEEKDAYS_FR[date.getDay()],
      dayIndex: date.getDay(),
      dateKey: `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()}`,
    };
  }
}

/* ── Libellé d'expiration français ── */
function expirationLabel(daysLeft: number): string {
  if (daysLeft <= 0) return "aujourd'hui";
  if (daysLeft === 1) return 'demain';
  return `dans ${daysLeft} jours`;
}

/* ═══════════════════════════════════════════════════════════════
   CONTEXTE RÉEL DU FOYER — agrège maison, menu, frigo, courses,
   prières et météo en un seul objet réutilisable par substitution.
   ═══════════════════════════════════════════════════════════════ */

export async function buildAminaContext(householdId: string, now = new Date(), opts: ContextOptions = {}): Promise<AminaContext | null> {
  const hh = await db.household.findUnique({
    where: { id: householdId },
    select: { name: true, timezone: true, coordinates: true },
  });
  if (!hh) return null;
  const tz = hh.timezone || 'Europe/Paris';
  const loc = localHHMMAndDay(now, tz);

  /* Menu du jour (midi + soir) */
  const menuRows = await db.weeklyMenu.findMany({
    where: { householdId, dayOfWeek: loc.dayIndex },
    select: { mealType: true, dishName: true },
  });
  const menu = {
    lunch: menuRows.find((m) => m.mealType === 'lunch')?.dishName ?? null,
    dinner: menuRows.find((m) => m.mealType === 'dinner')?.dishName ?? null,
  };

  /* Frigo : produit actif dont la péremption est la plus proche */
  const urgent = await db.fridgeItem.findFirst({
    where: { householdId, consumed: false, expirationDate: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
    orderBy: { expirationDate: 'asc' },
    select: { name: true, quantity: true, unit: true, expirationDate: true },
  });
  let product: AminaContext['product'] = null;
  if (urgent) {
    const dLeft = Math.round(
      (new Date(urgent.expirationDate.getFullYear(), urgent.expirationDate.getMonth(), urgent.expirationDate.getDate()).getTime()
        - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000,
    );
    product = { name: urgent.name, expiration: expirationLabel(dLeft), quantity: urgent.quantity, unit: urgent.unit };
  }

  /* Courses : articles restants de la liste active */
  const activeList = await db.shoppingList.findFirst({
    where: { householdId, status: 'active' },
    select: { _count: { select: { items: { where: { isChecked: false } } } } },
  });
  const shoppingPendingItems = activeList?._count.items ?? 0;

  /* Prières (cache Aladhan 1 appel/jour) — comparées à l'heure LOCALE DU LIEU
     (fuseau des coordonnées), les horaires étant des événements solaires. */
  const coords = parseHouseholdCoordinates(hh.coordinates);
  let prayer: PrayerInfo | null = null;
  let currentPrayer: PrayerInfo | null = null;
  if (coords) {
    const pc = opts.prayerContext ?? await getPrayerContext(coords.lat, coords.lon, loc.dateKey);
    if (pc) {
      const locAtPlace = localHHMMAndDay(now, pc.timezone);
      currentPrayer = prayerAtTime(pc.prayers, locAtPlace.hhmm);
      prayer = nextPrayer(pc.prayers, locAtPlace.hhmm);
    }
  }

  /* Météo — chargée si demandée (ou si une prière existe déjà sans coût réseau) */
  const weather = opts.needWeather && coords?.lat && coords?.lon
    ? await getWeatherContext(coords.lat, coords.lon)
    : null;

  return {
    houseName: hh.name || 'la maison',
    time: loc.hhmm,
    day: loc.day,
    dayIndex: loc.dayIndex,
    weather,
    menu,
    prayer,
    currentPrayer,
    memberName: opts.memberName ?? null,
    memberRole: opts.memberRole ?? null,
    product,
    shoppingPendingItems,
  };
}

/* ═══════════════════════════════════════════════════════════════
   SUBSTITUTION — remplace TOUTES les variables {…} connues.
   Inconnues → chaîne vide (pas de « {var} » visible à la voix).
   ═══════════════════════════════════════════════════════════════ */

export function replaceAminaVariables(message: string, ctx: AminaContext): string {
  const map: Record<string, string> = {
    member_name: ctx.memberName || 'à tous',
    member_role: ctx.memberRole ? (ROLE_FR[ctx.memberRole] ?? ctx.memberRole) : '',
    'weather.temp': ctx.weather ? `${ctx.weather.temp}°C` : '',
    'weather.condition': ctx.weather?.desc ?? '',
    'weather.humidity': ctx.weather ? `${ctx.weather.humidity} %` : '',
    'menu.lunch': ctx.menu.lunch ?? 'non prévu',
    'menu.dinner': ctx.menu.dinner ?? 'non prévu',
    'menu.ready_in': ctx.menu.dinner ? 'bientôt' : '',
    prayer_name: ctx.currentPrayer?.name ?? ctx.prayer?.name ?? '',
    prayer_time: ctx.currentPrayer?.time ?? ctx.prayer?.time ?? '',
    current_prayer: ctx.currentPrayer?.name ?? '',
    current_prayer_time: ctx.currentPrayer?.time ?? '',
    'product.name': ctx.product?.name ?? '',
    expiration: ctx.product?.expiration ?? '',
    'shopping.pending_items': String(ctx.shoppingPendingItems),
    time: ctx.time,
    day: ctx.day,
    house_name: ctx.houseName,
  };
  return message.replace(/\{([a-zA-Z_.]+)\}/g, (full, key: string) => map[key] ?? '');
}
