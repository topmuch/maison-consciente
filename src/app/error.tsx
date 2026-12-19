'use client';

/* ═══════════════════════════════════════════════════════
   ERROR BOUNDARY (route-level) — écran d'erreur français
   avec bouton « Réessayer », remplace la page blanche.
   ═══════════════════════════════════════════════════════ */

import { useEffect } from 'react';
import { RefreshCw } from 'lucide-react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Les erreurs de chunks (redéploiement) se réparent par un reload complet
    const msg = `${error?.message || ''} ${error?.stack || ''}`;
    if (
      /ChunkLoadError|dynamically imported module|Loading chunk|Failed to fetch dynamically/i.test(msg) &&
      typeof window !== 'undefined'
    ) {
      const key = 'mc-chunk-reload-attempt';
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl border border-[#ff6b4a]/25 bg-[#ff6b4a]/[0.05] p-7 text-center backdrop-blur">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff6b4a]/15">
          <RefreshCw className="h-7 w-7 text-[#ff6b4a]" />
        </div>
        <h1 className="mb-2 text-lg font-semibold text-white">Oups, un accroc</h1>
        <p className="mb-6 text-sm leading-relaxed text-white/60">
          Cette partie de Maellis n&apos;a pas pu s&apos;afficher. Réessayez — si le problème
          persiste, recharger la page (F5) remet tout en ordre.
        </p>
        <button
          onClick={reset}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff6b4a]/15 text-sm font-semibold text-[#ff8a6b] transition-colors hover:bg-[#ff6b4a]/25"
        >
          <RefreshCw className="h-4 w-4" />
          Réessayer
        </button>
        {error?.digest && (
          <p className="mt-4 text-[11px] text-white/30">Réf. {error.digest}</p>
        )}
      </div>
    </div>
  );
}
