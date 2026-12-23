'use client';

/* ═══════════════════════════════════════════════════════
   useFrigoRealtime — synchro temps réel Frigo Intelligent (SSE)

   Réutilise la connexion SSE par foyer (/api/smart-shop/sse) et
   écoute l'événement `frigo:updated` émis par /api/fridge.
   Reconnexion auto 3 s, toast au rétablissement + rattrapage.
   Quand Aminata ajoute un produit, Ousmane le voit instantanément.
   ═══════════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

export type FrigoRealtimeStatus = 'connecting' | 'online' | 'reconnecting' | 'offline';

export interface FrigoRealtimeEvent {
  action: string; // add | update | consume | restore | delete
  id?: string;
  [key: string]: unknown;
}

interface UseFrigoRealtimeOptions {
  /** Appelé à chaque événement frigo:updated → rafraîchir les données */
  onEvent: (event: FrigoRealtimeEvent) => void;
  /** Appelé après une reconnexion (rattrapage des données) */
  onReconnect?: () => void;
}

export function useFrigoRealtime({ onEvent, onReconnect }: UseFrigoRealtimeOptions): {
  status: FrigoRealtimeStatus;
} {
  const [status, setStatus] = useState<FrigoRealtimeStatus>('connecting');

  const handlerRef = useRef(onEvent);
  const reconnectRef = useRef(onReconnect);
  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    handlerRef.current = onEvent;
    reconnectRef.current = onReconnect;
  });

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
          toast.success('Reconnecté — frigo synchronisé 🟢');
          reconnectRef.current?.();
        }
      };

      es.addEventListener('frigo:updated', (event) => {
        if (disposed) return;
        try {
          const data = JSON.parse((event as MessageEvent).data) as FrigoRealtimeEvent;
          handlerRef.current(data);
        } catch {
          /* payload illisible — ignoré */
        }
      });

      es.onerror = () => {
        if (disposed) return;
        wasOfflineRef.current = true;
        setStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting'
        );
        es.close();
        esRef.current = null;
        retryRef.current = setTimeout(connect, 3000);
      };
    };

    connect();

    const handleOnline = () => {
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

  return { status };
}
