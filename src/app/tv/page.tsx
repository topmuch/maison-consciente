'use client';

/* ═══════════════════════════════════════════════════════════════
   MODE TV — page plein écran pour téléviseurs connectés

   À ouvrir dans le NAVIGATEUR DE LA TV (Samsung « Internet »,
   LG, Android TV…) : /tv?v=<youtubeId>&title=…
   La vidéo démarre automatiquement en plein écran, sans chrome
   d'interface. Le téléphone reste la télécommande via le QR.
   ═══════════════════════════════════════════════════════════════ */

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef } from 'react';

function TvPlayer() {
  const params = useSearchParams();
  const videoId = params.get('v');
  const title = params.get('title') ?? 'Maellis — Mode TV';
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Sur les TV, demandons le plein écran dès le premier geste (télécommande OK)
    document.title = title;
  }, [title]);

  if (!videoId) {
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

  return (
    <div ref={wrapRef} className="fixed inset-0 flex flex-col bg-[#0b0817]">
      <div className="flex items-center justify-between px-5 py-3">
        <p className="truncate text-lg font-semibold text-white/85">{title}</p>
        <span className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1 text-xs text-white/50">
          Maellis — Mode TV
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&autoplay=1&modestbranding=1`}
          title={title}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
      {/* Secours discret : certains navigateurs de TV bloquent l'embed */}
      <details className="border-t border-white/[0.06] px-5 py-2.5 text-sm">
        <summary className="cursor-pointer list-none text-xs text-white/45">
          La vidéo ne s&apos;affiche pas ? ▾
        </summary>
        <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
          <a
            href={`https://www.youtube.com/watch?v=${videoId}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-xl bg-white/[0.08] px-3 py-2 text-xs font-semibold text-white"
          >
            Ouvrir dans YouTube
          </a>
          <button
            onClick={() => {
              void navigator.clipboard
                ?.writeText(`https://www.youtube.com/watch?v=${videoId}`)
                .catch(() => {});
            }}
            className="rounded-xl border border-white/10 px-3 py-2 text-xs text-white/70"
          >
            Copier le lien
          </button>
          <span className="text-[11px] text-white/40">
            puis lancez-la dans l&apos;app YouTube de la TV.
          </span>
        </div>
      </details>
    </div>
  );
}

export default function TvPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0817]" />}>
      <TvPlayer />
    </Suspense>
  );
}
