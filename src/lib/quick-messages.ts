/* ═══════════════════════════════════════════════════════════════
   SONNETTE INTERNE (v39) — MESSAGES RAPIDES PAR DÉFAUT

   Les 5 catégories de messages prédéfinis du foyer. Ces défauts
   sont TOUJOURS disponibles (aucune écriture en BDD nécessaire) ;
   le foyer peut en plus créer ses propres messages (modèle Prisma
   QuickMessage, CRUD via /api/quick-messages).
   Le compteur d'usage réel (usageCount) est dérivé des InternalCall
   (count par messageId/category) — voir action « stats » de l'API.
   ═══════════════════════════════════════════════════════════════ */

export type CallCategoryId = 'repas' | 'maison' | 'routine' | 'urgent' | 'affection';

export interface CallCategoryMeta {
  id: CallCategoryId;
  label: string;
  icon: string;
  color: string;
}

export interface QuickMessageTemplate {
  id: string;
  text: string;
  icon: string;
  isDefault: true;
}

export const CALL_CATEGORIES: CallCategoryMeta[] = [
  { id: 'repas', label: 'REPAS', icon: '🍽️', color: '#F59E0B' },
  { id: 'maison', label: 'MAISON', icon: '🏠', color: '#6B46C1' },
  { id: 'routine', label: 'ROUTINE', icon: '🛏️', color: '#3B82F6' },
  { id: 'urgent', label: 'URGENT', icon: '⚡', color: '#FF7A59' },
  { id: 'affection', label: 'AFFECTION', icon: '❤️', color: '#EC4899' },
];

export function callCategory(id: string | null | undefined): CallCategoryMeta {
  return CALL_CATEGORIES.find((c) => c.id === id) ?? CALL_CATEGORIES[1];
}

export const DEFAULT_QUICK_MESSAGES: Record<CallCategoryId, QuickMessageTemplate[]> = {
  repas: [
    { id: 'dinner_ready', text: 'Le dîner est prêt', icon: '🍲', isDefault: true },
    { id: 'lunch_ready', text: 'Le déjeuner est prêt', icon: '🥘', isDefault: true },
    { id: 'breakfast_ready', text: 'Le petit-déjeuner est servi', icon: '☕', isDefault: true },
    { id: 'come_eat', text: 'Viens manger, ça refroidit !', icon: '🍽️', isDefault: true },
    { id: 'kitchen_help', text: "J'ai besoin d'aide en cuisine", icon: '👩‍🍳', isDefault: true },
  ],
  maison: [
    { id: 'come_salon', text: 'Viens au salon', icon: '🛋️', isDefault: true },
    { id: 'need_you', text: "J'ai besoin de toi", icon: '🙋', isDefault: true },
    { id: 'one_minute', text: 'Une minute s\u2019il te plaît', icon: '⏱️', isDefault: true },
    { id: 'package', text: 'Il y a un colis pour toi', icon: '📦', isDefault: true },
    { id: 'door_bell', text: "Quelqu'un sonne à la porte", icon: '🚪', isDefault: true },
  ],
  routine: [
    { id: 'bedtime', text: "C'est l'heure du coucher", icon: '🌙', isDefault: true },
    { id: 'lights_off', text: 'On éteint les lumières dans 10 min', icon: '💡', isDefault: true },
    { id: 'brush_teeth', text: 'Brosse-toi les dents', icon: '🦷', isDefault: true },
  ],
  urgent: [
    { id: 'urgent_come', text: 'URGENT : Viens tout de suite !', icon: '🚨', isDefault: true },
    { id: 'call_me', text: 'Appelle-moi s\u2019il te plaît', icon: '📞', isDefault: true },
  ],
  affection: [
    { id: 'love_you', text: "Je t'aime", icon: '💕', isDefault: true },
    { id: 'kisses', text: 'Bisous', icon: '😘', isDefault: true },
  ],
};

/** Tous les templates à plat (recherche par id côté serveur) */
export function findQuickMessage(
  categoryId: string,
  messageId: string
): QuickMessageTemplate | null {
  const cat = DEFAULT_QUICK_MESSAGES[categoryId as CallCategoryId];
  if (!cat) return null;
  return cat.find((m) => m.id === messageId) ?? null;
}

/** ═══ NE PAS DÉRANGER (DND) — stocké dans FamilyMember.memberPreferences ═══ */
export interface DndConfig {
  /** Mode Nuit (22h–7h) : seuls les messages URGENT passent */
  night: boolean;
  /** Mode Réunion : notifications silencieuses (visuel uniquement) */
  meeting: boolean;
  /** Mode Sieste : notification visuelle uniquement, sans son ni voix */
  nap: boolean;
}

export const DEFAULT_DND: DndConfig = { night: false, meeting: false, nap: false };

/** Heures creuses du mode Nuit (inclusif début, exclusif fin) */
export const DND_NIGHT_START = 22;
export const DND_NIGHT_END = 7;

export function isDndNightHour(now: Date = new Date()): boolean {
  const h = now.getHours();
  return h >= DND_NIGHT_START || h < DND_NIGHT_END;
}

export function parseDnd(preferences: string | null | undefined): DndConfig {
  try {
    if (!preferences) return { ...DEFAULT_DND };
    const prefs = JSON.parse(preferences) as Record<string, unknown>;
    const dnd = (prefs.dnd ?? {}) as Partial<DndConfig>;
    return {
      night: Boolean(dnd.night),
      meeting: Boolean(dnd.meeting),
      nap: Boolean(dnd.nap),
    };
  } catch {
    return { ...DEFAULT_DND };
  }
}

export function writeDnd(preferences: string | null | undefined, dnd: DndConfig): string {
  let prefs: Record<string, unknown> = {};
  try {
    prefs = preferences ? (JSON.parse(preferences) as Record<string, unknown>) : {};
  } catch {
    prefs = {};
  }
  prefs.dnd = dnd;
  return JSON.stringify(prefs);
}

/**
 * Décide la livraison d'un appel selon le DND du destinataire.
 * Règle d'or : un ENFANT peut TOUJOURS appeler un PARENT (bypass).
 */
export function resolveDelivery(params: {
  dnd: DndConfig;
  urgent: boolean;
  fromRole?: string | null;
  toRole?: string | null;
  now?: Date;
}): { blocked: boolean; silent: boolean; reason: string | null } {
  const { dnd, urgent, fromRole, toRole, now = new Date() } = params;
  const childBypass = fromRole === 'Child' && toRole === 'Parent';
  if (childBypass) return { blocked: false, silent: false, reason: null };
  if (dnd.night && isDndNightHour(now) && !urgent) {
    return { blocked: true, silent: false, reason: 'night' };
  }
  if (dnd.nap) return { blocked: false, silent: true, reason: 'nap' };
  if (dnd.meeting) return { blocked: false, silent: true, reason: 'meeting' };
  return { blocked: false, silent: false, reason: null };
}

/* ═══════════════════════════════════════════════════════════════
   PAYLOAD SSE PARTAGÉ (serveur → portails / pages QR)
   Événements : « internal-call » (nouvel appel), « internal-call-
   answered » (réponse), « internal-call-status » (delivered/read).
   ═══════════════════════════════════════════════════════════════ */

export interface InternalCallPayload {
  id: string;
  fromMemberId: string | null;
  fromName: string;
  fromRoomLabel: string;
  toMemberId: string;
  toName: string;
  toRoomLabel: string | null;
  kind: 'quick' | 'custom' | 'voice';
  categoryId: string | null;
  messageId: string | null;
  text: string;
  audioBase64: string | null;
  audioDuration: number;
  urgent: boolean;
  /** DND du destinataire actif → réception VISUELLE uniquement */
  silent: boolean;
  createdAt: string;
}

export interface CallAnsweredPayload {
  callId: string;
  toName: string;
  fromMemberId: string | null;
  answerText: string;
  answeredAt: string;
}

/** Texte exact annoncé par Amina sur la tablette destinataire */
export function callAnnouncement(call: InternalCallPayload): string {
  const room =
    call.fromRoomLabel === 'la maison' ? 'la maison' : `le ${call.fromRoomLabel}`;
  const who = call.fromMemberId ? call.fromName : 'on';
  const base = `${call.toName}, ${who} vous appelle depuis ${room}.`;
  if (call.kind === 'voice') return `${base} Message vocal reçu.`;
  return `${base} Message : ${call.text}.`;
}

/** Statut lisible pour l'historique */
export function callStatusLabel(status: string): string {
  switch (status) {
    case 'answered':
      return '✅ Répondu';
    case 'read':
      return '⏳ Non lu';
    case 'delivered':
      return '📬 Affiché';
    default:
      return '📤 Envoyé';
  }
}
