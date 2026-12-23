/* ═══════════════════════════════════════════════════════════════
   YOUTUBE LOUNGE — pilote la vraie app YouTube sur la TV

   Le code à 12 chiffres affiché par l'app YouTube de la TV
   (Paramètres → « Associer avec un code TV ») est échangé contre
   un screenId + loungeToken via l'API officielle de pairing,
   puis les commandes (lire, pause, suivant, volume) sont envoyées
   par le protocole « lounge » (Google BrowserChannel).

   V18.7 — implémentation alignée SUR LES PREUVES WIRE-LEVEL, pas
   sur une théorie. Vérifié empiriquement le 2026-12-23 avec un
   écran émulé conforme au protocole décembre 2026 (meetube-tv) :
   pairing → remoteConnected → setPlaylist délivré à l'écran.

   Sources (vérifiées request par request) :
   • docs wire-level dérivées de ytcast (Go maintenu), casttube,
     plaincast, pychromecast — pattern PROUVÉ : bind vide sans
     dtype=stream, session fraîche par commande (les sessions
     lounge « se désynchronisent » au bout de ~30 s : re-binder
     règle tout, casttube/ytcast le font à chaque action) ;
   • meetube-tv + tubecast — côté écran : vrais noms de commandes
     (next/previous/pause/play/stopVideo/seekTo/setVolume).

   ⚠️ Décembre 2026 : YouTube exige maintenant un screenIdSecret
   côté ÉCRAN (403 « Invalid or missing screen id secret. » sans
   lui). Côté SENDER, rien ne change : le pairing par code et le
   bind REMOTE_CONTROL passent sans secret (prouvé sur écran
   émulé conforme).

   1. PAIRING
      POST https://www.youtube.com/api/lounge/pairing/get_screen
      body: pairing_code=<12 chiffres>
      → { "screen": { screenId, loungeToken, name } }
      (code inconnu/expiré → HTTP 404)

   2. BIND (ytcast, exact)
      POST /api/lounge/bc/bind?CVER=1&RID=1&VER=8&app=youtube-desktop
        &device=REMOTE_CONTROL&id=<deviceId>&loungeIdToken=<token>&name=<nom>
      body vide → réponse terminée contenant les trames
      ["c", <SID>] et ["S", <gsessionid>] (format <longueur>\n<JSON>)

   3. COMMANDE (RID=2 puis sessions suivantes)
      POST /bc/bind?CVER=1&RID=2&VER=8&SID=<SID>&gsessionid=<gs>
          &loungeIdToken=<token>
      body: count=1&req0__sc=<commande>&req0_<champ>=<valeur>
      commandes : setPlaylist {currentIndex,currentTime,videoId,videoIds},
                  play, pause, next, previous, stopVideo,
                  seekTo {newTime}, setVolume {volume}

   Override test/dev : YOUTUBE_LOUNGE_BASE (défaut : API officielle).
   Debug wire : LOUNGE_DEBUG=1 (visible dans les logs du conteneur).
   ═══════════════════════════════════════════════════════════════ */

const BASE_URL = (process.env.YOUTUBE_LOUNGE_BASE || "https://www.youtube.com/api/lounge").replace(
  /\/+$/,
  "",
);
const BIND_URL = `${BASE_URL}/bc/bind`;
const GET_SCREEN_URL = `${BASE_URL}/pairing/get_screen`;

/* En-têtes miroir du trafic d'un onglet youtube.com (l'API refuse
   certains clients nus — un navigateur standard passe toujours) */
const HEADERS: Record<string, string> = {
  Origin: "https://www.youtube.com",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

const TIMEOUT_MS = 30_000;
const DEBUG = process.env.LOUNGE_DEBUG === "1";

/* Identité du remote, stable par instance de serveur (ce que la TV
   liste comme appareil connecté). */
const DEVICE_ID = `qrdomotik-${crypto.randomUUID().slice(0, 8)}`;

export interface LoungeScreen {
  screenId: string;
  loungeToken: string;
  name: string;
}

export type LoungeCommand = {
  name: "setPlaylist" | "play" | "pause" | "next" | "previous" | "stopVideo" | "seekTo" | "setVolume";
  fields?: Record<string, string>;
};

export class LoungeError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function debugLog(scope: string, ...parts: unknown[]): void {
  if (DEBUG) {
    console.log(`[LOUNGE ${scope}]`, ...parts);
  }
}

/* ── Réponses « chunked » du bind : une suite de trames
      <longueur décimale>\n<JSON> — le JSON est [index, [nom, ...payload]] ── */

function parseFrames(body: string): unknown[][] {
  const messages: unknown[][] = [];
  let pos = 0;
  while (pos < body.length) {
    const newline = body.indexOf("\n", pos);
    if (newline === -1) throw new Error("Réponse bind malformée (longueur manquante)");
    const lengthText = body.slice(pos, newline).trim();
    if (!lengthText) {
      pos = newline + 1;
      continue;
    }
    const length = parseInt(lengthText, 10);
    if (Number.isNaN(length)) throw new Error("Réponse bind malformée (longueur invalide)");
    const start = newline + 1;
    const payload = body.slice(start, start + length);
    const frame = JSON.parse(payload) as unknown[];
    if (!Array.isArray(frame)) throw new Error("Réponse bind malformée (trame non tableau)");
    messages.push(frame);
    pos = start + length;
  }
  return messages;
}

/* Filet de sécurité (stratégie casttube) : si le framing strict
   échoue, on extrait SID/gsessionid par regex sur le brut. */
function sessionIdsFallback(body: string): { sid: string; gsessionid: string } {
  const sid = /"c","([^"]+)"/.exec(body)?.[1];
  const gsessionid = /"S","([^"]+)"\]/.exec(body)?.[1];
  if (!sid || !gsessionid) {
    throw new LoungeError("Session YouTube impossible (SID/gsessionid absents)", 502);
  }
  return { sid, gsessionid };
}

function extractSessionIds(body: string): { sid: string; gsessionid: string } {
  try {
    const messages = parseFrames(body);
    let sid: string | null = null;
    let gsessionid: string | null = null;
    for (const message of messages) {
      if (
        Array.isArray(message) &&
        message.length >= 2 &&
        Array.isArray(message[1]) &&
        (message[1] as unknown[]).length > 1
      ) {
        const event = message[1] as unknown[];
        if (event[0] === "c" && typeof event[1] === "string") sid = event[1];
        if (event[0] === "S" && typeof event[1] === "string") gsessionid = event[1];
      }
    }
    if (!sid || !gsessionid) throw new Error("c/S absents du framing");
    return { sid, gsessionid };
  } catch {
    return sessionIdsFallback(body);
  }
}

/* ── 1. Pairing : code TV à 12 chiffres → screenId + loungeToken ── */
export async function pairWithCode(rawCode: string): Promise<LoungeScreen> {
  const code = (rawCode || "").replace(/\D/g, "");
  if (code.length !== 12) {
    throw new LoungeError("Le code TV YouTube doit contenir 12 chiffres", 400);
  }

  let res: Response;
  try {
    res = await fetch(GET_SCREEN_URL, {
      method: "POST",
      headers: { ...HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ pairing_code: code }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new LoungeError("YouTube est injoignable — vérifiez la connexion du serveur", 502);
  }

  debugLog("pair", "status", res.status);

  if (!res.ok) {
    // 404 = code inconnu, expiré ou déjà consommé côté YouTube
    if (res.status === 404) {
      throw new LoungeError(
        "Code TV inconnu ou expiré — régénérez-le sur la TV (app YouTube → Paramètres → « Associer avec un code TV »)",
        404,
      );
    }
    throw new LoungeError(
      `Pairing YouTube refusé (HTTP ${res.status}) — réessayez dans un instant`,
      502,
    );
  }

  let screen: LoungeScreen;
  try {
    const json = (await res.json()) as {
      screen?: { screenId?: unknown; loungeToken?: unknown; name?: unknown };
    };
    const s = json.screen;
    if (!s || typeof s.screenId !== "string" || typeof s.loungeToken !== "string") {
      throw new Error("champs screen absents");
    }
    screen = {
      screenId: s.screenId,
      loungeToken: s.loungeToken,
      name: typeof s.name === "string" && s.name ? s.name : "YouTube on TV",
    };
  } catch {
    throw new LoungeError("Réponse de pairing YouTube inattendue", 502);
  }
  debugLog("pair", "screenId", screen.screenId);
  return screen;
}

/* ── 2. Bind (ytcast, exact) : session fraîche, réponse terminée ── */
async function bindSession(screen: LoungeScreen): Promise<{ sid: string; gsessionid: string }> {
  const params = new URLSearchParams({
    CVER: "1",
    RID: "1",
    VER: "8",
    app: "youtube-desktop",
    device: "REMOTE_CONTROL",
    id: DEVICE_ID,
    loungeIdToken: screen.loungeToken,
    name: "QRdomotik",
  });
  let res: Response;
  try {
    res = await fetch(`${BIND_URL}?${params.toString()}`, {
      method: "POST",
      headers: HEADERS,
      body: "",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new LoungeError("La TV ne répond pas (session YouTube interrompue)", 504);
  }
  debugLog("bind", "status", res.status);
  if (!res.ok) {
    // 401/403 : loungeToken refusé (expiré, TV dé-liée) → repasser par
    // le code ; 404/500 : session impossible → même issue.
    throw new LoungeError(
      "TV YouTube inaccessible — le code a expiré, reconnectez la TV",
      410,
    );
  }
  const body = await res.text();
  debugLog("bind", "body[:400]", body.slice(0, 400));
  const ids = extractSessionIds(body);
  debugLog("bind", "SID", ids.sid, "gsessionid", ids.gsessionid);
  return ids;
}

/* ── 3. Commande sur la session (ytcast, exact) ── */
async function postCommand(
  screen: LoungeScreen,
  session: { sid: string; gsessionid: string },
  command: LoungeCommand,
): Promise<void> {
  const params = new URLSearchParams({
    CVER: "1",
    RID: "2",
    VER: "8",
    SID: session.sid,
    gsessionid: session.gsessionid,
    loungeIdToken: screen.loungeToken,
  });
  const data = new URLSearchParams({ count: "1", req0__sc: command.name });
  for (const [key, value] of Object.entries(command.fields ?? {})) {
    data.set(`req0_${key}`, value);
  }

  let res: Response;
  try {
    res = await fetch(`${BIND_URL}?${params.toString()}`, {
      method: "POST",
      headers: { ...HEADERS, "Content-Type": "application/x-www-form-urlencoded" },
      body: data.toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new LoungeError("La TV n'a pas reçu la commande (réseau interrompu)", 504);
  }
  debugLog("command", command.name, "status", res.status);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    debugLog("command", command.name, "error body[:200]", body.slice(0, 200));
    // 400 Unknown SID / 404 : session morte → un re-bind règle tout
    // (stratégie casttube/ytcast : session fraîche à chaque action) ;
    // code interne 429 = « réessayez avec une session neuve ».
    if (res.status === 400 || res.status === 404) {
      throw new LoungeError("Session TV perdue", 429);
    }
    // 401/403/410/500 : le loungeToken lui-même est refusé → le
    // client devra refaire le pairing par code.
    throw new LoungeError(
      "TV YouTube inaccessible — la session a expiré, reconnectez la TV",
      410,
    );
  }
}

/* API publique : bind frais + commande, avec un nouvel essai (re-bind)
   si la session s'est perdue entre-temps — le loungeToken reste
   valide dans ce cas. Si c'est le token qui est refusé (410),
   l'erreur remonte au client qui efface la session mémorisée et
   redemande le code TV. */
export async function sendLoungeCommand(
  screen: LoungeScreen,
  command: LoungeCommand,
): Promise<void> {
  const session = await bindSession(screen);
  try {
    await postCommand(screen, session, command);
    return;
  } catch (error) {
    if (!(error instanceof LoungeError) || error.status !== 429) {
      throw error;
    }
    debugLog("command", command.name, "session perdue → re-bind + nouvel essai");
  }
  const fresh = await bindSession(screen);
  await postCommand(screen, fresh, command);
}
