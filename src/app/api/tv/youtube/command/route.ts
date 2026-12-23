import { NextRequest, NextResponse } from "next/server";
import { LoungeError, sendLoungeCommand } from "@/lib/youtube-lounge";

/* ═══════════════════════════════════════════════════════════════
   YOUTUBE TV — télécommande (protocole lounge, sans état)

   POST /api/tv/youtube/command
   {
     screenId, loungeToken,          // session obtenue par /api/tv/youtube/pair
     command: "setPlaylist" | "play" | "pause" | "next" | "previous"
            | "stopVideo" | "setVolume",
     videoId?, videoIds?,            // setPlaylist
     currentIndex?, currentTime?,    // setPlaylist
     volume?                         // setVolume 0-100
   }
   → { success }

   Chaque commande ouvre une session lounge fraîche (bind ytcast :
   les sessions lounge se désynchronisent au bout de ~30 s, le
   re-bind à chaque action est la stratégie prouvée — casttube et
   ytcast font exactement cela ; vérifié sur écran émulé : bind →
   remoteConnected → setPlaylist délivré). Noms de commandes =
   vrais noms wire (next/previous, PAS nextVideo/previousVideo).
   Le loungeToken EST l'autorisation (comme le token de pairing
   local).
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
  "next",
  "previous",
  "stopVideo",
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
        name: command as "setPlaylist" | "play" | "pause" | "next" | "previous" | "stopVideo" | "setVolume",
        fields,
      },
    );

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
