import { NextRequest, NextResponse } from "next/server";
import { LoungeError, sendLoungeCommand } from "@/lib/youtube-lounge";

/* ═══════════════════════════════════════════════════════════════
   YOUTUBE TV — télécommande (protocole lounge, sans état)

   POST /api/tv/youtube/command
   {
     screenId, loungeToken,          // session obtenue par /api/tv/youtube/pair
     command: "setPlaylist" | "play" | "pause" | "nextVideo"
            | "previousVideo" | "setVolume",
     videoId?, videoIds?,            // setPlaylist
     currentIndex?, currentTime?,    // setPlaylist
     volume?                         // setVolume 0-100
   }
   → { success }

   Chaque commande part sur la session lounge VIVANTE de la TV (une
   seule connexion ouverte par screenId, maintenue par le registre du
   lib — bind RID=1 puis RID 2,3,4… sur le même SID/gsessionid). Si la
   session est morte, un bind neuf est refait automatiquement. Le
   loungeToken EST l'autorisation (comme le token de pairing local).
   ═══════════════════════════════════════════════════════════════ */

type CommandBody = {
  screenId?: string;
  loungeToken?: string;
  command?: string;
  videoId?: string;
  videoIds?: string[];
  currentIndex?: number;
  currentTime?: number;
  volume?: number;
};

const COMMAND_NAMES = new Set([
  "setPlaylist",
  "play",
  "pause",
  "nextVideo",
  "previousVideo",
  "setVolume",
]);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as CommandBody;

    const screenId = (body.screenId || "").trim();
    const loungeToken = (body.loungeToken || "").trim();
    const command = (body.command || "").trim();

    if (!screenId || !loungeToken) {
      return NextResponse.json(
        { success: false, error: "Session TV absente — reconnectez la TV" },
        { status: 400 },
      );
    }
    if (!COMMAND_NAMES.has(command)) {
      return NextResponse.json(
        { success: false, error: "Commande inconnue" },
        { status: 400 },
      );
    }

    let fields: Record<string, string> = {};
    if (command === "setPlaylist") {
      const ids = [body.videoId, ...(body.videoIds ?? [])]
        .map((v) => (v || "").trim())
        .filter(Boolean);
      if (ids.length === 0) {
        return NextResponse.json(
          { success: false, error: "Aucune vidéo à lire" },
          { status: 400 },
        );
      }
      const currentIndex = Math.max(0, Math.min(ids.length - 1, Number(body.currentIndex ?? 0) || 0));
      const currentTime = Math.max(0, Number(body.currentTime ?? 0) || 0);
      fields = {
        currentIndex: String(currentIndex),
        currentTime: String(currentTime),
        videoId: ids[currentIndex],
        videoIds: ids.join(","),
      };
    } else if (command === "setVolume") {
      const volume = Math.max(0, Math.min(100, Math.round(Number(body.volume ?? 50))));
      fields = { volume: String(volume) };
    }

    await sendLoungeCommand(
      { screenId, loungeToken, name: "YouTube on TV" },
      {
        name: command as "setPlaylist" | "play" | "pause" | "nextVideo" | "previousVideo" | "setVolume",
        fields,
      },
    );

    /* setPlaylist ajoute le film à la file mais certaines TV attendent
       le « go » explicite : un play immédiat sur la MÊME session (le
       registre du lib réutilise SID/gsessionid, RID suivant) lance la
       lecture — no-op si elle a déjà démarré. Best effort : si le play
       échoue, la playlist reste en place. */
    if (command === "setPlaylist") {
      try {
        await sendLoungeCommand({ screenId, loungeToken, name: "YouTube on TV" }, { name: "play" });
      } catch {
        /* la playlist est déjà en place */
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof LoungeError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    console.error("[TV YOUTUBE] command error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne" },
      { status: 500 },
    );
  }
}
