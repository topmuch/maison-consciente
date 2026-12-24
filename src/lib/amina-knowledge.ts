/* ═══════════════════════════════════════════════════════════════
   AMINA — Base de Connaissances (Phase 1, v21.0)

   Deux rôles :
   1. getKnowledgeContext(householdId) — assemble le CONTEXTE COMPLET
      (manuel : famille, règles, contacts, Q/R, préférences + temps
      réel : présence, menus, frigo, courses, calendrier) pour le LLM.
   2. tryAnswerFromKnowledge(householdId, text) — réponse DÉTERMINISTE
      aux questions maison (plus rapide et fiable que le LLM pour les
      faits : « c'est qui le plombier ? », « code WiFi ? », « allergies
      de Léa ? »).

   Consultation : tous les membres du foyer.
   Modification  : réservée au propriétaire (QR Maître) / superadmin
                   — voir src/actions/amina-actions.ts.
   ═══════════════════════════════════════════════════════════════ */

import { db } from '@/lib/db';

/* ─── Types ─── */

export interface KnowledgeContext {
  manual: {
    family: Array<{
      name: string;
      role: string;
      status: string;
      phone: string | null;
      school: string | null;
      allergies: string[];
      preferences: Record<string, string>;
    }>;
    rules: string[];
    contacts: Array<{ category: string; name: string; phone: string; specialty: string | null }>;
    emergencyContacts: Array<{ name: string; phone: string; type: string }>;
    customQA: Array<{ question: string; answer: string; category: string }>;
    preferences: Record<string, unknown>;
  };
  realTime: {
    whoIsHome: Array<{ name: string; status: string }>;
    todayMenu: { lunch: string | null; dinner: string | null };
    fridge: { total: number; expiringSoon: string[] };
    shoppingList: { total: number; items: string[] };
    upcomingEvents: Array<{ title: string; date: string; type: string }>;
  };
}

function safeJson<T>(raw: string | Record<string, unknown> | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}


/* ═══════════════════════════════════════════════════════════════
   CONTEXTE COMPLET — alimente Amina (LLM) et l'API de consultation
   ═══════════════════════════════════════════════════════════════ */

export async function getKnowledgeContext(householdId: string): Promise<KnowledgeContext> {
  const today = new Date();
  const dayOfWeek = today.getDay(); // 0 = dimanche

  const [members, rules, contacts, emergency, qa, household, menus, fridgeItems, shoppingLists, events] =
    await Promise.all([
      db.familyMember.findMany({
        where: { householdId, isActive: true },
        select: {
          name: true, role: true, status: true, phone: true, school: true,
          allergies: true, memberPreferences: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      db.houseRule.findMany({ where: { householdId }, orderBy: { createdAt: 'asc' } }),
      db.houseContact.findMany({ where: { householdId }, orderBy: { createdAt: 'asc' } }),
      db.emergencyContact.findMany({ where: { householdId }, orderBy: { createdAt: 'asc' } }),
      db.knowledgeBaseItem.findMany({
        where: { householdId, isActive: true },
        select: { question: true, answer: true, category: true },
        orderBy: [{ category: 'asc' }, { question: 'asc' }],
      }),
      db.household.findUnique({
        where: { id: householdId },
        select: { knowledgePrefs: true },
      }),
      db.weeklyMenu.findMany({
        where: { householdId, dayOfWeek },
        select: { mealType: true, dishName: true, mealTime: true, isReady: true },
      }),
      db.fridgeItem.findMany({
        where: { householdId },
        select: { name: true, quantity: true, unit: true, expirationDate: true },
        orderBy: { expirationDate: 'asc' },
      }),
      db.shoppingList.findFirst({
        where: { householdId, status: 'active' },
        include: { items: { where: { isChecked: false }, select: { productName: true, quantity: true }, take: 15 } },
      }),
      db.calendarEvent.findMany({
        where: { householdId, date: { gte: today } },
        select: { title: true, date: true, type: true },
        orderBy: { date: 'asc' },
        take: 6,
      }),
    ]);

  const expiringSoon = fridgeItems
    .filter((f) => {
      const days = Math.ceil((f.expirationDate.getTime() - today.getTime()) / 86_400_000);
      return days <= 2;
    })
    .map((f) => `${f.name} (${f.quantity} ${f.unit})`)
    .slice(0, 6);

  const lunch = menus.find((m) => m.mealType === 'lunch');
  const dinner = menus.find((m) => m.mealType === 'dinner');

  return {
    manual: {
      family: members.map((m) => ({
        name: m.name,
        role: m.role,
        status: m.status,
        phone: m.phone,
        school: m.school,
        allergies: safeJson<string[]>(m.allergies, []),
        preferences: safeJson<Record<string, string>>(m.memberPreferences, {}),
      })),
      rules: rules.map((r) => r.text),
      contacts: contacts.map((c) => ({
        category: c.category, name: c.name, phone: c.phone, specialty: c.specialty,
      })),
      emergencyContacts: emergency.map((e) => ({ name: e.name, phone: e.phone, type: e.type })),
      customQA: qa.map((q) => ({ question: q.question, answer: q.answer, category: q.category })),
      preferences: safeJson<Record<string, unknown>>(
        household?.knowledgePrefs as string | Record<string, unknown> | null | undefined,
        {},
      ),
    },
    realTime: {
      whoIsHome: members
        .filter((m) => m.status === 'home')
        .map((m) => ({ name: m.name, status: m.status })),
      todayMenu: { lunch: lunch?.dishName ?? null, dinner: dinner?.dishName ?? null },
      fridge: { total: fridgeItems.length, expiringSoon },
      shoppingList: {
        total: shoppingLists?.items?.length ?? 0,
        items: (shoppingLists?.items ?? []).map((i) => `${i.productName} (×${i.quantity})`),
      },
      upcomingEvents: events.map((e) => ({
        title: e.title, date: e.date.toISOString(), type: e.type,
      })),
    },
  };
}

/* ═══════════════════════════════════════════════════════════════
   RÉPONSE DÉTERMINISTE — questions maison sans passer par le LLM
   Retourne null si la question ne concerne pas la Base de
   Connaissances (le routeur habituel prend le relais).
   ═══════════════════════════════════════════════════════════════ */

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').trim();

const CONTACT_CATEGORIES: Record<string, string[]> = {
  plombier: ['plomberie', 'tuyau', 'fuite', 'robinet'],
  electricien: ['electricite', 'electricien', 'courant', 'prise', 'ampoule'],
  medecin: ['medecin', 'docteur', 'docteure', 'sante'],
  voisin: ['voisin', 'voisine', 'voisins'],
  garage: ['voiture', 'garage', 'mecanicien'],
};

function matchContactCategory(q: string): string | null {
  for (const [cat, words] of Object.entries(CONTACT_CATEGORIES)) {
    if (q.includes(cat) || words.some((w) => q.includes(w))) return cat;
  }
  return null;
}

/* +221771234567 reste international ; 771234567 devient 77 12 34 56 7 */
function formatPhone(phone: string): string {
  if (phone.startsWith('+')) return phone;
  return phone.replace(/(\d{2})(?=\d)/g, '$1 ');
}

export async function tryAnswerFromKnowledge(
  householdId: string,
  text: string,
): Promise<{ message: string; actionType: string } | null> {
  const q = normalize(text);
  if (q.length < 3) return null;

  const ctx = await getKnowledgeContext(householdId);
  const { manual } = ctx;

  /* ── 1. Q/R personnalisées : correspondance par recouvrement de mots ── */
  let best: { score: number; answer: string } | null = null;
  for (const item of manual.customQA) {
    const nq = normalize(item.question);
    const words = nq.split(' ').filter((w) => w.length > 2);
    if (words.length === 0) continue;
    const overlap = words.filter((w) => q.includes(w)).length / words.length;
    if (overlap > 0.5 && (!best || overlap > best.score)) {
      best = { score: overlap, answer: item.answer };
    }
  }
  if (best) return { message: best.answer, actionType: 'query_knowledge' };

  /* ── 2. Contacts (« c'est qui le plombier ? » / « numéro du médecin ») ── */
  const asksContact = /\b(est qui|qui est|qui c est|numero|numéro|telephone|téléphone|appeler|joindre|contact)\b/.test(q);
  const cat = matchContactCategory(q);
  if (asksContact || cat) {
    const cible = cat ? manual.contacts.find((c) => c.category === cat) : undefined;
    if (cible) {
      const spe = cible.specialty ? ` (${cible.specialty})` : '';
      return {
        message: `${cible.name}${spe}, vous pouvez le joindre au ${formatPhone(cible.phone)}.`,
        actionType: 'query_knowledge',
      };
    }
    if (cat && asksContact) {
      return { message: `Je n'ai pas encore de ${cat} enregistré. Le propriétaire peut l'ajouter dans la Base de Connaissances.`, actionType: 'query_knowledge' };
    }
  }

  /* ── 3. Règles de la maison (« quelles sont les règles ») ── */
  if (/\b(regles|règles|regle|consignes|interdit|autorise)\b/.test(q)) {
    if (manual.rules.length === 0) {
      return { message: "Il n'y a pas de règles enregistrées pour la maison.", actionType: 'query_knowledge' };
    }
    return {
      message: `Les règles de la maison : ${manual.rules.slice(0, 4).join('. ')}.${manual.rules.length > 4 ? ` (+${manual.rules.length - 4} autres)` : ''}`,
      actionType: 'query_knowledge',
    };
  }

  /* ── 4. Famille : allergies, téléphone, école, préférences d'un membre ── */
  const member = manual.family.find((m) => {
    const nm = normalize(m.name);
    const first = nm.split(' ')[0];
    return first.length > 2 && q.includes(first);
  });
  if (member) {
    if (/allerg/.test(q)) {
      if (member.allergies.length === 0) return { message: `${member.name} n'a aucune allergie enregistrée.`, actionType: 'query_knowledge' };
      return { message: `${member.name} est allergique à : ${member.allergies.join(', ')}.`, actionType: 'query_knowledge' };
    }
    if (/\b(telephone|numéro|numero|joindre|appeler)\b/.test(q)) {
      if (!member.phone) return { message: `Je n'ai pas le numéro de ${member.name}.`, actionType: 'query_knowledge' };
      return { message: `Le numéro de ${member.name} est le ${formatPhone(member.phone)}.`, actionType: 'query_knowledge' };
    }
    if (/\b(ecole|école|etablissement|établissement|classe)\b/.test(q)) {
      if (!member.school) return { message: `Je ne connais pas l'école de ${member.name}.`, actionType: 'query_knowledge' };
      return { message: `${member.name} va à ${member.school}.`, actionType: 'query_knowledge' };
    }
    if (/\b(prefere|preferee|aime|boisson|musique)\b/.test(q)) {
      const prefs = Object.entries(member.preferences);
      if (prefs.length === 0) return { message: `Je n'ai pas les préférences de ${member.name}.`, actionType: 'query_knowledge' };
      return { message: `${member.name} préfère : ${prefs.map(([k, v]) => `${k} : ${v}`).join(', ')}.`, actionType: 'query_knowledge' };
    }
  }

  /* ── 5. Préférences générales (« musique préférée de la maison ») ── */
  if (/\b(musique|films|films préférés|temperature|température|cuisine)\b/.test(q) && /\b(prefere|préfere|preferee|maison|famille|ideale)\b/.test(q)) {
    const prefs = manual.preferences as Record<string, string>;
    const keys = Object.keys(prefs);
    if (keys.length > 0) {
      return { message: `Dans cette maison : ${keys.map((k) => `${k} : ${prefs[k]}`).join(', ')}.`, actionType: 'query_knowledge' };
    }
  }

  /* ── 6. WiFi et questions « code » → cherchées dans les Q/R en dernier recours ── */
  if (/\b(wifi|code)\b/.test(q) && manual.customQA.length > 0) {
    const wifi = manual.customQA.find((item) => /wifi|code/.test(normalize(item.question)));
    if (wifi) return { message: wifi.answer, actionType: 'query_knowledge' };
  }

  return null;
}
