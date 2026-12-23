import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/* ═══════════════════════════════════════════════════════════════
   TV PAIRING — commande téléphone → TV

   POST /api/tv/pairing/command  { token, command }
   command : { type: "video",  youtubeId, title }   lire une vidéo
             { type: "play" | "pause" | "next" | "stop" }
             { type: "volume", value: 0..100 }

   La file (colonne JSON `commands`) est consommée par la TV via
   GET /api/tv/pairing/status?token=…&consume=1. Seule une session
   CONNECTED accepte des commandes (la TV poll en permanence).
   ═══════════════════════════════════════════════════════════════ */

const MAX_COMMANDS = 20;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
      command?: { type?: string; youtubeId?: string; title?: string; value?: number };
    };
    const token = (body.token || "").trim();
    const cmd = body.command || {};
    if (!token || token.length > 80) {
      return NextResponse.json({ success: false, error: "Token requis" }, { status: 400 });
    }

    const validTypes = ["video", "play", "pause", "next", "volume", "stop"];
    if (!cmd.type || !validTypes.includes(cmd.type)) {
      return NextResponse.json({ success: false, error: "Commande inconnue" }, { status: 400 });
    }
    if (cmd.type === "video" && !(cmd.youtubeId || "").trim()) {
      return NextResponse.json({ success: false, error: "youtubeId requis" }, { status: 400 });
    }
    if (cmd.type === "volume") {
      const v = Number(cmd.value);
      if (!Number.isFinite(v) || v < 0 || v > 100) {
        return NextResponse.json({ success: false, error: "Volume 0-100 requis" }, { status: 400 });
      }
    }

    const pairing = await prisma.tvPairing.findUnique({
      where: { pairingToken: token },
      select: { status: true, commands: true },
    });
    if (!pairing) {
      return NextResponse.json({ success: false, error: "Session inconnue" }, { status: 404 });
    }
    if (pairing.status !== "CONNECTED") {
      return NextResponse.json(
        { success: false, error: "TV non connectée — scannez le QR de la TV d'abord" },
        { status: 409 }
      );
    }

    let queue: Array<Record<string, unknown>> = [];
    try {
      const parsed = JSON.parse(pairing.commands || "[]");
      if (Array.isArray(parsed)) queue = parsed;
    } catch {
      queue = [];
    }
    queue.push({
      type: cmd.type,
      ...(cmd.youtubeId ? { youtubeId: String(cmd.youtubeId).slice(0, 24) } : {}),
      ...(cmd.title ? { title: String(cmd.title).slice(0, 140) } : {}),
      ...(cmd.value !== undefined ? { value: Number(cmd.value) } : {}),
    });
    // File bornée : on abandonne les plus anciennes
    if (queue.length > MAX_COMMANDS) queue = queue.slice(queue.length - MAX_COMMANDS);

    await prisma.tvPairing.update({
      where: { pairingToken: token },
      data: { commands: JSON.stringify(queue) },
    });

    return NextResponse.json({ success: true, queueLength: queue.length });
  } catch (error) {
    console.error("[TV PAIRING] command error:", error);
    return NextResponse.json({ success: false, error: "Erreur interne" }, { status: 500 });
  }
}
