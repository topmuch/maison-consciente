'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP V2 — ADMIN (QR Cuisine, monté sur /dashboard/smart-shop)

   Design system : fond #07050f, cartes verre rgba(255,255,255,.06)
   blur 20 px, bordures rgba(255,255,255,.10), radius 24 px,
   violet #6B46C1, teal #22E3C0, coral #FF7A59, texte blanc/65 %.

   Sidebar 260 px : logo, 3 onglets (Courses à faire · Courses
   faites · Frigo), statut temps réel, AVATAR + DÉCONNEXION (bas).

   Onglet 1 — listes actives : cartes, progression, mode guidé,
              voir/modifier/supprimer, gestion des articles.
   Onglet 2 — sessions clôturées : filtre période, tableau,
              ticket PNG, recréer la liste, EXPORT CSV.
   Onglet 3 — frigo : 3 colonnes (Frigo/Congélateur/Placard),
              consommer, recommander, modifier, supprimer, stats.

   Synchro SSE temps réel avec /shop (mobile) et les QR.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  ShoppingCart, ListChecks, Receipt, Refrigerator, Snowflake, Package,
  LogOut, Plus, Pencil, Trash2, Check, RotateCcw, Download, Loader2, X,
  MapPin, Wallet, TrendingUp, AlertTriangle, FileDown, Sparkles, Settings, Tag,
  Store, Navigation, LocateFixed, Search,
} from 'lucide-react';
import 'leaflet/dist/leaflet.css';
import type { Map as LeafletMap, Marker as LeafletMarker } from 'leaflet';
import { toast } from 'sonner';
import { useShopRealtime } from '@/hooks/use-shop-realtime';
import { downloadTicketPNG, shareTicketWhatsApp, type TicketData } from '@/lib/ticket-receipt';

/* ─────────────────────────────────────────────────────────
   TOKENS
   ───────────────────────────────────────────────────────── */

const PURPLE = '#6B46C1';
const TEAL = '#22E3C0';
const CORAL = '#FF7A59';
const CARD = 'rounded-[24px] border border-white/10 bg-white/[0.06] backdrop-blur-xl';
const MUTED_W = 'rgba(255,255,255,0.65)';
const EASE = [0.22, 1, 0.36, 1] as [number, number, number, number];

const fmt = (cents: number | null | undefined): string =>
  `${Math.round((cents ?? 0) / 100).toLocaleString('fr-FR')} F`;

const fmtDate = (iso: string | Date | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

/* ─────────────────────────────────────────────────────────
   TYPES + API
   ───────────────────────────────────────────────────────── */

interface ShopItem {
  id: string; listId: string; barcode: string | null; productName: string;
  brand: string | null; priceCents: number; quantity: number; unit: string;
  category: string | null; isChecked: boolean; checkedAt: string | null;
  checkedBy: string | null; aisle: string | null; sortOrder: number; suggestedBy: string;
}
interface ShopListT {
  id: string; name: string; budgetCents: number; spentCents: number;
  storeName: string | null; status: string; guidedMode: boolean;
  startedAt: string; completedAt: string | null; items: ShopItem[];
}
interface SessionItemT {
  barcode: string | null; name: string; brand: string | null; imageUrl: string | null;
  category: string | null; quantity: number; unit: string; unitPriceCents: number;
}
interface SessionT {
  id: string; status: string; currency: string; items: SessionItemT[];
  totalCents: number; storeName: string | null; openedAt: string; closedAt: string | null;
}
interface FridgeItemT {
  id: string; name: string; category: string; quantity: number; unit: string;
  expirationDate: string; barcode: string | null; location: string;
  addedBy: string | null; addedFrom: string; estimatedPriceCents: number | null;
}
interface FavoriteT { id: string; name: string; unit: string; category: string; sortOrder: number; }
interface PromoT {
  id: string; title: string; storeName: string; category: string;
  oldPriceCents: number; newPriceCents: number; imageUrl: string | null;
  note: string | null; active: boolean; startsAt: string | null;
  endsAt: string | null; createdByName: string;
}
interface SupermarketT {
  id: string; name: string; lat: number; lng: number;
  address: string | null; isDefault: boolean;
}
/* Résultat de recherche OpenStreetMap (/api/shop/geocode — v38) */
interface SmGeoResult {
  id: string; name: string; lat: number; lng: number;
  address: string; kind: string;
}
interface StateData {
  lists: ShopListT[];
  sessions: SessionT[];
  completedLists: (ShopListT & { items: ShopItem[] })[];
  fridge: FridgeItemT[];
  fridgeStats: { total: number; expiringSoon: number; expired: number; consumedMonth: number; wastePreventedCents: number };
  favorites: FavoriteT[];
  promos: PromoT[];
  supermarkets: SupermarketT[];
  stats: { monthTotalCents: number; monthSessions: number; byCategory: Record<string, number>; avgSessionCents: number };
  me: string;
}

async function shopApi<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch('/api/smart-shop/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ action, ...payload }),
  });
  if (res.status === 401) {
    window.location.href = '/connexion?next=' + encodeURIComponent('/dashboard/smart-shop');
    throw new Error('Connexion requise');
  }
  const d = (await res.json().catch(() => null)) as (T & { success?: boolean; error?: string }) | null;
  if (!res.ok || !d?.success) throw new Error(d?.error ?? 'Erreur réseau');
  return d;
}

/* ─────────────────────────────────────────────────────────
   COMPOSANT
   ───────────────────────────────────────────────────────── */

export function SmartShopAdminV2() {
  const [tab, setTab] = useState<'todo' | 'promos' | 'done' | 'fridge' | 'stats'>('todo');
  const [data, setData] = useState<StateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [rtOnline, setRtOnline] = useState(false);

  /* Modales */
  const [createOpen, setCreateOpen] = useState(false);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'list' | 'fridge'; id: string; name: string } | null>(null);
  const [addItemName, setAddItemName] = useState('');
  const [addItemPrice, setAddItemPrice] = useState('');
  const [addItemQty, setAddItemQty] = useState(1);

  const [fridgeEdit, setFridgeEdit] = useState<FridgeItemT | null>(null);
  const [feLocation, setFeLocation] = useState('frigo');
  const [feQty, setFeQty] = useState(1);
  const [feExp, setFeExp] = useState('');

  const [ticketModal, setTicketModal] = useState<(TicketData & { sessionId: string }) | null>(null);
  const [period, setPeriod] = useState<'week' | 'month' | 'all'>('month');
  const [storeFilter, setStoreFilter] = useState('');
  const [minAmt, setMinAmt] = useState('');
  const [maxAmt, setMaxAmt] = useState('');

  /* Gestion des promos (onglet Promos — saisie manuelle MVP, spec v33) */
  const [promoFormOpen, setPromoFormOpen] = useState(false);
  const [promoEditId, setPromoEditId] = useState<string | null>(null);
  const [promoTitle, setPromoTitle] = useState('');
  const [promoStore, setPromoStore] = useState('');
  const [promoCat, setPromoCat] = useState('alimentaire');
  const [promoOldPrice, setPromoOldPrice] = useState('');
  const [promoNewPrice, setPromoNewPrice] = useState('');
  const [promoNote, setPromoNote] = useState('');
  const [promoEndsAt, setPromoEndsAt] = useState('');

  /* Supermarchés du foyer — saisie LATITUDE / LONGITUDE (v35) +
     recherche OpenStreetMap + épingle déplaçable (v38) : les
     coordonnées enregistrées sont celles DU SUPERMARCHÉ (précision
     de l'itinéraire Google Maps des membres), pas celles de l'admin. */
  const [smFormOpen, setSmFormOpen] = useState(false);
  const [smEditId, setSmEditId] = useState<string | null>(null);
  const [smName, setSmName] = useState('');
  const [smLat, setSmLat] = useState('');
  const [smLng, setSmLng] = useState('');
  const [smAddress, setSmAddress] = useState('');
  const [smDefault, setSmDefault] = useState(false);
  const [smSaving, setSmSaving] = useState(false);
  const [smLocating, setSmLocating] = useState(false);
  const [smQuery, setSmQuery] = useState('');
  const [smSearching, setSmSearching] = useState(false);
  const [smResults, setSmResults] = useState<SmGeoResult[]>([]);
  const [smPinAddr, setSmPinAddr] = useState<string | null>(null);
  const smMapDivRef = useRef<HTMLDivElement | null>(null);
  const smMapRef = useRef<LeafletMap | null>(null);
  const smMarkerRef = useRef<LeafletMarker | null>(null);
  const smSkipCenterRef = useRef(false); /* true = déplacement venu d'un drag/clic → pas de recentrage */
  const [smDeleteTarget, setSmDeleteTarget] = useState<SupermarketT | null>(null);
  const [promoSaving, setPromoSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const d = await shopApi<StateData>('get-state');
      setData(d);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Connexion requise')) {
        console.error('[SmartShopAdminV2] refresh:', e);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  const { status } = useShopRealtime({
    onEvent: () => void refresh(),
    onReconnect: () => void refresh(),
  });
  useEffect(() => setRtOnline(status === 'online'), [status]);

  /* ── Déconnexion (bouton sidebar — exigence admin) ── */
  const logout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      /* on déconnecte quand même côté client */
    }
    window.location.href = '/connexion';
  };

  /* ── Actions ── */
  /* (v52) createList supprimé — l'assistant CreateListSheet gère la
     création de bout en bout (nom pré-rempli, articles, détail auto). */
  const deleteList = async (id: string) => {
    try {
      await shopApi('delete-list', { listId: id });
      toast.success('Liste supprimée');
      setDeleteTarget(null);
      setDetailId(null);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const renameList = async () => {
    if (!renameId || !renameValue.trim()) return;
    try {
      await shopApi('update-list', { listId: renameId, name: renameValue.trim() });
      toast.success('Liste renommée');
      setRenameId(null);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Renommage impossible');
    }
  };

  const addItem = async (listId: string) => {
    if (!addItemName.trim()) return;
    try {
      await shopApi('add-item', {
        listId,
        name: addItemName.trim(),
        quantity: addItemQty,
        priceCents: Math.round(parseFloat(addItemPrice.replace(',', '.')) * 100) || 0,
      });
      setAddItemName('');
      setAddItemPrice('');
      setAddItemQty(1);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const toggleItem = async (listId: string, itemId: string) => {
    try {
      await shopApi('toggle-item', { listId, itemId });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  const deleteItem = async (listId: string, itemId: string) => {
    try {
      await shopApi('delete-item', { listId, itemId });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const toggleGuided = async (list: ShopListT) => {
    try {
      await shopApi('update-list', { listId: list.id, guidedMode: !list.guidedMode });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  /* ── Frigo ── */
  const consumeFridgeItem = async (id: string) => {
    try {
      await shopApi('consume-fridge-item', { itemId: id });
      toast.success('Produit consommé');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  const readdFridgeItem = async (id: string) => {
    try {
      await shopApi('readd-fridge-item', { itemId: id });
      toast.success('Ajouté à la liste active');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const deleteFridgeItem = async (id: string) => {
    try {
      await shopApi('delete-fridge-item', { itemId: id });
      toast.success('Produit retiré');
      setDeleteTarget(null);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const saveFridgeEdit = async () => {
    if (!fridgeEdit) return;
    try {
      await shopApi('update-fridge-item', {
        itemId: fridgeEdit.id,
        location: feLocation,
        quantity: feQty,
        expirationDate: feExp || undefined,
      });
      toast.success('Produit mis à jour');
      setFridgeEdit(null);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Mise à jour impossible');
    }
  };

  /* ── Historique / CSV ── */
  const filteredSessions = useMemo(() => {
    if (!data) return [];
    let out = data.sessions;
    if (period !== 'all') {
      const limit = period === 'week' ? 7 : 31;
      const min = Date.now() - limit * 86400000;
      out = out.filter((s) => s.closedAt && new Date(s.closedAt).getTime() >= min);
    }
    if (storeFilter) out = out.filter((s) => s.storeName === storeFilter);
    const minC = minAmt ? Math.round(parseFloat(minAmt.replace(',', '.')) * 100) : null;
    const maxC = maxAmt ? Math.round(parseFloat(maxAmt.replace(',', '.')) * 100) : null;
    if (minC !== null) out = out.filter((s) => s.totalCents >= minC);
    if (maxC !== null) out = out.filter((s) => s.totalCents <= maxC);
    return out;
  }, [data, period, storeFilter, minAmt, maxAmt]);

  const availableStores = useMemo(
    () => [...new Set((data?.sessions ?? []).map((s) => s.storeName).filter(Boolean))] as string[],
    [data],
  );

  const sessionTotal = filteredSessions.reduce((s, x) => s + x.totalCents, 0);

  const listNameForSession = (s: SessionT): string => {
    const t = s.closedAt ? new Date(s.closedAt).getTime() : 0;
    const match = data?.completedLists.find(
      (l) => l.completedAt && Math.abs(new Date(l.completedAt).getTime() - t) < 5000,
    );
    return match?.name ?? s.storeName ?? 'Courses';
  };

  const openTicket = (s: SessionT) => {
    setTicketModal({
      ticketId: `#${s.id.slice(0, 8).toUpperCase()}`,
      householdName: null,
      buyerName: null,
      storeName: s.storeName,
      lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents })),
      totalCents: s.totalCents,
      currency: 'XOF',
      createdAt: s.closedAt ? new Date(s.closedAt) : new Date(),
      sessionId: s.id,
    });
  };

  const recreateSession = async (s: { id: string }) => {
    try {
      await shopApi('recreate-list', { sessionId: s.id });
      toast.success('Liste recréée — onglet « Courses à faire »');
      setTicketModal(null);
      setTab('todo');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Recréation impossible');
    }
  };

  const exportCsv = () => {
    const rows: string[][] = [
      ['Date', 'Liste', 'Magasin', 'Articles', 'Total (FCFA)'],
      ...filteredSessions.map((s) => [
        fmtDate(s.closedAt),
        listNameForSession(s),
        s.storeName ?? '',
        String(s.items.length),
        String(Math.round(s.totalCents / 100)),
      ]),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${c.replaceAll('"', '""')}"`).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maellis-courses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Export CSV téléchargé');
  };

  /* ═══ SUPERMARCHÉS (lat/lng — v35) : saisie manuelle ou GPS ═══ */
  const openSmForm = (s?: SupermarketT) => {
    setSmEditId(s?.id ?? null);
    setSmName(s?.name ?? '');
    setSmLat(s ? String(s.lat) : '');
    setSmLng(s ? String(s.lng) : '');
    setSmAddress(s?.address ?? '');
    setSmDefault(s?.isDefault ?? false);
    setSmFormOpen(true);
  };

  /* « Utiliser ma position » — préremplit latitude/longitude via le
     GPS du téléphone (précision ±20 m), l'admin peut corriger ensuite.
     v38 : À UTILISER SEULEMENT SI l'admin se trouve DANS le supermarché
     — sinon ce sont les coordonnées DE L'ADMIN qui sont enregistrées.
     Les bons chemins : recherche par nom (OSM) ou épingle sur la carte. */
  const useMyPosition = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('Géolocalisation indisponible sur cet appareil');
      return;
    }
    setSmLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSmLat(pos.coords.latitude.toFixed(6));
        setSmLng(pos.coords.longitude.toFixed(6));
        smSkipCenterRef.current = false;
        setSmLocating(false);
        toast.success('Position GPS capturée — vérifiez sur la carte qu\u2019elle est bien celle du supermarché');
      },
      () => {
        setSmLocating(false);
        toast.error('Position impossible — cherchez le supermarché par nom ou épinglez-le sur la carte');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  /* ── v38 — Recherche du supermarché PAR NOM (OpenStreetMap/Nominatim
     via le proxy /api/shop/geocode) : l'admin tape « Auchan Liberté 6
     Dakar », choisit le bon résultat, les coordonnées DU SUPERMARCHÉ
     remplissent le formulaire. Fini les coordonnées de l'admin. */
  const searchSupermarket = async () => {
    const q = smQuery.trim();
    if (q.length < 3) {
      toast.error('Tapez au moins 3 caractères (ex. Auchan Liberté 6 Dakar)');
      return;
    }
    setSmSearching(true);
    try {
      const r = await fetch(`/api/shop/geocode?q=${encodeURIComponent(q)}`);
      const j = (await r.json().catch(() => null)) as { success?: boolean; results?: SmGeoResult[]; error?: string } | null;
      if (j?.success && Array.isArray(j.results)) {
        setSmResults(j.results);
        if (!j.results.length) toast.info('Aucun résultat OpenStreetMap — épinglez le supermarché sur la carte ou saisissez ses coordonnées');
      } else {
        toast.error(j?.error ?? 'Recherche impossible');
      }
    } catch {
      toast.error('Recherche impossible — vérifiez votre connexion');
    } finally {
      setSmSearching(false);
    }
  };

  /* Un résultat choisi → remplit nom + adresse + coordonnées du magasin */
  const pickSmResult = (r: SmGeoResult) => {
    setSmName(r.name);
    setSmLat(r.lat.toFixed(6));
    setSmLng(r.lng.toFixed(6));
    if (r.address) setSmAddress(r.address);
    setSmResults([]);
    setSmQuery('');
    smSkipCenterRef.current = false; /* → recentrage sur la position choisie */
    toast.success('Coordonnées du supermarché trouvées — ajustez l\u2019épingle si besoin');
  };

  /* ── v38 — Mini-carte Leaflet dans le formulaire : épingle DÉPLAÇABLE
     pour ajuster la position exacte du supermarché (entrée du magasin,
     pas le centre-ville) — l'itinéraire Google Maps des membres part
     exactement de ce point. Créée une seule fois par ouverture ; un
     clic sur la carte ou un drag de l'épingle met à jour lat/lng. */
  const smLatN = parseFloat(smLat.replace(',', '.'));
  const smLngN = parseFloat(smLng.replace(',', '.'));
  const smHasPin = Number.isFinite(smLatN) && Number.isFinite(smLngN);

  useEffect(() => {
    if (!smFormOpen || !smHasPin) return;
    let disposed = false;
    (async () => {
      try {
        const L = (await import('leaflet')) as typeof import('leaflet');
        if (disposed || !smMapDivRef.current) return;
        /* Le div a été remonté (réouverture / coordonnées redevenues valides)
           → l'ancienne instance Leaflet pointe sur un DOM détaché : on la détruit. */
        if (smMapRef.current && smMapRef.current.getContainer() !== smMapDivRef.current) {
          smMapRef.current.remove();
          smMapRef.current = null;
          smMarkerRef.current = null;
        }
        if (!smMapRef.current) {
          const map = L.map(smMapDivRef.current, { zoomControl: true, attributionControl: true }).setView([smLatN, smLngN], 16);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap',
            maxZoom: 19,
          }).addTo(map);
          map.on('click', (e) => {
            smMarkerRef.current?.setLatLng(e.latlng);
            smSkipCenterRef.current = true;
            setSmLat(e.latlng.lat.toFixed(6));
            setSmLng(e.latlng.lng.toFixed(6));
          });
          smMapRef.current = map;
        }
        const map = smMapRef.current;
        if (!smMarkerRef.current) {
          const marker = L.marker([smLatN, smLngN], {
            draggable: true,
            icon: L.divIcon({
              className: '',
              html: '<svg width="28" height="40" viewBox="0 0 28 40" xmlns="http://www.w3.org/2000/svg"><path d="M14 0C6.3 0 0 6.3 0 14c0 10.5 14 26 14 26s14-15.5 14-26C28 6.3 21.7 0 14 0z" fill="#6B46C1" stroke="#ffffff" stroke-width="2"/><circle cx="14" cy="14" r="5" fill="#22E3C0"/></svg>',
              iconSize: [28, 40],
              iconAnchor: [14, 38],
            }),
          }).addTo(map);
          marker.on('dragend', () => {
            const ll = smMarkerRef.current?.getLatLng();
            if (!ll) return;
            smSkipCenterRef.current = true;
            setSmLat(ll.lat.toFixed(6));
            setSmLng(ll.lng.toFixed(6));
          });
          smMarkerRef.current = marker;
        }
        /* Recentrage SEULEMENT quand les coordonnées changent hors de la
           carte (recherche OSM, saisie manuelle, GPS) — pas pendant un drag. */
        const ll = smMarkerRef.current.getLatLng();
        if (!smSkipCenterRef.current && (Math.abs(ll.lat - smLatN) > 1e-9 || Math.abs(ll.lng - smLngN) > 1e-9)) {
          smMarkerRef.current.setLatLng([smLatN, smLngN]);
          map.setView([smLatN, smLngN], Math.max(map.getZoom(), 16));
        }
        smSkipCenterRef.current = false;
        /* La modale s'anime (framer-motion) → la taille du conteneur
           change après montage : Leaflet a besoin d'invalidateSize. */
        setTimeout(() => void smMapRef.current?.invalidateSize(), 150);
        setTimeout(() => void smMapRef.current?.invalidateSize(), 450);
      } catch (e) {
        console.error('[SmartShopAdminV2] mini-carte supermarché:', e);
      }
    })();
    return () => {
      disposed = true;
    };
  }, [smFormOpen, smHasPin, smLatN, smLngN]);

  /* Fermeture de la modale → on détruit la carte (le div va disparaître). */
  useEffect(() => {
    if (!smFormOpen) {
      smMapRef.current?.remove();
      smMapRef.current = null;
      smMarkerRef.current = null;
      setSmResults([]);
      setSmPinAddr(null);
    }
  }, [smFormOpen]);

  /* ── v38 — Géocodage inverse sous la carte : après un drag/clic,
     l'admin vérifie d'un coup d'œil l'adresse du point épinglé. */
  useEffect(() => {
    if (!smFormOpen || !smHasPin) {
      setSmPinAddr(null);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      fetch(`/api/shop/geocode?lat=${smLatN}&lng=${smLngN}`)
        .then((r) => r.json() as Promise<{ success?: boolean; address?: string | null }>)
        .then((j) => {
          if (!cancelled) setSmPinAddr(j.success ? (j.address ?? null) : null);
        })
        .catch(() => {
          if (!cancelled) setSmPinAddr(null);
        });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [smFormOpen, smHasPin, smLatN, smLngN]);

  const submitSupermarket = async () => {
    const lat = parseFloat(smLat.replace(',', '.'));
    const lng = parseFloat(smLng.replace(',', '.'));
    if (!smName.trim()) { toast.error('Nom du supermarché requis'); return; }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) { toast.error('Latitude invalide (ex. 14.71670)'); return; }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) { toast.error('Longitude invalide (ex. -17.46670)'); return; }
    setSmSaving(true);
    try {
      await shopApi('save-supermarket', {
        supermarketId: smEditId,
        name: smName.trim(),
        lat,
        lng,
        address: smAddress.trim(),
        isDefault: smDefault,
      });
      toast.success(smEditId ? 'Supermarché mis à jour' : 'Supermarché ajouté — visible dans l\u2019app /shop');
      setSmFormOpen(false);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setSmSaving(false);
    }
  };

  const deleteSupermarket = async (s: SupermarketT) => {
    if (!window.confirm(`Retirer « ${s.name} » du foyer ? L'app n'affichera plus ce magasin.`)) return;
    try {
      await shopApi('delete-supermarket', { supermarketId: s.id });
      toast.success('Supermarché retiré');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  /* ═══ RENDU ═══ */
  if (loading && !data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center rounded-[28px] bg-[#07050f]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: TEAL }} />
          <p className="text-sm" style={{ color: MUTED_W }}>Chargement du SmartShop…</p>
        </div>
      </div>
    );
  }

  const detailList = data?.lists.find((l) => l.id === detailId) ?? null;

  return (
    <div className="w-full bg-[#07050f] text-white">
      <div className="flex min-h-screen">
        {/* ═══ SIDEBAR — 260 px, logo Maellis, 5 entrées, avatar + déconnexion (spec) ═══ */}
        <aside className="hidden w-[260px] shrink-0 flex-col border-r border-white/10 bg-white/[0.03] md:flex">
          {/* Logo Maellis */}
          <div className="flex items-center gap-3 px-5 pb-6 pt-6">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl"
              style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}>
              <ShoppingCart className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight">Maellis</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: MUTED_W }}>
                SmartShop Admin
              </p>
            </div>
          </div>

          {/* Navigation — SmartShop · Frigo · Stats · Historique · Paramètres (spec) */}
          <nav className="flex flex-col gap-1 px-3" aria-label="Navigation SmartShop">
            <SideBtn active={tab === 'todo'} onClick={() => setTab('todo')} icon={<ShoppingCart className="h-4 w-4" />} label="SmartShop" badge={data?.lists.length ?? 0} />
            <SideBtn active={tab === 'promos'} onClick={() => setTab('promos')} icon={<Tag className="h-4 w-4" />} label="Promos" badge={(data?.promos ?? []).filter((p) => p.active).length || undefined} />
            <SideBtn active={tab === 'fridge'} onClick={() => setTab('fridge')} icon={<Refrigerator className="h-4 w-4" />} label="Frigo" badge={data?.fridgeStats.expiringSoon ?? 0} danger={(data?.fridgeStats.expiringSoon ?? 0) > 0} />
            <SideBtn active={tab === 'stats'} onClick={() => setTab('stats')} icon={<TrendingUp className="h-4 w-4" />} label="Stats" />
            <SideBtn active={tab === 'done'} onClick={() => setTab('done')} icon={<Receipt className="h-4 w-4" />} label="Historique" badge={data?.sessions.length ?? 0} />
            <a href="/dashboard/settings"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors hover:bg-white/[0.06]"
              style={{ color: MUTED_W }}>
              <Settings className="h-4 w-4" /> Paramètres
            </a>
          </nav>

          {/* Stat temps réel + mini-stats */}
          <div className="mt-6 px-5">
            <div className="flex items-center gap-2 text-[11px]" style={{ color: MUTED_W }}>
              <span className={`h-2 w-2 rounded-full ${rtOnline ? 'bg-[#10B981]' : 'bg-[#F59E0B]'}`} />
              {rtOnline ? 'Synchro temps réel active' : 'Synchro en attente…'}
            </div>
            <div className={`${CARD} mt-3 p-3`}>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>Ce mois-ci</p>
              <p className="mt-1 text-lg font-extrabold tabular-nums">{fmt(data?.stats.monthTotalCents ?? 0)}</p>
              <p className="text-[11px]" style={{ color: MUTED_W }}>
                {data?.stats.monthSessions ?? 0} session(s) · moy. {fmt(data?.stats.avgSessionCents ?? 0)}
              </p>
            </div>
          </div>

          {/* AVATAR + DÉCONNEXION (bas de sidebar) */}
          <div className="mt-auto border-t border-white/10 px-4 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-extrabold text-white"
                style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }} aria-hidden="true">
                {(data?.me ?? 'M').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{data?.me ?? 'Admin'}</p>
                <p className="text-[10px]" style={{ color: MUTED_W }}>Administrateur foyer</p>
              </div>
            </div>
            <button
              onClick={() => void logout()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 py-2.5 text-xs font-bold text-[#ff6b4a] transition-colors hover:bg-[#ff6b4a]/20"
            >
              <LogOut className="h-4 w-4" /> Déconnexion
            </button>
          </div>
        </aside>

        {/* ═══ CONTENU ═══ */}
        <main className="min-w-0 flex-1">
          {/* Onglets mobiles */}
          <div className="flex gap-2 overflow-x-auto border-b border-white/10 px-4 py-3 md:hidden">
            <MobileTab active={tab === 'todo'} onClick={() => setTab('todo')} label="À faire" />
            <MobileTab active={tab === 'promos'} onClick={() => setTab('promos')} label="Promos" />
            <MobileTab active={tab === 'done'} onClick={() => setTab('done')} label="Faites" />
            <MobileTab active={tab === 'fridge'} onClick={() => setTab('fridge')} label="Frigo" />
            <MobileTab active={tab === 'stats'} onClick={() => setTab('stats')} label="Stats" />
            <button onClick={() => void logout()} className="ml-auto rounded-xl border border-[#ff6b4a]/30 px-3 text-xs font-bold text-[#ff6b4a]" aria-label="Déconnexion">
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE }} className="p-5 sm:p-7">
            {tab === 'todo' && renderTodo()}
            {tab === 'promos' && renderPromosAdmin()}
            {tab === 'done' && renderDone()}
            {tab === 'fridge' && renderFridge()}
            {tab === 'stats' && renderStats()}
          </motion.div>
        </main>
      </div>

      {/* ═══ MODALES ═══ */}
      {/* Créer une liste — assistant v52 : nom pré-rempli, bouton toujours
          actif, suggestions favoris, ouverture automatique du détail.
          Montage conditionnel = instance neuve à chaque ouverture. */}
      {createOpen && (
        <CreateListSheet
          onClose={() => setCreateOpen(false)}
          onCreated={(list) => {
            setCreateOpen(false);
            void (async () => {
              await refresh();
              setDetailId(list.id);
            })();
          }}
          supermarkets={data?.supermarkets ?? []}
          favorites={data?.favorites ?? []}
        />
      )}

      {/* Détail liste */}
      <DarkModal open={Boolean(detailList)} onClose={() => setDetailId(null)} title={detailList?.name ?? 'Liste'} wide>
        {detailList && (
          <>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-3 text-xs" style={{ color: MUTED_W }}>
                <span className="rounded-full bg-white/10 px-2.5 py-1 font-bold text-white">
                  {detailList.items.filter((i) => i.isChecked).length}/{detailList.items.length} achetés
                </span>
                <span className="tabular-nums font-bold text-white">{fmt(detailList.spentCents)}</span>
              </div>
              <button onClick={() => void toggleGuided(detailList)}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold"
                style={detailList.guidedMode ? { borderColor: PURPLE, color: '#C4B5FD' } : { color: MUTED_W }}>
                <MapPin className="h-3.5 w-3.5" /> Guidé {detailList.guidedMode ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {detailList.items.map((i) => (
                <div key={i.id} className="flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
                  <button onClick={() => void toggleItem(detailList.id, i.id)}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${i.isChecked ? 'text-white' : ''}`}
                    style={i.isChecked ? { background: '#10B981', borderColor: '#10B981' } : { borderColor: 'rgba(255,255,255,0.25)' }}
                    aria-label={i.isChecked ? `Décocher ${i.productName}` : `Cocher ${i.productName}`}>
                    {i.isChecked && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-sm font-semibold ${i.isChecked ? 'text-white/40 line-through' : ''}`}>{i.productName}</p>
                    <p className="text-[10px]" style={{ color: MUTED_W }}>
                      {i.quantity} {i.unit}{i.priceCents ? ` · ${fmt(i.priceCents)}` : ''}{i.aisle ? ` · ${i.aisle}` : ''}
                    </p>
                  </div>
                  <button onClick={() => void deleteItem(detailList.id, i.id)} className="p-1" aria-label={`Supprimer ${i.productName}`}>
                    <Trash2 className="h-3.5 w-3.5 text-[#ff6b4a]" />
                  </button>
                </div>
              ))}
              {!detailList.items.length && <p className="py-6 text-center text-xs" style={{ color: MUTED_W }}>Liste vide.</p>}
            </div>
            {/* Ajout rapide */}
            <div className="mt-3 flex gap-2">
              <input value={addItemName} onChange={(e) => setAddItemName(e.target.value)} placeholder="Ajouter un article…"
                className={darkInput} />
              <input value={addItemPrice} onChange={(e) => setAddItemPrice(e.target.value)} inputMode="decimal" placeholder="Prix F"
                className={`${darkInput} w-24 shrink-0 tabular-nums`} />
              <button onClick={() => void addItem(detailList.id)} className="shrink-0 rounded-xl px-3 text-white" style={{ background: PURPLE }} aria-label="Ajouter">
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex gap-2">
              <button onClick={() => { setRenameId(detailList.id); setRenameValue(detailList.name); }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 py-2.5 text-xs font-bold" style={{ color: MUTED_W }}>
                <Pencil className="h-3.5 w-3.5" /> Renommer
              </button>
              <button onClick={() => setDeleteTarget({ kind: 'list', id: detailList.id, name: detailList.name })}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 py-2.5 text-xs font-bold text-[#ff6b4a]">
                <Trash2 className="h-3.5 w-3.5" /> Supprimer
              </button>
            </div>
          </>
        )}
      </DarkModal>

      {/* Renommer */}
      <DarkModal open={Boolean(renameId)} onClose={() => setRenameId(null)} title="Renommer la liste">
        <input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} className={darkInput} />
        <button onClick={() => void renameList()} className="mt-4 w-full rounded-xl py-3 text-sm font-bold text-white" style={{ background: PURPLE }}>
          Enregistrer
        </button>
      </DarkModal>

      {/* Confirmation suppression */}
      <DarkModal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Confirmer la suppression">
        <p className="text-sm" style={{ color: MUTED_W }}>
          Supprimer <span className="font-bold text-white">« {deleteTarget?.name} »</span> ? Cette action est définitive.
        </p>
        <div className="mt-4 flex gap-2">
          <button onClick={() => setDeleteTarget(null)} className="flex-1 rounded-xl border border-white/15 py-2.5 text-sm font-bold" style={{ color: MUTED_W }}>
            Annuler
          </button>
          <button
            onClick={() => deleteTarget?.kind === 'list' ? void deleteList(deleteTarget.id) : deleteTarget ? void deleteFridgeItem(deleteTarget.id) : undefined}
            className="flex-1 rounded-xl bg-[#EF4444] py-2.5 text-sm font-bold text-white">
            Supprimer
          </button>
        </div>
      </DarkModal>

      {/* Formulaire supermarché — RECHERCHE OSM + CARTE ÉPINGLE DÉPLAÇABLE + NOM/LAT/LNG (v38) :
          les coordonnées enregistrées sont celles DU SUPERMARCHÉ (précision de l'itinéraire
          Google Maps des membres) — plus de confusion avec la position GPS de l'admin. */}
      <DarkModal open={smFormOpen} onClose={() => setSmFormOpen(false)} title={smEditId ? 'Modifier le supermarché' : 'Nouveau supermarché'}>
        <p className="mb-3 text-xs" style={{ color: MUTED_W }}>
          Les coordonnées du <span className="font-bold text-white">supermarché</span> alimentent
          l&apos;app /shop : « supermarché {smName || 'Auchan'} · itinéraire » — Google Maps part
          exactement de ce point pour toute la famille.
        </p>

        {/* v38 — Recherche par nom (OpenStreetMap) : remplit les VRAIES coordonnées du magasin */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide" style={{ color: TEAL }}>
            <Search className="h-3.5 w-3.5" /> Trouver le supermarché sur OpenStreetMap
          </p>
          <div className="flex gap-2">
            <input
              value={smQuery}
              onChange={(e) => setSmQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void searchSupermarket(); } }}
              placeholder="Nom + ville (ex. Auchan Liberté 6 Dakar)"
              className={darkInput}
              aria-label="Recherche du supermarché"
            />
            <button
              onClick={() => void searchSupermarket()}
              disabled={smSearching}
              className="shrink-0 rounded-xl px-3.5 py-2.5 text-xs font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
              style={{ background: TEAL, color: '#053734' }}
            >
              {smSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Chercher'}
            </button>
          </div>
          {!!smResults.length && (
            <div className="mt-2 space-y-1.5">
              {smResults.map((r) => (
                <button
                  key={r.id}
                  onClick={() => pickSmResult(r)}
                  className="flex w-full items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-left transition-colors hover:bg-white/[0.08]"
                >
                  <Store className="mt-0.5 h-4 w-4 shrink-0" style={{ color: TEAL }} />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-bold text-white">{r.name}</span>
                    <span className="block truncate text-[10px]" style={{ color: MUTED_W }}>
                      {r.kind}{r.address ? ` · ${r.address}` : ''} · {r.lat.toFixed(5)}, {r.lng.toFixed(5)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <input value={smName} onChange={(e) => setSmName(e.target.value)} placeholder="Nom (ex. Auchan Liberté 6) *" className={`${darkInput} mt-3`} />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input
            value={smLat}
            onChange={(e) => { setSmLat(e.target.value); smSkipCenterRef.current = false; }}
            inputMode="decimal"
            placeholder="Latitude * (14.7167)"
            className={`${darkInput} tabular-nums`}
            aria-label="Latitude"
          />
          <input
            value={smLng}
            onChange={(e) => { setSmLng(e.target.value); smSkipCenterRef.current = false; }}
            inputMode="decimal"
            placeholder="Longitude * (-17.4667)"
            className={`${darkInput} tabular-nums`}
            aria-label="Longitude"
          />
        </div>

        {/* v38 — Mini-carte de PRÉCISION : épingle déplaçable + clic pour positionner.
            L'itinéraire des membres part exactement du point épinglé. */}
        {smHasPin ? (
          <div className="mt-3 overflow-hidden rounded-2xl border border-white/10">
            <div ref={smMapDivRef} className="h-[210px] w-full" style={{ background: '#E5E7EB' }} aria-label="Carte de précision du supermarché" />
            <div className="bg-white/[0.04] px-3 py-2">
              <p className="text-[10px] leading-snug" style={{ color: MUTED_W }}>
                Déplacez l&apos;épingle (ou touchez la carte) pour ajuster à l&apos;entrée du magasin.
                {smPinAddr ? (
                  <>
                    {' '}Position vérifiée : <span className="font-bold text-white/85">{smPinAddr}</span>
                  </>
                ) : null}
              </p>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded-2xl border border-dashed border-white/15 px-3 py-2.5 text-[10px] leading-snug" style={{ color: MUTED_W }}>
            Saisissez latitude/longitude, cherchez le magasin par nom, ou utilisez le GPS si vous êtes
            dans le supermarché — la carte de précision apparaîtra ici.
          </p>
        )}

        {/* GPS de l'admin — uniquement si l'admin SE TROUVE dans le magasin */}
        <button
          onClick={useMyPosition}
          disabled={smLocating}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition-transform active:scale-95"
          style={{ borderColor: 'rgba(34,227,192,0.4)', color: TEAL }}
        >
          {smLocating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
          {smLocating ? 'Localisation en cours…' : 'Je suis DANS le supermarché — utiliser ma position (GPS)'}
        </button>
        <input value={smAddress} onChange={(e) => setSmAddress(e.target.value)} placeholder="Adresse (optionnelle — ex. Route de Ouakam, Dakar)" className={`${darkInput} mt-2`} />
        <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm" style={{ color: MUTED_W }}>
          <input type="checkbox" checked={smDefault} onChange={(e) => setSmDefault(e.target.checked)} className="h-4 w-4 accent-[#6B46C1]" />
          Magasin mis en avant sur l&apos;accueil de l&apos;app
        </label>
        <button
          onClick={() => void submitSupermarket()}
          disabled={smSaving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}
        >
          {smSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          {smEditId ? 'Enregistrer les modifications' : 'Ajouter le supermarché'}
        </button>
      </DarkModal>

      {/* Modifier produit frigo */}
      <DarkModal open={Boolean(fridgeEdit)} onClose={() => setFridgeEdit(null)} title={fridgeEdit?.name ?? 'Produit'}>
        <div className="grid grid-cols-3 gap-2">
          {[
            { k: 'frigo', l: 'Frigo', i: <Refrigerator className="h-3.5 w-3.5" /> },
            { k: 'congelateur', l: 'Congél.', i: <Snowflake className="h-3.5 w-3.5" /> },
            { k: 'placard', l: 'Placard', i: <Package className="h-3.5 w-3.5" /> },
          ].map((loc) => (
            <button key={loc.k} onClick={() => setFeLocation(loc.k)}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold ${feLocation === loc.k ? 'text-white' : ''}`}
              style={feLocation === loc.k ? { background: PURPLE, borderColor: PURPLE } : { borderColor: 'rgba(255,255,255,0.15)', color: MUTED_W }}>
              {loc.i} {loc.l}
            </button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input type="number" min={0} value={feQty} onChange={(e) => setFeQty(Number(e.target.value) || 1)} className={`${darkInput} tabular-nums`} aria-label="Quantité" />
          <input type="date" value={feExp} onChange={(e) => setFeExp(e.target.value)} className={`${darkInput} [color-scheme:dark]`} aria-label="Péremption" />
        </div>
        <button onClick={() => void saveFridgeEdit()} className="mt-4 w-full rounded-xl py-3 text-sm font-bold text-white" style={{ background: TEAL, color: '#053734' }}>
          Enregistrer
        </button>
      </DarkModal>

      {/* Ticket */}
      <DarkModal open={Boolean(ticketModal)} onClose={() => setTicketModal(null)} title={`Ticket ${ticketModal?.ticketId ?? ''}`}>
        {ticketModal && (
          <>
            <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-xl bg-white/[0.04] p-3">
              {ticketModal.lines.map((l, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="truncate pr-2">{l.name} × {l.quantity}</span>
                  <span className="font-bold tabular-nums">{fmt(l.unitPriceCents * l.quantity)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-white/10 pt-2 text-base font-extrabold">
                <span>TOTAL</span><span className="tabular-nums">{fmt(ticketModal.totalCents)}</span>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button onClick={() => downloadTicketPNG({ ...ticketModal, createdAt: new Date(ticketModal.createdAt ?? new Date()) })}
                className="flex flex-col items-center justify-center gap-1 rounded-xl border border-white/15 py-3 text-[11px] font-bold" style={{ color: MUTED_W }}>
                <Download className="h-4 w-4" /> PNG
              </button>
              <button onClick={() => shareTicketWhatsApp({ ...ticketModal, createdAt: new Date(ticketModal.createdAt ?? new Date()) })}
                className="flex flex-col items-center gap-1 rounded-xl border border-white/15 py-3 text-[11px] font-bold" style={{ color: MUTED_W }}>
                <FileDown className="h-4 w-4" /> WhatsApp
              </button>
              <button onClick={() => void recreateSession({ id: ticketModal.sessionId })}
                className="flex flex-col items-center gap-1 rounded-xl py-3 text-[11px] font-bold text-white" style={{ background: PURPLE }}>
                <RotateCcw className="h-4 w-4" /> Recréer
              </button>
            </div>
          </>
        )}
      </DarkModal>
    </div>
  );

  /* ═══ ONGLET 1 — COURSES À FAIRE ═══ */
  function SideBtn({ active, onClick, icon, label, badge, danger }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: number; danger?: boolean }) {
    return (
      <button onClick={onClick}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all ${active ? 'bg-white/[0.08] text-white' : ''}`}
        style={active ? { boxShadow: `inset 0 0 0 1px ${PURPLE}66` } : { color: MUTED_W }}>
        <span style={active ? { color: '#C4B5FD' } : undefined}>{icon}</span>
        {label}
        {badge !== undefined && badge > 0 && (
          <span className="ml-auto rounded-full px-2 py-0.5 text-[10px] font-extrabold"
            style={danger ? { background: 'rgba(255,107,74,0.18)', color: CORAL } : { background: `${PURPLE}44`, color: '#C4B5FD' }}>
            {badge}
          </span>
        )}
      </button>
    );
  }

  function MobileTab({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
    return (
      <button onClick={onClick}
        className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${active ? 'text-white' : ''}`}
        style={active ? { background: PURPLE } : { background: 'rgba(255,255,255,0.06)', color: MUTED_W }}>
        {label}
      </button>
    );
  }

  function renderTodo() {
    return (
      <div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Courses à faire</h1>
            <p className="text-xs" style={{ color: MUTED_W }}>
              {data?.lists.length ?? 0} liste(s) active(s) — visibles aussi sur les QR Personnel et Salon.
            </p>
          </div>
          <button onClick={() => setCreateOpen(true)}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white transition-transform active:scale-95"
            style={{ background: PURPLE }}>
            <Plus className="h-4 w-4" /> Nouvelle liste
          </button>
        </div>

        {!data?.lists.length ? (
          <div className={`${CARD} flex flex-col items-center gap-3 py-14 text-center`}>
            <ListChecks className="h-10 w-10 text-white/25" />
            <p className="text-sm font-bold">Aucune liste en cours</p>
            <p className="text-xs" style={{ color: MUTED_W }}>Créez une liste — elle apparaît instantanément sur les QR de la maison.</p>
            <button onClick={() => setCreateOpen(true)} className="mt-1 rounded-xl px-4 py-2.5 text-xs font-bold text-white" style={{ background: PURPLE }}>
              Créer maintenant
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.lists.map((l) => {
              const done = l.items.filter((i) => i.isChecked).length;
              const total = l.items.length;
              const pct = total ? Math.round((done / total) * 100) : 0;
              const next = l.guidedMode ? l.items.find((i) => !i.isChecked) : null;
              return (
                <div key={l.id} className={`${CARD} flex flex-col p-5 transition-transform hover:-translate-y-0.5`}>
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-base font-extrabold tracking-tight">{l.name}</p>
                      <p className="mt-0.5 text-[11px]" style={{ color: MUTED_W }}>
                        {fmtDate(l.startedAt)} · {fmt(l.spentCents)}{l.budgetCents ? ` / ${fmt(l.budgetCents)}` : ''}
                      </p>
                    </div>
                    {l.guidedMode && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[9px] font-extrabold"
                        style={{ background: `${PURPLE}33`, color: '#C4B5FD' }}>
                        <MapPin className="h-2.5 w-2.5" /> GUIDÉ
                      </span>
                    )}
                  </div>

                  <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${TEAL}, #10B981)` }} />
                  </div>
                  <p className="mb-3 text-[11px]" style={{ color: MUTED_W }}>
                    {done}/{total} achetés · {total - done} restant(s)
                  </p>

                  {/* Aperçu articles */}
                  <div className="mb-4 flex flex-wrap gap-1.5">
                    {next && (
                      <span className="flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold text-white" style={{ background: PURPLE }}>
                        <MapPin className="h-2.5 w-2.5" /> {next.productName.length > 16 ? `${next.productName.slice(0, 15)}…` : next.productName}
                      </span>
                    )}
                    {l.items.filter((i) => !i.isChecked && i.id !== next?.id).slice(0, 3).map((i) => (
                      <span key={i.id} className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold" style={{ color: MUTED_W }}>
                        {i.productName.length > 16 ? `${i.productName.slice(0, 15)}…` : i.productName}
                      </span>
                    ))}
                    {total - done > 4 && (
                      <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-semibold" style={{ color: MUTED_W }}>
                        +{total - done - 4}
                      </span>
                    )}
                    {total - done === 0 && (
                      <span className="flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold" style={{ background: 'rgba(16,185,129,0.15)', color: '#10B981' }}>
                        <Sparkles className="h-2.5 w-2.5" /> Prête à clôturer
                      </span>
                    )}
                  </div>

                  <div className="mt-auto flex gap-2">
                    <button onClick={() => setDetailId(l.id)} className="flex-1 rounded-xl py-2.5 text-xs font-bold text-white" style={{ background: PURPLE }}>
                      Voir
                    </button>
                    <button onClick={() => { setRenameId(l.id); setRenameValue(l.name); }}
                      className="rounded-xl border border-white/15 px-3 py-2.5" style={{ color: MUTED_W }} aria-label={`Renommer ${l.name}`}>
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => setDeleteTarget({ kind: 'list', id: l.id, name: l.name })}
                      className="rounded-xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/10 px-3 py-2.5 text-[#ff6b4a]" aria-label={`Supprimer ${l.name}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Supermarché proche — géolocalisation du magasin + itinéraire (v34) */}
        <div className="mt-6">
          <SupermarketNearCard />
        </div>
      </div>
    );
  }

  /* ═══ ONGLET 2 — COURSES FAITES ═══ */
  function renderDone() {
    return (
      <div>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Courses faites</h1>
            <p className="text-xs" style={{ color: MUTED_W }}>Sessions clôturées — tickets et re-livraison de liste.</p>
          </div>
          <div className="flex gap-2">
            <select value={period} onChange={(e) => setPeriod(e.target.value as 'week' | 'month' | 'all')}
              className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold text-white outline-none [color-scheme:dark]">
              <option value="week">Cette semaine</option>
              <option value="month">Ce mois</option>
              <option value="all">Tout l'historique</option>
            </select>
            <button onClick={exportCsv} className="flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold"
              style={{ color: MUTED_W }}>
              <Download className="h-4 w-4" /> CSV
            </button>
          </div>
        </div>

        {/* Stats période + filtres (période · magasin · montant min/max — spec) */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Sessions" value={String(filteredSessions.length)} icon={<Receipt className="h-4 w-4" />} />
          <StatCard label="Total période" value={fmt(sessionTotal)} icon={<Wallet className="h-4 w-4" />} />
          <StatCard label="Moyenne" value={fmt(filteredSessions.length ? Math.round(sessionTotal / filteredSessions.length) : 0)} icon={<TrendingUp className="h-4 w-4" />} />
          <StatCard label="Articles achetés" value={String(filteredSessions.reduce((s, x) => s + x.items.length, 0))} icon={<ListChecks className="h-4 w-4" />} />
        </div>

        <div className={`${CARD} mb-4 flex flex-wrap items-end gap-2 p-4`}>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>Période</label>
            <select value={period} onChange={(e) => setPeriod(e.target.value as 'week' | 'month' | 'all')}
              className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold text-white outline-none [color-scheme:dark]">
              <option value="week">Cette semaine</option>
              <option value="month">Ce mois</option>
              <option value="all">Tout l'historique</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>Magasin</label>
            <select value={storeFilter} onChange={(e) => setStoreFilter(e.target.value)}
              className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold text-white outline-none [color-scheme:dark]">
              <option value="">Tous les magasins</option>
              {availableStores.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>Min (F)</label>
            <input value={minAmt} onChange={(e) => setMinAmt(e.target.value)} inputMode="numeric" placeholder="0"
              className="w-24 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold tabular-nums text-white outline-none" />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>Max (F)</label>
            <input value={maxAmt} onChange={(e) => setMaxAmt(e.target.value)} inputMode="numeric" placeholder="∞"
              className="w-24 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-xs font-bold tabular-nums text-white outline-none" />
          </div>
          {(storeFilter || minAmt || maxAmt) && (
            <button onClick={() => { setStoreFilter(''); setMinAmt(''); setMaxAmt(''); }}
              className="rounded-xl border border-white/15 px-3 py-2.5 text-xs font-bold" style={{ color: MUTED_W }}>
              Réinitialiser
            </button>
          )}
          <button onClick={exportCsv} className="ml-auto flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold"
            style={{ color: MUTED_W }}>
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>

        {!filteredSessions.length ? (
          <div className={`${CARD} py-12 text-center`}>
            <Receipt className="mx-auto h-10 w-10 text-white/25" />
            <p className="mt-3 text-sm font-bold">Aucune session sur cette période</p>
          </div>
        ) : (
          <div className={`${CARD} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED_W }}>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Liste</th>
                    <th className="px-4 py-3">Magasin</th>
                    <th className="px-4 py-3 text-center">Articles</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSessions.map((s) => (
                    <tr key={s.id} className="border-b border-white/5 transition-colors hover:bg-white/[0.04]">
                      <td className="px-4 py-3 font-semibold">{fmtDate(s.closedAt)}</td>
                      <td className="px-4 py-3" style={{ color: MUTED_W }}>{listNameForSession(s)}</td>
                      <td className="px-4 py-3" style={{ color: MUTED_W }}>{s.storeName ?? '—'}</td>
                      <td className="px-4 py-3 text-center tabular-nums">{s.items.length}</td>
                      <td className="px-4 py-3 text-right font-extrabold tabular-nums" style={{ color: TEAL }}>{fmt(s.totalCents)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button onClick={() => openTicket(s)} className="rounded-lg border border-white/15 p-2" style={{ color: MUTED_W }} aria-label="Voir le ticket">
                            <Receipt className="h-3.5 w-3.5" />
                          </button>
                          <button onClick={() => void recreateSession(s)} className="rounded-lg border border-white/15 p-2" style={{ color: MUTED_W }} aria-label="Recréer cette liste">
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  function StatCard({ label, value, icon, accent }: { label: string; value: string; icon: ReactNode; accent?: boolean }) {
    return (
      <div className={`${CARD} p-4`} style={accent ? { borderColor: 'rgba(255,122,89,0.45)', background: 'rgba(255,122,89,0.10)' } : undefined}>
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest" style={{ color: accent ? '#FF7A59' : MUTED_W }}>
          {icon} {label}
        </div>
        <p className="mt-1.5 text-lg font-extrabold tabular-nums">{value}</p>
      </div>
    );
  }

  /* ═══ VUE PROMOS — saisie manuelle des promotions (MVP, spec v33) ═══ */
  const openPromoForm = (p?: PromoT) => {
    if (p) {
      setPromoEditId(p.id);
      setPromoTitle(p.title);
      setPromoStore(p.storeName);
      setPromoCat(p.category);
      setPromoOldPrice(p.oldPriceCents ? String(Math.round(p.oldPriceCents / 100)) : '');
      setPromoNewPrice(p.newPriceCents ? String(Math.round(p.newPriceCents / 100)) : '');
      setPromoNote(p.note ?? '');
      setPromoEndsAt(p.endsAt ? new Date(p.endsAt).toISOString().slice(0, 10) : '');
    } else {
      setPromoEditId(null);
      setPromoTitle('');
      setPromoStore('');
      setPromoCat('alimentaire');
      setPromoOldPrice('');
      setPromoNewPrice('');
      setPromoNote('');
      setPromoEndsAt('');
    }
    setPromoFormOpen(true);
  };

  const submitPromo = async () => {
    const title = promoTitle.trim();
    const storeName = promoStore.trim();
    const newPriceCents = Math.round(parseFloat(promoNewPrice.replace(',', '.')) * 100) || 0;
    if (!title) { toast.error('Nom du produit requis'); return; }
    if (!storeName) { toast.error('Nom du magasin requis'); return; }
    if (!newPriceCents) { toast.error('Prix promo requis'); return; }
    setPromoSaving(true);
    try {
      const payload = {
        title,
        storeName,
        category: promoCat,
        oldPriceCents: Math.round(parseFloat(promoOldPrice.replace(',', '.')) * 100) || 0,
        newPriceCents,
        note: promoNote.trim() || null,
        endsAt: promoEndsAt || null,
      };
      if (promoEditId) {
        await shopApi('update-promo', { promoId: promoEditId, ...payload });
        toast.success('Promo mise à jour — visible dans /shop en temps réel');
      } else {
        await shopApi('create-promo', payload);
        toast.success('Promo créée — visible dans /shop en temps réel');
      }
      setPromoFormOpen(false);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setPromoSaving(false);
    }
  };

  const togglePromoActive = async (p: PromoT) => {
    try {
      await shopApi('update-promo', { promoId: p.id, active: !p.active });
      toast.success(p.active ? 'Promo désactivée' : 'Promo réactivée');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  const deletePromo = async (p: PromoT) => {
    if (!window.confirm(`Supprimer définitivement la promo « ${p.title} » ?`)) return;
    try {
      await shopApi('delete-promo', { promoId: p.id });
      toast.success('Promo supprimée');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  function renderPromosAdmin() {
    const promos = data?.promos ?? [];
    const now = Date.now();
    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">Promos du foyer</h1>
            <p className="text-xs" style={{ color: MUTED_W }}>
              {promos.length} promotion(s) — visibles dans l&apos;onglet Promos de la PWA /shop, ajout à la liste en 1 clic.
            </p>
          </div>
          <button
            onClick={() => openPromoForm()}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white"
            style={{ background: PURPLE }}
          >
            <Plus className="h-4 w-4" /> Nouvelle promo
          </button>
        </div>

        {promos.length === 0 ? (
          <div className={`${CARD} flex flex-col items-center gap-3 p-10 text-center`}>
            <Tag className="h-9 w-9" style={{ color: TEAL }} />
            <p className="text-sm font-bold text-white">Aucune promo pour le moment</p>
            <p className="max-w-sm text-xs" style={{ color: MUTED_W }}>
              Créez les promotions en cours dans vos magasins (produit, prix avant/après, validité) — la famille les voit immédiatement sur /shop.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {promos.map((p) => {
              const pct = p.oldPriceCents > 0 ? Math.round(((p.oldPriceCents - p.newPriceCents) / p.oldPriceCents) * 100) : 0;
              const expired = p.endsAt ? new Date(p.endsAt).getTime() < now : false;
              return (
                <div key={p.id} className={`${CARD} p-4 ${p.active && !expired ? '' : 'opacity-60'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-white">{p.title}</p>
                      <p className="mt-0.5 truncate text-[11px]" style={{ color: MUTED_W }}>{p.storeName} · {p.category}</p>
                    </div>
                    {pct > 0 && (
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: CORAL }}>
                        -{pct} %
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    {p.oldPriceCents > 0 && <span className="text-xs line-through" style={{ color: MUTED_W }}>{fmt(p.oldPriceCents)}</span>}
                    <span className="text-lg font-extrabold tabular-nums" style={{ color: TEAL }}>{fmt(p.newPriceCents)}</span>
                  </div>
                  {p.note && <p className="mt-1 line-clamp-2 text-[11px]" style={{ color: MUTED_W }}>{p.note}</p>}
                  <p className="mt-1.5 text-[10px]" style={{ color: expired ? CORAL : MUTED_W }}>
                    {p.endsAt
                      ? expired
                        ? `Expirée depuis le ${new Date(p.endsAt).toLocaleDateString('fr-FR')}`
                        : `Valable jusqu'au ${new Date(p.endsAt).toLocaleDateString('fr-FR')}`
                      : 'Sans limite de date'}
                    {' · '}créée par {p.createdByName}
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    <button
                      onClick={() => void togglePromoActive(p)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 py-2 text-[10px] font-bold"
                      style={{ color: p.active ? CORAL : TEAL }}
                      aria-label={p.active ? 'Désactiver la promo' : 'Activer la promo'}
                    >
                      {p.active ? 'Désactiver' : 'Réactiver'}
                    </button>
                    <button
                      onClick={() => openPromoForm(p)}
                      className="rounded-lg border border-white/15 p-2" style={{ color: MUTED_W }}
                      aria-label={`Modifier la promo ${p.title}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => void deletePromo(p)}
                      className="rounded-lg border border-[#ff6b4a]/30 p-2" style={{ color: '#ff6b4a' }}
                      aria-label={`Supprimer la promo ${p.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Formulaire créer / modifier */}
        <DarkModal open={promoFormOpen} onClose={() => setPromoFormOpen(false)} title={promoEditId ? 'Modifier la promo' : 'Nouvelle promo'}>
          <input value={promoTitle} onChange={(e) => setPromoTitle(e.target.value)} placeholder="Produit promu (ex. Riz parfumé 5 kg)" className={darkInput} />
          <input value={promoStore} onChange={(e) => setPromoStore(e.target.value)} placeholder="Magasin (ex. Auchan Liberté 6)" className={`${darkInput} mt-2`} />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input value={promoOldPrice} onChange={(e) => setPromoOldPrice(e.target.value)} inputMode="decimal" placeholder="Prix habituel (F)" className={darkInput} />
            <input value={promoNewPrice} onChange={(e) => setPromoNewPrice(e.target.value)} inputMode="decimal" placeholder="Prix promo (F) *" className={darkInput} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select value={promoCat} onChange={(e) => setPromoCat(e.target.value)} className={darkInput}>
              {['légumes', 'viande', 'produits laitiers', 'boulangerie', 'boissons', 'surgelés', 'alimentaire', 'hygiène', 'entretien', 'autre'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input type="date" value={promoEndsAt} onChange={(e) => setPromoEndsAt(e.target.value)} className={darkInput} aria-label="Fin de validité" />
          </div>
          <input value={promoNote} onChange={(e) => setPromoNote(e.target.value)} placeholder="Précision (ex. Limité à 2 par client)" className={`${darkInput} mt-2`} />
          <button
            onClick={() => void submitPromo()}
            disabled={promoSaving}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
            style={{ background: PURPLE }}
          >
            {promoSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            {promoEditId ? 'Enregistrer les modifications' : 'Créer la promo'}
          </button>
        </DarkModal>
      </div>
    );
  }

  /* ═══ VUE STATS — données réelles du foyer ═══ */
  function renderStats() {
    const byCat = Object.entries(data?.stats.byCategory ?? {}).sort((a, b) => b[1] - a[1]);
    const maxCat = byCat[0]?.[1] ?? 1;
    return (
      <div>
        <div className="mb-5">
          <h1 className="text-xl font-extrabold tracking-tight">Stats</h1>
          <p className="text-xs" style={{ color: MUTED_W }}>Vue d'ensemble des courses du foyer.</p>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Total ce mois" value={fmt(data?.stats.monthTotalCents ?? 0)} icon={<Wallet className="h-4 w-4" />} />
          <StatCard label="Sessions (mois)" value={String(data?.stats.monthSessions ?? 0)} icon={<Receipt className="h-4 w-4" />} />
          <StatCard label="Panier moyen" value={fmt(data?.stats.avgSessionCents ?? 0)} icon={<TrendingUp className="h-4 w-4" />} />
          <StatCard label="Gaspillage évité" value={fmt(data?.fridgeStats.wastePreventedCents ?? 0)} icon={<Sparkles className="h-4 w-4" />} />
        </div>

        {/* Supermarché proche — géolocalisation du magasin + itinéraire (v34) */}
        <div className="mb-4">
          <SupermarketNearCard />
        </div>

        {/* Supermarchés du foyer — saisie LATITUDE / LONGITUDE par l'admin (v35) :
            ces coordonnées alimentent l'app /shop (« supermarché Auchan ·
            itinéraire ») même sans géolocalisation du téléphone. */}
        <div className="mb-4">
          <SupermarketsAdminCard
            supermarkets={data?.supermarkets ?? []}
            onAdd={() => openSmForm()}
            onEdit={openSmForm}
            onDelete={(s) => void deleteSupermarket(s)}
          />
        </div>

        <div className={`${CARD} p-5`}>
          <p className="mb-4 text-sm font-extrabold">Répartition par catégorie (ce mois)</p>
          {!byCat.length ? (
            <p className="py-6 text-center text-xs" style={{ color: MUTED_W }}>Aucune dépense ce mois-ci — les sessions clôturées alimentent ce graphique.</p>
          ) : (
            <div className="space-y-3">
              {byCat.map(([cat, cents]) => (
                <div key={cat}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-semibold capitalize">{cat}</span>
                    <span className="font-bold tabular-nums" style={{ color: MUTED_W }}>{fmt(cents)}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(4, Math.round((cents / maxCat) * 100))}%`, background: `linear-gradient(90deg, ${PURPLE}, ${TEAL})` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ═══ ONGLET 3 — FRIGO ═══ */
  function renderFridge() {
    const cols = [
      { key: 'frigo', label: 'Frigo', icon: <Refrigerator className="h-4 w-4" /> },
      { key: 'congelateur', label: 'Congélateur', icon: <Snowflake className="h-4 w-4" /> },
      { key: 'placard', label: 'Placard', icon: <Package className="h-4 w-4" /> },
    ];
    return (
      <div>
        <div className="mb-5">
          <h1 className="text-xl font-extrabold tracking-tight">Frigo</h1>
          <p className="text-xs" style={{ color: MUTED_W }}>
            Rempli automatiquement à chaque clôture de courses (SmartShop) — alertes J-3 / J-1 / J-0 gérées par Amina.
          </p>
        </div>

        {/* Stats */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Produits actifs" value={String(data?.fridgeStats.total ?? 0)} icon={<Refrigerator className="h-4 w-4" />} />
          <StatCard label="Expirent bientôt" value={String(data?.fridgeStats.expiringSoon ?? 0)} icon={<AlertTriangle className="h-4 w-4" />} accent={(data?.fridgeStats.expiringSoon ?? 0) > 0} />
          <StatCard label="Consommés (mois)" value={String(data?.fridgeStats.consumedMonth ?? 0)} icon={<Check className="h-4 w-4" />} />
          <StatCard label="Gaspillage évité" value={fmt(data?.fridgeStats.wastePreventedCents ?? 0)} icon={<Wallet className="h-4 w-4" />} />
        </div>

        {/* 3 colonnes */}
        <div className="grid gap-4 lg:grid-cols-3">
          {cols.map((col) => {
            const items = (data?.fridge ?? []).filter((f) => f.location === col.key);
            return (
              <div key={col.key} className={`${CARD} p-4`}>
                <div className="mb-3 flex items-center gap-2">
                  <span style={{ color: '#C4B5FD' }}>{col.icon}</span>
                  <p className="text-sm font-extrabold">{col.label}</p>
                  <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">{items.length}</span>
                </div>
                <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                  {!items.length && <p className="py-6 text-center text-xs" style={{ color: MUTED_W }}>Vide.</p>}
                  {items.map((f) => (
                    <div key={f.id} className="rounded-2xl bg-white/[0.04] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{f.name}</p>
                          <p className="text-[10px]" style={{ color: MUTED_W }}>
                            {f.quantity} {f.unit}{f.estimatedPriceCents ? ` · ${fmt(f.estimatedPriceCents)}` : ''}
                            {f.addedBy ? ` · par ${f.addedBy}` : ''}
                          </p>
                        </div>
                        <ExpBadge date={f.expirationDate} />
                      </div>
                      <div className="mt-2.5 flex gap-1.5">
                        <MiniBtn onClick={() => void consumeFridgeItem(f.id)} title="Consommé" className="text-[#10B981]">
                          <Check className="h-3.5 w-3.5" />
                        </MiniBtn>
                        <MiniBtn onClick={() => void readdFridgeItem(f.id)} title="Recommander (liste active)" className="text-[#C4B5FD]">
                          <RotateCcw className="h-3.5 w-3.5" />
                        </MiniBtn>
                        <MiniBtn
                          onClick={() => {
                            setFridgeEdit(f);
                            setFeLocation(f.location);
                            setFeQty(f.quantity);
                            setFeExp(new Date(f.expirationDate).toISOString().slice(0, 10));
                          }}
                          title="Modifier"
                          className="text-white/70"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </MiniBtn>
                        <MiniBtn onClick={() => setDeleteTarget({ kind: 'fridge', id: f.id, name: f.name })} title="Supprimer" className="text-[#ff6b4a]">
                          <Trash2 className="h-3.5 w-3.5" />
                        </MiniBtn>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  function MiniBtn({ onClick, title, className, children }: { onClick: () => void; title: string; className?: string; children: ReactNode }) {
    return (
      <button onClick={onClick} title={title} aria-label={title}
        className={`flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] transition-colors hover:bg-white/[0.12] ${className ?? ''}`}>
        {children}
      </button>
    );
  }
}

/* ── Badge péremption ── */
function ExpBadge({ date }: { date: string }) {
  const d = new Date(date);
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
  const label = days < 0 ? 'Périmé' : days === 0 ? "Aujourd'hui" : `J-${days}`;
  const color = days < 0 ? '#DC2626' : days <= 3 ? CORAL : days <= 7 ? '#F59E0B' : '#10B981';
  return (
    <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white" style={{ background: color }}>
      {label}
    </span>
  );
}

/* ── Modale sombre ── */
const darkInput =
  'w-full rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-white/35 focus:border-[#6B46C1]';

/* ═══ ASSISTANT « NOUVELLE LISTE » (v52 — refonte du flux de création)
   Ticket utilisateur : « refaire la manière de créer une liste de
   courses dans le dashboard SmartShop ». Problèmes de l'ancienne
   petite modale : bouton Créer DÉSACTIVÉ tant que le nom n'était pas
   tapé (sur mobile l'utilisateur tapait Créer → rien ne se passait →
   « impossible de créer »), aucun repère, aucun retour après création.

   Nouveau flux, zéro impasse :
   • nom PRÉ-REMPLI « Mes courses » — modifiable, jamais bloquant ;
   • budget optionnel (FCFA, virgule acceptée) ;
   • magasin en 1 tap (chips des supermarchés enregistrés) ou libre ;
   • suggestions d'articles = favoris du foyer + saisie libre, un tap
     sélectionne (bordure violette) — les articles sont ajoutés à la
     liste dès la création ;
   • gros bouton « Créer la liste » TOUJOURS ACTIF avec compteur ;
   • à la réussite : l'assistant se ferme et le DÉTAIL de la nouvelle
     liste s'ouvre directement (feedback immédiat, ajout d'articles
     possible sans chercher la carte).
   Feuille plein écran sur mobile (bottom-sheet), carte centrée sur
   desktop — même école visuelle que DarkModal. */
const CREATE_DEFAULT_NAME = 'Mes courses';

function CreateListSheet({ onClose, onCreated, supermarkets, favorites }: {
  onClose: () => void;
  onCreated: (list: ShopListT) => void;
  supermarkets: SupermarketT[];
  favorites: FavoriteT[];
}) {
  /* Monté UNIQUEMENT quand createOpen est vrai (rendu conditionnel du
     parent) → chaque ouverture est une instance NEUVE, état initial =
     valeurs par défaut, SANS setState dans un effet
     (react-hooks/set-state-in-effect). */
  const [name, setName] = useState(CREATE_DEFAULT_NAME);
  const [budget, setBudget] = useState('');
  const [storeName, setStoreName] = useState('');
  const [custom, setCustom] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const togglePick = (n: string) =>
    setPicked((p) => (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]));

  const addCustom = () => {
    const n = custom.trim().slice(0, 60);
    if (n && !picked.includes(n)) setPicked((p) => [...p, n]);
    setCustom('');
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const budgetCents =
        Math.max(0, Math.round(parseFloat(budget.replace(',', '.')) * 100)) || 0;
      const res = await shopApi<{ list: ShopListT }>('create-list', {
        name: name.trim() || CREATE_DEFAULT_NAME,
        budgetCents,
        storeName: storeName.trim() || undefined,
      });
      const list = res.list;
      /* Articles sélectionnés ajoutés un à un — un échec isolé ne
         fait pas échouer la création de la liste elle-même. */
      for (const n of picked) {
        try {
          await shopApi('add-item', { listId: list.id, name: n, quantity: 1, priceCents: 0 });
        } catch {
          /* article suivant */
        }
      }
      toast.success(
        picked.length
          ? `Liste créée — ${picked.length} article${picked.length > 1 ? 's' : ''} ajouté${picked.length > 1 ? 's' : ''}`
          : 'Liste créée — ajoutez vos articles',
      );
      onCreated(list);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Création impossible — réessayez');
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Nouvelle liste de courses"
    >
      <motion.div
        initial={{ opacity: 0, y: 48 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#0d0a1c] p-5 shadow-2xl sm:rounded-[28px]"
      >
        {/* En-tête */}
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-base font-extrabold">Nouvelle liste de courses</h2>
          <button onClick={onClose} aria-label="Fermer">
            <X className="h-5 w-5 text-white/50" />
          </button>
        </div>
        <p className="mb-4 text-[11px]" style={{ color: MUTED_W }}>
          Tout est optionnel et modifiable après — la liste apparaît instantanément sur les QR de la maison.
        </p>

        {/* Nom — PRÉ-REMPLI, jamais bloquant */}
        <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider" style={{ color: MUTED_W }}>
          Nom
        </label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={darkInput}
          placeholder={CREATE_DEFAULT_NAME}
          aria-label="Nom de la liste"
        />

        {/* Budget optionnel */}
        <label className="mb-1 mt-4 block text-[11px] font-bold uppercase tracking-wider" style={{ color: MUTED_W }}>
          Budget (optionnel)
        </label>
        <input
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          inputMode="decimal"
          placeholder="Budget en FCFA (ex. 25000)"
          className={`${darkInput} tabular-nums`}
          aria-label="Budget de la liste"
        />

        {/* Magasin — chips 1 tap + champ libre */}
        <label className="mb-1.5 mt-4 block text-[11px] font-bold uppercase tracking-wider" style={{ color: MUTED_W }}>
          Magasin (optionnel)
        </label>
        {supermarkets.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {supermarkets.slice(0, 6).map((s) => (
              <button
                key={s.id}
                onClick={() => setStoreName(storeName === s.name ? '' : s.name)}
                className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors"
                style={
                  storeName === s.name
                    ? { borderColor: PURPLE, background: `${PURPLE}33`, color: '#C4B5FD' }
                    : { borderColor: 'rgba(255,255,255,0.15)', color: MUTED_W }
                }
              >
                <Store className="h-3 w-3" /> {s.name}
                {storeName === s.name && <Check className="h-3 w-3" />}
              </button>
            ))}
          </div>
        )}
        <input
          value={storeName}
          onChange={(e) => setStoreName(e.target.value)}
          className={darkInput}
          placeholder="Ou tapez un magasin (ex. Auchan Liberté 6)"
          aria-label="Magasin de la liste"
        />

        {/* Suggestions — favoris + saisie libre */}
        {favorites.length > 0 && (
          <>
            <label className="mb-1.5 mt-4 block text-[11px] font-bold uppercase tracking-wider" style={{ color: MUTED_W }}>
              Articles fréquents — touchez pour les ajouter
            </label>
            <div className="flex flex-wrap gap-1.5">
              {favorites.slice(0, 12).map((f) => {
                const on = picked.includes(f.name);
                return (
                  <button
                    key={f.id}
                    onClick={() => togglePick(f.name)}
                    className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-colors"
                    style={
                      on
                        ? { borderColor: PURPLE, background: `${PURPLE}33`, color: '#C4B5FD' }
                        : { borderColor: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.8)' }
                    }
                    aria-pressed={on}
                  >
                    {on ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />} {f.name}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Articles choisis + ajout libre */}
        {picked.length > 0 && (
          <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
            <p className="mb-2 text-[11px] font-bold" style={{ color: MUTED_W }}>
              {picked.length} article{picked.length > 1 ? 's' : ''} pour cette liste
            </p>
            <div className="flex flex-wrap gap-1.5">
              {picked.map((n) => (
                <button
                  key={n}
                  onClick={() => togglePick(n)}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                  style={{ background: `${PURPLE}66` }}
                >
                  {n} <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mt-3 flex gap-2">
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addCustom()}
            className={darkInput}
            placeholder="Ou ajouter un article précis…"
            aria-label="Ajouter un article"
          />
          <button
            onClick={addCustom}
            className="shrink-0 rounded-xl px-3 text-white"
            style={{ background: PURPLE }}
            aria-label="Ajouter cet article"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* BOUTON CRÉER — TOUJOURS ACTIF */}
        <button
          onClick={() => void create()}
          disabled={creating}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white disabled:opacity-60"
          style={{ background: PURPLE }}
        >
          {creating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Création…
            </>
          ) : (
            <>
              <ListChecks className="h-4 w-4" /> Créer la liste
              {picked.length > 0 && ` (${picked.length} article${picked.length > 1 ? 's' : ''})`}
            </>
          )}
        </button>
      </motion.div>
    </div>
  );
}

function DarkModal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[86vh] w-full ${wide ? 'max-w-lg' : 'max-w-md'} overflow-y-auto rounded-[24px] border border-white/10 bg-[#0d0a1c] p-5 shadow-2xl`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer"><X className="h-5 w-5 text-white/50" /></button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

/* ═══ SUPERMARCHÉ PROCHE (v34) — intégration dans le dashboard ═══
   Géolocalisation navigateur → supermarchés réels OpenStreetMap
   via le proxy /api/shop/places (cache serveur 10 min) → affiche
   le magasin le plus proche « Auchan · Supermarché · 1,2 km » avec
   bouton Itinéraire Google Maps. Sans autorisation géo → bouton
   Réessayer + aide. Aucune donnée inventée : sans réponse OSM,
   la carte reste en état « indisponible » honnête. */

interface NearPlaceT {
  id: string; name: string; lat: number; lng: number;
  distM: number; kind: string; address: string;
}

function SupermarketNearCard() {
  const [status, setStatus] = useState<'idle' | 'locating' | 'denied' | 'ready'>('idle');
  const [place, setPlace] = useState<NearPlaceT | null>(null);

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('denied');
      return;
    }
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        fetch(`/api/shop/places?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}&radius=3000`)
          .then(async (r) => (await r.json().catch(() => null)) as { success?: boolean; places?: NearPlaceT[] } | null)
          .then((j) => {
            if (j?.success && Array.isArray(j.places) && j.places.length > 0) {
              setPlace(j.places[0]);
              setStatus('ready');
            } else {
              setStatus('denied');
            }
          })
          .catch(() => setStatus('denied'));
      },
      () => setStatus('denied'),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 120_000 },
    );
  }, []);

  /* Localisation automatique au montage de la carte (différée :
     pas de setState synchrone dans l'effet) */
  useEffect(() => {
    const t = setTimeout(locate, 0);
    return () => clearTimeout(t);
  }, [locate]);

  const distTxt = place
    ? place.distM < 1000
      ? `${place.distM} m`
      : `${(place.distM / 1000).toFixed(1).replace('.', ',')} km`
    : '';

  return (
    <div className={`${CARD} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'rgba(245,158,11,0.15)' }}>
            <Store className="h-5 w-5" style={{ color: '#F59E0B' }} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">Supermarché proche</p>
            {status === 'ready' && place ? (
              <p className="truncate text-xs" style={{ color: MUTED_W }}>
                {place.name} · {place.kind} · {distTxt}
                {place.address ? ` · ${place.address}` : ''}
              </p>
            ) : status === 'locating' ? (
              <p className="flex items-center gap-1.5 text-xs" style={{ color: MUTED_W }}>
                <Loader2 className="h-3 w-3 animate-spin" /> Localisation en cours…
              </p>
            ) : (
              <p className="text-xs" style={{ color: MUTED_W }}>Position indisponible — autorisez la géolocalisation.</p>
            )}
          </div>
        </div>
        {status === 'ready' && place ? (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}&travelmode=driving`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white transition-transform active:scale-95"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, #F59E0B)` }}
          >
            <Navigation className="h-3.5 w-3.5" /> Itinéraire
          </a>
        ) : status === 'locating' ? (
          <span className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold" style={{ color: MUTED_W }}>…</span>
        ) : (
          <button
            onClick={locate}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold transition-transform active:scale-95"
            style={{ color: 'rgba(255,255,255,0.85)' }}
          >
            <LocateFixed className="h-3.5 w-3.5" /> Réessayer
          </button>
        )}
      </div>
    </div>
  );
}

/* ═══ SUPERMARCHÉS DU FOYER (v35) — carte de gestion dashboard ═══
   L'admin saisit nom + latitude + longitude (+ adresse) de chaque
   supermarché de la famille (ex. « Auchan Liberté 6 »). Ces
   coordonnées sont affichées dans la PWA /shop : la carte accueil
   montre « supermarché Auchan · itinéraire » et l'écran Itinéraire
   épingle ces magasins en priorité — SANS dépendre de la
   géolocalisation du téléphone. */

function SupermarketsAdminCard({
  supermarkets,
  onAdd,
  onEdit,
  onDelete,
}: {
  supermarkets: SupermarketT[];
  onAdd: () => void;
  onEdit: (s: SupermarketT) => void;
  onDelete: (s: SupermarketT) => void;
}) {
  return (
    <div className={`${CARD} p-5`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: 'rgba(34,227,192,0.14)' }}>
            <MapPin className="h-5 w-5" style={{ color: TEAL }} />
          </div>
          <div>
            <p className="text-sm font-extrabold">Supermarchés du foyer (GPS)</p>
            <p className="text-xs" style={{ color: MUTED_W }}>
              Coordonnées du supermarché (recherche par nom + carte d&apos;ajustement) — affichées dans l&apos;app /shop avec itinéraire Google Maps précis.
            </p>
          </div>
        </div>
        <button
          onClick={onAdd}
          className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white transition-transform active:scale-95"
          style={{ background: PURPLE }}
        >
          <Plus className="h-4 w-4" /> Ajouter
        </button>
      </div>

      {!supermarkets.length ? (
        <p className="py-5 text-center text-xs" style={{ color: MUTED_W }}>
          Aucun supermarché configuré — ajoutez-en un (ex. Auchan, Carrefour) pour que l&apos;app affiche son itinéraire.
        </p>
      ) : (
        <div className="space-y-2">
          {supermarkets.map((s) => (
            <div key={s.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] p-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: s.isDefault ? 'rgba(34,227,192,0.15)' : 'rgba(255,255,255,0.06)' }}>
                <Store className="h-4 w-4" style={{ color: s.isDefault ? TEAL : 'rgba(255,255,255,0.65)' }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate text-sm font-bold">
                  {s.name}
                  {s.isDefault && (
                    <span className="rounded-full px-2 py-0.5 text-[9px] font-extrabold" style={{ background: 'rgba(34,227,192,0.15)', color: TEAL }}>
                      À L&apos;ACCUEIL
                    </span>
                  )}
                </p>
                <p className="truncate text-[10px] tabular-nums" style={{ color: MUTED_W }}>
                  {s.lat.toFixed(5)}, {s.lng.toFixed(5)}{s.address ? ` · ${s.address}` : ''}
                </p>
              </div>
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}&travelmode=driving`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-white/15 p-2 transition-colors hover:bg-white/10"
                aria-label={`Itinéraire vers ${s.name}`}
                title="Tester l'itinéraire Google Maps"
              >
                <Navigation className="h-3.5 w-3.5" style={{ color: TEAL }} />
              </a>
              <button
                onClick={() => onEdit(s)}
                className="rounded-lg border border-white/15 p-2"
                aria-label={`Modifier ${s.name}`}
              >
                <Pencil className="h-3.5 w-3.5" style={{ color: MUTED_W }} />
              </button>
              <button
                onClick={() => onDelete(s)}
                className="rounded-lg border border-[#ff6b4a]/30 p-2"
                aria-label={`Supprimer ${s.name}`}
              >
                <Trash2 className="h-3.5 w-3.5" style={{ color: '#ff6b4a' }} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
