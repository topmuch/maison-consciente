/* ═══════════════════════════════════════════════════════
   Mode hors-ligne général — « dernier état connu » (IndexedDB)

   Utilitaire léger côté page (le service worker ne gère que le
   cache HTTP) : sauvegarde des payloads GET réussis, lecture au
   retour hors-ligne + file d'attente des scans POST effectués
   sans réseau (rejoués au retour de la connexion).

   Style repris de smart-shop-offline.ts (IndexedDB via `idb`).
   ═══════════════════════════════════════════════════════ */

import { openDB, type IDBPDatabase } from 'idb';

const DB_NAME = 'maellis-offline';
const DB_VERSION = 1;
const STORE_PAYLOADS = 'payloads';

/** Clé IndexedDB du payload /api/family/scan-zones (page /m/<token>) */
export function scanZonesKey(token: string): string {
  return `scan-zones:${token}`;
}

/** Clé IndexedDB du payload /api/scan (portail QR, par slug de zone) */
export function portalKey(zoneSlug: string): string {
  return `portal:${zoneSlug}`;
}

/** Clé IndexedDB de la file des scans hors-ligne (POST /api/family/scan) */
const PENDING_SCANS_KEY = 'pending-scans';
const MAX_PENDING_SCANS = 30;

export interface OfflinePayload<T = unknown> {
  data: T;
  /** Horodatage (epoch ms) de la dernière sauvegarde réussie */
  savedAt: number;
}

/** Scan POST empilé hors-ligne, à rejouer vers /api/family/scan */
export interface PendingScan {
  id: string;
  at: number;
  body: Record<string, unknown>;
}

class AppOffline {
  private db: IDBPDatabase | null = null;
  private opening: Promise<IDBPDatabase | null> | null = null;

  /** IndexedDB disponible ? (faux côté serveur et navigateurs privés) */
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'indexedDB' in window;
  }

  /** Connexion réseau (best effort — navigator.onLine) */
  isOnline(): boolean {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine;
  }

  /** Initialise (ou réutilise) la base IndexedDB — retourne null si indisponible */
  private async init(): Promise<IDBPDatabase | null> {
    if (this.db) return this.db;
    if (!this.isSupported()) return null;
    if (!this.opening) {
      this.opening = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_PAYLOADS)) {
            // Store clé/valeur générique (keyPath absent → clé fournie au put)
            db.createObjectStore(STORE_PAYLOADS);
          }
        },
      })
        .then((db) => {
          this.db = db;
          return db;
        })
        .catch((error) => {
          console.error('[App Offline] DB init failed:', error);
          this.opening = null;
          return null;
        });
    }
    return this.opening;
  }

  /** Sauvegarde un payload du dernier état connu */
  async savePayload<T>(key: string, payload: OfflinePayload<T>): Promise<void> {
    const db = await this.init();
    if (!db) return;
    try {
      await db.put(STORE_PAYLOADS, payload, key);
    } catch (error) {
      console.warn('[App Offline] savePayload failed:', error);
    }
  }

  /** Lit un payload sauvegardé — null si absent ou base indisponible */
  async getPayload<T>(key: string): Promise<OfflinePayload<T> | null> {
    const db = await this.init();
    if (!db) return null;
    try {
      const value = (await db.get(STORE_PAYLOADS, key)) as OfflinePayload<T> | undefined;
      return value ?? null;
    } catch (error) {
      console.warn('[App Offline] getPayload failed:', error);
      return null;
    }
  }

  /** Supprime un payload sauvegardé */
  async deletePayload(key: string): Promise<void> {
    const db = await this.init();
    if (!db) return;
    try {
      await db.delete(STORE_PAYLOADS, key);
    } catch (error) {
      console.warn('[App Offline] deletePayload failed:', error);
    }
  }

  /* ── File d'attente des scans hors-ligne (POST /api/family/scan) ── */

  /** Empile un scan effectué sans réseau pour le rejouer plus tard */
  async queuePendingScan(body: Record<string, unknown>): Promise<void> {
    const payload = await this.getPayload<PendingScan[]>(PENDING_SCANS_KEY);
    const queue = payload?.data ?? [];
    queue.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      at: Date.now(),
      body,
    });
    await this.savePayload<PendingScan[]>(PENDING_SCANS_KEY, {
      data: queue.slice(-MAX_PENDING_SCANS),
      savedAt: Date.now(),
    });
  }

  /** File des scans en attente (ordre d'empilement conservé) */
  async getPendingScans(): Promise<PendingScan[]> {
    const payload = await this.getPayload<PendingScan[]>(PENDING_SCANS_KEY);
    return payload?.data ?? [];
  }

  /**
   * Rejoue séquentiellement tous les scans empilés.
   * Retire de la file ceux confirmés par le serveur (ok) ou rejetés
   * définitivement (4xx) ; conserve les autres pour une prochaine tentative.
   * Retourne le nombre de scans synchronisés.
   */
  async flushPendingScans(): Promise<number> {
    const queue = await this.getPendingScans();
    if (queue.length === 0) return 0;

    const done: string[] = [];
    for (const scan of queue) {
      try {
        const res = await fetch('/api/family/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(scan.body),
        });
        if (res.ok || (res.status >= 400 && res.status < 500)) {
          done.push(scan.id); // synchronisé ou rejet définitif
        } else {
          break; // erreur serveur → on gardera le reste pour la prochaine fois
        }
      } catch {
        break; // réseau toujours indisponible
      }
    }

    if (done.length > 0) {
      const rest = queue.filter((scan) => !done.includes(scan.id));
      await this.savePayload<PendingScan[]>(PENDING_SCANS_KEY, {
        data: rest,
        savedAt: Date.now(),
      });
    }
    return done.length;
  }

  /** Vide toute la base (débogage) */
  async clearAll(): Promise<void> {
    const db = await this.init();
    if (!db) return;
    try {
      await db.clear(STORE_PAYLOADS);
    } catch (error) {
      console.warn('[App Offline] clearAll failed:', error);
    }
  }
}

/** Instance unique partagée par la page /m/<token> et les portails QR */
export const appOffline = new AppOffline();

/** Affichage français d'une date « données du … » (ex. « dimanche 8 juin, 14:32 ») */
export function dateFR(input: number | Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Écoute le retour du réseau pour rejouer la file des scans.
 * Retourne une fonction de nettoyage (pattern startOfflineSyncListener).
 */
export function startScanQueueListener(
  onSync?: (synced: number) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  let wasOffline = !navigator.onLine;

  const handleOnline = () => {
    if (wasOffline) {
      wasOffline = false;
      appOffline
        .flushPendingScans()
        .then((synced) => {
          if (synced > 0 && onSync) onSync(synced);
        })
        .catch((error) => console.error('[App Offline] flush failed:', error));
    }
  };

  const handleOffline = () => {
    wasOffline = true;
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
