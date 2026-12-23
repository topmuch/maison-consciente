'use client';

/* ═══════════════════════════════════════════════════════
   useShopRealtime — synchro temps réel Smart Shop (SSE)
   Connection /api/smart-shop/sse (authentifiée, par foyer),
   reconnexion auto 3 s, statut pour l'indicateur 🟢/🔴,
   toast au rétablissement + rattrapage des données.
   ═══════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

export type ShopRealtimeStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';

export interface ShopRealtimeEvent {
  action: string;
  byUserId?: string;
  byName?: string;
  [key: string]: unknown;
}

interface UseShopRealtimeOptions {
  /** Appelé à chaque événement smart-shop-update */
  onEvent: (event: ShopRealtimeEvent) => void;
  /** Appelé après une reconnexion (rattrapage des données) */
  onReconnect?: () => void;
}

export function useShopRealtime({ onEvent, onReconnect }: UseShopRealtimeOptions): {
  status: ShopRealtimeStatus;
  ownUserId: string | null;
} {
  const [status, setStatus] = useState<ShopRealtimeStatus>('connecting');
  const [ownUserId, setOwnUserId] = useState<string | null>(null);

  // Refs pour éviter de recréer la connexion à chaque rendu
  const handlerRef = useRef(onEvent);
  const reconnectRef = useRef(onReconnect);
  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(false);

  // Synchronisation des callbacks après chaque rendu (jamais pendant le rendu)
  useEffect(() => {
    handlerRef.current = onEvent;
    reconnectRef.current = onReconnect;
  });

  // Identité du membre courant — pour distinguer « mes actions »
  // des actions des autres membres du foyer
  useEffect(() => {
    fetch('/api/auth/me')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => setOwnUserId(data?.user?.id ?? null))
      .catch(() => setOwnUserId(null));
  }, []);

  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      esRef.current?.close();
      const es = new EventSource('/api/smart-shop/sse');
      esRef.current = es;

      es.onopen = () => {
        if (disposed) return;
        setStatus('online');
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false;
          toast.success('Reconnecté — synchro temps réel rétablie 🟢');
          reconnectRef.current?.();
        }
      };

      es.addEventListener('smart-shop-update', (event) => {
        if (disposed) return;
        try {
          const data = JSON.parse((event as MessageEvent).data) as ShopRealtimeEvent;
          handlerRef.current(data);
        } catch {
          /* payload illisible — ignoré */
        }
      });

      es.onerror = () => {
        if (disposed) return;
        wasOfflineRef.current = true;
        setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        es.close();
        esRef.current = null;
        retryRef.current = setTimeout(connect, 3000);
      };
    };

    connect();

    const handleOnline = () => {
      // Retour du réseau : reconnecte immédiatement au lieu d'attendre le retry
      if (!disposed && !esRef.current) {
        if (retryRef.current) clearTimeout(retryRef.current);
        connect();
      }
    };
    const handleOffline = () => {
      if (!disposed) setStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      disposed = true;
      if (retryRef.current) clearTimeout(retryRef.current);
      esRef.current?.close();
      esRef.current = null;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return { status, ownUserId };
}
