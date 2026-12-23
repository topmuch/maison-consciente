/* ═══════════════════════════════════════════════════════════════
   YOUTUBE LOUNGE — pilote la vraie app YouTube sur la TV

   Le code à 12 chiffres affiché par l'app YouTube de la TV
   (Paramètres → « Associer avec un code TV ») est échangé contre
   un screenId + loungeToken via l'API officielle de pairing,
   puis les commandes (lire, pause, suivant, volume) sont envoyées
   par le protocole « lounge » (bind / RID) — le même que l'app
   YouTube du téléphone.

   Protocole vérifié request par request (références : client
   Python « ytlounge » et docs reverse-engineering « youtube-lounge-docs ») :

   1. PAIRING
      POST https://www.youtube.com/api/lounge/pairing/get_screen
      body: pairing_code=<12 chiffres>
      → { "screen": { screenId, loungeToken, expiration, name } }
      (code inconnu/expiré → HTTP 404)

   2. SESSION (bind) — ouverte à chaque commande, sans état :
      POST https://www.youtube.com/api/lounge/bc/bind
        ?CVER=1&RID=1&VER=8&app=youtube-desktop
        &device=REMOTE_CONTROL&id=<deviceId>&loungeIdToken=<token>&name=<nom>
      body vide → réponse « chunked » contenant les événements
      ["c", <SID>] et ["S", <gsessionid>]

   3. COMMANDE
      POST https://www.youtube.com/api/lounge/bc/bind
        ?CVER=1&RID=2&VER=8&SID=<SID>&gsessionid=<gs>&loungeIdToken=<token>
      body: count=1&req0__sc=<commande>&req0_<champ>=<valeur>
      commandes : setPlaylist {currentIndex,currentTime,videoId,videoIds},
                  play, pause, nextVideo, previousVideo, setVolume {volume}
   ═══════════════════════════════════════════════════════════════ */

const BASE_URL = "https://www.youtube.com/api/lounge";
const BIND_URL = `${BASE_URL}/bc/bind`;
const GET_SCREEN_URL = `${BASE_URL}/pairing/get_screen`;

/* En-têtes miroir du trafic d'un onglet youtube.com (l'API refuse
   certains clients nus — un navigateur standard passe toujours) */
const HEADERS: Record<string, string> = {
  Origin: "https://www.youtube.com",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

const TIMEOUT_MS = 10_000;

export interface LoungeScreen {
  screenId: string;
  loungeToken: string;
  name: string;
}

export type LoungeCommand = {
  name: "setPlaylist" | "play" | "pause" | "nextVideo" | "previousVideo" | "setVolume";
  fields?: Record<string, string>;
};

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

function findEvent(messages: unknown[][], name: string): unknown[] | null {
  for (const message of messages) {
    if (
      Array.isArray(message) &&
      message.length >= 2 &&
      Array.isArray(message[1]) &&
      (message[1] as unknown[]).length > 0 &&
      (message[1] as unknown[])[0] === name
    ) {
      return message[1] as unknown[];
    }
  }
  return null;
}

function sessionIds(messages: unknown[][]): { sid: string; gsessionid: string } {
  const c = findEvent(messages, "c");
  const s = findEvent(messages, "S");
  if (!c || typeof c[1] !== "string" || !c[1]) {
    throw new Error("Session YouTube impossible (SID absent de la réponse bind)");
  }
  if (!s || typeof s[1] !== "string" || !s[1]) {
    throw new Error("Session YouTube impossible (gsessionid absent de la réponse bind)");
  }
  return { sid: c[1], gsessionid: s[1] };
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
  return screen;
}

/* ── 2. Session : ouvre un canal (SID + gsessionid) vers la TV ── */
async function openSession(screen: LoungeScreen, deviceId: string) {
  const params = new URLSearchParams({
    CVER: "1",
    RID: "1",
    VER: "8",
    app: "youtube-desktop",
    device: "REMOTE_CONTROL",
    id: deviceId,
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
  if (!res.ok) {
    if (res.status === 401 || res.status === 404 || res.status === 500) {
      throw new LoungeError(
        "TV YouTube inaccessible — le code a expiré, reconnectez la TV",
        410,
      );
    }
    throw new LoungeError(`Session YouTube refusée (HTTP ${res.status})`, 502);
  }
  const body = await res.text();
  const messages = parseFrames(body);
  return sessionIds(messages);
}

/* ── 3. Commande : bind + envoi, sans état entre les appels ── */
export async function sendLoungeCommand(
  screen: LoungeScreen,
  command: LoungeCommand,
): Promise<void> {
  const deviceId = `qrdomotik-${Math.random().toString(36).slice(2, 10)}`;
  const { sid, gsessionid } = await openSession(screen, deviceId);

  const params = new URLSearchParams({
    CVER: "1",
    RID: "2",
    VER: "8",
    SID: sid,
    gsessionid,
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
  if (!res.ok) {
    if (res.status === 401 || res.status === 404 || res.status === 500) {
      throw new LoungeError(
        "TV YouTube inaccessible — la session a expiré, reconnectez la TV",
        410,
      );
    }
    throw new LoungeError(`Commande refusée par la TV (HTTP ${res.status})`, 502);
  }
}

export class LoungeError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
