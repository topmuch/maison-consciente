'use client';

/* ═══════════════════════════════════════════════════════════════
   BADGE QRDOMOTIK AU CENTRE DES QR CODES

   Harmonisation de la marque : tous les QR de l'app (zones, QR
   Maison, QR invité, QR femme de ménage, export lot, QR Logo)
   portent le logo QRdomotik au centre — à la place de l'ancien
   rond « MC ».

   Le badge = le logo landing aplati sur blanc
   (public/landing/qrdomotik-logo.png, 528x260) dessiné dans un
   cartouche blanc arrondi qui détache le code. Surface couverte
   ~6% du QR — largement tolérée par la correction d'erreur
   niveau H (30%) utilisée partout.

   Deux usages :
   • <QrBadge widthPx={…} /> — overlay React absolu centré sur le
     QR affiché à l'écran (parent en `relative`) ;
   • drawQrBadge(ctx, img, cx, cy, widthPx) — dessin canvas pour
     les exports PNG/PDF haute résolution (img chargée via
     loadQrBadge()).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';

export const QR_BADGE_SRC = '/landing/qrdomotik-logo.png';

/* Ratio hauteur/largeur du PNG badge (260/528) */
export const QR_BADGE_RATIO = 260 / 528;

/* Charge le PNG badge une fois pour toutes (cache navigateur). */
export function loadQrBadge(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = QR_BADGE_SRC;
  });
}

/* Dessin canvas (exports) : cartouche blanc arrondi + logo. */
export function drawQrBadge(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  cx: number,
  cy: number,
  widthPx: number,
) {
  const heightPx = widthPx * QR_BADGE_RATIO;
  /* Cartouche blanc arrondi légèrement plus grand que le logo :
     supprime proprement les modules sous le badge et détache le code. */
  const padX = widthPx * 0.10;
  const padY = heightPx * 0.42;
  const bw = widthPx + padX * 2;
  const bh = heightPx + padY * 2;
  const r = Math.min(bw, bh) * 0.22;
  ctx.save();
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(cx - bw / 2, cy - bh / 2, bw, bh, r);
  } else {
    ctx.rect(cx - bw / 2, cy - bh / 2, bw, bh);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  if (img) {
    ctx.drawImage(img, cx - widthPx / 2, cy - heightPx / 2, widthPx, heightPx);
  }
}

/* Overlay écran : logo centré sur le QR (parent `relative`). */
export function QrBadge({
  widthPx,
  className = '',
}: {
  widthPx: number;
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <img
      src={QR_BADGE_SRC}
      alt="QRdomotik"
      aria-hidden
      draggable={false}
      className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${className}`}
      style={{ width: widthPx, height: Math.round(widthPx * QR_BADGE_RATIO) }}
    />
  );
}
