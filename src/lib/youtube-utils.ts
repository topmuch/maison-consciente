/* ═══════════════════════════════════════════════════════
   YOUTUBE UTILS — parsing des liens & miniatures

   Partagé client (scan, dashboard) / serveur (API) :
   fonctions pures, aucune dépendance Node.
   ═══════════════════════════════════════════════════════ */

/**
 * Extrait l'identifiant de vidéo d'un lien YouTube :
 * watch?v=…, youtu.be/…, /shorts/…, /embed/…, /live/…,
 * music.youtube.com/watch?v=…
 */
export function parseYouTubeId(raw: string): string | null {
  const value = (raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      return id || null;
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host.endsWith('.youtube-nocookie.com')) {
      const v = url.searchParams.get('v');
      if (v) return v;
      const match = url.pathname.match(/\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
      if (match) return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

/** Miniature 16:9 garantie (320×180, sans bandes noires). */
export function youTubeThumb(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`;
}

/** URL d'embed youtube-nocookie pour la lecture intégrée. */
export function youTubeEmbedUrl(youtubeId: string, autoplay = false): string {
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0${autoplay ? '&autoplay=1' : ''}`;
}
