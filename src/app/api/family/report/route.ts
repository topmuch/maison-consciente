import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getFamilyStats } from "@/lib/family-detection";
import { getAuthUser } from "@/lib/server-auth";

/* ═══════════════════════════════════════════════════════
   FAMILY REPORT API — Rapport hebdomadaire imprimable (PDF)

   GET /api/family/report?days=7
   Retourne une page HTML prête pour "Imprimer → Enregistrer en PDF"
   (même approche que les factures du projet).
   ═══════════════════════════════════════════════════════ */

export const dynamic = "force-dynamic";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const DAY_FR = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

export async function GET(req: NextRequest) {
  try {
    const { householdId } = await getAuthUser();
    const days = Math.min(Math.max(parseInt(req.nextUrl.searchParams.get("days") ?? "7", 10) || 7, 1), 30);

    const [household, members, stats, menu] = await Promise.all([
      prisma.household.findUnique({ where: { id: householdId }, select: { name: true } }),
      prisma.familyMember.findMany({
        where: { householdId, isActive: true },
        orderBy: { createdAt: "asc" },
        include: {
          memberScans: {
            where: { createdAt: { gte: new Date(Date.now() - days * 24 * 3600 * 1000) } },
            orderBy: { createdAt: "asc" },
            include: { zone: { select: { name: true } } },
          },
        },
      }),
      getFamilyStats(householdId, days),
      prisma.weeklyMenu.findMany({ where: { householdId }, orderBy: [{ dayOfWeek: "asc" }, { mealType: "asc" }] }),
    ]);

    const now = new Date();
    const rows = members
      .map((m) => {
        const byDay = new Map<string, number>();
        for (const s of m.memberScans) {
          const k = s.createdAt.toISOString().slice(0, 10);
          byDay.set(k, (byDay.get(k) ?? 0) + 1);
        }
        const dayRows = Array.from({ length: days })
          .map((_, i) => {
            const d = new Date(now);
            d.setDate(d.getDate() - (days - 1 - i));
            const k = d.toISOString().slice(0, 10);
            return `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:center;">${byDay.get(k) ?? "·"}</td>`;
          })
          .join("");
        return `<tr>
          <td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-weight:600;">${escapeHtml(m.name)}</td>
          <td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(m.role)}</td>
          ${dayRows}
          <td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:center;font-weight:700;">${m.memberScans.length}</td>
        </tr>`;
      })
      .join("");

    const menuRows = menu
      .map((slot) => {
        const meal = slot.mealType === "lunch" ? "Midi" : "Soir";
        return `<tr>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;">${DAY_FR[slot.dayOfWeek]}</td>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;">${meal}</td>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(slot.dishName)}</td>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(slot.mealTime)}</td>
        </tr>`;
      })
      .join("");

    const zoneRows = stats.scansPerZone
      .map(
        (z) => `<tr>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(z.zoneName)}</td>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;text-align:center;">${z.count}</td>
          <td style="padding:5px 10px;border-bottom:1px solid #e5e7eb;text-align:center;">${z.avgMinutesInRoom !== null ? `${z.avgMinutesInRoom} min` : "—"}</td>
        </tr>`,
      )
      .join("");

    const peakRows = stats.peakHours
      .map((p) => `<span style="display:inline-block;margin:2px 6px;padding:3px 10px;background:#0f766e;color:#fff;border-radius:999px;font-size:12px;">${String(p.hour).padStart(2, "0")}h — ${p.count} scans</span>`)
      .join(" ");

    const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Rapport familial hebdomadaire — ${escapeHtml(household?.name ?? "Foyer")}</title>
<style>
  @media print { .no-print { display: none; } }
  body { font-family: -apple-system, "Segoe UI", Roboto, sans-serif; color: #111827; margin: 40px auto; max-width: 780px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #6b7280; font-size: 13px; margin-bottom: 24px; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.08em; color: #0f766e; margin: 28px 0 10px; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th { background: #f0fdfa; color: #0f766e; text-align: left; padding: 6px 10px; border-bottom: 2px solid #99f6e4; }
  .print-btn { padding: 10px 20px; background: #0f766e; color: #fff; border: none; border-radius: 8px; font-size: 14px; cursor: pointer; margin-bottom: 20px; }
</style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">Imprimer / Enregistrer en PDF</button>
  <h1>Rapport familial hebdomadaire</h1>
  <p class="sub">${escapeHtml(household?.name ?? "Foyer")} — ${days} derniers jours · Généré le ${now.toLocaleDateString("fr-FR")} à ${now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} par Maellis</p>

  <h2>Scans par membre et par jour</h2>
  <table>
    <thead><tr>
      <th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Membre</th>
      <th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Rôle</th>
      ${Array.from({ length: days }).map((_, i) => {
        const d = new Date(now);
        d.setDate(d.getDate() - (days - 1 - i));
        return `<th style="padding:6px 10px;border-bottom:2px solid #99f6e4;text-align:center;">${d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}</th>`;
      }).join("")}
      <th style="padding:6px 10px;border-bottom:2px solid #99f6e4;text-align:center;">Total</th>
    </tr></thead>
    <tbody>${rows || '<tr><td colspan="9" style="padding:12px;color:#6b7280;">Aucun scan sur la période.</td></tr>'}</tbody>
  </table>

  <h2>Temps moyen par pièce</h2>
  <table>
    <thead><tr><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Pièce</th><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;text-align:center;">Scans</th><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;text-align:center;">Durée moyenne</th></tr></thead>
    <tbody>${zoneRows || '<tr><td colspan="3" style="padding:12px;color:#6b7280;">Aucune donnée.</td></tr>'}</tbody>
  </table>

  <h2>Heures de pointe</h2>
  <p>${peakRows || "Aucune donnée."}</p>

  <h2>Menu de la semaine enregistré</h2>
  <table>
    <thead><tr><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Jour</th><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Repas</th><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Plat</th><th style="padding:6px 10px;border-bottom:2px solid #99f6e4;">Heure</th></tr></thead>
    <tbody>${menuRows || '<tr><td colspan="4" style="padding:12px;color:#6b7280;">Menu non renseigné.</td></tr>'}</tbody>
  </table>

  <p style="margin-top:32px;color:#9ca3af;font-size:11px;">Document généré automatiquement par Maellis — Maison Consciente. Les scans de plus de 30 jours sont anonymisés automatiquement (RGPD).</p>
</body>
</html>`;

    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `inline; filename="rapport-familial-${now.toISOString().slice(0, 10)}.html"`,
      },
    });
  } catch (err) {
    if (err instanceof Error && (err.message === "UNAUTHORIZED" || err.message === "NO_HOUSEHOLD")) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 401 });
    }
    console.error("[FamilyReport] GET error:", err);
    return NextResponse.json({ success: false, error: "Erreur interne du serveur" }, { status: 500 });
  }
}
