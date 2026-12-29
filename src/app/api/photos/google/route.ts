import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/db";
import { requireHousehold } from "@/core/auth/guards";
import {
  isGooglePhotosConfigured,
  readGoogleConfig,
  saveGoogleConfig,
  buildAuthUrl,
  refreshAccessToken,
  createPickerSession,
  pollPickerSession,
  listSessionMediaItems,
  downloadGooglePhoto,
  GooglePhotosConfig,
  GoogleScopeMissingError,
  GoogleApiDisabledError,
  hasPickerScope,
} from "@/lib/google-photos";

/* ═══════════════════════════════════════════════════════════════
   GOOGLE PHOTOS (v46) — API de configuration et synchronisation

   GET  /api/photos/google          → statut (configuré ? connecté ?
                                      nb photos synchronisées ?
                                      needsReconnect ?)
   POST /api/photos/google          → actions (session dashboard) :
     start-oauth   → URL de consentement Google (state en cookie,
                     scope photospicker.mediaitems.readonly v43)
     open-picker   → session Google Picker → pickerUri (nouvel onglet,
                     sessionId mémorisé)
     poll-picker   → statut de la session ; PICKED → ids + sessionId
                     stockés + SYNCHRONISATION immédiate vers MediaItem
     sync          → re-téléchargement des photos de la session
                     (mediaItems.list, baseUrls fraîches) → copie
                     dédupliquée dans MediaItem
     disconnect    → efface la connexion Google du foyer

   v44 — SCOPES OBSOLÈTES : le refresh token stocké date d'une
   autorisation SANS le scope Picker (ex. connexion d'avant la
   correction, ou Photos Picker API non activée dans Google Cloud →
   Google n'accorde que openid/email). Une REFRESH ne peut jamais
   ajouter un scope : chaque action vérifie le champ `scope` renvoyé
   par Google (consentement ET refresh) et la réponse 403 « Request
   had insufficient authentication scopes » est interceptée → code
   structuré GOOGLE_SCOPE_MISSING + needsReconnect persisté → la
   carte affiche la bannière « Réautoriser Google ».

   Authentification : SESSION DASHBOARD (requireHousehold) — la
   connexion Google est une opération d'administration. Le cookie
   `gp-state` protège le callback OAuth contre le CSRF.
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

const MAX_SYNC_PHOTOS = 100; // borne de sécurité par synchronisation

/** Message utilisateur quand l'autorisation ne porte pas le scope
    Picker (v44 — remplace le 403 anglais brut de Google). */
const SCOPE_MISSING_MESSAGE =
  "Autorisation Google obsolète : le scope Photos Picker manque. " +
  "Cliquez sur « Réautoriser Google » (ou Déconnecter puis Connecter) — " +
  "vérifiez aussi que la « Photos Picker API » est bien activée dans " +
  "Google Cloud (étape 1 de la carte).";

/** v45 — Message utilisateur quand la Photos Picker API n'est PAS
    activée dans le projet Google Cloud du client OAuth (403
    SERVICE_DISABLED : « …has not been used in project … before or
    it is disabled. Enable it by visiting … »). L'autorisation est
    correcte ici — c'est l'API elle-même qu'il faut activer (un clic
    sur le lien, puis quelques minutes de propagation). */
const API_DISABLED_MESSAGE =
  "La « Photos Picker API » n'est pas encore activée dans votre projet " +
  "Google Cloud. Cliquez sur « Activer la Photos Picker API », activez-la " +
  "(bouton Activer), attendez 2 à 5 minutes puis réessayez « Choisir des " +
  "photos ». Votre connexion Google est déjà correcte — rien à réautoriser.";

function fail(status: 400 | 401 | 403 | 500, error: string, code?: string) {
  return NextResponse.json(
    code ? { success: false, error, code } : { success: false, error },
    { status }
  );
}

function guardAuthError(error: unknown) {
  if (
    error instanceof Error &&
    (error.message === "UNAUTHORIZED" || error.message === "NO_HOUSEHOLD")
  ) {
    return fail(401, "Connexion requise (session dashboard)");
  }
  return null;
}

/** v44 — persiste needsReconnect=true (la carte affiche la bannière
    « Réautoriser Google » au prochain rendu). Best-effort : ne masque
    jamais l'erreur d'origine. */
async function markNeedsReconnect(
  householdId: string,
  cfg: GooglePhotosConfig,
  scope?: string
): Promise<void> {
  try {
    await saveGoogleConfig(householdId, {
      ...cfg,
      needsReconnect: true,
      ...(scope ? { grantedScopes: scope } : {}),
    });
  } catch {
    /* la persistance de l'indicateur ne doit pas masquer l'erreur */
  }
}

/** v44 — rafraîchit le token puis VÉRIFIE le scope renvoyé par
    Google. Scope présent mais sans Picker → needsReconnect persisté
    + erreur structurée (pas d'appel API voué à un 403 anglais). */
async function freshAccessTokenWithScopeGuard(
  householdId: string,
  cfg: GooglePhotosConfig
): Promise<string> {
  if (!cfg.refreshTokenEnc) throw new Error("Google Photos non connecté");
  const { accessToken, scope } = await refreshAccessToken(cfg.refreshTokenEnc);
  if (!hasPickerScope(scope)) {
    await markNeedsReconnect(householdId, cfg, scope);
    throw new GoogleScopeMissingError();
  }
  // le scope réel de ce refresh complète la config (traçabilité)
  if (scope && scope !== cfg.grantedScopes) {
    try {
      await saveGoogleConfig(householdId, { ...cfg, grantedScopes: scope });
    } catch {
      /* info non bloquante */
    }
  }
  return accessToken;
}

/** URI de rappel OAuth — dérivé de l'origine de la requête :
    identique en local (localhost:3100) et en production. */
function redirectUri(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  const host =
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}/api/photos/google/callback`;
}

/* ── Synchro des photos choisies → bibliothèque MediaItem ──
   v43 : lecture via mediaItems.list de la session Picker
   (photospicker.googleapis.com) — l'ancien batchGet de la Library
   API utilisait un scope photoslibrary* SUPPRIMÉ par Google. */
async function syncPickedPhotos(
  householdId: string,
  cfg: GooglePhotosConfig
): Promise<{ synced: number }> {
  if (!cfg.refreshTokenEnc) throw new Error("Google Photos non connecté");
  if (!cfg.lastSessionId) {
    throw new Error(
      "Aucune session de sélection — cliquez d'abord sur « Choisir des photos »"
    );
  }

  const accessToken = await freshAccessTokenWithScopeGuard(householdId, cfg);
  let metas;
  try {
    metas = await listSessionMediaItems(accessToken, cfg.lastSessionId);
  } catch (error) {
    if (error instanceof Error && error.message === "PICKER_SESSION_GONE") {
      throw new Error(
        "Session Google expirée — rouvrez « Choisir des photos » puis resynchronisez"
      );
    }
    throw error;
  }
  if (metas.length === 0) {
    throw new Error(
      "Aucune photo image accessible dans cette sélection (les vidéos ne sont pas affichées)"
    );
  }
  const toSync = metas.slice(0, MAX_SYNC_PHOTOS);

  const config: GooglePhotosConfig = {
    ...cfg,
    pickedIds: Array.from(
      new Set([...(cfg.pickedIds ?? []), ...toSync.map((m) => m.id)])
    ),
    syncedMap: { ...(cfg.syncedMap ?? {}) },
    lastSyncAt: new Date().toISOString(),
  };
  let synced = 0;
  for (const meta of toSync) {
    // v46 — header Bearer EXIGÉ par les baseUrl du Picker API
    const data = await downloadGooglePhoto(meta, accessToken);
    const existingId = config.syncedMap?.[meta.id];
    if (existingId) {
      // Photo déjà copiée : mise à jour du contenu local
      const exists = await prisma.mediaItem.findFirst({
        where: { id: existingId, householdId },
        select: { id: true },
      });
      if (exists) {
        await prisma.mediaItem.update({
          where: { id: existingId },
          data: { data, size: Buffer.byteLength(data, "base64") },
        });
        synced++;
        continue;
      }
    }
    const created = await prisma.mediaItem.create({
      data: {
        householdId,
        name: meta.filename,
        mimeType: meta.mimeType,
        size: Buffer.byteLength(data, "base64"),
        data,
      },
      select: { id: true },
    });
    if (!config.syncedMap) config.syncedMap = {};
    config.syncedMap[meta.id] = created.id;
    synced++;
  }
  await saveGoogleConfig(householdId, config);
  return { synced };
}

/* ═══ GET — statut ═══ */
export async function GET(req: NextRequest) {
  try {
    const { householdId } = await requireHousehold();
    const house = await prisma.household.findUnique({
      where: { id: householdId },
      select: { settings: true },
    });
    const cfg = readGoogleConfig(house?.settings);
    const syncedCount = Object.keys(cfg.syncedMap ?? {}).length;
    // v44 — le scope stocké suffit à révéler une autorisation obsolète
    // (consentement sans le Picker) → bannière affichée sans attendre
    // l'erreur 403 de Google
    const storedScopesMissing =
      Boolean(cfg.grantedScopes) && !hasPickerScope(cfg.grantedScopes);
    return NextResponse.json({
      success: true,
      configured: isGooglePhotosConfigured(),
      connected: Boolean(cfg.refreshTokenEnc),
      email: cfg.email ?? null,
      pickedCount: (cfg.pickedIds ?? []).length,
      syncedCount,
      lastSyncAt: cfg.lastSyncAt ?? null,
      needsReconnect: Boolean(cfg.needsReconnect) || storedScopesMissing,
      redirectUri: redirectUri(req),
    });
  } catch (error) {
    return guardAuthError(error) ?? fail(500, "Erreur interne du serveur");
  }
}

/* ═══ POST — actions ═══ */
export async function POST(req: NextRequest) {
  try {
    const { householdId } = await requireHousehold();

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      body = {};
    }
    const action = typeof body.action === "string" ? body.action : "";
    const house = await prisma.household.findUnique({
      where: { id: householdId },
      select: { settings: true },
    });
    const cfg = readGoogleConfig(house?.settings);

    /* ── Démarrer OAuth : URL de consentement + state en cookie ── */
    if (action === "start-oauth") {
      if (!isGooglePhotosConfigured()) {
        return fail(
          400,
          "Google Photos non configuré côté serveur — ajoutez GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET"
        );
      }
      const state = `${householdId}.${randomUUID()}`;
      const jar = await cookies();
      jar.set("gp-state", state, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 600,
        path: "/",
      });
      return NextResponse.json({
        success: true,
        url: buildAuthUrl(redirectUri(req), state),
      });
    }

    /* ── Ouvrir le sélecteur Google (popup) ── */
    if (action === "open-picker") {
      if (!cfg.refreshTokenEnc) return fail(400, "Google Photos non connecté");
      const accessToken = await freshAccessTokenWithScopeGuard(householdId, cfg);
      const session = await createPickerSession(accessToken);
      // v43 : la session est mémorisée — la synchro (immédiate ou le
      // bouton « Synchroniser ») relit mediaItems.list par sessionId
      await saveGoogleConfig(householdId, { ...cfg, lastSessionId: session.sessionId });
      return NextResponse.json({ success: true, ...session });
    }

    /* ── Statut de session Picker ; PICKED → sync immédiate ── */
    if (action === "poll-picker") {
      const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!sessionId) return fail(400, "sessionId requis");
      if (!cfg.refreshTokenEnc) return fail(400, "Google Photos non connecté");
      const accessToken = await freshAccessTokenWithScopeGuard(householdId, cfg);
      const session = await pollPickerSession(accessToken, sessionId);
      if (session.state === "PICKED") {
        const updated: GooglePhotosConfig = {
          ...cfg,
          pickedIds: Array.from(new Set([...(cfg.pickedIds ?? []), ...session.pickedIds])),
          lastSessionId: sessionId,
        };
        await saveGoogleConfig(householdId, updated);
        // la synchro liste les items DE LA SESSION (même si la liste
        // d'ids du poll est tronquée — mediaItems.list est complet)
        const result = await syncPickedPhotos(householdId, updated);
        return NextResponse.json({
          success: true,
          status: "PICKED",
          pickedCount: session.pickedIds.length,
          synced: result.synced,
        });
      }
      if (session.state === "EXPIRED") {
        return NextResponse.json({
          success: true,
          status: "EXPIRED",
          error: "Sélection expirée — rouvrez le sélecteur Google",
        });
      }
      return NextResponse.json({ success: true, status: session.state });
    }

    /* ── Synchroniser maintenant (re-télécharge les photos choisies) ── */
    if (action === "sync") {
      const result = await syncPickedPhotos(householdId, cfg);
      return NextResponse.json({
        success: true,
        synced: result.synced,
        message: `${result.synced} photo${result.synced > 1 ? "s" : ""} synchronisée${result.synced > 1 ? "s" : ""} depuis Google Photos`,
      });
    }

    /* ── Déconnecter ── */
    if (action === "disconnect") {
      await saveGoogleConfig(householdId, null);
      return NextResponse.json({ success: true, message: "Google Photos déconnecté" });
    }

    return fail(400, "Action inconnue");
  } catch (error) {
    const authFail = guardAuthError(error);
    if (authFail) return authFail;
    console.error("[GooglePhotos] POST error:", error);
    // v44 — 403 Google « insufficient authentication scopes » (intercepté
    // dans les appels Picker) OU scope absent détecté avant l'appel :
    // réponse structurée + bannière « Réautoriser Google »
    if (error instanceof GoogleScopeMissingError) {
      return fail(403, SCOPE_MISSING_MESSAGE, "GOOGLE_SCOPE_MISSING");
    }
    // v45 — 403 Google « has not been used in project … it is disabled » :
    // Photos Picker API non activée dans le projet → code structuré +
    // lien d'activation direct (la carte affiche le bouton « Activer »)
    if (error instanceof GoogleApiDisabledError) {
      return NextResponse.json(
        {
          success: false,
          error: API_DISABLED_MESSAGE,
          code: "GOOGLE_API_DISABLED",
          enableUrl: error.enableUrl,
        },
        { status: 403 }
      );
    }
    const message = error instanceof Error ? error.message : "Erreur interne du serveur";
    return fail(500, message);
  }
}
