import { NextRequest, NextResponse } from "next/server";
import { db } from "@/core/db";
import { requireHousehold } from "@/core/auth/guards";
import { getSession } from "@/core/auth/lucia";
import QRCode from "qrcode";
import crypto from "crypto";

/* ═══════════════════════════════════════════════════════
   QR MAISON API — QR "hub" unique par foyer

   Le QRcode Maison liste toutes les zones du foyer :
   au scan, la page publique /maison/{maisonCode} permet
   de naviguer zone par zone (idéal pour un chevalet de table).

   GET /api/qrcode/maison
     → { success, svg, url, maisonCode, zoneCount }
     Génère maisonCode à la première demande si absent.
   ═══════════════════════════════════════════════════════ */

function resolveOrigin(request: Request): string {
  const headers = request.headers;
  const proto =
    headers.get("x-forwarded-proto") ||
    (headers.get("x-forwarded-ssl") === "on" ? "https" : null) ||
    (process.env.NODE_ENV === "production" ? "https" : "http");
  const host =
    headers.get("x-forwarded-host") ||
    headers.get("host") ||
    "localhost:3000";
  return `${proto}://${host}`;
}

function generateMaisonCode(): string {
  // Ex: "maison-x7k2p9q3" — court, lisible, non devinable
  return `maison-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

/* ── Self-heal : garantit la colonne Household.maisonCode ──
   En production, si `prisma db push` n'a pas pu s'exécuter au
   démarrage du conteneur (volume persistant avec drift, lock,
   npx indisponible...), la colonne manque → Prisma 500.
   Ce fallback ajoute la colonne à la demande (SQLite: une seule
   exécution par process, résultat mis en cache). */
let maisonColumnReady: Promise<boolean> | null = null;

function ensureMaisonCodeColumn(): Promise<boolean> {
  if (!maisonColumnReady) {
    maisonColumnReady = (async () => {
      try {
        await db.$queryRawUnsafe(`SELECT maisonCode FROM Household LIMIT 1`);
        return true;
      } catch {
        try {
          await db.$executeRawUnsafe(
            `ALTER TABLE Household ADD COLUMN maisonCode TEXT`
          );
          console.info("[QR Maison] colonne Household.maisonCode ajoutée (self-heal)");
          return true;
        } catch (alterError) {
          console.error("[QR Maison] self-heal ALTER TABLE failed:", alterError);
          return false;
        }
      }
    })();
  }
  return maisonColumnReady;
}

export async function GET(request: NextRequest) {
  try {
    // Auth via requireHousehold (guard) + session fallback
    let householdId: string | null = null;
    try {
      const guard = await requireHousehold();
      householdId = guard.householdId ?? null;
    } catch {
      const { user } = await getSession();
      householdId = (user?.householdId as string) ?? null;
    }

    if (!householdId) {
      return NextResponse.json(
        { success: false, error: "Non authentifié" },
        { status: 401 }
      );
    }

    // Garantir que la colonne existe avant toute requête la ciblant
    const columnOk = await ensureMaisonCodeColumn();
    if (!columnOk) {
      return NextResponse.json(
        { success: false, error: "Base de données non synchronisée (maisonCode)" },
        { status: 503 }
      );
    }

    const household = await db.household.findUnique({
      where: { id: householdId },
      select: {
        id: true,
        name: true,
        maisonCode: true,
        _count: { select: { zones: true } },
      },
    });

    if (!household) {
      return NextResponse.json(
        { success: false, error: "Foyer introuvable" },
        { status: 404 }
      );
    }

    // Créer le code maison à la première demande
    let maisonCode = household.maisonCode;
    if (!maisonCode) {
      maisonCode = generateMaisonCode();
      await db.household.update({
        where: { id: householdId },
        data: { maisonCode },
      });
    }

    const origin = resolveOrigin(request);
    const maisonUrl = `${origin}/maison/${maisonCode}`;

    const svgString = await QRCode.toString(maisonUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      errorCorrectionLevel: "H",
      color: {
        dark: "#04201c",
        light: "#ffffff",
      },
    });

    return NextResponse.json({
      success: true,
      svg: svgString,
      url: maisonUrl,
      maisonCode,
      householdName: household.name,
      zoneCount: household._count.zones,
    });
  } catch (error) {
    console.error("[QR Maison] error:", error);
    return NextResponse.json(
      { success: false, error: "Erreur interne du serveur" },
      { status: 500 }
    );
  }
}
