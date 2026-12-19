/* ═══════════════════════════════════════════════════════
   MAELLIS — Utilitaires YouTube
   Extraction d'ID, embed sécurisé (youtube-nocookie),
   miniatures automatiques. Partagé client + serveur.
   ═══════════════════════════════════════════════════════ */

/* ── Extrait l'ID d'une vidéo depuis n'importe quelle forme d'URL ── */
export function extractYouTubeId(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const raw = url.trim();

  // ID brut (11 caractères) — collé directement
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;

  try {
    const parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);

    // youtu.be/<id>
    if (parsed.hostname === 'youtu.be' || parsed.hostname === 'www.youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    // youtube.com/…
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

      // /shorts/<id>, /embed/<id>, /live/<id>, /v/<id>
      const match = parsed.pathname.match(
        /^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/
      );
      if (match) return match[1];
    }
  } catch {
    // URL invalide
  }
  return null;
}

/* ── Miniature HD automatique depuis l'ID ── */
export function youtubeThumbnail(youtubeId: string): string {
  return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
}

/* ── URL d'embed confidentielle (youtube-nocookie) ── */
export function youtubeEmbedUrl(youtubeId: string, startSec?: number): string {
  const start = startSec && startSec > 0 ? `&start=${Math.floor(startSec)}` : '';
  return `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0${start}`;
}

/* ── Formatage durée secondes → "1h 32" / "24 min" ── */
export function formatDuration(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '—';
  const h = Math.floor(totalSec / 3600);
  const m = Math.round((totalSec % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}h ${m}` : `${h}h`;
  return `${m} min`;
}
