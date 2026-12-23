/* ═══════════════════════════════════════════════════════
   Ticket de caisse — Smart Shop Maellis
   Génération image PNG via <canvas> (aucune dépendance)
   + partage WhatsApp texte. Devise XOF (FCFA) par défaut.
   ═══════════════════════════════════════════════════════ */

export interface TicketLine {
  name: string;
  quantity: number;
  unitPriceCents: number;
}

export interface TicketData {
  /** Numéro de ticket affiché (ex. #2026-1221-1432) */
  ticketId: string;
  /** Nom du foyer (ex. Maison Diop) */
  householdName?: string | null;
  /** Nom de l'acheteur */
  buyerName?: string | null;
  /** Magasin */
  storeName?: string | null;
  lines: TicketLine[];
  totalCents: number;
  currency: 'XOF' | 'EUR';
  createdAt?: Date;
}

/** Numéro de ticket lisible : #2026-1221-1432 (date + heure) */
export function ticketNumber(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `#${d.getFullYear()}-${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function fmtMoney(cents: number, currency: 'XOF' | 'EUR'): string {
  if (currency === 'EUR') {
    return (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  }
  return `${Math.round(cents / 100).toLocaleString('fr-FR')} F`;
}

/* ── Rendu canvas du ticket ─────────────────────────────── */

const W = 640;
const MARGIN = 32;
const LINE_H = 58;

function drawDashedLine(ctx: CanvasRenderingContext2D, y: number): void {
  ctx.strokeStyle = '#111111';
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(MARGIN, y);
  ctx.lineTo(W - MARGIN, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

export function downloadTicketPNG(data: TicketData): void {
  if (typeof document === 'undefined') return;
  const created = data.createdAt ?? new Date();

  const lines = data.lines;
  const height = 260 + lines.length * LINE_H + 210;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Fond blanc + liseré teal subtil
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, height);
  ctx.fillStyle = '#22e3c0';
  ctx.fillRect(0, 0, W, 8);

  ctx.textBaseline = 'alphabetic';

  // En-tête
  ctx.fillStyle = '#07050f';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Trebuchet MS", Arial, sans-serif';
  ctx.fillText('MAELLIS SMART SHOP', W / 2, 64);
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = '#333333';
  ctx.fillText(data.householdName || 'Maison', W / 2, 92);

  // Infos ticket
  ctx.textAlign = 'left';
  ctx.font = '15px "Courier New", monospace';
  ctx.fillStyle = '#111111';
  const dateStr = created.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  let y = 140;
  ctx.fillText(`Ticket : ${data.ticketId}`, MARGIN, y);
  y += 22;
  ctx.fillText(`Date : ${dateStr}`, MARGIN, y);
  if (data.buyerName) {
    y += 22;
    ctx.fillText(`Acheteur : ${data.buyerName}`, MARGIN, y);
  }
  if (data.storeName) {
    y += 22;
    ctx.fillText(`Magasin : ${data.storeName}`, MARGIN, y);
  }

  y += 34;
  drawDashedLine(ctx, y);
  y += 34;
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('P R O D U I T S', MARGIN, y);

  // Lignes produits
  y += 34;
  ctx.font = '15px "Courier New", monospace';
  for (const line of lines) {
    const lineTotal = line.unitPriceCents * line.quantity;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 15px "Courier New", monospace';
    const name = line.name.length > 34 ? `${line.name.slice(0, 33)}…` : line.name;
    ctx.fillText(name, MARGIN, y);
    ctx.font = '14px "Courier New", monospace';
    ctx.fillStyle = '#444444';
    ctx.fillText(`${line.quantity} × ${fmtMoney(line.unitPriceCents, data.currency)}`, MARGIN + 16, y + 20);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#111111';
    ctx.font = 'bold 15px "Courier New", monospace';
    ctx.fillText(fmtMoney(lineTotal, data.currency), W - MARGIN, y + 20);
    y += LINE_H;
  }

  // Total
  drawDashedLine(ctx, y);
  y += 40;
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillStyle = '#07050f';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL :', MARGIN, y);
  ctx.textAlign = 'right';
  ctx.fillText(fmtMoney(data.totalCents, data.currency), W - MARGIN, y);

  y += 44;
  ctx.font = '14px Arial, sans-serif';
  ctx.fillStyle = '#333333';
  ctx.textAlign = 'left';
  ctx.fillText(`Articles : ${lines.length}`, MARGIN, y);

  // Pied
  y += 56;
  drawDashedLine(ctx, y);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#111111';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText('Merci pour votre achat !', W / 2, y + 34);
  ctx.fillStyle = '#666666';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText('Maellis · assistant domestique premium', W / 2, y + 58);

  // Téléchargement
  const link = document.createElement('a');
  link.download = `ticket-maellis-${data.ticketId.replace('#', '')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/* ── Partage WhatsApp ──────────────────────────────────── */

export function shareTicketWhatsApp(data: TicketData): void {
  const created = data.createdAt ?? new Date();
  const dateStr = created.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  const message = [
    '🧾 Ticket de courses — Maellis',
    '',
    `📅 ${dateStr}`,
    data.buyerName ? `👤 ${data.buyerName}` : null,
    data.storeName ? `🏪 ${data.storeName}` : null,
    '',
    ...data.lines.map(
      (l) => `• ${l.name} × ${l.quantity} = ${fmtMoney(l.unitPriceCents * l.quantity, data.currency)}`,
    ),
    '',
    `💰 TOTAL : ${fmtMoney(data.totalCents, data.currency)}`,
    '',
    '— Généré par Maellis Smart Shop',
  ]
    .filter((l) => l !== null)
    .join('\n');

  if (typeof window === 'undefined') return;
  window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank');
}
