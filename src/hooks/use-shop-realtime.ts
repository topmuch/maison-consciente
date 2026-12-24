'use client';

/* ═══════════════════════════════════════════════════════
   useShopRealtime — synchro temps réel Smart Shop (SSE)
   Connection /api/smart-shop/sse (par foyer), reconnexion
   auto 3 s, statut pour l'indicateur 🟢/🔴, toast au
   rétablissement + rattrapage des données.

   v27 — SmartShop centralisé : trois portées possibles —
     • session connectée (dashboard) — défaut, sans scope ;
     • scope.memberToken → /api/smart-shop/sse?token=… (QR personnel) ;
     • scope.zoneSlug    → /api/smart-shop/sse?slug=…  (QR Salon/Cuisine).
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
  /** Portée QR (v27) : token membre OU slug de zone — la session
      connectée reste le défaut quand aucun scope n'est fourni */
  scope?: { memberToken?: string; zoneSlug?: string | null };
  /** Connecter le flux ? (false = fermé, zéro requête — évite les
      boucles 401 et la saturation des connexions HTTP sur les QR) */
  enabled?: boolean;
}

export function useShopRealtime({ onEvent, onReconnect, scope, enabled = true }: UseShopRealtimeOptions): {
  status: ShopRealtimeStatus;
  ownUserId: string | null;
} {
  const [connStatus, setConnStatus] = useState<ShopRealtimeStatus>('connecting');
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  // Statut exposé : dérivé — flux désactivé = 'offline' sans setState dans l'effet
  const status: ShopRealtimeStatus = enabled ? connStatus : 'offline';

  // Refs pour éviter de recréer la connexion à chaque rendu
  const handlerRef = useRef(onEvent);
  const reconnectRef = useRef(onReconnect);
  const esRef = useRef<EventSource | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOfflineRef = useRef(false);
  const scopeRef = useRef(scope);
  const scopeKey = scope?.memberToken ?? scope?.zoneSlug ?? null;

  // Synchronisation des callbacks après chaque rendu (jamais pendant le rendu)
  useEffect(() => {
    handlerRef.current = onEvent;
    reconnectRef.current = onReconnect;
    scopeRef.current = scope;
  });

  // Identité du membre courant — pour distinguer « mes actions »
  // des actions des autres membres du foyer (inutile hors session)
  useEffect(() => {
    if (scopeKey) return; // QR sans session : pas d'identité utilisateur
    fetch('/api/auth/me')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => setOwnUserId(data?.user?.id ?? null))
      .catch(() => setOwnUserId(null));
  }, [scopeKey]);

  useEffect(() => {
    let disposed = false;

    // Flux désactivé : fermeture immédiate, aucune requête (v27 —
    // le scanner et les onglets fermés n'ouvrent plus de connexion).
    // Le statut « offline » est dérivé au retour du hook (pas de
    // setState synchrone ici — exigence react-hooks).
    if (!enabled) {
      esRef.current?.close();
      esRef.current = null;
      if (retryRef.current) clearTimeout(retryRef.current);
      return;
    }

    const connect = () => {
      if (disposed) return;
      esRef.current?.close();
      // v27 — URL selon la portée : session (défaut), token membre, slug zone
      const s = scopeRef.current;
      let url = '/api/smart-shop/sse';
      if (s?.memberToken) {
        url += `?token=${encodeURIComponent(s.memberToken)}`;
      } else if (s?.zoneSlug) {
        url += `?slug=${encodeURIComponent(s.zoneSlug)}`;
      }
      const es = new EventSource(url);
      esRef.current = es;

      es.onopen = () => {
        if (disposed) return;
        setConnStatus('online');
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
        setConnStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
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
      if (!disposed) setConnStatus('offline');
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
  }, [scopeKey, enabled]);

  return { status, ownUserId };
}
