import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { requireHousehold } from "@/core/auth/guards";
import {
  isGooglePhotosConfigured,
  exchangeCode,
  GOOGLE_CONFIG_KEY,
} from "@/lib/google-photos";

/* ═══════════════════════════════════════════════════════════════
   GOOGLE PHOTOS (v41) — CALLBACK OAuth

   GET /api/photos/google/callback?code=…&state=…
     (URI de rappel enregistrée dans Google Cloud Console)

   1. Vérifie la session dashboard + le state anti-CSRF (cookie)
   2. Échange le code contre access_token + refresh_token (offline)
   3. Chiffre le refresh_token (AES-256, VAULT_AES_KEY) et le stocke
      dans Household.settings.googlePhotos
   4. Redirige vers /dashboard/media?google=connecté | ?google=erreur
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function redirectDone(origin: string, ok: boolean, message: string): NextResponse {
  const url = new URL("/dashboard/media", origin);
  url.searchParams.set("google", ok ? "connecte" : "erreur");
  if (!ok) url.searchParams.set("message", message.slice(0, 160));
  return NextResponse.redirect(url.toString());
}

export async function GET(req: NextRequest) {
  const origin = `${req.headers.get("x-forwarded-proto") ?? "https"}://${
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000"
  }`;

  try {
    // La connexion est réservée au foyer connecté (session dashboard)
    const { householdId } = await requireHousehold();

    if (!isGooglePhotosConfigured()) {
      return redirectDone(origin, false, "GOOGLE_CLIENT_ID/SECRET absents côté serveur");
    }

    const errorParam = req.nextUrl.searchParams.get("error");
    if (errorParam) {
      return redirectDone(origin, false, `Consentement refusé (${errorParam})`);
    }

    const code = req.nextUrl.searchParams.get("code");
    const state = req.nextUrl.searchParams.get("state");
    if (!code || !state) {
      return redirectDone(origin, false, "Paramètres OAuth manquants");
    }

    // Anti-CSRF : le state renvoyé par Google doit correspondre au cookie
    const jar = await cookies();
    const cookieState = jar.get("gp-state")?.value;
    if (!cookieState || cookieState !== state) {
      return redirectDone(origin, false, "Session OAuth expirée — réessayez");
    }
    const [stateHousehold] = state.split(".");
    if (stateHousehold !== householdId) {
      return redirectDone(origin, false, "Foyer OAuth invalide");
    }
    jar.delete("gp-state");

    // Échange du code (même redirect_uri que start-oauth)
    const proto = req.headers.get("x-forwarded-proto") ?? "https";
    const host =
      req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
    const redirectUri = `${proto}://${host}/api/photos/google/callback`;
    const tokens = await exchangeCode(code, redirectUri);
    if (!tokens.refreshToken) {
      return redirectDone(
        origin,
        false,
        "Google n'a pas renvoyé de refresh_token — révoquez l'accès puis reconnectez-vous"
      );
    }

    // Stocke le refresh token CHIFFRÉ dans Household.settings.googlePhotos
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
    const { encryptSecret } = await import("@/lib/aes-crypto");
    base[GOOGLE_CONFIG_KEY] = {
      refreshTokenEnc: encryptSecret(tokens.refreshToken),
      email: tokens.email ?? null,
      pickedIds: [],
      syncedMap: {},
    };
    await prisma.household.update({
      where: { id: householdId },
      data: { settings: JSON.stringify(base) },
    });

    return redirectDone(origin, true, "");
  } catch (error) {
    console.error("[GooglePhotos] callback error:", error);
    const message =
      error instanceof Error ? error.message : "Erreur interne du serveur";
    return redirectDone(origin, false, message);
  }
}
