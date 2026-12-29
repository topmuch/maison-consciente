/* ═══════════════════════════════════════════════════════════════
   GOOGLE PHOTOS — Service d'intégration (v46)

   Fait le pont entre l'album Google Photos de la famille et la
   bibliothèque multimédia de Maellis (MediaItem), alimentant ainsi
   l'écran de veille des tablettes.

   ⚠️ API UTILISÉE : Google **Photos Picker API** (photospicker.
   googleapis.com) — le chemin officiellement approuvé par Google
   depuis la restriction de la Photos Library API (2024, scopes
   photoslibrary* supprimés le 31/03/2025) : la famille choisit
   ses photos dans l'interface Google, l'app ne voit QUE ce qui a
   été choisi (pas besoin d'audit de sécurité Google ni de scope
   « restreint »).

   Scope OAuth : https://www.googleapis.com/auth/
   photospicker.mediaitems.readonly (v43 — l'ancien scope
   « photospicktures.media.readonly » était MAL ORTHOGRAPHIÉ et
   rendait la connexion Google impossible : erreur invalid_scope).

   Flux :
     1. OAuth consent (offline) → refresh_token chiffré (AES) en BDD
     2. « Choisir des photos » → session Picker → pickerUri ouvert
        dans un onglet → l'utilisateur sélectionne (Ctrl/⌘-clic)
     3. Poll de la session (state PICKED ou mediaItemsSet=true)
     4. Sync : mediaItems.list?sessionId= (paginé, 50/appel) →
        baseUrls (valides 60 min) → téléchargement → copie dans
        MediaItem (dédupliquée par googlePhotoId)

   Prérequis (voir LISEZMOI-dashboard) : GOOGLE_CLIENT_ID +
   GOOGLE_CLIENT_SECRET, API « Photos Picker API » activée
   (photospicker.googleapis.com), redirect URI
   https://<domaine>/api/photos/google/callback enregistré.
   ═══════════════════════════════════════════════════════════════ */

import { prisma } from '@/lib/db';
import { encryptSecret, decryptSecret } from '@/lib/aes-crypto';

/** v44 — le scope Picker seul, pour les vérifications d'autorisation.
    (L'ancien « photospicktures.media.readonly » de la v41 était une
    faute de frappe rejetée par Google : invalid_scope.) */
export const PICKER_SCOPE =
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly';

export const GOOGLE_SCOPES = [PICKER_SCOPE, 'openid', 'email'].join(' ');

/** Endpoint officiel de la Photos Picker API (v43 — l'ancien
    « photospickertier.googleapis.com » était une faute de frappe).
    Surchargable par env pour les tests automatisés (stub local). */
const PICKER_API_BASE =
  process.env.GOOGLE_PICKER_API_BASE || 'https://photospicker.googleapis.com/v1';

/** Endpoint d'échange/refresh des tokens OAuth (surchargable en test). */
const TOKEN_API_URL =
  process.env.GOOGLE_OAUTH_TOKEN_URL || 'https://oauth2.googleapis.com/token';

/** Message d'erreur Google quand le token ne porte pas le scope requis
    (403 PERMISSION_DENIED — « Request had insufficient authentication
    scopes ») : la connexion date d'une autorisation SANS le scope
    Picker → une simple refresh ne peut JAMAIS l'ajouter, il faut une
    réautorisation complète (v44). */
function isScopeError(status: number, message?: string): boolean {
  return (
    status === 403 &&
    typeof message === 'string' &&
    message.toLowerCase().includes('insufficient authentication scopes')
  );
}

/** Erreur structurée « réautorisation requise » — interceptée par les
    routes API pour renvoyer code=GOOGLE_SCOPE_MISSING (la carte
    affiche alors la bannière « Réautoriser Google »). */
export class GoogleScopeMissingError extends Error {
  constructor() {
    super('GOOGLE_SCOPE_MISSING');
    this.name = 'GoogleScopeMissingError';
  }
}

/** v45 — Erreur structurée « Photos Picker API non activée »
    (403 SERVICE_DISABLED / accessNotConfigured : « Google Photos
    Picker API has not been used in project … before or it is
    disabled »). Le client OAuth appartient à un projet Google Cloud
    où l'API n'est PAS activée : SEUL le propriétaire du projet peut
    l'activer via le lien fourni par Google (extrait du message) —
    la carte affiche alors un bouton d'activation direct. */
export class GoogleApiDisabledError extends Error {
  /** lien « Enable it by visiting … » extrait du message Google,
      avec repli générique sur la bibliothèque d'APIs. */
  readonly enableUrl: string;
  constructor(enableUrl: string) {
    super('GOOGLE_API_DISABLED');
    this.name = 'GoogleApiDisabledError';
    this.enableUrl = enableUrl;
  }
}

/** Extrait l'URL d'activation du message Google (« Enable it by
    visiting https://console.developers.google.com/apis/api/
    photospicker.googleapis.com/overview?project=… then retry »).
    Repli : la page d'activation officielle de la Photos Picker API
    (le projet se choisit ensuite dans la console). */
function extractEnableUrl(message?: string): string {
  const match =
    typeof message === 'string'
      ? message.match(/https:\/\/console\.developers\.google\.com\/apis\/api\/[^\s"']+/)
      : null;
  return (
    match?.[0] ??
    'https://console.cloud.google.com/apis/library/photospicker.googleapis.com'
  );
}

/** v45 — Erreur Google « API non activée » (403 SERVICE_DISABLED) :
    le message Google contient « has not been used in project …
    before or it is disabled. Enable it by visiting … ». Ne PAS
    confondre avec l'erreur de scope (v44) : ici l'autorisation est
    correcte, c'est l'API elle-même qui est désactivée côté projet. */
function isApiDisabledError(status: number, message?: string): boolean {
  if (status !== 403 && status !== 400) return false;
  const m = (message ?? '').toLowerCase();
  return (
    m.includes('has not been used in project') ||
    m.includes('enable it by visiting') ||
    m.includes('accessnotconfigured') ||
    m.includes('service_disabled')
  );
}

/** Le scope accordé par Google contient-il le scope Picker ?
    • scope inconnu/vide → true (pas de faux positif : on laisse
      l'appel API décider, Google répondra si le scope manque) ;
    • scope présent sans le Picker → false (autorisation obsolète,
      détectée AVANT l'appel → message clair immédiat). */
export function hasPickerScope(scope?: string | null): boolean {
  if (!scope) return true;
  return scope.split(/\s+/).includes(PICKER_SCOPE);
}

/** Clé du bloc de configuration dans Household.settings (JSON string) */
export const GOOGLE_CONFIG_KEY = 'googlePhotos';

export interface GooglePhotosConfig {
  /** refresh token chiffré (AES-256, VAULT_AES_KEY) */
  refreshTokenEnc?: string;
  email?: string;
  /** ids Google des photos choisies (ordre du picker conservé) */
  pickedIds?: string[];
  /** map googlePhotoId → MediaItem.id local (déduplication de sync) */
  syncedMap?: Record<string, string>;
  /** id de la dernière session Picker (mediaItems.list par session) */
  lastSessionId?: string;
  lastSyncAt?: string;
  /** v44 — scopes RÉELLEMENT accordés par Google (champ `scope` de la
      réponse token) : permet de détecter une autorisation qui n'a pas
      le scope Picker (API non activée dans Google Cloud) AVANT les
      appels API, au lieu d'un 403 anglais incompréhensible. */
  grantedScopes?: string;
  /** v44 — vrai si le token stocké n'a pas le scope Picker (ou si
      Google l'a refusé en cours d'utilisation) : la carte affiche la
      bannière « Réautoriser Google » (une refresh ne peut pas
      rajouter un scope). Effacé par une nouvelle connexion. */
  needsReconnect?: boolean;
}

export function isGooglePhotosConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Lit le bloc googlePhotos du Household.settings */
export function readGoogleConfig(settings: string | null | undefined): GooglePhotosConfig {
  try {
    const parsed = settings ? (JSON.parse(settings) as Record<string, unknown>) : {};
    const cfg = (parsed[GOOGLE_CONFIG_KEY] ?? {}) as GooglePhotosConfig;
    return {
      pickedIds: Array.isArray(cfg.pickedIds) ? cfg.pickedIds : [],
      syncedMap: cfg.syncedMap && typeof cfg.syncedMap === 'object' ? cfg.syncedMap : {},
      ...cfg,
    };
  } catch {
    return { pickedIds: [], syncedMap: {} };
  }
}

/** Écrit (ou efface) le bloc googlePhotos du Household.settings */
export async function saveGoogleConfig(
  householdId: string,
  patch: GooglePhotosConfig | null
): Promise<void> {
  const house = await prisma.household.findUnique({
    where: { id: householdId },
    select: { settings: true },
  });
  let base: Record<string, unknown> = {};
  try {
    base = house?.settings ? (JSON.parse(house.settings) as Record<string, unknown>) : {};
  } catch {
    base = {};
  }
  if (patch === null) {
    delete base[GOOGLE_CONFIG_KEY];
  } else {
    base[GOOGLE_CONFIG_KEY] = patch;
  }
  await prisma.household.update({
    where: { id: householdId },
    data: { settings: JSON.stringify(base) },
  });
}

/* ── 1. OAuth consent ── */
export function buildAuthUrl(redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    access_type: 'offline', // indispensable pour le refresh_token
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  email?: string;
  /** v44 — scopes accordés par Google (ex. « …photospicker.
      mediaitems.readonly openid email ») — stockés dans la config. */
  scope?: string;
}

export async function exchangeCode(code: string, redirectUri: string): Promise<TokenSet> {
  const res = await fetch(TOKEN_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    id_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Échange OAuth impossible');
  }
  let email: string | undefined;
  if (data.id_token) {
    try {
      // payload JWT (2e segment) — décodage sans vérif : les infos
      // identité viennent de Google directement via TLS, pas de risque
      const payload = JSON.parse(
        Buffer.from(data.id_token.split('.')[1], 'base64').toString('utf8')
      ) as { email?: string };
      email = payload.email;
    } catch {
      /* id_token illisible — email optionnel */
    }
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    email,
    scope: data.scope,
  };
}

export interface RefreshedToken {
  accessToken: string;
  /** scopes portés par le refresh token (= ceux du consentement
      d'origine — v44 : on vérifie qu'ils contiennent le Picker). */
  scope?: string;
}

export async function refreshAccessToken(
  refreshTokenEnc: string
): Promise<RefreshedToken> {
  const refreshToken = decryptSecret(refreshTokenEnc);
  const res = await fetch(TOKEN_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      grant_type: 'refresh_token',
    }),
  });
  const data = (await res.json()) as {
    access_token?: string;
    scope?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error || 'Session Google expirée — reconnectez-vous');
  }
  return { accessToken: data.access_token, scope: data.scope };
}

/* ── 2. Picker — session ── */
export async function createPickerSession(
  accessToken: string
): Promise<{ sessionId: string; pickerUri: string }> {
  const res = await fetch(`${PICKER_API_BASE}/sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  const data = (await res.json()) as {
    // la réponse EST la ressource Session (jamais enveloppée dans
    // {session: ...} — v43 corrige ce décodage qui échouait toujours)
    id?: string;
    pickerUri?: string;
    session?: { id?: string; pickerUri?: string }; // tolérance
    error?: { message?: string };
  };
  const session = data.session ?? data;
  if (isScopeError(res.status, data.error?.message)) {
    // v44 — token sans le scope Picker → réautorisation obligatoire
    throw new GoogleScopeMissingError();
  }
  // v45 — Photos Picker API désactivée dans le projet Google Cloud
  if (isApiDisabledError(res.status, data.error?.message)) {
    throw new GoogleApiDisabledError(extractEnableUrl(data.error?.message));
  }
  if (!res.ok || !session?.id || !session?.pickerUri) {
    throw new Error(data.error?.message || 'Ouverture du sélecteur Google impossible');
  }
  return { sessionId: session.id, pickerUri: session.pickerUri };
}

export interface PickerSessionState {
  state: 'IN_PROGRESS' | 'PICKED' | 'EXPIRED' | 'UNKNOWN';
  pickedIds: string[];
}

export async function pollPickerSession(
  accessToken: string,
  sessionId: string
): Promise<PickerSessionState> {
  const res = await fetch(
    `${PICKER_API_BASE}/sessions/${encodeURIComponent(sessionId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const data = (await res.json()) as {
    state?: string;
    /** forme récente de la doc : mediaItemsSet=true → sélection faite */
    mediaItemsSet?: boolean;
    pickedMediaItemList?: { mediaItemIds?: string[] };
    mediaItems?: { mediaItemIds?: string[] };
    error?: { message?: string };
  };
  if (isScopeError(res.status, data.error?.message)) {
    throw new GoogleScopeMissingError(); // v44
  }
  // v45 — Photos Picker API désactivée dans le projet Google Cloud
  if (isApiDisabledError(res.status, data.error?.message)) {
    throw new GoogleApiDisabledError(extractEnableUrl(data.error?.message));
  }
  if (!res.ok) {
    throw new Error(data.error?.message || 'Statut de session Google illisible');
  }
  // state explicite sinon dérivé de mediaItemsSet (formes des docs)
  let rawState = (data.state ?? '').toUpperCase() as PickerSessionState['state'];
  if (!['IN_PROGRESS', 'PICKED', 'EXPIRED'].includes(rawState)) {
    rawState = data.mediaItemsSet === true ? 'PICKED' : 'IN_PROGRESS';
  }
  const ids =
    data.pickedMediaItemList?.mediaItemIds ??
    (data.mediaItems as { mediaItemIds?: string[] } | undefined)?.mediaItemIds ??
    [];
  return {
    state: rawState,
    pickedIds: Array.isArray(ids) ? ids.slice(0, 200) : [],
  };
}

/* ── 3. Sync — mediaItems.list (par session) + téléchargement ── */
export interface GooglePhotoMeta {
  id: string;
  baseUrl: string;
  filename: string;
  mimeType: string;
}

/** Liste les PHOTOS choisies dans une session Picker
    (GET photospicker.googleapis.com/v1/mediaItems?sessionId= —
    paginé, 50 items max par appel, pageToken suivi automatiquement).
    v43 : remplace mediaItems:batchGet de la Library API, dont les
    scopes photoslibrary* sont SUPPRIMÉS depuis le 31/03/2025.
    Ressource PickedMediaItem : { id, type, mediaFile:
    { baseUrl, mimeType, filename, … } }. */
export async function listSessionMediaItems(
  accessToken: string,
  sessionId: string
): Promise<GooglePhotoMeta[]> {
  const out: GooglePhotoMeta[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({ sessionId, pageSize: '50' });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`${PICKER_API_BASE}/mediaItems?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = (await res.json()) as {
      mediaItems?: Array<{
        id?: string;
        type?: string;
        mediaFile?: { baseUrl?: string; mimeType?: string; filename?: string };
      }>;
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (isScopeError(res.status, data.error?.message)) {
      throw new GoogleScopeMissingError(); // v44
    }
    // v45 — API désactivée : à détecter AVANT le mapping générique
    // 403 → PICKER_SESSION_GONE (sinon le vrai problème est masqué)
    if (isApiDisabledError(res.status, data.error?.message)) {
      throw new GoogleApiDisabledError(extractEnableUrl(data.error?.message));
    }
    if (!res.ok) {
      if (res.status === 404 || res.status === 403) {
        // session expirée / supprimée → message dédié, la carte
        // invite à rouvrir « Choisir des photos »
        throw new Error('PICKER_SESSION_GONE');
      }
      throw new Error(data.error?.message || 'Lecture des photos Google impossible');
    }
    for (const item of data.mediaItems ?? []) {
      const f = item.mediaFile;
      if (item.id && f?.baseUrl && f.mimeType?.startsWith('image/')) {
        out.push({
          id: item.id,
          baseUrl: f.baseUrl,
          filename: f.filename || `photo-${item.id}.jpg`,
          mimeType: f.mimeType,
        });
      }
    }
    pageToken = data.nextPageToken ?? '';
  } while (pageToken && out.length < 200); // garde-fou identique au poll
  return out;
}

/** Télécharge la photo depuis Google Photos → base64.
    ⚠️ v46 — DEUX règles de la Photos Picker API étaient violées
    (403 à CHAQUE téléchargement — ticket « Téléchargement impossible
    (403) », cf. developers.google.com/photos/picker/guides/media-items) :
      1. les requêtes vers PickedMediaItem.mediaFile.baseUrl EXIGENT
         un header `Authorization: Bearer <token>` (contrairement à
         l'ancienne Library API, où il était au contraire proscrit —
         l'ancien commentaire « sans header OAuth » était faux pour
         le Picker) ;
      2. l'URL doit porter un paramètre `=d` OU les DEUX dimensions
         `=w…-h…` — « =w1600 » seul (v41→v45) est invalide.
    Stratégies essayées dans l'ordre (première 200 gagnante) :
      a. `=w1600-h1600` + Bearer — redimensionnée, légère (défaut) ;
      b. `=d` + Bearer — octets originaux (Exif conservé, peut être
         lourd) ;
      c. `=w1600-h1600` sans header — compatibilité future si Google
         assouplit la règle du header.
    baseUrl court-lived : 60 min (peut expirer plus tôt si le foyer
    révoque l'app) — en cas d'échec total, l'erreur invite à rouvrir
    « Choisir des photos ». */
const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024;

export async function downloadGooglePhoto(
  meta: GooglePhotoMeta,
  accessToken: string
): Promise<string> {
  const attempts: Array<{ url: string; auth?: boolean }> = [
    { url: `${meta.baseUrl}=w1600-h1600`, auth: true },
    { url: `${meta.baseUrl}=d`, auth: true },
    { url: `${meta.baseUrl}=w1600-h1600` },
  ];
  let lastStatus = 0;
  for (const attempt of attempts) {
    let res: Response;
    try {
      res = await fetch(attempt.url, {
        ...(attempt.auth
          ? { headers: { Authorization: `Bearer ${accessToken}` } }
          : {}),
        redirect: 'follow',
      });
    } catch {
      continue; // réseau/DNS sur cette variante → essai suivant
    }
    lastStatus = res.status;
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_DOWNLOAD_BYTES) {
      // trop lourde : la variante redimensionnée suivante peut passer
      if (attempt.url.endsWith('=d')) continue;
      throw new Error(
        `Photo trop lourde (${Math.round(buf.byteLength / 1024)} Ko)`
      );
    }
    return buf.toString('base64');
  }
  throw new Error(
    `Téléchargement impossible depuis Google (${lastStatus}) — les liens de photos expirent au bout d'une heure : rouvrez « Choisir des photos » puis resynchronisez`
  );
}
