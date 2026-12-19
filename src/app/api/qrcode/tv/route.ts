import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";

/* ═══════════════════════════════════════════════════════════════
   QR CODE — Mode TV (cast QR)

   GET /api/qrcode/tv?url=<lien /tv encodé>
   → { svg } — SVG inline affiché dans le CastTvModal.
   Public (aucune donnée sensible : une URL YouTube/média du foyer).
   ═══════════════════════════════════════════════════════════════ */

export async function GET(request: NextRequest) {
  try {
    const url = request.nextUrl.searchParams.get("url") || "";
    if (!url || url.length > 600 || !url.startsWith("http")) {
      return NextResponse.json(
        { success: false, error: "URL invalide" },
        { status: 400 }
      );
    }
    const svg = await QRCode.toString(url, {
      type: "svg",
      margin: 1,
      width: 512,
      color: { dark: "#0a0712", light: "#ffffff" },
    });
    return NextResponse.json({ success: true, svg });
  } catch (error) {
    console.error("[QRCODE TV] error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
