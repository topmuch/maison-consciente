'use client';

/* ═══════════════════════════════════════════════════════════════
   MODE TV — lecteur plein écran (client) pour téléviseurs
   (Samsung Tizen « Internet », LG, Android TV…)

   Trois sources :
   • YouTube  (?v=ID)  → iframe embed + télécommande (postMessage)
     + SECOURS Samsung : si le navigateur TV ne rend pas l'embed,
     appuyer sur OK/Entrée ouvre https://youtube.com/watch?v=ID qui
     LANCE L'APPLICATION YouTube de la TV (deep-link Tizen).
   • Média foyer (?media=/api/media?id=…) → <video> natif plein
     écran (fichier du foyer, URL inline publique).
   • TV PILOTÉE (?pair=<token>) → association QR (/tv/pair) : le
     téléphone est la télécommande — poll des commandes toutes les
     2 s (video / play / pause / next / volume / stop) ; REVOKED →
     retour automatique à l'écran d'association.

   Télécommande physique : OK/Espace = lecture·pause · ◀ ▶ = ±10 s ·
   ▲ ▼ (YouTube) = volume TV · F = plein écran · barre de titre
   discrète qui disparaît après 4 s et réapparaît à toute touche.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';

interface TvPlaylistItem {
  youtubeId: string;
  title: string;
}

export function TvPlayerClient({
  videoId,
  mediaUrl,
  title,
  pairToken,
  pairZoneSlug,
  pairZoneName,
  pairConnectedBy,
  playlist,
}: {
  videoId?: string | null;
  mediaUrl?: string | null;
  title: string;
  pairToken?: string | null;
  pairZoneSlug?: string | null;
  pairZoneName?: string | null;
  pairConnectedBy?: string | null;
  playlist?: TvPlaylistItem[];
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [showYoutubeFallback, setShowYoutubeFallback] = useState(false);
  const [currentVideoId, setCurrentVideoId] = useState<string | null>(videoId ?? null);
  const [currentTitle, setCurrentTitle] = useState(title);
  const [pairBadge, setPairBadge] = useState<string | null>(
    pairToken ? `TV pilotée${pairConnectedBy ? ` par ${pairConnectedBy}` : ''}` : null,
  );

  const ytCommand = useCallback((func: string, args: unknown[] = []) => {
    try {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*',
      );
    } catch {
      /* iframe non prête */
    }
  }, []);

  const toggleChrome = useCallback(() => {
    setChromeVisible(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setChromeVisible(false), 4000);
  }, []);

  useEffect(() => {
    document.title = currentTitle;
    // Chrome de la barre de titre hors rendu (évite setState synchrone)
    const raf = requestAnimationFrame(() => toggleChrome());
    return () => {
      cancelAnimationFrame(raf);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [currentTitle, toggleChrome]);

  /* ═══ TV PILOTÉE — poll des commandes du téléphone ═══ */
  useEffect(() => {
    if (!pairToken) return;
    let stopped = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/tv/pairing/status?token=${encodeURIComponent(pairToken)}&consume=1`,
          { cache: 'no-store' },
        );
        const json = (await res.json()) as {
          success?: boolean;
          status?: string;
          commands?: Array<{ type: string; youtubeId?: string; title?: string; value?: number }>;
        };
        if (stopped || !json.success) return;

        // Session révoquée côté téléphone → retour à l'écran d'association
        if (json.status === 'REVOKED' || json.status === 'EXPIRED' || json.status === 'PENDING') {
          window.location.replace(
            `/tv/pair?zone=${encodeURIComponent(pairZoneSlug || '')}`,
          );
          stopped = true;
          return;
        }

        for (const cmd of json.commands ?? []) {
          switch (cmd.type) {
            case 'video':
              if (cmd.youtubeId && cmd.youtubeId !== currentVideoId) {
                setCurrentVideoId(cmd.youtubeId);
                if (cmd.title) setCurrentTitle(cmd.title);
              }
              break;
            case 'play':
              ytCommand('playVideo');
              break;
            case 'pause':
              ytCommand('pauseVideo');
              break;
            case 'next': {
              const list = playlist ?? [];
              if (list.length > 0) {
                const idx = list.findIndex((it) => it.youtubeId === currentVideoId);
                const next = list[(idx + 1) % list.length];
                if (next) {
                  setCurrentVideoId(next.youtubeId);
                  setCurrentTitle(next.title);
                }
              }
              break;
            }
            case 'volume':
              ytCommand('setVolume', [Math.max(0, Math.min(100, Number(cmd.value ?? 60)))]);
              break;
            case 'stop':
              window.location.replace(`/tv/pair?zone=${encodeURIComponent(pairZoneSlug || '')}`);
              stopped = true;
              break;
          }
        }
      } catch {
        /* réseau — on retente au prochain tick */
      }
    };

    const t = setInterval(poll, 2000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [pairToken, pairZoneSlug, playlist, currentVideoId, ytCommand]);

  /* Télécommande physique TV */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      toggleChrome();
      const key = e.key;
      if (mediaUrl && videoRef.current) {
        const v = videoRef.current;
        if (key === ' ' || key === 'Enter') {
          e.preventDefault();
          v.paused ? void v.play().catch(() => {}) : v.pause();
        } else if (key === 'ArrowRight') v.currentTime += 10;
        else if (key === 'ArrowLeft') v.currentTime = Math.max(0, v.currentTime - 10);
        else if (key === 'f' || key === 'F') {
          document.fullscreenElement
            ? void document.exitFullscreen().catch(() => {})
            : void document.documentElement.requestFullscreen().catch(() => {});
        }
        return;
      }
      if (currentVideoId) {
        if (key === ' ' || key === 'Enter') {
          e.preventDefault();
          // OK → si l'embed ne joue pas, on ouvre l'app YouTube (deep-link TV)
          if (showYoutubeFallback) {
            window.location.replace(`https://www.youtube.com/watch?v=${currentVideoId}`);
          } else {
            ytCommand('playVideo');
          }
        } else if (key === 'ArrowRight') ytCommand('seekTo', [10, true]);
        else if (key === 'ArrowLeft') ytCommand('seekTo', [-10, true]);
        else if (key === 'f' || key === 'F') {
          document.fullscreenElement
            ? void document.exitFullscreen().catch(() => {})
            : void document.documentElement.requestFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mediaUrl, currentVideoId, ytCommand, toggleChrome, showYoutubeFallback]);

  /* YouTube : si la vidéo n'a pas démarré toute seule (autoplay bloqué
     par le navigateur TV), proposer le secours app YouTube au bout de 9 s */
  useEffect(() => {
    if (!currentVideoId) return;
    setShowYoutubeFallback(false);
    const t = setTimeout(() => setShowYoutubeFallback(true), 9000);
    return () => clearTimeout(t);
  }, [currentVideoId]);

  const watchUrl = currentVideoId ? `https://www.youtube.com/watch?v=${currentVideoId}` : null;

  return (
    <div className="fixed inset-0 flex flex-col bg-black" style={{ touchAction: 'manipulation' }}>
      {/* Barre de titre discrète */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 py-4 transition-opacity duration-500 ${
          chromeVisible ? 'opacity-100' : 'opacity-0'
        }`}
        style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.75), transparent)' }}
      >
        <p className="truncate text-xl font-bold text-white/90">{currentTitle}</p>
        <span className="shrink-0 rounded-full border border-white/15 bg-black/50 px-3.5 py-1.5 text-sm font-semibold text-white/60">
          {pairBadge ?? 'Maellis — Mode TV'}
        </span>
      </div>

      <div className="relative min-h-0 flex-1">
        {mediaUrl ? (
          /* ── Média du foyer : <video> natif (TV-friendly) ── */
          <video
            ref={videoRef}
            src={mediaUrl}
            autoPlay
            playsInline
            className="absolute inset-0 h-full w-full bg-black object-contain"
          />
        ) : currentVideoId ? (
          /* ── YouTube : iframe + API postMessage (télécommande) ── */
          <iframe
            key={currentVideoId}
            ref={iframeRef}
            src={`https://www.youtube.com/embed/${currentVideoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`}
            title={currentTitle}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : null}
      </div>

      {/* Secours Samsung : ouvrir l'app YouTube (deep-link navigateur TV) */}
      {currentVideoId && showYoutubeFallback && (
        <div
          className={`absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-3 px-8 py-6 text-center transition-opacity duration-700 ${
            chromeVisible ? 'opacity-100' : 'opacity-0'
          }`}
          style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.85), transparent)' }}
        >
          <p className="text-lg font-semibold text-white/80">
            Rien ne s&apos;affiche&nbsp;?
          </p>
          <a
            href={watchUrl ?? '#'}
            className="rounded-2xl px-8 py-4 text-lg font-bold text-white"
            style={{ background: '#ff0000', boxShadow: '0 8px 30px rgba(255,0,0,0.35)' }}
          >
            ▶ Ouvrir dans l&apos;application YouTube
          </a>
          <p className="text-sm text-white/50">
            Astuce télécommande : OK = lecture·pause · ◀ ▶ = reculer / avancer · F = plein écran
          </p>
        </div>
      )}
    </div>
  );
}
