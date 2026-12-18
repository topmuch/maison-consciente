/* ═══════════════════════════════════════════════════════════════
   MODE TV — page plein écran pour téléviseurs connectés

   À ouvrir dans le NAVIGATEUR DE LA TV (Samsung « Internet »,
   LG, Android TV…) : /tv?v=<youtubeId>&title=…
   Page SERVEUR : les paramètres ?v=&title= sont lus côté serveur
   et passés en props au lecteur — l'HTML initial contient déjà
   l'iframe (aucun écran vide pendant l'hydratation).
   ═══════════════════════════════════════════════════════════════ */

import { TvPlayerClient } from '@/components/tv/tv-player-client';

export const dynamic = 'force-dynamic';

export default async function TvPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string; title?: string }>;
}) {
  const { v, title } = await searchParams;

  if (!v) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0817] p-8 text-center">
        <div>
          <p className="mb-3 text-2xl font-bold text-white">📺 Mode TV Maellis</p>
          <p className="max-w-md text-sm text-white/60">
            Ajoutez <code className="rounded bg-white/10 px-2 py-0.5">?v=ID_YOUTUBE</code> à
            l&apos;adresse pour lire une vidéo plein écran.
          </p>
        </div>
      </div>
    );
  }

  return <TvPlayerClient videoId={v} title={title ?? 'Maellis — Mode TV'} />;
}
