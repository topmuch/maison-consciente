/* ═══════════════════════════════════════════════════════════════
   MODE TV — page plein écran pour téléviseurs connectés

   À ouvrir dans le NAVIGATEUR DE LA TV (Samsung « Internet »,
   LG, Android TV…) :
   • /tv?v=<youtubeId>&title=…     → vidéo YouTube plein écran
   • /tv?media=/api/media%3Fid%3D… → fichier du foyer (bibliothèque)
     (seuls les chemins locaux /api/media sont acceptés)

   Page SERVEUR : les paramètres sont lus côté serveur et passés
   en props au lecteur — l'HTML initial contient déjà le lecteur
   (aucun écran vide pendant l'hydratation sur les navigateurs TV).
   ═══════════════════════════════════════════════════════════════ */

import { TvPlayerClient } from '@/components/tv/tv-player-client';

export const dynamic = 'force-dynamic';

export default async function TvPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string; media?: string; title?: string }>;
}) {
  const { v, media, title } = await searchParams;

  // Média du foyer : chemin local uniquement (aucune URL externe)
  let mediaPath: string | null = null;
  try {
    const decoded = media ? decodeURIComponent(media) : null;
    if (decoded && decoded.startsWith('/api/media') && !decoded.includes('..')) {
      mediaPath = decoded;
    }
  } catch {
    mediaPath = null;
  }

  const videoId = (v || '').trim() || null;
  const safeTitle = (title || '').trim().slice(0, 120) || 'Maellis — Mode TV';

  if (!videoId && !mediaPath) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8 text-center">
        <div>
          <p className="mb-3 text-2xl font-bold text-white">📺 Mode TV Maellis</p>
          <p className="max-w-md text-sm text-white/60">
            Ajoutez <code className="rounded bg-white/10 px-2 py-0.5">?v=ID_YOUTUBE</code> ou{' '}
            <code className="rounded bg-white/10 px-2 py-0.5">?media=/api/media?id=…</code> à
            l&apos;adresse pour lire une vidéo plein écran.
          </p>
        </div>
      </div>
    );
  }

  return <TvPlayerClient videoId={videoId} mediaUrl={mediaPath} title={safeTitle} />;
}
