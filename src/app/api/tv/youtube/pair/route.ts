import { NextRequest, NextResponse } from "next/server";
import { LoungeError, pairWithCode } from "@/lib/youtube-lounge";

/* ═══════════════════════════════════════════════════════════════
   YOUTUBE TV — pairing par le code affiché sur la TV

   POST /api/tv/youtube/pair  { code, connectedBy? }
   → { success, screenId, loungeToken, screenName }

   Le téléphone tape les 12 chiffres affichés par l'app YouTube de
   la TV (Paramètres → « Associer avec un code TV »). Le serveur les
   échange contre un screenId + loungeToken via l'API de pairing
   YouTube — le téléphone devient la télécommande officielle.

   Autorisation : le code à usage unique EST l'autorisation (comme
   /api/tv/pairing/*). Pas de stockage : le client conserve les
   identifiants de session le temps de la modale.
   ═══════════════════════════════════════════════════════════════ */

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      code?: string;
      connectedBy?: string;
    };

    const code = (body.code || "").trim();
    if (!code) {
      return NextResponse.json(
        { success: false, error: "Code TV requis" },
        { status: 400 },
      );
    }

    const screen = await pairWithCode(code);
    return NextResponse.json({
      success: true,
      screenId: screen.screenId,
      loungeToken: screen.loungeToken,
      screenName: screen.name,
    });
  } catch (error) {
    if (error instanceof LoungeError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: error.status },
      );
    }
    console.error("[TV YOUTUBE] pair error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne" },
      { status: 500 },
    );
  }
}
