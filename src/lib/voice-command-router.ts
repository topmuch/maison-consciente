/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Voice Command Router
   Maps spoken French text to intents via regex.
   This is the brain of the Maellis voice assistant.
   ═══════════════════════════════════════════════════════ */

import { ASSISTANT_NAMES } from './config';

export type VoiceIntent =
  // Info & Divertissement
  | 'weather' | 'news' | 'sport' | 'horoscope' | 'joke' | 'quote' | 'fun_fact'
  // Cuisine
  | 'recipe_search' | 'recipe_random' | 'recipe_ingredients' | 'recipe_step_next' | 'recipe_step_prev'
  | 'menu_today'
  // Maison
  | 'timer' | 'alarm' | 'calculate' | 'whatsapp' | 'navigate'
  // Divertissement — Playlists & médias
  | 'playlist_launch' | 'movie_recommend' | 'playlist_add'
  | 'media_play' | 'media_pause' | 'media_stop' | 'media_next' | 'media_prev'
  | 'media_volume' | 'media_resume' | 'media_seek' | 'media_shuffle' | 'soundscape_play'
  // Famille
  | 'family_status' | 'family_where'
  // Notifications
  | 'reminder_set' | 'reminder_list'
  // Préférences / Apprentissage
  | 'preference_like' | 'preference_dislike' | 'preference_zodiac' | 'preference_dietary'
  // Système
  | 'name_change' | 'name_ask' | 'quiet_mode' | 'volume_up' | 'volume_down' | 'help' | 'greeting'
  | 'thank_you' | 'goodbye'
  // Activités & Sorties
  | 'list_activities' | 'ask_price_context' | 'ask_hours_context' | 'ask_directions_context'
  | 'system_stop' | 'system_help'
  | 'unknown';

export interface VoiceCommand {
  intent: VoiceIntent;
  confidence: number; // 0-1
  entities: Record<string, string>; // extracted parameters
  originalText?: string;
  displayText?: string;
}

/** Pattern definition */
interface CommandPattern {
  intent: VoiceIntent;
  patterns: RegExp[];
  extractEntities?: (text: string) => Record<string, string>;
}

// ── Command Patterns ──

const COMMAND_PATTERNS: CommandPattern[] = [
  // ═══ FAMILLE ═══
  {
    intent: 'family_status',
    patterns: [
      /\b(qui est .*(la|à) (maison|maison\s*\?))\b/i,
      /\b(qui est (à|a) la maison|qui est l[àa])\b/i,
      /\b(famille|présence|present|présents)\b.*\b(maison|ici)\b/i,
      /\b(quels? (sont les )?(gens|personnes|membres).*(maison|présent))/i,
    ],
  },
  {
    intent: 'family_where',
    patterns: [
      /\b(où est|ou est|où se trouve)\s+([a-zéèêàâîôûç]+)\b/i,
      /\b(dernière|derniere) (position|activité) de\s+([a-zéèêàâîôûç]+)/i,
    ],
    extractEntities: (text) => {
      // Noms multi-mots (« jean pierre ») et « ? » final tolérés
      const m = text.match(
        /\b(?:où est|ou est|où se trouve|dernière (?:position|activité) de)\s+([a-zéèêàâîôûç'’-]+(?:\s+[a-zéèêàâîôûç'’-]+)?)\s*\??/i,
      );
      return m ? { memberName: m[1].trim() } : ({} as Record<string, string>);
    },
  },

  // ═══ MENU DU JOUR ═══
  {
    intent: 'menu_today',
    patterns: [
      /\b(qu['’]?est-ce qu['’]on mange|qu['’]est-ce qu['’]il y a (à|a) manger)\b/i,
      /\b(menu|repas|plat)\b.*(jour|ce soir|midi|aujourd)/i,
      /\b(qu['’]?est-ce qu['’]on (mange|regarde au dîner)|on mange quoi)/i,
      /\b(le? (dîner|diner|déjeuner|dejeuner))\b.*\b(c['’]est quoi|ce soir|midi)\b/i,
    ],
  },

  // ═══ CONTRÔLE MÉDIA ═══
  {
    intent: 'media_pause',
    patterns: [
      /^\s*(pause|met(s)? en pause|arrête la vidéo)\b/i,
      /\b(mets? en pause|pause)\b/i,
    ],
  },
  {
    intent: 'media_stop',
    patterns: [
      /\b(stop|arrête (la (musique|lecture|vidéo|film))|stoppe|coupe (le son|la lecture))\b/i,
    ],
  },
  {
    intent: 'media_next',
    patterns: [
      /\b(prochain titre|suivant|passe au suivant|skip)\b/i,
    ],
  },
  {
    intent: 'media_prev',
    patterns: [
      /\b(titre pr[ée]c[ée]dent|pr[ée]c[ée]dent|retourne? en arri[èe]re)\b/i,
    ],
  },
  {
    intent: 'media_volume',
    patterns: [
      /\b(volume|son)\s*(à|a|=)?\s*(\d{1,3})\s*(%|pour ?cent)?\b/i,
    ],
    extractEntities: (text) => {
      const m = text.match(/(\d{1,3})\s*(%|pour ?cent)?/);
      return m ? { level: String(Math.min(100, parseInt(m[1], 10))) } : ({} as Record<string, string>);
    },
  },
  {
    intent: 'media_resume',
    patterns: [
      /\b(continue (le|la) (film|vidéo|musique|lecture)|reprends?|reprend la lecture|là où je m['’]étais arrêté)\b/i,
    ],
  },
  {
    intent: 'media_seek',
    patterns: [
      /\b(avance|recule|rembobine)\s*(de)?\s*(\d+)\s*(min|minutes)\b/i,
      /\b(retourne? au d[ée]but|recommence depuis le d[ée]but|au d[ée]but)\b/i,
    ],
    extractEntities: (text) => {
      if (/d[ée]but/i.test(text)) return { direction: 'restart', seconds: '0' };
      const m = text.match(/(avance|recule|rembobine)\s*(de)?\s*(\d+)\s*(min|minutes)/i);
      if (!m) return {} as Record<string, string>;
      const dir = /recule|rembobine/i.test(m[1]) ? 'back' : 'forward';
      return { direction: dir, seconds: String(parseInt(m[3], 10) * 60) };
    },
  },
  {
    intent: 'media_shuffle',
    patterns: [
      /\b(musique al[ée]atoire|al[ée]atoire|shuffle|m[ée]lange|mets en al[ée]atoire)\b/i,
    ],
  },
  {
    intent: 'soundscape_play',
    patterns: [
      /\b(ambiance|son d['’]ambiance|bruit(s)? de)\s*([a-zéèêàâîôûç]+)?/i,
    ],
    extractEntities: (text) => {
      const m = text.match(/(?:ambiance|bruit[s]? de|son d['’]ambiance)\s*(?:de\s+|d['’])?([a-zéèêàâîôûç]+)/i);
      return m ? { soundscapeName: m[1].trim() } : ({} as Record<string, string>);
    },
  },
  {
    intent: 'media_play',
    patterns: [
      /\b(joue|mets|lance|démarre|met)\s+(?:du|de la|un|une|de l['’])\s*(musique|jazz|pop|rock|rap|classique|blues|reggae|electro|film|vidéo|série)/i,
      /\b(joue|lance)\s+(?!(?:la\s+|le\s+)?(?:playlist|film|vidéo)\b|en\s+pause\b|du\s|de\s+la\s)([\wéèêàâîôûç'’\-]+(?:\s+[\wéèêàâîôûç'’\-]+)*)$/i,
      /\b(musique pour|playlist pour)\s*(cuisiner|manger|dîner|travailler|dormir|se réveiller)/i,
    ],
    extractEntities: (text) => {
      const genreMatch = text.match(/(?:du|de la)\s*(jazz|pop|rock|rap|classique|blues|reggae|electro)/i);
      const contextMatch = text.match(/(?:pour)\s*(cuisiner|manger|dîner|travailler|dormir)/i);
      const titleMatch = text.match(/(?:joue|lance)\s+(.+)$/i);
      const bareTitle = titleMatch && !genreMatch && !contextMatch
        ? titleMatch[1].trim().replace(/^(un |une |du |de la |l['’])/i, '')
        : '';
      // "lance un film" → recommandation IA (comme "quel film ce soir ?")
      if (/^(film|vidéo|serie|série)$/i.test(bareTitle)) {
        return { recommend: 'film' };
      }
      return ({
        ...(genreMatch ? { genre: genreMatch[1].toLowerCase() } : {}),
        ...(contextMatch ? { context: contextMatch[1].toLowerCase() } : {}),
        ...(bareTitle && !genreMatch && !contextMatch ? { title: bareTitle } : {}),
      } as Record<string, string>);
    },
  },

  // ═══ MÉTÉO ═══
  {
    intent: 'weather',
    patterns: [
      /\b(météo|temps|température|il fait|prévisions|pluie|soleil|nuage|degrés)\b/i,
      /\b(quel temps|combien de degrés|temps qu'il fait)\b/i,
    ],
  },

  // ═══ ACTUALITÉS ═══
  {
    intent: 'news',
    patterns: [
      /\b(actualités|actualite|nouvelles|journal|info|titres|headlines)\b/i,
      /\b(quoi de neuf|dernières nouvelles|que se passe)\b/i,
    ],
  },

  // ═══ DIVERTISSEMENT — PLAYLISTS ═══
  {
    intent: 'playlist_launch',
    patterns: [
      /\b(?:lance|mets|met|démarre|demarre|joue|lance la lecture de)\s+(?:la\s+)?playlist\s+(.+)/i,
      /\b(?:on\s+)?regarde\s+la\s+playlist\s+(.+)/i,
    ],
    extractEntities: (text) => {
      const m = text.match(/playlist\s+(.+)/i);
      return { playlistName: m ? m[1].trim() : '' };
    },
  },
  {
    intent: 'movie_recommend',
    patterns: [
      /\bquel\s+film\s+(?:ce\s+soir|on\s+regarde|regarder)\b/i,
      /\b(?:recommande|propose|suggère|suggere)\s+(?:[-–]moi\s+)?(?:un\s+)?film/i,
      /\bquel\s+film\s+ce\s+soir\s*\?/i,
      /\bon\s+regarde\s+quoi\s+ce\s+soir/i,
    ],
  },
  {
    intent: 'playlist_add',
    patterns: [
      /\b(?:ajoute|ajouter)\s+(.+?)\s+(?:à|a|dans)\s+(?:ma|la|cette)\s+playlist\s+(.+)/i,
    ],
    extractEntities: (text) => {
      const m = text.match(/(?:ajoute|ajouter)\s+(.+?)\s+(?:à|a|dans)\s+(?:ma|la|cette)\s+playlist\s+(.+)/i);
      return m
        ? { mediaTitle: m[1].trim().replace(/^['"]|['"]$/g, ''), playlistName: m[2].trim() }
        : ({} as Record<string, string>);
    },
  },

  // ═══ SPORT ═══
  {
    intent: 'sport',
    patterns: [
      /\b(sport|résultats|match|foot|football|tennis|rugby|basket)\b/i,
      /\b(score|classement|championnat|ligue)\b/i,
    ],
  },

  // ═══ HOROSCOPE ═══
  {
    intent: 'horoscope',
    patterns: [
      /\b(horoscope|astro|signe|étoile|sagittaire|capricorne|verseau|poissons|bélier|taureau|gémeaux|cancer|lion|vierge|balance|scorpion)\b/i,
    ],
    extractEntities: (text) => {
      const signs = ['bélier','taureau','gémeaux','cancer','lion','vierge','balance','scorpion','sagittaire','capricorne','verseau','poissons'];
      for (const s of signs) {
        if (text.toLowerCase().includes(s)) return { sign: s };
      }
      return {} as Record<string, string>;
    },
  },

  // ═══ BLAGUES ═══
  {
    intent: 'joke',
    patterns: [
      /\b(blague|rire|drôle|humour|plaisanterie|raconte.moi une blague)\b/i,
    ],
  },

  // ═══ CITATIONS ═══
  {
    intent: 'quote',
    patterns: [
      /\b(citation|phrase|proverbe|sagesse|inspire|motiv)\b/i,
    ],
  },

  // ═══ FAITS ═══
  {
    intent: 'fun_fact',
    patterns: [
      /\b(savais.tu|fait amusant|anecdote|truc intéressant|apprends.moi)\b/i,
    ],
  },

  // ═══ RECETTES ═══
  {
    intent: 'recipe_search',
    patterns: [
      /\b(recette|cuisine|préparer|cuisiner|comment faire)\b.*\b(pizza|pâte|gâteau|soupe|salade|gratin|tarte|crêpe|quiche|ragoût|curry|risotto|poulet|bœuf|poisson|dessert|entrée|plat)\b/i,
    ],
    extractEntities: (text) => {
      const match = text.match(/(pizza|pâte|gâteau|soupe|salade|gratin|tarte|crêpe|quiche|ragoût|curry|risotto|poulet|bœuf|poisson|dessert|entrée|plat|chocolat|pomme|fromage)/i);
      return { query: match ? match[1] : text.replace(/.*(?:recette|cuisine|préparer|comment faire)\s*/i, '').trim() || '' };
    },
  },
  {
    intent: 'recipe_random',
    patterns: [
      /\b(recette aléatoire|recette du jour|quoi manger|suggest.*recette|propose.*recette|idée repas|quoi cuisiner)\b/i,
    ],
  },
  {
    intent: 'recipe_ingredients',
    patterns: [
      /\b(ingrédients|il me faut|que faut.il|liste des ingrédients)\b/i,
    ],
  },
  {
    intent: 'recipe_step_next',
    patterns: [
      /\b(étape suivante|prochaine étape|continue|ensuite|après)\b/i,
    ],
  },
  {
    intent: 'recipe_step_prev',
    patterns: [
      /\b(étape précédente|retour|recommence)\b/i,
    ],
  },

  // ═══ MAISON ═══
  {
    intent: 'timer',
    patterns: [
      /\b(minuteur|timer|chronomètre|compte.à.rebours)\b.*\b(\d+)\b/i,
    ],
    extractEntities: (text) => {
      const num = text.match(/(\d+)/);
      const unit = text.match(/(seconde|minute|heure)/i);
      return {
        seconds: num ? String(parseInt(num[1]) * (unit?.[1]?.startsWith('minute') ? 60 : unit?.[1]?.startsWith('heure') ? 3600 : 1)) : '60',
      };
    },
  },
  {
    intent: 'calculate',
    patterns: [
      /\b(calcule|combien font|combien fait|combien vaut|addition|soustraction|multiplication|division)\b.*\b(\d+[\s+\-*/]+\d+)\b/i,
    ],
    extractEntities: (text) => {
      const expr = text.match(/(\d+[\s+\-*/]+\d+)/);
      return { expression: expr ? expr[1].replace(/\s/g, '') : '' };
    },
  },
  {
    intent: 'whatsapp',
    patterns: [
      /\b(whatsapp|contacter|appeler|message|joindre|propriétaire|hôte|host)\b/i,
    ],
  },
  {
    intent: 'navigate',
    patterns: [
      /\b(navigation|itinéraire|direction|comment aller|chemin|route|maps|gps)\b/i,
    ],
    extractEntities: (text) => {
      const destination = text.replace(/.*(?:aller|direction|chemin|route|trouver|amener|emmener)\s*/i, '').replace(/\?.*$/, '').trim();
      return { destination };
    },
  },

  // ═══ RAPPELS ═══
  {
    intent: 'reminder_set',
    patterns: [
      /\b(rappelle.moi|rappel|n.oublie pas|souviens.toi|rappele.moi)\b/i,
    ],
  },
  {
    intent: 'reminder_list',
    patterns: [
      /\b(mes rappels|liste.*rappel|quel rappel)\b/i,
    ],
  },

  // ═══ PRÉFÉRENCES ═══
  {
    intent: 'preference_like',
    patterns: [
      /\b(j'aime|j'adore|je kiffe|j'apprécie|mon préféré)\b/i,
    ],
  },
  {
    intent: 'preference_dislike',
    patterns: [
      /\b(je n'aime pas|j'aime pas|je déteste|pas fan|bof)\b/i,
    ],
  },

  // ═══ SYSTÈME ═══
  {
    intent: 'name_change',
    patterns: [
      /\b(change.*nom|appelle.moi|tu t'appelles|ton nom)\b/i,
    ],
  },
  {
    intent: 'name_ask',
    patterns: [
      /\b(comment tu t'appelles|quel est ton nom|tu es qui|c'est quoi ton nom|qui es.tu)\b/i,
    ],
  },
  {
    intent: 'quiet_mode',
    patterns: [
      /\b(mode silencieux|tais.toi|silence|chut|plus rien)\b/i,
    ],
  },
  {
    intent: 'volume_up',
    patterns: [
      /\b(volume plus|plus fort|monte le son|augmente)\b/i,
    ],
  },
  {
    intent: 'volume_down',
    patterns: [
      /\b(volume moins|moins fort|baisse le son|diminue)\b/i,
    ],
  },
  {
    intent: 'help',
    patterns: [
      /\b(aide|que peux.tu|que sais.tu faire|fonctionnalités|capacités|commande)\b/i,
    ],
  },
  {
    intent: 'greeting',
    patterns: [
      /\b(bonjour|salut|coucou|hello|hey|bonsoir)\b/i,
    ],
  },
  {
    intent: 'thank_you',
    patterns: [
      /\b(merci|thanks|super|génial|parfait|excellent|bien joué)\b/i,
    ],
  },
  {
    intent: 'goodbye',
    patterns: [
      /\b(au revoir|bonne nuit|à plus|à bientôt|bye|ciao|dorénavant)\b/i,
    ],
  },

  // ═══ ACTIVITÉS & SORTIES ═══
  {
    intent: 'list_activities',
    patterns: [
      /\b(activité|activités|sortie|sorties|que faire|quoi faire|visite|excursion|balade|découverte)\b/i,
      /\b(activité|sortie)\s+(proposée|disponible|autour|proche|à faire)\b/i,
    ],
  },
  {
    intent: 'ask_price_context',
    patterns: [
      /\b(cher|prix|coûte|combien|gratuit|payant|tarif|budget)\b/i,
    ],
  },
  {
    intent: 'ask_hours_context',
    patterns: [
      /\b(ouvert|horaire|fermé|quand|heure[s]?|ouverture|fermeture)\b/i,
    ],
  },
  {
    intent: 'ask_directions_context',
    patterns: [
      /\b(comment\s+y\s+aller|itinéraire|chemin|direction|comment\s+aller|accès|route)\b/i,
    ],
  },
];

// ── Main Router Function ──

/**
 * Parse spoken text and return the detected intent with entities.
 * Returns { intent: 'unknown', confidence: 0, entities: {} } if no match.
 */
export function parseVoiceCommand(text: string): VoiceCommand {
  const trimmed = text.trim().toLowerCase();

  if (!trimmed || trimmed.length < 2) {
    return { intent: 'unknown', confidence: 0, entities: {} };
  }

  let bestMatch: VoiceCommand = { intent: 'unknown', confidence: 0, entities: {} };

  for (const cmd of COMMAND_PATTERNS) {
    for (const pattern of cmd.patterns) {
      if (pattern.test(text)) {
        const confidence = calculateConfidence(trimmed, cmd.intent);
        if (confidence > bestMatch.confidence) {
          bestMatch = {
            intent: cmd.intent,
            confidence,
            entities: cmd.extractEntities ? cmd.extractEntities(text) : {},
          };
        }
      }
    }
  }

  return bestMatch;
}

/**
 * Check if text contains the wake word.
 */
export function containsWakeWord(text: string, wakeWord: string = 'Maellis'): boolean {
  const lower = text.toLowerCase().trim();
  const ww = wakeWord.toLowerCase();

  // Exact match or "wake word + command"
  return lower === ww || lower.startsWith(ww + ' ') || lower.startsWith(ww + ',');
}

/**
 * Strip wake word from text to get the actual command.
 */
export function stripWakeWord(text: string, wakeWord: string = 'Maellis'): string {
  return text.replace(new RegExp(`^${wakeWord}[\\s,]+`, 'i'), '').trim();
}

/**
 * Get the list of all supported commands for the help response.
 */
export function getSupportedCommands(): { category: string; commands: string[] }[] {
  return [
    { category: '📝 Informations', commands: ['"Météo"', '"Actualités"', '"Sport"', '"Horoscope"', '"Blague"', '"Citation"', '"Savais-tu"'] },
    { category: '🍳 Cuisine', commands: ['"Recette [plat]"', '"Recette aléatoire"', '"Ingrédients"', '"Étape suivante"', '"Qu\'est-ce qu\'on mange ce soir ?"'] },
    { category: '🏠 Maison', commands: ['"Minuteur 5 minutes"', '"Calcule 15 + 27"', '"Contacter propriétaire"', '"Itinéraire [lieu]"'] },
    { category: '🎬 Médias', commands: ['"Lance la playlist Soirée Famille"', '"Mets du jazz"', '"Joue Inception"', '"Prochain titre"', '"Précédent"', '"Volume 50%"', '"Plus fort"', '"Pause"', '"Stop"', '"Continue le film"', '"Avance de 10 minutes"', '"Retour au début"', '"Musique aléatoire"', '"Ambiance pluie"', '"Musique pour cuisiner"'] },
    { category: '🍿 Films', commands: ['"Quel film ce soir ?"', '"Lance un film"', '"Film d\'action"', '"Ajoute Interstellar à la playlist Soirée Famille"'] },
    { category: '👨‍👩‍👧 Famille', commands: ['"Qui est à la maison ?"', '"Où est Léa ?"'] },
    { category: '🧠 Apprentissage', commands: ['"J\'aime le jazz"', '"Je suis Scorpion"', '"Je suis végétarien"'] },
    { category: '⚙️ Système', commands: ['"Comment tu t\'appelles"', '"Mode silencieux"', '"Aide"'] },
    { category: '🎯 Activités', commands: ['"Activités"', "Que faire ?", "C'est cher ?", '"Horaires"', '"Comment y aller ?"'] },
  ];
}

function calculateConfidence(text: string, intent: VoiceIntent): number {
  // Simple heuristic: longer keyword matches = higher confidence
  const cmd = COMMAND_PATTERNS.find(c => c.intent === intent);
  if (!cmd) return 0.3;

  for (const p of cmd.patterns) {
    const match = text.match(p);
    if (match) {
      const matchLen = (match[0] || '').length;
      return Math.min(0.95, 0.4 + matchLen / text.length);
    }
  }
  return 0.3;
}
