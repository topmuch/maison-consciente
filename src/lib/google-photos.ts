/* ═══════════════════════════════════════════════════════════════
   GOOGLE PHOTOS — Service d'intégration (v41)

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

export const GOOGLE_SCOPES = [
  // v43 — BON scope Picker (l'ancien « photospicktures.media.readonly »
  // était une faute de frappe rejetée par Google : invalid_scope)
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
  'openid',
  'email',
].join(' ');

/** Endpoint officiel de la Photos Picker API (v43 — l'ancien
    « photospickertier.googleapis.com » était une faute de frappe). */
const PICKER_API_BASE = 'https://photospicker.googleapis.com/v1';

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
}

export async function exchangeCode(code: string, redirectUri: string): Promise<TokenSet> {
  const res = await fetch('https://oauth2.googleapis.com/token', {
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
  };
}

export async function refreshAccessToken(refreshTokenEnc: string): Promise<string> {
  const refreshToken = decryptSecret(refreshTokenEnc);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID ?? '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      grant_type: 'refresh_token',
    }),
  });
  const data = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error || 'Session Google expirée — reconnectez-vous');
  }
  return data.access_token;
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

/** Télécharge la photo (redimensionnée w1600 par Google) → base64.
    baseUrl est une URL signée courte durée — SANS header Authorization. */
export async function downloadGooglePhoto(meta: GooglePhotoMeta): Promise<string> {
  const res = await fetch(`${meta.baseUrl}=w1600`);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > 4 * 1024 * 1024) {
    throw new Error(`Photo trop lourde (${Math.round(buf.byteLength / 1024)} Ko)`);
  }
  return buf.toString('base64');
}
