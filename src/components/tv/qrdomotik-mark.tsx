/* ═══════════════════════════════════════════════════════════════
   MARQUE QRDOMOTIK — logo blanc centré pour les écrans TV
   (fond sombre #0b0817, logo blanc 472×204 asset dashboard)
   ═══════════════════════════════════════════════════════════════ */

export function QrdomotikMark({ className = '' }: { className?: string }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/qrdomotik-logo-white.png"
      alt="QRdomotik"
      className={className || 'h-14 w-auto'}
      draggable={false}
    />
  );
}
