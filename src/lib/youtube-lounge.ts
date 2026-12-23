/* ═══════════════════════════════════════════════════════════════
   YOUTUBE LOUNGE — pilote la vraie app YouTube sur la TV

   Le code à 12 chiffres affiché par l'app YouTube de la TV
   (Paramètres → « Associer avec un code TV ») est échangé contre
   un screenId + loungeToken via l'API officielle de pairing,
   puis les commandes (lire, pause, suivant, volume) sont envoyées
   par le protocole « lounge » — le même que l'app YouTube du
   téléphone.

   Protocole vérifié request par request (références : client
   Python « ytlounge » et docs reverse-engineering « youtube-lounge-docs ») :

   1. PAIRING
      POST https://www.youtube.com/api/lounge/pairing/get_screen
      body: pairing_code=<12 chiffres>
      → { "screen": { screenId, loungeToken, name } }
      (code inconnu/expiré → HTTP 404)

   2. SESSION (bind) — UNE session vivante par TV, maintenue ouverte :
      POST https://www.youtube.com/api/lounge/bc/bind
        ?CVER=1&RID=1&VER=8&app=youtube-desktop&device=REMOTE_CONTROL
        &dtype=stream&mdx-version=2&pairing_type=manual&id=<deviceId>
        &loungeIdToken=<token>&name=<nom>&ui=1&v=2&force_group_engagement=1
      body: count=1&req0__sc=bind&req0_screenId=<screenId>
            &req0_deviceScreenId=<screenId>&req0_id=<deviceId>
            &req0_name=<nom>&req0_pairingType=manual
            &req0_capabilities=queuing,hfr,dsdtr,atp,audioQueue
      → le canal chunked reste OUVERT (c'est lui qui garde la session
        vivante côté TV) et livre les trames ["c", <SID>] et
        ["S", <gsessionid>] — mêmes trames que le flux d'événements.

   3. COMMANDES — sur la MÊME session, RID qui s'incrémente :
      POST .../bc/bind?CVER=1&RID=<2,3,4…>&VER=8&SID=<SID>
           &gsessionid=<gs>&loungeIdToken=<token>
      body: count=1&req0__sc=<commande>&req0_<champ>=<valeur>
      commandes : setPlaylist {currentIndex,currentTime,videoId,videoIds},
                  play, pause, nextVideo, previousVideo, setVolume {volume}

   V18.6 — FINI le re-bind par commande : chaque commande ouvrait une
   session neuve et le 2e bind REPLAÇAIT la session du 1er côté TV —
   le film envoyé (setPlaylist) était tué par la commande suivante et
   la TV restait sur « QRdomotik connecté » sans rien lire. Désormais
   le registre ci-dessous conserve la session ouverte par screenId
   (RID++ monotonique, expiration après 10 min d'inactivité, éviction
   immédiate si YouTube ferme le canal) et toute commande retente un
   bind neuf si la session est morte.

   Override test/dev : YOUTUBE_LOUNGE_BASE (défaut : API officielle).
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

const TIMEOUT_MS = 10_000;
const SESSION_IDLE_MS = 10 * 60 * 1000;

export interface LoungeScreen {
  screenId: string;
  loungeToken: string;
  name: string;
}

export type LoungeCommand = {
  name: "setPlaylist" | "play" | "pause" | "nextVideo" | "previousVideo" | "setVolume";
  fields?: Record<string, string>;
};

export class LoungeError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/* ── Réponses « chunked » du lounge : une suite de trames
      <longueur décimale>\n<JSON> — le JSON est [index, [nom, ...payload]] ── */

function parseFramesStrict(body: string): unknown[][] {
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

/* Variante tolérante pour le flux ouvert : rend null tant que la
   prochaine trame est incomplète (au lieu de lever). */
function parseFramesTolerant(body: string): unknown[][] | null {
  const messages: unknown[][] = [];
  let pos = 0;
  while (pos < body.length) {
    const newline = body.indexOf("\n", pos);
    if (newline === -1) return null;
    const lengthText = body.slice(pos, newline).trim();
    if (!lengthText) {
      pos = newline + 1;
      continue;
    }
    const length = parseInt(lengthText, 10);
    if (Number.isNaN(length)) return null;
    const start = newline + 1;
    if (start + length > body.length) return null;
    let frame: unknown;
    try {
      frame = JSON.parse(body.slice(start, start + length));
    } catch {
      return null;
    }
    if (!Array.isArray(frame)) return null;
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

function extractSessionIds(messages: unknown[][]): { sid: string; gsessionid: string } {
  const c = findEvent(messages, "c");
  const s = findEvent(messages, "S");
  if (!c || typeof c[1] !== "string" || !c[1]) {
    throw new Error("SID absent");
  }
  if (!s || typeof s[1] !== "string" || !s[1]) {
    throw new Error("gsessionid absent");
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

/* ═══ 2. Registre de sessions — une connexion ouverte par TV ═══
   La session lounge n'existe que tant que le canal du bind reste
   ouvert : on conserve donc le Reader du flux d'événements et on
   réutilise SID/gsessionid pour toutes les commandes suivantes. */

interface LoungeSession {
  screenId: string;
  loungeToken: string;
  sid: string;
  gsessionid: string;
  nextRid: number;
  controller: AbortController;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

const sessions = new Map<string, LoungeSession>();
const opening = new Map<string, Promise<LoungeSession>>();

function evictSession(screenId: string): void {
  const session = sessions.get(screenId);
  if (!session) return;
  sessions.delete(screenId);
  if (session.idleTimer) clearTimeout(session.idleTimer);
  try {
    session.controller.abort();
  } catch {
    /* déjà interrompue */
  }
}

function scheduleIdleEviction(session: LoungeSession): void {
  if (session.idleTimer) clearTimeout(session.idleTimer);
  session.idleTimer = setTimeout(() => evictSession(session.screenId), SESSION_IDLE_MS);
}

/* Lit les trames initiales du flux ouvert jusqu'à obtenir SID +
   gsessionid, SANS consommer la suite (le Reader est repris par le
   surveillant de fin de flux). */
async function readInitialFrames(
  res: Response,
): Promise<{ sid: string; gsessionid: string; reader: ReadableStreamDefaultReader<Uint8Array> }> {
  const reader = res.body?.getReader();
  if (!reader) throw new LoungeError("Session YouTube impossible (flux illisible)", 502);
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    let value: Uint8Array | undefined;
    let done = false;
    try {
      const step = await reader.read();
      value = step.value;
      done = step.done;
    } catch {
      break; // flux interrompu
    }
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const messages = parseFramesTolerant(buffer);
    if (messages) {
      try {
        const ids = extractSessionIds(messages);
        return { ...ids, reader };
      } catch {
        /* trames c/S pas encore arrivées → lire la suite */
      }
    }
  }
  try {
    await reader.cancel();
  } catch {
    /* déjà fermé */
  }
  throw new LoungeError("Session YouTube impossible (réponse bind incomplète)", 502);
}

/* Le canal du bind doit rester ouvert : si YouTube le ferme, la
   session n'est plus utilisable → éviction immédiate (la prochaine
   commande refera un bind neuf). */
async function watchStreamEnd(
  session: LoungeSession,
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<void> {
  try {
    for (;;) {
      const { done } = await reader.read();
      if (done) break;
      /* événements du lounge (nowPlaying…) — volontairement ignorés */
    }
  } catch {
    return; // abort volontaire (expiration/éviction) — rien à faire
  }
  evictSession(session.screenId);
}

async function doOpenSession(screen: LoungeScreen): Promise<LoungeSession> {
  const deviceId = crypto.randomUUID();
  const controller = new AbortController();

  const params = new URLSearchParams({
    CVER: "1",
    RID: "1",
    VER: "8",
    app: "youtube-desktop",
    device: "REMOTE_CONTROL",
    dtype: "stream",
    force_group_engagement: "1",
    id: deviceId,
    loungeIdToken: screen.loungeToken,
    "mdx-version": "2",
    name: "QRdomotik",
    pairing_type: "manual",
    ui: "1",
    v: "2",
  });
  const body = new URLSearchParams({
    count: "1",
    req0__sc: "bind",
    req0_capabilities: "queuing,hfr,dsdtr,atp,audioQueue",
    req0_deviceScreenId: screen.screenId,
    req0_id: deviceId,
    req0_name: "QRdomotik",
    req0_pairingType: "manual",
    req0_screenId: screen.screenId,
  });

  let res: Response;
  try {
    res = await fetch(`${BIND_URL}?${params.toString()}`, {
      method: "POST",
      headers: HEADERS,
      body: body.toString(),
      signal: controller.signal,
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

  let frames: Awaited<ReturnType<typeof readInitialFrames>>;
  try {
    frames = await readInitialFrames(res);
  } catch (error) {
    try {
      controller.abort();
    } catch {
      /* déjà fait */
    }
    throw error;
  }

  const session: LoungeSession = {
    screenId: screen.screenId,
    loungeToken: screen.loungeToken,
    sid: frames.sid,
    gsessionid: frames.gsessionid,
    nextRid: 2,
    controller,
    idleTimer: null,
  };
  sessions.set(session.screenId, session);
  scheduleIdleEviction(session);
  void watchStreamEnd(session, frames.reader);
  return session;
}

async function openSession(screen: LoungeScreen): Promise<LoungeSession> {
  const existing = sessions.get(screen.screenId);
  if (existing) return existing;
  const inFlight = opening.get(screen.screenId);
  if (inFlight) return inFlight;
  const promise = doOpenSession(screen).finally(() => opening.delete(screen.screenId));
  opening.set(screen.screenId, promise);
  return promise;
}

/* ── 3. Commande sur la session ouverte (RID incrémental) ── */
async function postCommand(session: LoungeSession, command: LoungeCommand): Promise<void> {
  const params = new URLSearchParams({
    CVER: "1",
    RID: String(session.nextRid++),
    VER: "8",
    SID: session.sid,
    gsessionid: session.gsessionid,
    loungeIdToken: session.loungeToken,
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
      signal: session.controller.signal,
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
  /* La réponse de commande se termine normalement d'elle-même ; on la
     draine avec un garde-fou temps pour ne jamais bloquer la session. */
  await Promise.race([
    res.text().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 6000)),
  ]);
  try {
    await res.body?.cancel();
  } catch {
    /* corps déjà terminé */
  }
}

/* API publique : envoie une commande en réutilisant la session
   vivante de la TV (bind automatique à la première utilisation, et
   re-bind + nouvel essai si la session s'est morte entre-temps). */
export async function sendLoungeCommand(
  screen: LoungeScreen,
  command: LoungeCommand,
): Promise<void> {
  const first = await openSession(screen);
  try {
    await postCommand(first, command);
    scheduleIdleEviction(first);
    return;
  } catch {
    /* session morte ou réseau capricieux → bind neuf + 1 nouvel essai */
    evictSession(first.screenId);
  }
  const second = await openSession(screen);
  await postCommand(second, command);
  scheduleIdleEviction(second);
}
