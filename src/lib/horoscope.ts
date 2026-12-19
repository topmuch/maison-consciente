/* ═════════════════════════════════════════════════════════
   HOROSCOPE — Tirage quotidien automatique (Maellis)

   Génération déterministe : pour un (signe, jour) donné le
   texte est toujours identique, et il change chaque jour.
   Aucune clé API, aucun envoi de données : purement local.
   Contenu « divertissement » — ne prétend rien prédire.
   ═════════════════════════════════════════════════════════ */

export const ZODIAC_SIGNS = [
  'Bélier',
  'Taureau',
  'Gémeaux',
  'Cancer',
  'Lion',
  'Vierge',
  'Balance',
  'Scorpion',
  'Sagittaire',
  'Capricorne',
  'Verseau',
  'Poissons',
] as const;

export type ZodiacSign = (typeof ZODIAC_SIGNS)[number];

export interface DailyHoroscope {
  sign: string;
  dateKey: string; // AAAA-MM-JJ
  mood: string; // ex: "Énergie ×8"
  love: string;
  work: string;
  advice: string;
  luckyNumber: number;
  luckyColor: string;
}

/* ── Pools de phrases (mélangées par graine quotidienne) ── */
const MOODS = [
  'Grande forme ✨',
  'Énergie posée 🌿',
  'Journée électrique ⚡',
  'Esprit clair 🧠',
  'Cœur léger 💛',
  'Force tranquille 💪',
  'Bonnes ondes 🌞',
  'Recentrage utile 🧘',
];

const LOVE = [
  'Un mot doux changera l’ambiance à la maison.',
  'Écoutez avant de répondre : la paix vaut mieux qu’avoir raison.',
  'Un proche a besoin de votre attention aujourd’hui.',
  'Un rire partagé vaut mille longues discussions.',
  'Laissez un peu d’espace : l’affection grandit aussi dans le calme.',
  'Réparez une petite brouille, c’est le bon moment.',
  'Dites merci : la gratitude ouvre les cœurs.',
  'Un geste simple touchera quelqu’un profondément.',
];

const WORK = [
  'Avancez sur l’essentiel d’abord : le reste suivra.',
  'Une idée que vous gardez pour vous mérite d’être dite.',
  'Terminez ce qui traîne — la satisfaction sera nette.',
  'Déléguez une tâche : tout n’a pas besoin de vos mains.',
  'Votre sérieux sera remarqué aujourd’hui.',
  'Un imprévu se règle mieux avec méthode qu’avec stress.',
  'Notez vos idées au fil de la journée, elles se complèteront.',
  'Un pas concret vaut mieux qu’un grand plan reporté.',
];

const ADVICE = [
  'Boyez de l’eau, respirez profondément, marchez un peu : tout ira mieux.',
  'Épargnez même un petit montant : la régularité construit.',
  'Ralentissez en fin de journée, la nuit répare.',
  'Ranger un coin de la maison rangera un coin de la tête.',
  'Un appel à un aîné apportera une belle lumière.',
  'Faites la paix avec une petite imperfection.',
  'Gardez le meilleur pour la fin : elle sera bonne.',
  'Partagez ce que vous savez : cela revient amplifié.',
];

const COLORS = [
  'Vert émeraude',
  'Bleu ciel',
  'Or doux',
  'Blanc crème',
  'Rouge corail',
  'Violet profond',
  'Orange soleil',
  'Turquoise',
];

/* ── Générateur pseudo-aléatoire déterministe (mulberry32) ── */
function seedFrom(signIndex: number, dateKey: string): number {
  let h = 2166136261;
  const s = `${signIndex}#${dateKey}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pick<T>(pool: T[], rng: () => number): T {
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSign(raw: string | null | undefined): ZodiacSign | null {
  if (!raw) return null;
  const n = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const aliases: Record<string, ZodiacSign> = {
    belier: 'Bélier',
    taureau: 'Taureau',
    gemeaux: 'Gémeaux',
    cancer: 'Cancer',
    lion: 'Lion',
    vierge: 'Vierge',
    balance: 'Balance',
    scorpion: 'Scorpion',
    sagittaire: 'Sagittaire',
    capricorne: 'Capricorne',
    verseau: 'Verseau',
    poissons: 'Poissons',
  };
  return aliases[n] ?? null;
}

/** Tirage du jour — stable pour un (signe, jour) donné. */
export function getDailyHoroscope(signRaw: string | null | undefined, date = new Date()): DailyHoroscope | null {
  const sign = normalizeSign(signRaw);
  if (!sign) return null;
  const signIndex = ZODIAC_SIGNS.indexOf(sign);
  const dateKey = date.toISOString().slice(0, 10);
  const rng = mulberry32(seedFrom(signIndex, dateKey));
  return {
    sign,
    dateKey,
    mood: pick(MOODS, rng),
    love: pick(LOVE, rng),
    work: pick(WORK, rng),
    advice: pick(ADVICE, rng),
    luckyNumber: 1 + Math.floor(rng() * 49),
    luckyColor: pick(COLORS, rng),
  };
}
