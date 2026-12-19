'use client';

/* ═══════════════════════════════════════════════════════
   GLOBAL ERROR — dernière barrière avant la page blanche.

   Cas « Application error » après un redéploiement : un onglet
   ouvert sur l'ancienne version demande un chunk JS supprimé
   (ChunkLoadError). On recharge UNE FOIS automatiquement — le
   service worker v4 et le serveur servent alors la nouvelle
   version complète. Garde-fou sessionStorage contre les boucles.
   ═══════════════════════════════════════════════════════ */

import { useEffect } from 'react';

const RELOAD_KEY = 'mc-chunk-reload-attempt';

function isChunkError(error: Error & { digest?: string }): boolean {
  const msg = `${error?.message || ''} ${error?.stack || ''}`;
  return /ChunkLoadError|dynamically imported module|Loading chunk|Failed to fetch dynamically|error loading chunk|Importing a module script failed/i.test(
    msg,
  );
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (isChunkError(error) && typeof window !== 'undefined') {
      const last = window.sessionStorage.getItem(RELOAD_KEY);
      // Rechargement unique : si l'erreur persiste après reload, ce n'est
      // pas un problème de cache de déploiement — on n'boucle pas.
      if (!last || Date.now() - Number(last) > 10_000) {
        window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
        window.location.reload();
      }
    }
  }, [error]);

  const handleReload = () => {
    window.sessionStorage.removeItem(RELOAD_KEY);
    window.location.reload();
  };

  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(180deg, #14101f 0%, #1a1330 45%, #120e1c 100%)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '1.5rem',
        }}
      >
        <div
          style={{
            maxWidth: '26rem',
            width: '100%',
            textAlign: 'center',
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '1.5rem',
            padding: '2.25rem 1.75rem',
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              margin: '0 auto 1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 18,
              background: 'rgba(255,107,74,0.15)',
              fontSize: 28,
            }}
          >
            ⚡
          </div>
          <h1 style={{ color: '#e2e8f0', fontSize: 19, fontWeight: 700, margin: '0 0 0.6rem' }}>
            Maellis a perdu le fil
          </h1>
          <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: 14, lineHeight: 1.65, margin: '0 0 1.5rem' }}>
            Une erreur technique est survenue. Elle vient généralement d&apos;une mise à jour
            de l&apos;application — un rechargement suffit à tout remettre en ordre.
          </p>
          <button
            onClick={handleReload}
            style={{
              width: '100%',
              height: 46,
              borderRadius: 12,
              border: 'none',
              background: '#00e5d0',
              color: '#04201c',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Recharger Maellis
          </button>
          <button
            onClick={reset}
            style={{
              width: '100%',
              height: 46,
              marginTop: 10,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'transparent',
              color: 'rgba(255,255,255,0.7)',
              fontWeight: 500,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Réessayer sans recharger
          </button>
          <p style={{ color: 'rgba(255,255,255,0.3)', fontSize: 11, marginTop: '1.25rem', marginBottom: 0 }}>
            {error?.digest ? `Réf. ${error.digest}` : 'Maellis — L\'Assistant Intelligent'}
          </p>
        </div>
      </body>
    </html>
  );
}
