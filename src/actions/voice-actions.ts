'use server';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Voice Action Handler
   
   Main voice action handler that processes intents and
   returns responses for TTS (Text-to-Speech).
   
   Each handler:
   1. Returns a VoiceActionResponse with a French TTS message
   2. Uses try/catch with fallback messages
   3. Returns actionType as a string identifier
   ═══════════════════════════════════════════════════════ */

import { prisma } from '@/lib/db';
import { getAuthUser } from '@/lib/server-auth';
import { parseHouseholdCoordinates } from '@/lib/geo-utils';
import { recommendForHousehold } from '@/lib/playlist-recommend';
import { getFamilyStatus, getMenuToday } from '@/lib/family-detection';
import { tryAnswerFromKnowledge } from '@/lib/amina-knowledge';
import {
  parseVoiceCommand,
  stripWakeWord,
  containsWakeWord,
  getSupportedCommands,
} from '@/lib/voice-command-router';
import {
  searchLocalRecipes,
  getRandomRecipe,
  getRecipeStep,
  getIngredientsForTTS,
  smartRecipeSearch,
} from '@/lib/recipe-engine';
import {
  getPreferences,
  suggestLearning,
  recordQuery,
  addInterest,
} from '@/lib/memory-engine';
import {
  getHoroscope,
  getHoroscopeFallback,
  formatHoroscopeForTTS,
} from '@/lib/horoscope-parser';
import { fetchAllFeeds, formatArticlesForTTS } from '@/lib/rss-parser';
import {
  JOKES,
  QUOTES,
  FUN_FACTS,
  RSS_SOURCES,
  MORNING_GREETINGS,
  EVENING_GREETINGS,
} from '@/lib/constants';
import {
  DEFAULT_ASSISTANT_NAME,
  ASSISTANT_NAMES,
  isValidAssistantName,
} from '@/lib/config';
import {
  setActivityContext,
  getVoiceContext,
  hasActiveActivityContext,
  clearVoiceContext,
} from '@/lib/voice-context-manager';

/* ═══ TYPES ═══ */

export interface VoiceActionResponse {
  message: string;
  actionType: string;
  data?: unknown;
  needsConfirmation?: boolean;
}

/** Hook-compatible result type used by useVoiceCommand */
export interface VoiceActionResult {
  success: boolean;
  message: string;
  data?: unknown;
}

/**
 * Server action adapter for useVoiceCommand hook.
 * Reconstructs text from intent + entities and forwards to processVoiceCommand.
 */
export async function executeVoiceCommand(
  householdId: string,
  intent: string,
  entities: Record<string, string>,
): Promise<VoiceActionResult> {
  try {
    const auth = await getAuthUser();
    if (householdId !== auth.householdId) {
      return { success: false, message: 'Foyer invalide' };
    }
    // Reconstruct command text from intent + entities
    const entityStr = Object.entries(entities)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${v}`)
      .join(' ');
    const text = intent + (entityStr ? ' ' + entityStr : '');
    const response = await processVoiceCommand(householdId, text);
    return {
      success: true,
      message: response.message,
      data: response.data,
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Erreur lors de la commande vocale',
    };
  }
}

/* ═══ HELPERS ═══ */

/* ── Playlist : "Maellis, lance la playlist Soirée Famille" ── */
async function handlePlaylistLaunch(
  householdId: string,
  playlistName: string
): Promise<VoiceActionResponse> {
  if (!playlistName) {
    return {
      message: 'Quelle playlist voulez-vous lancer ?',
      actionType: 'playlist_launch_error',
    };
  }
  try {
    const name = playlistName.trim().replace(/[?.!]+$/, '');
    const playlists = await prisma.playlist.findMany({
      where: { householdId },
      include: { items: { orderBy: { position: 'asc' }, take: 1, select: { media: { select: { title: true } } } } },
    });
    const pl = playlists.find((p) => p.name.toLowerCase().includes(name.toLowerCase()));
    if (!pl) {
      const names = playlists.map((p) => p.name).slice(0, 4).join(', ');
      return {
        message: names
          ? `Je ne trouve pas la playlist ${name}. Vos playlists sont : ${names}.`
          : `Il n'y a pas encore de playlist dans le foyer.`,
        actionType: 'playlist_launch_error',
      };
    }
    await prisma.playlist.update({
      where: { id: pl.id },
      data: { plays: { increment: 1 }, lastPlayedAt: new Date() },
    });
    const first = pl.items[0]?.media?.title;
    return {
      message: `C'est parti pour ${pl.name} !${first ? ` On commence avec ${first}.` : ''} Je vous affiche le mode d'emploi pour la TV : scannez le QR ou suivez les étapes à l'écran.`,
      actionType: 'playlist_launched',
      data: { playlistId: pl.id, name: pl.name },
    };
  } catch {
    return {
      message: "Je n'ai pas réussi à lancer la playlist, réessayez.",
      actionType: 'playlist_launch_error',
    };
  }
}

/* ── Recommandations : "Maellis, quel film ce soir ?" ── */
async function handleMovieRecommend(householdId: string): Promise<VoiceActionResponse> {
  try {
    const { recommendations, engine } = await recommendForHousehold({
      householdId,
      mode: 'tonight',
      limit: 3,
    });
    if (recommendations.length === 0) {
      return {
        message: "Votre bibliothèque est vide. Ajoutez des films depuis le dashboard Playlists !",
        actionType: 'recommendations_empty',
      };
    }
    const listed = recommendations
      .map((r, i) => `${i + 1}. ${r.title}${r.genre ? `, ${r.genre.toLowerCase()}` : ''}`)
      .join('. ');
    return {
      message: `Ce soir je propose : ${listed}. Dites-moi lequel vous tente, ou lancez une playlist !`,
      actionType: 'recommendations',
      data: { recommendations, engine },
    };
  } catch {
    return {
      message: "Je n'ai pas trouvé de suggestion pour le moment, réessayez plus tard.",
      actionType: 'recommendations_error',
    };
  }
}

/* ── Ajout : "Maellis, ajoute Interstellar à la playlist Soirée Famille" ── */
async function handlePlaylistAdd(
  householdId: string,
  mediaTitle: string,
  playlistName: string
): Promise<VoiceActionResponse> {
  if (!mediaTitle || !playlistName) {
    return {
      message: "Dites par exemple : ajoute Interstellar à la playlist Soirée Famille.",
      actionType: 'playlist_add_error',
    };
  }
  try {
    const playlists = await prisma.playlist.findMany({
      where: { householdId },
      select: { id: true, name: true },
    });
    const pl = playlists.find((p) => p.name.toLowerCase().includes(playlistName.toLowerCase()));
    if (!pl) {
      const names = playlists.map((p) => p.name).slice(0, 4).join(', ');
      return {
        message: names
          ? `Je ne connais pas la playlist ${playlistName}. Vos playlists : ${names}.`
          : "Il n'y a pas encore de playlist dans le foyer.",
        actionType: 'playlist_add_error',
      };
    }

    const media = await prisma.mediaAsset.findFirst({
      where: {
        householdId,
        title: { contains: mediaTitle.trim() },
      },
      select: { id: true, title: true },
    });
    if (!media) {
      return {
        message: `${mediaTitle} n'est pas dans la bibliothèque. Ajoutez-le d'abord depuis le dashboard.`,
        actionType: 'playlist_add_error',
      };
    }

    const dup = await prisma.playlistItem.findFirst({
      where: { playlistId: pl.id, mediaId: media.id },
      select: { id: true },
    });
    if (dup) {
      return {
        message: `${media.title} est déjà dans ${pl.name}.`,
        actionType: 'playlist_add_error',
      };
    }

    const last = await prisma.playlistItem.findFirst({
      where: { playlistId: pl.id },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    await prisma.playlistItem.create({
      data: {
        playlistId: pl.id,
        mediaId: media.id,
        position: (last?.position ?? -1) + 1,
        addedByName: 'Maellis',
      },
    });
    await prisma.message.create({
      data: {
        householdId,
        senderId: null,
        zoneId: null,
        content: `Maellis a ajouté « ${media.title} » à la playlist ${pl.name}`,
        type: 'note',
      },
    });
    return {
      message: `C'est fait ! ${media.title} a été ajouté à ${pl.name}. La famille est notifiée sur le Mur Familial.`,
      actionType: 'playlist_added',
      data: { playlistId: pl.id, mediaId: media.id },
    };
  } catch {
    return {
      message: "Je n'ai pas réussi à ajouter le film, réessayez.",
      actionType: 'playlist_add_error',
    };
  }
}

/* ── Famille : "Maellis, qui est à la maison ?" ── */

/** Préposition correcte : "au salon", "à la cuisine", "à l'entrée". */
function zonePreposition(zoneName: string): string {
  const n = zoneName.toLowerCase();
  if (/^[aeiouéèêàâîôûh]/.test(n)) return `à l'${n}`;
  if (/cuisine|chambre|salle|entrée|terrasse|buanderie/.test(n)) return `à la ${n}`;
  return `au ${n}`;
}

async function handleFamilyStatus(householdId: string): Promise<VoiceActionResponse> {
  try {
    const { members, presentCount, absentCount } = await getFamilyStatus(householdId);
    if (members.length === 0) {
      return {
        message: "Il n'y a pas encore de membres enregistrés dans le foyer.",
        actionType: 'family_status_empty',
      };
    }
    const present = members
      .filter((m) => m.state === 'present' || m.state === 'en_route')
      .map((m) => `${m.name} ${m.state === 'en_route' ? 'en route' : zonePreposition(m.lastZoneName ?? 'salon')}`);
    const absent = members
      .filter((m) => m.state === 'absent' || m.state === 'recent')
      .map((m) => m.name);
    let message = '';
    if (present.length > 0) message += `À la maison : ${present.join(', ')}. `;
    if (absent.length > 0) message += `Absents : ${absent.join(', ')}.`;
    if (message === '') message = 'Personne n\'a scanné récemment à la maison.';
    return {
      message,
      actionType: 'family_status',
      data: { presentCount, absentCount, members: members.map((m) => ({ name: m.name, state: m.state, statusText: m.statusText })) },
    };
  } catch {
    return {
      message: "Je n'arrive pas à consulter la présence de la famille, réessayez.",
      actionType: 'family_status_error',
    };
  }
}

/* ── Matching vocal des membres : la transcription STT varie (accents,
   orthographe, surnoms) — on normalise et on tolère les inclusions. ── */

/** Minuscules + sans accents + trim (« Marguerite » ≈ « marguerite »). */
function normalizeName(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/* Surnoms de rôle prononcés (« maman », « papa », « mamy »…) → première
   membre dont le rôle correspond (rôles DB : Parent | Child | Elderly |
   Other, variantes françaises tolérées). */
const ROLE_NICKNAMES: { alias: RegExp; role: RegExp }[] = [
  { alias: /^(maman|mere|mom|mother)$/, role: /parent|m[èe]re|mom|maman/i },
  { alias: /^(papa|pere|dad|father)$/, role: /parent|p[èe]re|dad|papa/i },
  { alias: /^(enfant|fils|fille|kid|child)$/, role: /child|enfant|kid/i },
  { alias: /^grand[\s-]?mere$/, role: /grand-?m[èe]re|elderly|a[ïi]eul/i },
  { alias: /^(mamy|mamie|aieule)$/, role: /grand-?m[èe]re|elderly|a[ïi]eul/i },
  { alias: /^grand[\s-]?pere$/, role: /grand-?p[èe]re|elderly|a[ïi]eul/i },
  { alias: /^(papi|aieul)$/, role: /grand-?p[èe]re|elderly|a[ïi]eul/i },
];

/* ── Famille : "Maellis, où est Léa ?" ── */
async function handleFamilyWhere(householdId: string, memberName: string): Promise<VoiceActionResponse> {
  if (!memberName) {
    return {
      message: 'Dites par exemple : où est Léa ?',
      actionType: 'family_where_error',
    };
  }
  try {
    const { members } = await getFamilyStatus(householdId);
    const q = normalizeName(memberName);
    /* Inclusion dans les deux sens (« léa » ↔ « léa dupont », noms
       multi-mots « jean pierre ») — plancher de 3 lettres pour éviter
       les faux positifs sur les petits mots */
    const matchesName = (name: string): boolean => {
      const n = normalizeName(name);
      return n === q || (q.length >= 3 && (n.includes(q) || q.includes(n)));
    };
    /* Ordre de matching : nom (insensible accents/casse) → surnom de
       rôle (« maman », « mamy »…) → préfixe (comportement historique) */
    const found =
      members.find((m) => matchesName(m.name)) ??
      members.find((m) =>
        ROLE_NICKNAMES.some(({ alias, role }) => alias.test(q) && role.test(m.role)),
      ) ??
      members.find((m) => normalizeName(m.name).startsWith(q));
    if (!found) {
      const names = members.map((m) => m.name).join(', ');
      return {
        message: names ? `Je ne connais pas ${memberName}. Les membres : ${names}.` : `Il n'y a pas de membres enregistrés.`,
        actionType: 'family_where_error',
      };
    }
    if (found.state === 'present') {
      return {
        message: `${found.name} est ${zonePreposition(found.statusText)}, il y a ${found.minutesSinceLastScan ?? 0} minutes.`,
        actionType: 'family_where',
        data: { memberId: found.id, state: found.state },
      };
    }
    if (found.state === 'en_route') {
      return {
        message: `${found.name} est en route vers la maison.`,
        actionType: 'family_where',
        data: { memberId: found.id, state: found.state },
      };
    }
    const hours = found.minutesSinceLastScan !== null ? Math.floor(found.minutesSinceLastScan / 60) : null;
    return {
      message:
        hours !== null
          ? `${found.name} n'a pas scanné depuis ${hours} heure${hours > 1 ? 's' : ''}, il est peut-être à l'école ou au travail.`
          : `${found.name} n'a pas scanné aujourd'hui.`,
      actionType: 'family_where',
      data: { memberId: found.id, state: found.state },
    };
  } catch {
    return {
      message: "Je n'arrive pas à retrouver ce membre, réessayez.",
      actionType: 'family_where_error',
    };
  }
}

/* ── Menu : "Maellis, qu'est-ce qu'on mange ce soir ?" ── */
async function handleMenuToday(householdId: string): Promise<VoiceActionResponse> {
  try {
    const menu = await getMenuToday(householdId);
    if (!menu.lunch && !menu.dinner) {
      return {
        message: "Le menu du jour n'est pas renseigné. Ajoutez-le depuis le dashboard, onglet Famille.",
        actionType: 'menu_empty',
      };
    }
    const parts: string[] = [];
    if (menu.lunch) parts.push(`Ce midi : ${menu.lunch.dishName}, servi à ${menu.lunch.mealTime}`);
    if (menu.dinner) parts.push(`ce soir : ${menu.dinner.dishName}${menu.dinner.isReady ? ', et c\'est prêt !' : `, servi à ${menu.dinner.mealTime}`}`);
    return {
      message: `${parts.join('. ')}.`,
      actionType: 'menu_today',
      data: menu,
    };
  } catch {
    return {
      message: "Je n'arrive pas à lire le menu du jour, réessayez.",
      actionType: 'menu_error',
    };
  }
}

/* ── Média : "Maellis, mets du jazz" / "joue Inception" / "musique pour cuisiner" ── */
const GENRE_PLAYLIST_HINTS: Record<string, string[]> = {
  jazz: ['jazz', 'lounge', 'musique du soir'],
  pop: ['pop'],
  rock: ['rock'],
  rap: ['rap', 'hip hop'],
  classique: ['classique', 'piano'],
  blues: ['blues'],
  reggae: ['reggae'],
  electro: ['electro', 'techno'],
};
const CONTEXT_PLAYLIST_HINTS: Record<string, string[]> = {
  cuisiner: ['cuisine', 'cooking', 'ambiance'],
  manger: ['table', 'repas', 'soirée'],
  dîner: ['soirée', 'diner', 'dîner'],
  travailler: ['focus', 'travail', 'bureau'],
  dormir: ['sommeil', 'nuit', 'douces'],
};

async function handleMediaPlay(
  householdId: string,
  entities: Record<string, string>
): Promise<VoiceActionResponse> {
  try {
    const playlists = await prisma.playlist.findMany({
      where: { householdId },
      include: { items: { orderBy: { position: 'asc' }, take: 1, select: { media: { select: { title: true, genre: true } } } } },
    });
    if (playlists.length === 0) {
      return {
        message: "Il n'y a pas encore de playlist. Créez-en une depuis le dashboard Playlists !",
        actionType: 'media_play_error',
      };
    }

    let match: (typeof playlists)[number] | undefined;

    // 1. Par titre exact / contient
    if (entities.title) {
      const t = entities.title.toLowerCase();
      match = playlists.find((p) => p.name.toLowerCase().includes(t));
      if (!match) {
        // Chercher un média dans la bibliothèque → pointer vers la playlist qui le contient
        const media = await prisma.mediaAsset.findFirst({
          where: { householdId, title: { contains: entities.title.trim() } },
          select: { id: true, title: true },
        });
        if (media) {
          const item = await prisma.playlistItem.findFirst({
            where: { mediaId: media.id, playlist: { householdId } },
            include: { playlist: { select: { id: true, name: true } } },
          });
          if (item) {
            return {
              message: `${media.title} se trouve dans la playlist ${item.playlist.name}. Je vous le lance !`,
              actionType: 'media_control',
              data: { action: 'play_playlist', playlistId: item.playlist.id, playlistName: item.playlist.name, mediaId: media.id },
            };
          }
          return {
            message: `${media.title} n'est dans aucune playlist. Ajoutez-le puis réessayez.`,
            actionType: 'media_play_error',
          };
        }
      }
    }

    // 2. Par genre musical → playlist dont le nom ou le 1er média correspond
    if (!match && entities.genre) {
      const hints = GENRE_PLAYLIST_HINTS[entities.genre] ?? [entities.genre];
      match = playlists.find((p) =>
        hints.some((h) => p.name.toLowerCase().includes(h) || p.items[0]?.media?.genre?.toLowerCase().includes(h))
      );
      if (!match) match = playlists.find((p) => p.type === 'music');
    }

    // 1bis. Titre demandé introuvable → réponse honnête + suggestions
    if (!match && entities.title) {
      const names = playlists.map((p) => p.name).slice(0, 4).join(', ');
      return {
        message: names
          ? `Je ne trouve pas « ${entities.title} » dans la bibliothèque. Vos playlists : ${names}.`
          : `Je ne trouve pas « ${entities.title} » — la bibliothèque est vide.`,
        actionType: 'media_play_error',
      };
    }

    // 3. Par contexte ("musique pour cuisiner")
    if (!match && entities.context) {
      const hints = CONTEXT_PLAYLIST_HINTS[entities.context] ?? [entities.context];
      match = playlists.find((p) => hints.some((h) => p.name.toLowerCase().includes(h)));
    }

    // 4. Fallback : première playlist du foyer
    if (!match) match = playlists[0];

    const first = match.items[0]?.media?.title;
    return {
      message: `Je lance la playlist ${match.name} !${first ? ` On commence avec ${first}.` : ''} Je vous affiche le mode d'emploi pour la TV : scannez le QR ou suivez les étapes à l'écran.`,
      actionType: 'media_control',
      data: { action: 'play_playlist', playlistId: match.id, playlistName: match.name },
    };
  } catch {
    return {
      message: "Je n'ai pas réussi à lancer la musique, réessayez.",
      actionType: 'media_play_error',
    };
  }
}

/* ── Contrôle lecteur : pause, stop, suivant, précédent, volume, seek, reprise ── */
function handleMediaControl(
  intent: 'media_pause' | 'media_stop' | 'media_next' | 'media_prev' | 'media_resume' | 'media_seek' | 'media_shuffle',
  entities: Record<string, string>
): VoiceActionResponse {
  const labels: Record<string, string> = {
    media_pause: 'Lecture en pause.',
    media_stop: 'Lecture arrêtée. À votre demande !',
    media_next: 'Titre suivant !',
    media_prev: 'Retour au titre précédent.',
    media_resume: 'Je reprends là où vous vous étiez arrêté.',
    media_shuffle: 'Mode aléatoire activé !',
    media_seek:
      entities.direction === 'restart'
        ? 'Retour au début du film.'
        : entities.direction === 'back'
          ? `Je recule de ${Math.round(Number(entities.seconds ?? 0) / 60)} minutes.`
          : `J'avance de ${Math.round(Number(entities.seconds ?? 0) / 60)} minutes.`,
  };
  return {
    message: labels[intent],
    actionType: 'media_control',
    data: {
      action:
        intent === 'media_pause' ? 'pause'
        : intent === 'media_stop' ? 'stop'
        : intent === 'media_next' ? 'next'
        : intent === 'media_prev' ? 'prev'
        : intent === 'media_resume' ? 'resume'
        : intent === 'media_shuffle' ? 'shuffle'
        : 'seek',
      ...(intent === 'media_seek' ? { direction: entities.direction, seconds: entities.seconds } : {}),
    },
  };
}

/* ── Volume cible : "Maellis, volume 50%" ── */
function handleMediaVolume(entities: Record<string, string>): VoiceActionResponse {
  const level = Math.max(0, Math.min(100, parseInt(entities.level ?? '50', 10) || 50));
  return {
    message: `Volume réglé à ${level} pour cent.`,
    actionType: 'media_control',
    data: { action: 'volume', level },
  };
}

/* ── Ambiance : "Maellis, ambiance pluie" ── */
async function handleSoundscapePlay(
  householdId: string,
  soundscapeName: string
): Promise<VoiceActionResponse> {
  try {
    const soundscapes = await prisma.soundscape.findMany({
      where: { isActive: true, OR: [{ householdId }, { householdId: null }] },
      select: { id: true, title: true, category: true, sourceType: true, url: true },
      take: 20,
    });
    if (soundscapes.length === 0) {
      return {
        message: "Il n'y a pas encore d'ambiances sonores configurées.",
        actionType: 'soundscape_error',
      };
    }
    let match: (typeof soundscapes)[number] | undefined;
    if (soundscapeName) {
      const n = soundscapeName.toLowerCase();
      match = soundscapes.find(
        (s) => s.title.toLowerCase().includes(n) || s.category.toLowerCase().includes(n)
      );
    }
    if (!match) match = soundscapes[0];
    return {
      message: `J'active l'ambiance ${match.title}. Installez-vous confortablement.`,
      actionType: 'media_control',
      data: { action: 'play_soundscape', soundscapeId: match.id, title: match.title, url: match.url, sourceType: match.sourceType },
    };
  } catch {
    return {
      message: "Je n'ai pas réussi à lancer l'ambiance, réessayez.",
      actionType: 'soundscape_error',
    };
  }
}

function randomPick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getWeatherDescription(code: number): string {
  if (code === 0) return 'le ciel est dégagé';
  if ([1, 2, 3].includes(code)) return 'quelques nuages';
  if ([45, 48].includes(code)) return 'du brouillard';
  if ([51, 53, 55].includes(code)) return 'de la bruine';
  if ([61, 63, 65].includes(code)) return 'de la pluie';
  if ([71, 73, 75].includes(code)) return 'de la neige';
  if ([80, 81, 82].includes(code)) return 'des averses';
  if ([95, 96, 99].includes(code)) return 'un orage';
  return 'un temps variable';
}

/* ═══════════════════════════════════════════════════════
   MAIN ENTRY POINT
   ═══════════════════════════════════════════════════════ */

/**
 * Cerveau vocal principal — mode invité (QR public) + session protégée.
 * Appelé par /api/voice/process (session vérifiée en amont),
 * /api/voice/command et /api/scan-voice (foyer dérivé du zoneSlug).
 */
export async function processVoiceCommand(
  householdId: string,
  text: string,
  opts: { guest?: boolean } = {},
): Promise<VoiceActionResponse> {
  // Mode invité (QR public) : le foyer est résolu par le slug du QR,
  // sans session. Les intentions sont restreintes à GUEST_ALLOWED.
  if (opts.guest) {
    return processVoiceCommandInternal(householdId, text, true);
  }
  const auth = await getAuthUser();
  if (householdId !== auth.householdId) {
    return { message: 'Foyer invalide', actionType: 'auth_error' };
  }
  return processVoiceCommandInternal(householdId, text, false);
}

/** Intentions autorisées aux visiteurs du QR (lecture + fun, sans gestion) */
const GUEST_ALLOWED = new Set([
  'greeting', 'weather', 'news', 'sport', 'horoscope', 'joke', 'quote',
  'fun_fact', 'recipe_search', 'recipe_random', 'calculate', 'help',
  'thank_you', 'unknown', 'name_ask',
]);

export async function processVoiceCommandInternal(
  householdId: string,
  text: string,
  guest: boolean = false,
): Promise<VoiceActionResponse> {
  // Strip wake word if present
  let processedText = text;
  for (const name of ASSISTANT_NAMES) {
    if (containsWakeWord(text, name)) {
      processedText = stripWakeWord(text, name);
      break;
    }
  }

  const command = parseVoiceCommand(processedText);

  // Visiteur : seules les intentions « lecture / divertissement » passent
  if (guest && !GUEST_ALLOWED.has(command.intent)) {
    return {
      message: 'Cette action est réservée aux membres de la famille. Vous pouvez me demander la météo, les actualités, une blague ou une recette !',
      actionType: 'guest_restricted',
    };
  }

  // ═══ AMINA — Base de Connaissances (Phase 1, v21.0) ═══
  // Questions « maison » (famille, contacts, règles, Q/R personnalisées,
  // préférences) : réponse déterministe depuis la Base de Connaissances.
  // Réservé aux membres connectés — les visiteurs du QR public n'y
  // ont pas accès (code WiFi, contacts, informations privées).
  if (!guest && (command.intent === 'unknown' ||
    /\b(qui est|qui c est|numero|numéro de|telephone|règles|regles|allerg|wifi|code|plombier|electricien|medecin|docteur|voisin|voisine|ecole|école|prefere|préfere)\b/i.test(processedText)
  )) {
    try {
      const kbAnswer = await tryAnswerFromKnowledge(householdId, processedText);
      if (kbAnswer) return kbAnswer;
    } catch {
      // La Base de Connaissances ne doit jamais bloquer l'assistant
    }
  }

  await recordQuery(householdId, `${command.intent} ${JSON.stringify(command.entities)}`);

  let prefs: Awaited<ReturnType<typeof getPreferences>>;
  try {
    prefs = await getPreferences(householdId);
  } catch {
    prefs = { zodiacSign: null, dietaryRestrictions: [], knownInterests: [], learningMode: true };
  }

  const hour = new Date().getHours();

  // Check for preference declarations first (like/dislike)
  if (command.intent === 'preference_like' || command.intent === 'preference_dislike') {
    try {
      await addInterest(householdId, processedText);
      return {
        message: command.intent === 'preference_like'
          ? 'Merci, je mémorise vos préférences !'
          : 'Compris, je note que ça ne vous plaît pas.',
        actionType: 'preference_updated',
      };
    } catch {
      // Fall through to unknown handler
    }
  }

  switch (command.intent) {
    case 'greeting':
      return handleGreeting(hour, prefs as unknown as Record<string, unknown>);
    case 'weather':
      return handleWeather(householdId);
    case 'news':
      return handleNews(householdId);
    case 'sport':
      return handleSport(householdId);
    case 'horoscope':
      return handleHoroscope(householdId, command.entities.sign || prefs.zodiacSign);
    case 'joke':
      return handleJoke();
    case 'quote':
      return handleQuote();
    case 'fun_fact':
      return handleFunFact();
    case 'recipe_search':
      return handleRecipeSearch(householdId, command.entities.query, prefs);
    case 'recipe_random':
      return handleRecipeRandom(householdId);
    case 'recipe_ingredients':
      return handleRecipeIngredients(householdId);
    case 'recipe_step_next':
      return handleRecipeStep(householdId, 'next');
    case 'recipe_step_prev':
      return handleRecipeStep(householdId, 'prev');
    case 'menu_today':
      return handleMenuToday(householdId);
    case 'family_status':
      return handleFamilyStatus(householdId);
    case 'family_where':
      return handleFamilyWhere(householdId, command.entities.memberName || '');
    case 'media_play':
      return command.entities.recommend === 'film'
        ? handleMovieRecommend(householdId)
        : handleMediaPlay(householdId, command.entities);
    case 'soundscape_play':
      return handleSoundscapePlay(householdId, command.entities.soundscapeName || '');
    case 'media_volume':
      return handleMediaVolume(command.entities);
    case 'media_pause':
    case 'media_stop':
    case 'media_next':
    case 'media_prev':
    case 'media_resume':
    case 'media_seek':
    case 'media_shuffle':
      return handleMediaControl(command.intent, command.entities);
    case 'timer':
      return handleTimer(command.entities.seconds);
    case 'playlist_launch':
      return handlePlaylistLaunch(householdId, command.entities.playlistName || '');
    case 'movie_recommend':
      return handleMovieRecommend(householdId);
    case 'playlist_add':
      return handlePlaylistAdd(
        householdId,
        command.entities.mediaTitle || '',
        command.entities.playlistName || ''
      );
    case 'calculate':
      return handleCalculate(command.entities.expression);
    case 'whatsapp':
      return handleWhatsApp(householdId);
    case 'navigate':
      return handleNavigate(command.entities.destination);
    case 'reminder_set':
      return handleReminderSet(processedText, householdId);
    case 'reminder_list':
      return handleReminderList(householdId);
    case 'name_ask':
      return handleNameAsk(householdId);
    case 'name_change':
      return handleNameChange(processedText, householdId);
    case 'quiet_mode':
      return handleQuietMode(householdId);
    case 'volume_up':
      return handleVolumeChange(householdId, 'up');
    case 'volume_down':
      return handleVolumeChange(householdId, 'down');
    case 'help':
      return handleHelp();
    case 'list_activities':
      return handleListActivities(householdId);
    case 'ask_price_context':
      return handleAskPriceContext(householdId);
    case 'ask_hours_context':
      return handleAskHoursContext(householdId);
    case 'ask_directions_context':
      return handleAskDirectionsContext(householdId);
    case 'thank_you':
      return {
        message: randomPick([
          'Je vous en prie !',
          'Avec plaisir !',
          'De rien, c\'est mon rôle !',
          'Tout le plaisir est pour moi !',
        ]),
        actionType: 'acknowledgment',
      };
    case 'goodbye':
      return {
        message: hour >= 18
          ? randomPick([
              'Bonne nuit ! Faites de beaux rêves.',
              'À demain ! Reposez-vous bien.',
              'Dors bien ! On se retrouve demain.',
            ])
          : randomPick([
              'Au revoir ! À bientôt !',
              'Bonne journée !',
              'À la prochaine !',
            ]),
        actionType: 'acknowledgment',
      };
    default:
      return handleUnknownWithLearning(householdId, processedText);
  }
}

/* ═══════════════════════════════════════════════════════
   DISPATCH LLM — transforme une interprétation LLM
   ({ intent, parameters, response }) en action réelle.
   ═══════════════════════════════════════════════════════ */

export interface LLMInterpretationPayload {
  intent: string;
  action?: string;
  parameters?: Record<string, string | number>;
  response: string;
  engine: 'openrouter' | 'interne';
}

export async function processLLMCommandInternal(
  householdId: string,
  llm: LLMInterpretationPayload
): Promise<VoiceActionResponse> {
  const p = llm.parameters ?? {};
  const str = (k: string) => (typeof p[k] === 'string' ? (p[k] as string) : p[k] !== undefined ? String(p[k]) : '');

  switch (llm.intent) {
    case 'play_music':
      return handleMediaPlay(householdId, {
        ...(str('genre') ? { genre: str('genre') } : {}),
        ...(str('context') ? { context: str('context') } : {}),
        ...(str('title') ? { title: str('title') } : {}),
      });
    case 'play_playlist':
      return handlePlaylistLaunch(householdId, str('playlistName'));
    case 'play_movie': {
      const title = str('title');
      if (title) {
        return handleMediaPlay(householdId, { title });
      }
      return handleMovieRecommend(householdId);
    }
    case 'pause':
      return handleMediaControl('media_pause', {});
    case 'stop':
      return handleMediaControl('media_stop', {});
    case 'next':
      return handleMediaControl('media_next', {});
    case 'prev':
      return handleMediaControl('media_prev', {});
    case 'resume':
      return handleMediaControl('media_resume', {});
    case 'shuffle':
      return handleMediaControl('media_shuffle', {});
    case 'volume':
      return handleMediaVolume({ level: str('level') || '50' });
    case 'seek':
      return handleMediaControl('media_seek', {
        direction: str('direction') || 'forward',
        seconds: str('seconds') || '600',
      });
    case 'soundscape':
      return handleSoundscapePlay(householdId, str('name'));
    case 'family_status':
      return handleFamilyStatus(householdId);
    case 'family_where':
      return handleFamilyWhere(householdId, str('memberName'));
    case 'menu_today':
      return handleMenuToday(householdId);
    case 'weather':
      return handleWeather(householdId);
    default:
      // greeting, goodbye, help, news, quote, recipe, timer, unknown…
      // → la phrase naturelle du LLM est déjà prête pour le TTS
      return {
        message: llm.response,
        actionType: llm.intent === 'unknown' ? 'llm_clarify' : 'llm_response',
        data: { engine: llm.engine, intent: llm.intent },
      };
  }
}

/* ═══════════════════════════════════════════════════════
   HANDLER IMPLEMENTATIONS — ALL 26 HANDLERS
   ═══════════════════════════════════════════════════════ */

/* ─── 1. Greeting ─── */
function handleGreeting(hour: number, prefs: Record<string, unknown>): VoiceActionResponse {
  const genre = (prefs as any).musicGenre as string | undefined;
  const musicNote = genre
    ? ` Au fait, je me souviens que vous aimez ${genre}.`
    : '';

  if (hour < 12) {
    const greetings = MORNING_GREETINGS.sunny;
    return {
      message: randomPick(greetings) + musicNote,
      actionType: 'greeting',
    };
  }

  if (hour < 18) {
    return {
      message: randomPick([
        'Bonjour ! Comment puis-je vous aider ?',
        'Salut ! Que puis-je faire pour vous cet après-midi ?',
        'Bonjour ! Je suis à votre écoute.',
      ]) + musicNote,
      actionType: 'greeting',
    };
  }

  const greetings = EVENING_GREETINGS.default;
  return {
    message: randomPick(greetings) + musicNote,
    actionType: 'greeting',
  };
}

/* ─── 2. Weather ─── */
async function handleWeather(householdId: string): Promise<VoiceActionResponse> {
  try {
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { coordinates: true, voiceSettings: true },
    });
    const coords = parseHouseholdCoordinates(hh?.coordinates);
    const lat = coords?.lat ?? 48.8566;
    const lon = coords?.lon ?? 2.3522;

    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`,
      { signal: AbortSignal.timeout(5000) },
    );

    if (!res.ok) {
      return { message: 'Je n\'arrive pas à récupérer la météo pour le moment.', actionType: 'weather_error' };
    }

    const data = await res.json();
    const cw = data.current_weather;
    const today = data.daily;
    const temp = Math.round(cw.temperature);
    const wind = Math.round(cw.windspeed);
    const desc = getWeatherDescription(cw.weathercode);
    const maxTemp = today?.temperature_2m_max?.[0];
    const minTemp = today?.temperature_2m_min?.[0];
    const rain = today?.precipitation_probability_max?.[0];

    return {
      message: `Actuellement ${desc} avec ${temp} degrés. Vent à ${wind} kilomètres heure. Aujourd'hui, entre ${minTemp} et ${maxTemp} degrés.${rain > 50 ? ` ${rain} pour cent de risque de pluie, prenez un parapluie !` : ''}`,
      actionType: 'weather',
      data: { temperature: temp, description: desc, wind, maxTemp, minTemp, rainProb: rain },
    };
  } catch {
    return { message: 'Météo indisponible. Réessayez dans un instant.', actionType: 'weather_error' };
  }
}

/* ─── 3. News ─── */
async function handleNews(householdId: string): Promise<VoiceActionResponse> {
  try {
    const articles = await fetchAllFeeds();
    if (articles.length === 0) {
      return { message: 'Aucune actualité disponible pour le moment.', actionType: 'news_empty' };
    }
    const tts = formatArticlesForTTS(articles, 5);
    return {
      message: tts,
      actionType: 'news',
      data: { count: articles.length, articles: articles.slice(0, 5).map(a => ({ title: a.title, source: a.source })) },
    };
  } catch {
    return { message: 'Impossible de récupérer les actualités. Réessayez plus tard.', actionType: 'news_error' };
  }
}

/* ─── 4. Sport ─── */
async function handleSport(householdId: string): Promise<VoiceActionResponse> {
  try {
    // Get sports news from RSS (filter for sport category if available)
    const articles = await fetchAllFeeds();
    const sportKeywords = ['football', 'match', 'but', 'victoire', 'championnat', 'ligue', 'tennis', 'rugby', 'basket', 'sport'];

    const sportArticles = articles.filter(a =>
      sportKeywords.some(kw => a.title.toLowerCase().includes(kw) || (a.description ?? '').toLowerCase().includes(kw)),
    );

    if (sportArticles.length === 0) {
      return {
        message: 'Aucun résultat sportif trouvé pour le moment. Essayez de demander les actualités générales.',
        actionType: 'sport_empty',
      };
    }

    const tts = sportArticles.slice(0, 3).map((a, i) => `${i + 1}. ${a.title}`).join('. ');
    return {
      message: `Les dernières infos sport : ${tts}`,
      actionType: 'sport',
      data: { articles: sportArticles.slice(0, 3) },
    };
  } catch {
    return { message: 'Impossible de récupérer les résultats sportifs.', actionType: 'sport_error' };
  }
}

/* ─── 5. Horoscope ─── */
async function handleHoroscope(
  householdId: string,
  sign?: string | null,
): Promise<VoiceActionResponse> {
  try {
    // Try to get sign from preferences if not provided
    if (!sign) {
      const prefs = await getPreferences(householdId);
      sign = prefs.zodiacSign;
    }

    if (!sign) {
      const fallback = getHoroscopeFallback();
      return { message: fallback, actionType: 'horoscope_fallback' };
    }

    const reading = await getHoroscope(sign);
    const tts = formatHoroscopeForTTS(reading);

    return {
      message: tts,
      actionType: 'horoscope',
      data: { sign: reading.sign, luckyNumber: reading.luckyNumber, mood: reading.mood },
    };
  } catch {
    return { message: 'Erreur lors de la lecture des astres. Réessayez plus tard.', actionType: 'horoscope_error' };
  }
}

/* ─── 6. Joke ─── */
function handleJoke(): VoiceActionResponse {
  const joke = randomPick(JOKES);
  return {
    message: `${joke.setup} ... ${joke.punchline}`,
    actionType: 'joke',
    data: joke,
  };
}

/* ─── 7. Quote ─── */
function handleQuote(): VoiceActionResponse {
  const quote = randomPick(QUOTES);
  return {
    message: `${quote.text} — ${quote.author}`,
    actionType: 'quote',
    data: quote,
  };
}

/* ─── 8. Fun Fact ─── */
function handleFunFact(): VoiceActionResponse {
  const fact = randomPick(FUN_FACTS);
  return {
    message: `Le saviez-vous ? ${fact}`,
    actionType: 'fun_fact',
  };
}

/* ─── 9. Recipe Search ─── */
async function handleRecipeSearch(
  householdId: string,
  query?: string,
  prefs?: { dietaryRestrictions?: string[] },
): Promise<VoiceActionResponse> {
  try {
    if (!query || query.trim().length < 2) {
      return {
        message: 'Quel plat souhaitez-vous ? Dites par exemple "recette poulet" ou "recette gâteau".',
        actionType: 'recipe_search_prompt',
      };
    }

    const recipes = await searchLocalRecipes(householdId, query);

    if (recipes.length === 0) {
      // Try smart search as fallback
      const smart = await smartRecipeSearch(householdId, query);
      if (smart) {
        return {
          message: `Voici une recette de ${smart.title}. ${smart.description}. Cette recette nécessite ${smart.ingredientCount} ingrédients et ${smart.stepCount} étapes. Dites "étape suivante" pour commencer la préparation.`,
          actionType: 'recipe_found',
          data: smart,
        };
      }
      return {
        message: `Je n'ai pas trouvé de recette pour "${query}". Essayez un autre plat ou demandez "recette aléatoire".`,
        actionType: 'recipe_not_found',
      };
    }

    const first = recipes[0];
    const detail = await smartRecipeSearch(householdId, query);

    return {
      message: detail
        ? `J'ai trouvé ${recipes.length} recette${recipes.length > 1 ? 's' : ''} pour "${query}". La première est ${detail.title}. ${detail.description}. Elle nécessite ${detail.ingredientCount} ingrédients et ${detail.stepCount} étapes. Dites "ingrédients" pour la liste, ou "étape suivante" pour commencer.`
        : `J'ai trouvé ${recipes.length} recette${recipes.length > 1 ? 's' : ''} pour "${query}" : ${recipes.map(r => r.title).join(', ')}.`,
      actionType: 'recipe_found',
      data: detail || recipes,
    };
  } catch {
    return { message: 'Erreur lors de la recherche de recettes. Réessayez.', actionType: 'recipe_error' };
  }
}

/* ─── 10. Recipe Random ─── */
async function handleRecipeRandom(householdId: string): Promise<VoiceActionResponse> {
  try {
    const recipe = getRandomRecipe();

    if (!recipe) {
      // Fallback suggestions
      const suggestions = [
        'Pour ce soir, pourquoi pas une ratatouille provençale ?',
        'Essayez un crumble aux pommes pour le dessert !',
        'Que diriez-vous d\'un gratin dauphinois ?',
        'Un risotto aux champignons serait parfait.',
        'Pour un repas rapide, un bowl de quinoa aux légumes !',
      ];
      return { message: randomPick(suggestions), actionType: 'recipe_suggestion' };
    }

    return {
      message: `Je vous propose ${recipe.title}. ${recipe.description}. Elle nécessite ${recipe.ingredients.length} ingrédients et ${recipe.steps.length} étapes. Dites "ingrédients" pour la liste ou "étape suivante" pour commencer.`,
      actionType: 'recipe_found',
      data: recipe,
    };
  } catch {
    return { message: 'Impossible de trouver une recette. Réessayez.', actionType: 'recipe_error' };
  }
}

/* ─── 11. Recipe Ingredients ─── */
async function handleRecipeIngredients(householdId: string): Promise<VoiceActionResponse> {
  try {
    const tts = await getIngredientsForTTS(householdId);
    return { message: tts, actionType: 'recipe_ingredients' };
  } catch {
    return { message: 'Aucune recette en cours. Demandez d\'abord une recette pour commencer.', actionType: 'recipe_no_session' };
  }
}

/* ─── 12. Recipe Step (next/prev) ─── */
async function handleRecipeStep(
  householdId: string,
  direction: 'next' | 'prev',
): Promise<VoiceActionResponse> {
  try {
    const result = getRecipeStep(householdId, direction);

    if (!result) {
      return {
        message: 'Aucune recette en cours. Demandez d\'abord une recette pour commencer la navigation par étapes.',
        actionType: 'recipe_no_session',
      };
    }

    return {
      message: result.finished
        ? result.step
        : `Étape ${result.stepNumber} sur ${result.totalSteps} : ${result.step}`,
      actionType: result.finished ? 'recipe_finished' : 'recipe_step',
      data: result,
    };
  } catch {
    return { message: 'Erreur lors de la navigation dans la recette.', actionType: 'recipe_error' };
  }
}

/* ─── 13. Timer ─── */
function handleTimer(secondsStr?: string): VoiceActionResponse {
  const seconds = secondsStr ? parseInt(secondsStr, 10) : 60;

  if (isNaN(seconds) || seconds <= 0) {
    return {
      message: 'Combien de temps pour le minuteur ? Dites par exemple "minuteur 5 minutes".',
      actionType: 'timer_prompt',
    };
  }

  let readable: string;
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    readable = `${h} heure${h > 1 ? 's' : ''}${m > 0 ? ` et ${m} minute${m > 1 ? 's' : ''}` : ''}`;
  } else if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    readable = `${m} minute${m > 1 ? 's' : ''}${s > 0 ? ` et ${s} seconde${s > 1 ? 's' : ''}` : ''}`;
  } else {
    readable = `${seconds} seconde${seconds > 1 ? 's' : ''}`;
  }

  return {
    message: `Minuteur réglé sur ${readable}. Je vous préviendrai quand le temps sera écoulé !`,
    actionType: 'timer_set',
    data: { seconds },
    needsConfirmation: true,
  };
}

/* ─── 14. Calculate ─── */
function handleCalculate(expression?: string): VoiceActionResponse {
  if (!expression) {
    return {
      message: 'Que souhaitez-vous calculer ? Dites par exemple "calcule 15 plus 27".',
      actionType: 'calculate_prompt',
    };
  }

  try {
    // Sanitize: only allow digits, +, -, *, /, spaces, parentheses, .
    const sanitized = expression.replace(/[^0-9+\-*/.() ]/g, '').trim();

    if (!sanitized) {
      return { message: 'Je n\'ai pas pu comprendre le calcul. Essayez avec des chiffres.', actionType: 'calculate_error' };
    }

    // Use Function constructor for safe math evaluation (no access to globals)
    const result = new Function(`"use strict"; return (${sanitized})`)() as number;

    if (typeof result !== 'number' || !isFinite(result)) {
      return { message: 'Le résultat n\'est pas un nombre valide. Vérifiez votre calcul.', actionType: 'calculate_error' };
    }

    // Format result
    const formatted = Number.isInteger(result) ? result : result.toFixed(2).replace(/\.?0+$/, '');
    return {
      message: `Le résultat de ${expression} est ${formatted}.`,
      actionType: 'calculate_result',
      data: { expression, result },
    };
  } catch {
    return { message: 'Je n\'arrive pas à calculer ça. Vérifiez l\'expression.', actionType: 'calculate_error' };
  }
}

/* ─── 15. WhatsApp ─── */
async function handleWhatsApp(householdId: string): Promise<VoiceActionResponse> {
  try {
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { contactPhone: true, whatsappNumber: true, contactEmail: true, name: true },
    });

    const phone = hh?.whatsappNumber || hh?.contactPhone;
    const email = hh?.contactEmail;

    if (phone) {
      return {
        message: `Vous pouvez contacter le propriétaire au ${phone}. C'est un numéro ${hh?.whatsappNumber ? 'WhatsApp' : 'téléphone'}.`,
        actionType: 'whatsapp_contact',
        data: { phone, email },
      };
    }

    if (email) {
      return {
        message: `Le propriétaire peut être contacté par email à ${email}.`,
        actionType: 'whatsapp_contact',
        data: { email },
      };
    }

    return {
      message: 'Aucun numéro de contact n\'a été configuré. Le propriétaire peut l\'ajouter dans les paramètres.',
      actionType: 'whatsapp_no_contact',
    };
  } catch {
    return { message: 'Impossible de récupérer les coordonnées du propriétaire.', actionType: 'whatsapp_error' };
  }
}

/* ─── 16. Navigate ─── */
function handleNavigate(destination?: string): Promise<VoiceActionResponse> {
  if (!destination || destination.trim().length < 2) {
    return Promise.resolve({
      message: 'Où souhaitez-vous aller ? Dites par exemple "itinéraire gare du Nord".',
      actionType: 'navigate_prompt',
    });
  }

  return Promise.resolve({
    message: `Pour aller à ${destination}, je vous recommande d'ouvrir Google Maps ou Waze sur votre téléphone pour l'itinéraire en temps réel. En attendant, je peux vous donner la météo de destination si vous le souhaitez !`,
    actionType: 'navigate_direction',
    data: { destination },
  });
}

/* ─── 17. Reminder Set ─── */
async function handleReminderSet(
  text: string,
  householdId: string,
): Promise<VoiceActionResponse> {
  try {
    // Extract the reminder text (remove trigger words)
    const reminderText = text
      .replace(/(rappelle|rappele).*?moi\s*(?:de\s+)?/i, '')
      .replace(/(n.oublie pas|souviens.toi)\s+de\s+/i, '')
      .trim();

    if (!reminderText || reminderText.length < 3) {
      return {
        message: 'Que dois-je vous rappeler ? Dites par exemple "rappelle-moi d\'arroser les plantes".',
        actionType: 'reminder_prompt',
      };
    }

    // Parse time from text or default to 1 hour
    const now = new Date();
    const timeMatch = text.match(/(?:dans\s+)?(\d+)\s*(minutes?|heures?|h|min)/i);
    let triggerAt: Date;

    if (timeMatch) {
      const value = parseInt(timeMatch[1], 10);
      const unit = timeMatch[2].toLowerCase();
      const ms = unit.startsWith('h') || unit.startsWith('heure')
        ? value * 3600_000
        : value * 60_000;
      triggerAt = new Date(now.getTime() + ms);
    } else {
      triggerAt = new Date(now.getTime() + 3600_000); // default: 1 hour
    }

    await prisma.reminder.create({
      data: {
        householdId,
        text: reminderText,
        triggerAt,
        isRecurring: false,
      },
    });

    const timeStr = triggerAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

    return {
      message: `C'est noté ! Je vous rappellerai de ${reminderText} à ${timeStr}.`,
      actionType: 'reminder_set',
      data: { text: reminderText, triggerAt: triggerAt.toISOString() },
    };
  } catch {
    return { message: 'Impossible de créer le rappel. Réessayez.', actionType: 'reminder_error' };
  }
}

/* ─── 18. Reminder List ─── */
async function handleReminderList(householdId: string): Promise<VoiceActionResponse> {
  try {
    const now = new Date();
    const reminders = await prisma.reminder.findMany({
      where: {
        householdId,
        notified: false,
        triggerAt: { gte: now },
      },
      orderBy: { triggerAt: 'asc' },
      take: 10,
    });

    if (reminders.length === 0) {
      return {
        message: 'Vous n\'avez aucun rappel en attente.',
        actionType: 'reminder_list_empty',
        data: { reminders: [] },
      };
    }

    const list = reminders
      .map((r, i) => {
        const time = r.triggerAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return `${i + 1}. ${r.text} à ${time}`;
      })
      .join('. ');

    return {
      message: `Voici vos rappels : ${list}.`,
      actionType: 'reminder_list',
      data: {
        count: reminders.length,
        reminders: reminders.map(r => ({
          id: r.id,
          text: r.text,
          triggerAt: r.triggerAt.toISOString(),
        })),
      },
    };
  } catch {
    return { message: 'Impossible de récupérer vos rappels.', actionType: 'reminder_error' };
  }
}

/* ─── 19. Name Ask ─── */
async function handleNameAsk(householdId: string): Promise<VoiceActionResponse> {
  try {
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { name: true, settings: true },
    });

    let assistantName: string = DEFAULT_ASSISTANT_NAME;
    if (hh?.settings) {
      try {
        const settings = JSON.parse(hh.settings) as Record<string, unknown>;
        if (settings.assistantName && typeof settings.assistantName === 'string') {
          assistantName = settings.assistantName;
        }
      } catch { /* use default */ }
    }

    return {
      message: `Je m'appelle ${assistantName}. Je suis votre assistant intelligent pour la maison. Dites "aide" pour voir ce que je peux faire !`,
      actionType: 'name_ask',
      data: { name: assistantName },
    };
  } catch {
    return {
      message: `Je m'appelle ${DEFAULT_ASSISTANT_NAME}. Comment puis-je vous aider ?`,
      actionType: 'name_ask',
    };
  }
}

/* ─── 20. Name Change ─── */
async function handleNameChange(
  text: string,
  householdId: string,
): Promise<VoiceActionResponse> {
  try {
    // Try to extract the new name from text
    const namePatterns = [
      /(?:appelle.moi|je m'appelle|mon nom est)\s+(.+)/i,
      /(?:ton nom est|tu t'appelles)\s+(.+)/i,
      /(?:change.*nom.*?)(?:en|pour)\s+(.+)/i,
    ];

    let newName: string | null = null;
    for (const pattern of namePatterns) {
      const match = text.match(pattern);
      if (match?.[1]?.trim()) {
        newName = match[1].trim();
        break;
      }
    }

    if (!newName || newName.length > 20) {
      return {
        message: 'Quel nom souhaitez-vous me donner ? Dites par exemple "appelle-moi Athena".',
        actionType: 'name_change_prompt',
      };
    }

    // Update household settings
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { settings: true },
    });

    let settings: Record<string, unknown> = {};
    if (hh?.settings) {
      try { settings = JSON.parse(hh.settings); } catch { /* use empty */ }
    }

    settings.assistantName = newName;

    await prisma.household.update({
      where: { id: householdId },
      data: { settings: JSON.stringify(settings) },
    });

    return {
      message: `D'accord, à partir de maintenant je m'appelle ${newName} !`,
      actionType: 'name_changed',
      data: { newName },
    };
  } catch {
    return { message: 'Impossible de changer le nom. Réessayez.', actionType: 'name_change_error' };
  }
}

/* ─── 21. Quiet Mode ─── */
async function handleQuietMode(householdId: string): Promise<VoiceActionResponse> {
  try {
    await prisma.household.update({
      where: { id: householdId },
      data: { isQuietMode: true },
    });

    return {
      message: 'Mode silencieux activé. Je ne vous dérangerai plus sauf en cas d\'urgence.',
      actionType: 'quiet_mode_on',
      data: { quietMode: true },
    };
  } catch {
    return { message: 'Impossible d\'activer le mode silencieux.', actionType: 'quiet_mode_error' };
  }
}

/* ─── 22. Volume Change ─── */
async function handleVolumeChange(
  householdId: string,
  direction: 'up' | 'down',
): Promise<VoiceActionResponse> {
  try {
    const hh = await prisma.household.findUnique({
      where: { id: householdId },
      select: { voiceSettings: true },
    });

    let voiceSettings: Record<string, unknown> = {};
    if (hh?.voiceSettings && typeof hh.voiceSettings === 'object') {
      voiceSettings = hh.voiceSettings as Record<string, unknown>;
    }

    const currentVolume = (voiceSettings.volume as number) ?? 0.8;
    const step = 0.1;
    const newVolume = direction === 'up'
      ? Math.min(1, currentVolume + step)
      : Math.max(0, currentVolume - step);

    voiceSettings.volume = Math.round(newVolume * 10) / 10;

    await prisma.household.update({
      where: { id: householdId },
      data: { voiceSettings: voiceSettings as any },
    });

    const percent = Math.round(newVolume * 100);
    return {
      message: direction === 'up'
        ? `Volume augmenté à ${percent} pour cent.`
        : `Volume baissé à ${percent} pour cent.`,
      actionType: 'volume_changed',
      data: { volume: newVolume },
    };
  } catch {
    return { message: 'Impossible de changer le volume.', actionType: 'volume_error' };
  }
}

/* ─── 23. Help ─── */
function handleHelp(): VoiceActionResponse {
  const commands = getSupportedCommands();
  const list = commands
    .map(cat => `${cat.category} : ${cat.commands.join(', ')}`)
    .join('\n');

  const message = `Voici ce que je peux faire :\n${list}\nDites simplement le nom d'une commande pour commencer !`;

  return {
    message,
    actionType: 'help',
    data: commands,
  };
}

/* ─── 25. List Activities ─── */
async function handleListActivities(householdId: string): Promise<VoiceActionResponse> {
  try {
    const activities = await prisma.activity.findMany({
      where: { householdId },
      orderBy: { isPartner: 'desc' },
      take: 10,
    });

    if (activities.length === 0) {
      return {
        message: 'Aucune activité n\'a été configurée pour le moment. Demandez au propriétaire d\'ajouter des recommandations !',
        actionType: 'activities_empty',
      };
    }

    // Set context to first activity for follow-up questions
    const first = activities[0];
    setActivityContext(householdId, {
      id: first.id,
      title: first.title,
      category: first.category,
      priceHint: first.priceHint,
      hoursHint: first.hoursHint,
      distance: first.distance,
      address: first.address,
      whatsappNumber: first.whatsappNumber,
      link: first.link,
      description: first.description,
      isPartner: first.isPartner,
    });

    const categories = [...new Set(activities.map(a => a.category))];
    const partnerCount = activities.filter(a => a.isPartner).length;

    const list = activities.slice(0, 5).map((a, i) => {
      let entry = `${i + 1}. ${a.title}`;
      if (a.distance) entry += ` — ${a.distance}`;
      return entry;
    }).join('. ');

    let message = `Voici ${activities.length} activité${activities.length > 1 ? 's' : ''} recommandée${activities.length > 1 ? 's' : ''}`;
    if (categories.length > 0) message += ` dans les catégories ${categories.join(', ')}`;
    if (partnerCount > 0) message += ` dont ${partnerCount} partenaire${partnerCount > 1 ? 's' : ''}`;
    message += ` : ${list}.`;
    if (activities.length > 5) message += ` Et ${activities.length - 5} autres. Demandez "c'est cher ?" ou "horaires" pour en savoir plus sur la première activité.`;

    return {
      message,
      actionType: 'activities_list',
      data: { activities: activities.map(a => ({ id: a.id, title: a.title, category: a.category, distance: a.distance, isPartner: a.isPartner })) },
    };
  } catch {
    return { message: 'Impossible de récupérer les activités. Réessayez.', actionType: 'activities_error' };
  }
}

/* ─── 26. Ask Price (contextual) ─── */
async function handleAskPriceContext(householdId: string): Promise<VoiceActionResponse> {
  const context = getVoiceContext(householdId);

  if (!context || !context.lastActivityId) {
    return {
      message: 'Je ne suis pas sûr de quelle activité vous parlez. Dites "activités" pour voir la liste d\'abord.',
      actionType: 'activities_no_context',
    };
  }

  if (context.lastActivityPrice) {
    const priceMsg = context.lastActivityPrice.toLowerCase().includes('gratuit')
      ? `${context.lastActivityTitle} est gratuit !`
      : `Le tarif pour ${context.lastActivityTitle} est ${context.lastActivityPrice}.`;
    return {
      message: priceMsg + (context.lastActivityIsPartner ? ' C\'est un partenaire recommandé.' : ''),
      actionType: 'activity_price',
      data: { title: context.lastActivityTitle, price: context.lastActivityPrice },
    };
  }

  if (context.lastActivityWhatsapp) {
    return {
      message: `Je ne connais pas le prix exact pour ${context.lastActivityTitle}. Je peux vous mettre en contact par WhatsApp pour demander.`,
      actionType: 'activity_price_unknown',
      data: { title: context.lastActivityTitle, whatsapp: context.lastActivityWhatsapp },
    };
  }

  return {
    message: `Je n'ai pas d'information de prix pour ${context.lastActivityTitle}. Vous pouvez vérifier sur leur site ou demander au propriétaire.`,
    actionType: 'activity_price_unknown',
  };
}

/* ─── 27. Ask Hours (contextual) ─── */
async function handleAskHoursContext(householdId: string): Promise<VoiceActionResponse> {
  const context = getVoiceContext(householdId);

  if (!context || !context.lastActivityId) {
    return {
      message: 'De quelle activité souhaitez-vous connaître les horaires ? Dites "activités" pour voir la liste.',
      actionType: 'activities_no_context',
    };
  }

  if (context.lastActivityHours) {
    return {
      message: `${context.lastActivityTitle} est ouvert ${context.lastActivityHours}.`,
      actionType: 'activity_hours',
      data: { title: context.lastActivityTitle, hours: context.lastActivityHours },
    };
  }

  return {
    message: `Je n'ai pas les horaires de ${context.lastActivityTitle}. Vérifiez sur leur site ou contactez-les directement.`,
    actionType: 'activity_hours_unknown',
  };
}

/* ─── 28. Ask Directions (contextual) ─── */
async function handleAskDirectionsContext(householdId: string): Promise<VoiceActionResponse> {
  const context = getVoiceContext(householdId);

  if (!context || !context.lastActivityId) {
    return {
      message: 'Où souhaitez-vous aller ? Dites "activités" pour voir les recommandations.',
      actionType: 'activities_no_context',
    };
  }

  let message = `Pour aller à ${context.lastActivityTitle}`;
  if (context.lastActivityDistance) {
    message += ` — c'est ${context.lastActivityDistance}`;
  }
  message += '. Je vous recommande d\'ouvrir Google Maps pour l\'itinéraire en temps réel.';

  return {
    message,
    actionType: 'open_maps',
    data: {
      title: context.lastActivityTitle,
      address: context.lastActivityAddress || context.lastActivityLink || '',
    },
  };
}

/* ─── 24. Unknown with Learning Suggestion ─── */
async function handleUnknownWithLearning(
  householdId: string,
  text: string,
): Promise<VoiceActionResponse> {
  try {
    const result = await suggestLearning(householdId, text);
    if (result.suggestion) {
      return {
        message: `Je ne comprends pas encore "${text}". ${result.suggestion}`,
        actionType: 'learning_suggestion',
      };
    }
  } catch { /* fall through */ }

  return {
    message: randomPick([
      'Je n\'ai pas compris. Dites "aide" pour voir ce que je sais faire !',
      'Hmm, je ne suis pas sûr de comprendre. Essayez de reformuler ?',
      'Pardon ? Je peux vous aider avec la météo, les recettes, les actualités et plus encore !',
      'Je n\'ai pas encore appris cette commande. Dites "aide" pour voir mes capacités.',
    ]),
    actionType: 'unknown',
  };
}
