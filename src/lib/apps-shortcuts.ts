// ═══════════════════════════════════════════════════════════════
// APPS SHORTCUTS — grandes tuiles du QR salon (Netflix, TikTok…)
//
// Chaque tuile ouvre l'APPLI native du téléphone via un lien profond
// (scheme://). Si l'appli n'est pas installée, le site web s'ouvre
// (fallback https). Le foyer peut personnaliser la liste depuis le
// dashboard (Module maison → Apps du salon) ; la config est stockée
// dans Household.settings JSON → clé « apps ».
// ═══════════════════════════════════════════════════════════════

export interface AppShortcut {
  /** Identifiant stable (réordonnancement, édition) */
  id: string;
  /** Nom affiché sur la tuile */
  name: string;
  /** Lien profond de l'appli (fb://, nflx://, spotify://…) */
  scheme: string;
  /** Site web de secours si l'appli n'est pas installée */
  fallbackUrl: string;
  /** Couleur de marque de la tuile */
  color: string;
  /** Logo/image de la tuile (URL http(s)) — sinon initiale de marque */
  imageUrl?: string;
}

/** Liste de départ validée par le foyer (10 applis). */
export const DEFAULT_APP_SHORTCUTS: AppShortcut[] = [
  { id: 'netflix', name: 'Netflix', scheme: 'nflx://', fallbackUrl: 'https://www.netflix.com', color: '#E50914' },
  { id: 'youtube', name: 'YouTube', scheme: 'vnd.youtube://', fallbackUrl: 'https://www.youtube.com', color: '#FF0000' },
  { id: 'spotify', name: 'Spotify', scheme: 'spotify://', fallbackUrl: 'https://open.spotify.com', color: '#1DB954' },
  { id: 'primevideo', name: 'Prime Video', scheme: 'aiv://', fallbackUrl: 'https://www.primevideo.com', color: '#00A8E1' },
  { id: 'facebook', name: 'Facebook', scheme: 'fb://', fallbackUrl: 'https://www.facebook.com', color: '#1877F2' },
  { id: 'instagram', name: 'Instagram', scheme: 'instagram://', fallbackUrl: 'https://www.instagram.com', color: '#E4405F' },
  { id: 'tiktok', name: 'TikTok', scheme: 'snssdk1128://', fallbackUrl: 'https://www.tiktok.com', color: '#010101' },
  { id: 'whatsapp', name: 'WhatsApp', scheme: 'whatsapp://send', fallbackUrl: 'https://web.whatsapp.com', color: '#25D366' },
  { id: 'telegram', name: 'Telegram', scheme: 'tg://', fallbackUrl: 'https://web.telegram.org', color: '#229ED9' },
  { id: 'google', name: 'Google', scheme: 'googlesearch://', fallbackUrl: 'https://www.google.com', color: '#4285F4' },
];

/** Parse la config « apps » du foyer (JSON Household.settings) avec repli. */
export function parseAppShortcuts(settingsRaw: unknown): AppShortcut[] {
  if (!Array.isArray(settingsRaw)) return DEFAULT_APP_SHORTCUTS;
  const list: AppShortcut[] = [];
  for (const raw of settingsRaw) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim() : '';
    const fallback = typeof r.fallbackUrl === 'string' ? r.fallbackUrl.trim() : '';
    if (!name || !/^https?:\/\//.test(fallback)) continue;
    list.push({
      id: typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `app-${list.length + 1}`,
      name,
      scheme: typeof r.scheme === 'string' && r.scheme.trim() ? r.scheme.trim() : fallback,
      fallbackUrl: fallback,
      color: typeof r.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(r.color) ? r.color : '#6366f1',
      ...(typeof r.imageUrl === 'string' && /^https?:\/\//.test(r.imageUrl.trim())
        ? { imageUrl: r.imageUrl.trim() }
        : {}),
    });
  }
  return list.length > 0 ? list.slice(0, 24) : DEFAULT_APP_SHORTCUTS;
}
