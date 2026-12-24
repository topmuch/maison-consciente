/* ═══════════════════════════════════════════════════════════════
   AMINA — GÉNÉRATEUR DE SUGGESTIONS (v30.0, Phase 3)

   Transforme les habitudes fiables (HabitPattern) en SUGGESTIONS
   de règles que le propriétaire (QR Maître) accepte, refuse ou
   modifie. Une suggestion acceptée crée une vraie règle programmée
   (HouseRule) immédiatement active dans le moteur Amina.

   Conditions de génération (anti-spam) :
     • pattern fiable  : sampleCount ≥ 5 ET confidence ≥ 0.8
     • 1 seule suggestion par pattern (dedupKey pattern:{type}:{memberId})
       — refusée une fois = jamais re-proposée
     • max 3 NOUVELLES suggestions / jour / foyer
     • expiration automatique 7 jours après création (pending → expired)

   Agrégation par membre : les patterns par jour de semaine sont
   regroupés (médiane globale ; jours gardés si dans ±30 min).
   Types : return_time (« Bon retour »), wake_up (« Réveil »),
   bed_time (« Coucher »).
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';
import { broadcastEvent } from '@/lib/sse';
import { formatMinutes } from '@/lib/amina-habits';

export const SUGGESTION_TTL_DAYS = 7;
const MIN_SAMPLES = 5;
const MIN_CONFIDENCE = 0.8;
const MAX_NEW_PER_DAY = 3;
const DAY_WINDOW_MIN = 30;

const DAY_LABELS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

interface TemplateDef {
  category: HabitCategory;
  title: (name: string) => string;
  label: string;             // description humaine de l'habitude
  timeOffsetMin: number;     // +5 = après l'habitude, -15 = avant
  message: (name: string) => string;
  ruleCategory: string;
}

type HabitCategory = 'return_time' | 'wake_up' | 'bed_time';

const TEMPLATES: TemplateDef[] = [
  {
    category: 'return_time',
    title: (n) => `Bon retour ${n}`,
    label: 'rentre généralement',
    timeOffsetMin: 5,
    message: (n) => `Bonsoir ${n}, j'espère que tu as passé une bonne journée. Le dîner sera prêt dans 10 minutes.`,
    ruleCategory: 'famille',
  },
  {
    category: 'wake_up',
    title: (n) => `Réveil ${n}`,
    label: 'se réveille généralement',
    timeOffsetMin: 0,
    message: (n) => `Bonjour ${n} ! Belle journée qui t'attend. N'oublie pas ton petit-déjeuner.`,
    ruleCategory: 'sommeil',
  },
  {
    category: 'bed_time',
    title: (n) => `Coucher ${n}`,
    label: 'se couche généralement',
    timeOffsetMin: -15,
    message: (n) => `${n}, dans 15 minutes c'est l'heure du dodo. On prépare la nuit.`,
    ruleCategory: 'sommeil',
  },
];

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
};

function offsetTime(medianMinutes: number, offset: number): string {
  const total = Math.max(0, Math.min(24 * 60 - 1, medianMinutes + offset));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; // HH:MM (format scheduler)
}

/* ═══════════════════════════════════════════════════════════════
   GÉNÉRATION — un foyer
   Renvoie le nombre de suggestions créées.
   ═══════════════════════════════════════════════════════════════ */

export async function generateSuggestionsForHousehold(householdId: string, now = new Date()): Promise<number> {
  // Expiration d'abord : les pending de plus de 7 jours passent en « expired »
  const expiryCutoff = new Date(now.getTime() - SUGGESTION_TTL_DAYS * 86_400_000);
  await db.aminaSuggestion.updateMany({
    where: { householdId, status: 'pending', createdAt: { lt: expiryCutoff } },
    data: { status: 'expired' },
  });

  // Quota du jour
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const createdToday = await db.aminaSuggestion.count({
    where: { householdId, type: 'pattern', createdAt: { gte: todayStart } },
  });
  if (createdToday >= MAX_NEW_PER_DAY) return 0;

  // Patterns fiables du foyer
  const patterns = await db.habitPattern.findMany({
    where: { householdId, sampleCount: { gte: MIN_SAMPLES }, confidence: { gte: MIN_CONFIDENCE } },
    orderBy: { medianMinutes: 'asc' },
  });
  if (patterns.length === 0) return 0;

  // Clés déjà proposées (acceptée/refusée/expirée → jamais re-proposée)
  const existing = await db.aminaSuggestion.findMany({
    where: { householdId, type: 'pattern' },
    select: { dedupKey: true },
  });
  const proposed = new Set(existing.map((s) => s.dedupKey));

  // Agrégation par (catégorie, membre)
  const byKey = new Map<string, typeof patterns>();
  for (const p of patterns) {
    const key = `${p.category}:${p.subjectId}`;
    const list = byKey.get(key) ?? [];
    list.push(p);
    byKey.set(key, list);
  }

  let created = 0;
  for (const [key, list] of byKey) {
    if (created >= MAX_NEW_PER_DAY - createdToday) break;
    const [category, subjectId] = key.split(':') as [HabitCategory, string];
    const template = TEMPLATES.find((t) => t.category === category);
    if (!template) continue;
    const dedupKey = `pattern:${category}:${subjectId}`;
    if (proposed.has(dedupKey)) continue;

    const name = list[0].subjectName;
    const overallMedian = median(list.map((p) => p.medianMinutes));
    // Jours cohérents avec la médiane globale (±30 min)
    const days = list
      .filter((p) => Math.abs(p.medianMinutes - overallMedian) <= DAY_WINDOW_MIN)
      .map((p) => p.weekday)
      .sort((a, b) => a - b);
    if (days.length === 0) continue;

    const triggerTime = offsetTime(overallMedian, template.timeOffsetMin);
    const totalSamples = list.reduce((s, p) => s + p.sampleCount, 0);
    const confidence = Math.min(1, list.reduce((s, p) => s + p.confidence, 0) / list.length);
    const daysLabel = days.length >= 6 ? 'tous les jours' : days.map((d) => DAY_LABELS[d]).join(', ');

    await db.aminaSuggestion.create({
      data: {
        householdId,
        type: 'pattern',
        title: `Nouvelle règle suggérée : ${template.title(name)}`,
        description: `${name} ${template.label} vers ${formatMinutes(overallMedian)} (${daysLabel}, ${totalSamples} observations). Voulez-vous qu'Amina ${category === 'return_time' ? `souhaite son retour à ${triggerTime}` : category === 'wake_up' ? `lui souhaite bonne journée à ${triggerTime}` : `lui rappelle le coucher à ${triggerTime}`} ?`,
        payload: JSON.stringify({
          category,
          memberId: subjectId,
          memberName: name,
          medianMinutes: overallMedian,
          days,
          confidence,
          totalSamples,
          suggestedRule: {
            title: template.title(name),
            ruleCategory: template.ruleCategory,
            triggerTime,
            daysOfWeek: days,
            recipients: [subjectId],
            message: template.message(name),
          },
        }),
        suggestedBy: 'amina',
        status: 'pending',
        dedupKey,
      },
    }).catch(() => { /* course entre ticks → rien */ });
    created += 1;
  }

  return created;
}

/* ── Throttle global : génération au plus toutes les 60 min ── */

const globalForSuggestions = globalThis as unknown as { mcAminaSuggestAt?: number };
const SUGGEST_EVERY_MS = 60 * 60 * 1000;

export async function generateAllSuggestions(): Promise<number> {
  const last = globalForSuggestions.mcAminaSuggestAt ?? 0;
  if (Date.now() - last < SUGGEST_EVERY_MS) return 0;
  globalForSuggestions.mcAminaSuggestAt = Date.now();
  const households = await db.household.findMany({ select: { id: true }, take: 50, orderBy: { createdAt: 'asc' } });
  let total = 0;
  for (const hh of households) {
    try {
      total += await generateSuggestionsForHousehold(hh.id);
    } catch (err) {
      console.error(`[AMINA-SUGGEST] foyer ${hh.id}:`, err instanceof Error ? err.message : err);
    }
  }
  if (total > 0) console.log(`[AMINA-SUGGEST] ${total} suggestion(s) créée(s)`);
  return total;
}

/* ═══════════════════════════════════════════════════════════════
   ACCEPTATION — crée la règle réelle (HouseRule programmée active)
   ═══════════════════════════════════════════════════════════════ */

export interface AcceptOverrides {
  title?: string;
  triggerTime?: string;
  daysOfWeek?: number[];
  recipients?: string[];
  message?: string;
}

export async function acceptSuggestion(householdId: string, suggestionId: string, reviewedBy: string, overrides: AcceptOverrides = {}): Promise<{ ok: boolean; ruleId?: string; error?: string }> {
  const suggestion = await db.aminaSuggestion.findFirst({ where: { id: suggestionId, householdId } });
  if (!suggestion) return { ok: false, error: 'Suggestion introuvable' };
  if (suggestion.status !== 'pending') return { ok: false, error: `Suggestion déjà traitée (${suggestion.status})` };

  if (suggestion.type === 'pattern') {
    let suggested: {
      title: string;
      ruleCategory: string;
      triggerTime: string;
      daysOfWeek: number[];
      recipients: string[];
      message: string;
    };
    try {
      const payload = JSON.parse(suggestion.payload) as { suggestedRule?: typeof suggested };
      if (!payload.suggestedRule?.triggerTime) throw new Error('payload invalide');
      suggested = payload.suggestedRule;
    } catch {
      return { ok: false, error: 'Suggestion illisible — refusez-la' };
    }

    const title = overrides.title?.trim() || suggested.title;
    const triggerTime = /^\d{2}:\d{2}$/.test(overrides.triggerTime ?? '') ? overrides.triggerTime! : suggested.triggerTime;
    const days = Array.isArray(overrides.daysOfWeek) && overrides.daysOfWeek.length > 0
      ? overrides.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : suggested.daysOfWeek;
    const recipients = Array.isArray(overrides.recipients) && overrides.recipients.length > 0
      ? overrides.recipients
      : suggested.recipients;
    const message = overrides.message?.trim() || suggested.message;

    const rule = await db.houseRule.create({
      data: {
        householdId,
        text: `${title} — règle créée depuis une suggestion d'Amina`,
        title,
        description: `Suggéré par Amina (habitude apprise : ${suggestion.description.slice(0, 180)})`,
        category: suggested.ruleCategory || 'famille',
        isActive: true,
        triggerType: 'scheduled',
        triggerTime,
        triggerCondition: 'daily',
        daysOfWeek: JSON.stringify(days.length > 0 ? days : [0, 1, 2, 3, 4, 5, 6]),
        recipients: JSON.stringify(recipients.length > 0 ? recipients : ['all']),
        defaultMessage: message,
        customMessage: message,
        voice: 'female',
        intensity: 'normal',
        isTemplate: false,
        priority: 150,
        createdBy: 'amina',
      },
    });

    await db.aminaSuggestion.update({
      where: { id: suggestion.id },
      data: { status: 'accepted', reviewedAt: new Date(), reviewedBy, payload: JSON.stringify({ ...JSON.parse(suggestion.payload), createdRuleId: rule.id }) },
    });
    return { ok: true, ruleId: rule.id };
  }

  if (suggestion.type === 'shopping') {
    const payload = JSON.parse(suggestion.payload) as { productName?: string; category?: string; quantity?: number; unit?: string; priceCents?: number };
    const productName = payload.productName || suggestion.title.replace("Il n'y a plus de ", '');
    // Liste active du foyer (première) — sinon création d'une liste maison
    let list = await db.shoppingList.findFirst({ where: { householdId, status: 'active' }, orderBy: { startedAt: 'desc' } });
    if (!list) {
      list = await db.shoppingList.create({ data: { householdId, name: 'Courses maison' } });
    }
    const item = await db.shoppingListItem.create({
      data: {
        householdId,
        listId: list.id,
        productName,
        category: payload.category || null,
        quantity: Math.max(1, payload.quantity ?? 1),
        unit: payload.unit || 'pièce',
        priceCents: payload.priceCents ?? 0,
        suggestedBy: 'amina',
      },
    });
    await db.aminaSuggestion.update({
      where: { id: suggestion.id },
      data: { status: 'accepted', reviewedAt: new Date(), reviewedBy, payload: JSON.stringify({ ...payload, createdItemId: item.id, listId: list.id }) },
    });
    // Synchro temps réel : le dashboard et les QR voient l'article ajouté par Amina
    try {
      broadcastEvent(householdId, 'smart-shop-update', { action: 'item-added', listId: list.id, byName: 'Amina', itemId: item.id });
      broadcastEvent(householdId, 'shopping:updated', { listId: list.id });
    } catch { /* le temps réel ne doit jamais casser la requête */ }
    return { ok: true, ruleId: list.id };
  }

  return { ok: false, error: 'Type de suggestion inconnu' };
}
