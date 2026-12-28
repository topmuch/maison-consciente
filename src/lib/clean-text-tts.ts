/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v40) — NETTOYAGE TEXTE POUR LA VOIX D'AMINA

   Amina (Web Speech API) prononce mal certains textes :
     • « le cuisine » au lieu de « la cuisine » → base d'articles
       corrigés pour les pièces courantes du foyer ;
     • les émojis (« deux cœurs je t'aime » pour 💕) → suppression
       exhaustive par plages Unicode ;
     • les préfixes techniques « Message : », « 💬 », « 📝 » → regex ;
     • la ponctuation parasite et les espaces multiples.

   generateAnnouncement() assemble l'annonce complète destinée au
   destinataire à partir du payload SSE InternalCallPayload.
   ═══════════════════════════════════════════════════════════════ */

import type { InternalCallPayload } from '@/lib/quick-messages';

/** Articles corrects pour les pièces/mots courants (fr) */
const ARTICLES_CORRECTS: Record<string, string> = {
  cuisine: 'la',
  maison: 'la',
  chambre: 'la',
  'salle de bain': 'la',
  salle: 'la',
  entrée: "l'",
  entree: "l'",
  salon: 'le',
  jardin: 'le',
  bureau: 'le',
  garage: 'le',
  balcon: 'le',
  couloir: 'le',
  grenier: 'le',
  cave: 'la',
  buanderie: 'la',
  dressing: 'le',
  véranda: 'la',
  terrasse: 'la',
  piscine: 'la',
  playroom: 'la',
  'salle à manger': 'la',
  'salle de jeux': 'la',
};

/** Émojis + symboles + ZWJ + variation selector (plages Unicode) */
const EMOJI_REGEX =
  /[\u{1F000}-\u{1FAFF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]|[\u{2190}-\u{21FF}]|[\u{2300}-\u{23FF}]|[\u{FE00}-\u{FE0F}]|[\u{2000}-\u{200D}]|[\u{2B00}-\u{2BFF}]|[\u{2900}-\u{297F}]|[\u{2B50}]|[\u{3030}]|[\u{303D}]|[\u{3297}]|[\u{3299}]/gu;

/** Préfixes techniques à supprimer en tête de message */
const PREFIXES_REGEX = /^(Message\s*:\s*|💬\s*|📝\s*|✏️?\s*|🔔\s*|🚨\s*)/gi;

/** Les nombres prononçables : « 10 min » → « 10 minutes » déjà
    réglé dans les templates ; ici on normalise « min » isolé. */
const MIN_REGEX = /\b(\d+)\s*min\b(?!\w)/gi;

/**
 * Nettoie un texte pour la synthèse vocale d'Amina.
 * @param text texte brut (peut contenir émojis, préfixes, articles faux)
 * @param context { toName, fromName, fromRoom } — si fourni, retourne
 *        l'annonce complète « X, Y vous appelle depuis la cuisine. … »
 */
export function cleanTextForTTS(
  text: string,
  context: { toName?: string; fromName?: string; fromRoom?: string } = {}
): string {
  if (!text) return '';

  let clean = text;

  // 1. Supprimer TOUS les émojis
  clean = clean.replace(EMOJI_REGEX, '');

  // 2. Supprimer les préfixes « Message : », « 💬 », « 📝 »…
  clean = clean.replace(PREFIXES_REGEX, '');

  // 3. Corriger les articles (« le cuisine » → « la cuisine »)
  Object.entries(ARTICLES_CORRECTS).forEach(([word, correctArticle]) => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b(le|la|les|l')\\s+${escaped}\\b`, 'gi');
    clean = clean.replace(regex, `${correctArticle} ${word}`);
  });

  // 4. « 10 min » → « 10 minutes » (Amina lit « min » littéralement)
  clean = clean.replace(MIN_REGEX, '$1 minutes');

  // 5. Espaces multiples + espaces avant ponctuation
  clean = clean.replace(/\s+/g, ' ').trim();
  clean = clean.replace(/\s+([.,!?;:])/g, '$1');

  // 6. Capitaliser la première lettre
  clean = clean.charAt(0).toUpperCase() + clean.slice(1);

  // 7. Contexte : annonce complète
  if (context.toName && context.fromName && context.fromRoom) {
    const room = cleanRoomForTTS(context.fromRoom);
    return `${context.toName}, ${context.fromName} vous appelle depuis ${room}. ${clean}`;
  }
  if (context.toName && context.fromRoom) {
    const room = cleanRoomForTTS(context.fromRoom);
    return `${context.toName}, on vous appelle depuis ${room}. ${clean}`;
  }
  return clean;
}

/** « Salon » → « le Salon » (article corrigé), « la maison » → « la maison » */
export function cleanRoomForTTS(room: string): string {
  const bare = room.trim();
  if (/^la |^l'|^le |^les /i.test(bare)) return bare; // déjà article
  const lower = bare.toLowerCase().replace(/[0-9]/g, '').trim();
  const article = ARTICLES_CORRECTS[lower] ?? 'le';
  return `${article} ${bare}`;
}

/**
 * Annonce complète pour la voix d'Amina, à partir du payload SSE.
 * Gère l'expéditeur MEMBRE (« Ousmane vous appelle… ») et l'expéditeur
 * PIÈCE (« on vous appelle depuis le Salon »), nettoie toujours le
 * message (émojis, préfixes, articles) et annonce le vocal.
 */
export function generateAnnouncement(call: InternalCallPayload): string {
  const cleanMessage = cleanTextForTTS(call.text);
  const message =
    call.kind === 'voice'
      ? `${cleanMessage}. Je vous transmets le message vocal.`
      : cleanMessage;

  if (call.fromMemberId) {
    const room = cleanRoomForTTS(call.fromRoomLabel === 'la maison' ? 'la maison' : call.fromRoomLabel);
    return `${call.toName}, ${call.fromName} vous appelle depuis ${room}. ${message}`;
  }
  const room = cleanRoomForTTS(call.fromRoomLabel === 'la maison' ? 'la maison' : call.fromRoomLabel);
  return `${call.toName}, on vous appelle depuis ${room}. ${message}`;
}
