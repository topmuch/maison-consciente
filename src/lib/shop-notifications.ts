/* ═══════════════════════════════════════════════════════
   Notifications Smart Shop — Maellis
   Notifications locales (Notification API) + réglages
   persistés en localStorage. Le service worker existant
   (public/sw.js) gère l'affichage hors-focus quand la
   permission est accordée ; sinon simple no-op silencieux.
   ═══════════════════════════════════════════════════════ */

import { playShopSfx } from '@/lib/ambient-sounds';

export interface ShopNotifSettings {
  /** Notifications activées */
  enabled: boolean;
  /** Petit son à chaque notification */
  sound: boolean;
  /** Vibration (mobile) */
  vibration: boolean;
  /** Mode silencieux automatique 22h → 7h */
  quietHours: boolean;
}

const KEY = 'maellis-shop-notif-settings';

const DEFAULTS: ShopNotifSettings = {
  enabled: true,
  sound: true,
  vibration: true,
  quietHours: true,
};

export function getShopNotifSettings(): ShopNotifSettings {
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<ShopNotifSettings>) };
  } catch {
    return DEFAULTS;
  }
}

export function saveShopNotifSettings(settings: ShopNotifSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* stockage indisponible */
  }
}

/** Vrai si l'heure courante est dans le créneau silencieux 22h → 7h */
export function isQuietHours(now: Date = new Date()): boolean {
  const h = now.getHours();
  return h >= 22 || h < 7;
}

/** Demande la permission navigateur (à appeler depuis un geste utilisateur) */
export async function requestShopNotifPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  try {
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch {
    return false;
  }
}

/**
 * Notifie un événement du foyer (« X a ajouté Y ») :
 * toast déjà géré par l'appelant — ici on gère Notification système,
 * son et vibration selon les réglages + mode silencieux.
 */
export function notifyShopEvent(title: string, body: string): void {
  if (typeof window === 'undefined') return;
  const s = getShopNotifSettings();
  if (!s.enabled) return;
  if (s.quietHours && isQuietHours()) return;

  if (s.sound) playShopSfx('pop');
  if (s.vibration) {
    try {
      navigator.vibrate?.([60, 40, 60]);
    } catch {
      /* ignore */
    }
  }

  // Notification système si permission déjà accordée (jamais de popup surprise)
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const notif = new Notification(title, {
        body,
        icon: '/icons/maellis-192.png',
        badge: '/icons/badge-72.png',
        tag: 'maellis-shop',
      });
      setTimeout(() => notif.close(), 6000);
    } catch {
      /* l'affichage système peut échouer silencieusement */
    }
  }
}
