'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP V2 — MOBILE (PWA « QR Personnel », montée sur /shop)

   8 écrans : Splash → Accueil (grille photo 2×2) → Liste guidée →
   Scanner EAN → Fiche produit (historique de prix + NutriScore) →
   Historique (tickets) → Favoris → Clôture (confettis + frigo).

   Design system : fond #F5F5F0, cartes blanches radius 20 px,
   violet #6B46C1, teal #22E3C0, coral #FF7A59, texte #1F2937.
   Scan réussi → DING-DONG FORT (gains 0.9) + vibration + flash.

   Synchro temps réel SSE (useShopRealtime) avec l'admin et les
   QR Salon/Personnel — mêmes listes, mêmes événements.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ChevronLeft, X, Check, Plus, Minus, Trash2, ShoppingCart, ScanLine, Star,
  History, Home as HomeIcon, MapPin, Refrigerator, Snowflake, Package,
  AlertTriangle, Camera, Keyboard, Image as ImageIcon, Download,
  MessageCircle, RefreshCw, ArrowUp, ArrowDown, Sparkles, Loader2,
  CalendarDays, Wallet, UtensilsCrossed,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  playLoudDingDong, playLoudError, playLoudPop, playLoudFanfare, unlockDingDong,
} from '@/lib/ding-dong';
import { fireConfetti } from '@/lib/confetti';
import { downloadTicketPNG, shareTicketWhatsApp, type TicketData } from '@/lib/ticket-receipt';
import { useShopRealtime } from '@/hooks/use-shop-realtime';

/* ─────────────────────────────────────────────────────────
   DESIGN TOKENS
   ───────────────────────────────────────────────────────── */

const PURPLE = '#6B46C1';
const TEAL = '#22E3C0';
const CORAL = '#FF7A59';
const INK = '#1F2937';
const MUTED = '#6B7280';
const CARD_SHADOW = '0 4px 20px rgba(0,0,0,0.06)';

const EASE = [0.22, 1, 0.36, 1] as [number, number, number, number];

const CATEGORIES = [
  'légumes', 'viande', 'produits laitiers', 'boulangerie', 'boissons',
  'surgelés', 'alimentaire', 'hygiène', 'entretien', 'autre',
];
const UNITS = ['pièce', 'kg', 'litre', 'pack', 'boîte', 'sachet'];

const CAT_COLORS: Record<string, string> = {
  légumes: '#10B981', viande: '#EF4444', 'produits laitiers': '#6B46C1',
  boulangerie: '#F59E0B', boissons: '#22E3C0', 'surgelés': '#0EA5E9',
  alimentaire: '#A16207', 'hygiène': '#EC4899', entretien: '#64748B', autre: '#6B7280',
};

const fmt = (cents: number | null | undefined): string =>
  `${Math.round((cents ?? 0) / 100).toLocaleString('fr-FR')} F`;

const MUTED_STYLE = { color: MUTED } as const;

const fmtDate = (iso: string | Date | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '—';

const fmtDateTime = (iso: string | Date | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

/* Voix Amina locale (TTS navigateur) — alertes hausse de prix */
function speakFr(text: string): void {
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    u.rate = 1;
    const v = window.speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('fr'));
    if (v) u.voice = v;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    /* TTS indisponible */
  }
}

/* ─────────────────────────────────────────────────────────
   TYPES + API
   ───────────────────────────────────────────────────────── */

interface ShopItem {
  id: string; listId: string; barcode: string | null; productName: string;
  brand: string | null; priceCents: number; quantity: number; unit: string;
  category: string | null; imageUrl: string | null; isChecked: boolean;
  checkedAt: string | null; checkedBy: string | null; aisle: string | null;
  sortOrder: number; suggestedBy: string;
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
interface StateData {
  lists: ShopListT[];
  sessions: SessionT[];
  completedLists: (ShopListT & { items: ShopItem[] })[];
  fridge: FridgeItemT[];
  fridgeStats: { total: number; expiringSoon: number; expired: number; consumedMonth: number; wastePreventedCents: number };
  favorites: FavoriteT[];
  stats: { monthTotalCents: number; monthSessions: number; byCategory: Record<string, number>; avgSessionCents: number };
  me: string;
}
interface PricePoint { priceCents: number; recordedAt: string; storeName: string | null; }
interface ScanResult {
  found: boolean; barcode: string;
  product: {
    name: string; brand: string | null; imageUrl: string | null; category: string | null;
    nutriscore: string | null; ecoscore: string | null; ingredients: string | null;
    allergens: string | null; source: string;
  } | null;
  lastPriceCents: number | null;
  priceHistory: PricePoint[];
  changePercent: number | null;
  inList: boolean;
  isFavorite: boolean;
  alert: { oldPriceCents: number; newPriceCents: number; changePercent: number } | null;
}

type Screen = 'splash' | 'home' | 'list' | 'scanner' | 'product' | 'history' | 'favorites' | 'close';

/* Scanner html5-qrcode — interface minimale typée */
interface ScannerLike {
  start(
    camera: { facingMode: string } | string,
    config: { fps: number; qrbox: { width: number; height: number } },
    onSuccess: (text: string) => void,
    onError: (err: string) => void,
  ): Promise<void>;
  stop(): Promise<void>;
  clear(): void;
  applyVideoConstraints(constraints: MediaTrackConstraints): Promise<void>;
  scanFile(file: File, showImage?: boolean): Promise<string>;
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
    window.location.href = '/connexion?next=' + encodeURIComponent('/shop');
    throw new Error('Connexion requise');
  }
  const data = (await res.json().catch(() => null)) as (T & { success?: boolean; error?: string }) | null;
  if (!res.ok || !data?.success) throw new Error(data?.error ?? 'Erreur réseau');
  return data;
}

/* ─────────────────────────────────────────────────────────
   PETITS COMPOSANTS
   ───────────────────────────────────────────────────────── */

function Sparkline({ points, accent = PURPLE }: { points: PricePoint[]; accent?: string }) {
  if (points.length < 2) {
    return (
      <p className="text-xs text-[#9CA3AF] py-4 text-center">
        Historique insuffisant — le graphique apparaît dès le 2ᵉ passage en caisse.
      </p>
    );
  }
  const asc = [...points].reverse();
  const values = asc.map((p) => p.priceCents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const W = 280;
  const H = 72;
  const coords = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (W - 8) + 4;
    const y = H - 8 - ((v - min) / span) * (H - 16);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Historique des prix">
        <polyline
          points={coords.join(' ')}
          fill="none"
          stroke={accent}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {coords.map((c, i) => {
          const [x, y] = c.split(',');
          return <circle key={i} cx={x} cy={y} r={i === coords.length - 1 ? 4 : 2.5} fill={i === coords.length - 1 ? TEAL : accent} />;
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-[#9CA3AF] mt-1">
        <span>{fmtDate(asc[0]?.recordedAt)}</span>
        <span className="tabular-nums">
          min {fmt(min)} · max {fmt(max)}
        </span>
        <span>{fmtDate(asc[asc.length - 1]?.recordedAt)}</span>
      </div>
    </div>
  );
}

function NutriChip({ grade }: { grade: string }) {
  const colors: Record<string, string> = {
    a: '#16A34A', b: '#84CC16', c: '#EAB308', d: '#F97316', e: '#DC2626',
  };
  const g = grade.toLowerCase();
  return (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-md text-white text-xs font-extrabold"
      style={{ background: colors[g] ?? '#9CA3AF' }}
      aria-label={`Nutri-Score ${g.toUpperCase()}`}
    >
      {g.toUpperCase()}
    </span>
  );
}

function ExpBadge({ date }: { date: string }) {
  const d = new Date(date);
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000);
  const label = days < 0 ? 'Périmé' : days === 0 ? "Aujourd'hui" : `J-${days}`;
  const color = days < 0 ? '#DC2626' : days <= 3 ? CORAL : days <= 7 ? '#F59E0B' : '#10B981';
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white" style={{ background: color }}>
      {label}
    </span>
  );
}

function CategoryChip({ cat }: { cat: string | null }) {
  if (!cat) return null;
  const c = CAT_COLORS[cat] ?? '#6B7280';
  return (
    <span
      className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
      style={{ background: `${c}1A`, color: c }}
    >
      {cat}
    </span>
  );
}

/* ─────────────────────────────────────────────────────────
   COMPOSANT PRINCIPAL
   ───────────────────────────────────────────────────────── */

export function MobileShopV2({ initialEan }: { initialEan: string | null }) {
  /* État global */
  const [screen, setScreen] = useState<Screen>('splash');
  const [data, setData] = useState<StateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [product, setProduct] = useState<ScanResult | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);

  /* Formulaire ajout manuel */
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addQty, setAddQty] = useState(1);
  const [addUnit, setAddUnit] = useState('pièce');
  const [addCat, setAddCat] = useState('alimentaire');
  const [addPrice, setAddPrice] = useState('');

  /* Création produit inconnu */
  const [newName, setNewName] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newCat, setNewCat] = useState('alimentaire');
  const [newPrice, setNewPrice] = useState('');
  const [newQty, setNewQty] = useState(1);
  const [newSaving, setNewSaving] = useState(false);

  /* Fiche produit : quantité + saisie prix caisse */
  const [pQty, setPQty] = useState(1);
  const [pUnit, setPUnit] = useState('pièce');
  const [pPrice, setPPrice] = useState('');
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [priceModalValue, setPriceModalValue] = useState('');
  const [addingProduct, setAddingProduct] = useState(false);
  const alertSpokenRef = useRef<string | null>(null);

  /* Clôture */
  const [storeName, setStoreName] = useState('');
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const [closeResult, setCloseResult] = useState<{
    receipt: TicketData & { sessionId: string };
    fridgeItems: FridgeItemT[];
  } | null>(null);

  /* Favoris */
  const [favName, setFavName] = useState('');
  const [favCat, setFavCat] = useState('alimentaire');
  const [favUnit, setFavUnit] = useState('pièce');

  /* Création liste */
  const [listModalOpen, setListModalOpen] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [creatingList, setCreatingList] = useState(false);

  /* Frigo aperçu */
  const [frigoOpen, setFrigoOpen] = useState(false);

  /* Ticket */
  const [receiptModal, setReceiptModal] = useState<TicketData | null>(null);

  /* Scanner */
  const [camStatus, setCamStatus] = useState<'starting' | 'running' | 'denied'>('starting');
  const [manualCode, setManualCode] = useState('');
  const [flash, setFlash] = useState<'ok' | 'err' | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const scannerRef = useRef<ScannerLike | null>(null);
  const handleCodeRef = useRef<(code: string) => void>(() => {});
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const busyRef = useRef(false);

  /* ── Chargement + SSE ── */
  const refresh = useCallback(async () => {
    try {
      const d = await shopApi<StateData>('get-state');
      setData(d);
      setAuthError(false);
    } catch (e) {
      if (!(e instanceof Error && e.message === 'Connexion requise')) {
        console.error('[SmartShopV2] refresh:', e);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 25_000);
    return () => clearInterval(t);
  }, [refresh]);

  const { status: rtStatus } = useShopRealtime({
    onEvent: () => void refresh(),
    onReconnect: () => void refresh(),
    enabled: !authError,
  });

  /* Splash 1.8 s + unlock audio au 1er geste */
  useEffect(() => {
    const t = setTimeout(() => setScreen((s) => (s === 'splash' ? 'home' : s)), 1800);
    const unlock = () => unlockDingDong();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', unlock);
    };
  }, []);

  const activeList = useMemo(
    () => data?.lists.find((l) => l.id === activeListId) ?? data?.lists[0] ?? null,
    [data, activeListId],
  );

  /* Article « Prochain » en mode guidé : premier non coché */
  const nextItem = useMemo(() => {
    if (!activeList || !activeList.guidedMode) return null;
    return activeList.items.filter((i) => !i.isChecked).sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
  }, [activeList]);

  const uncheckedCount = activeList ? activeList.items.filter((i) => !i.isChecked).length : 0;
  const allDone = activeList ? activeList.items.length > 0 && uncheckedCount === 0 : false;
  const estimatedTotal = activeList
    ? activeList.items.reduce((s, i) => s + i.priceCents * i.quantity, 0)
    : 0;

  /* ?ean= pré-scanné (appareil photo natif) → ouvre directement la fiche */
  useEffect(() => {
    if (!initialEan || loading) return;
    void handleCode(initialEan);
  }, [initialEan, loading]);

  /* Fiche produit vide (retour arrière) → reprendre le scanner.
     Écran clôture sans liste active → accueil, SAUF pendant une
     clôture en cours (le SSE peut arriver avant la réponse HTTP et
     vider activeList — closingRef protège l'écran étape frigo+ticket). */
  useEffect(() => {
    if (screen === 'product' && !product) setScreen('scanner');
    if (screen === 'close' && !activeList && !closeResult && !closingRef.current) {
      setScreen('home');
    }
  }, [screen, product, activeList, closeResult]);

  /* ── Scan : code-barres → API → fiche produit ou création ── */
  const handleCode = useCallback(
    async (raw: string) => {
      const ean = raw.replace(/\s+/g, '');
      const now = Date.now();
      if (lastScanRef.current.code === ean && now - lastScanRef.current.at < 2500) return;
      if (!/^[0-9]{6,14}$/.test(ean)) {
        playLoudError();
        setFlash('err');
        setTimeout(() => setFlash(null), 450);
        toast.error('Code-barres invalide');
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;
      lastScanRef.current = { code: ean, at: now };

      /* DING-DONG FORT + flash teal + vibration */
      playLoudDingDong();
      setFlash('ok');
      setTimeout(() => setFlash(null), 260);

      try {
        const res = await shopApi<ScanResult>('scan', {
          barcode: ean,
          listId: activeList?.id ?? null,
        });
        if (res.found && res.product) {
          setProduct(res);
          setPQty(1);
          setPUnit('pièce');
          setPPrice('');
          setScreen('product');
        } else {
          setUnknownBarcode(ean);
          setNewName('');
          setNewBrand('');
          setNewCat('alimentaire');
          setNewPrice('');
          setNewQty(1);
        }
      } catch (e) {
        playLoudError();
        setFlash('err');
        setTimeout(() => setFlash(null), 450);
        toast.error(e instanceof Error ? e.message : 'Scan impossible');
      } finally {
        busyRef.current = false;
      }
    },
    [activeList?.id],
  );

  handleCodeRef.current = (code: string) => void handleCode(code);

  /* ── Caméra html5-qrcode (import dynamique) ── */
  useEffect(() => {
    if (screen !== 'scanner') return;
    let disposed = false;
    let inst: ScannerLike | null = null;
    setCamStatus('starting');
    setTorchOn(false);
    (async () => {
      try {
        const mod = await import('html5-qrcode');
        if (disposed || !document.getElementById('shop-scan-region')) return;
        inst = new mod.Html5Qrcode('shop-scan-region', { verbose: false }) as unknown as ScannerLike;
        scannerRef.current = inst;
        await inst.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 150 } },
          (text: string) => handleCodeRef.current(text),
          () => {
            /* erreurs de décodage par frame — silencieux */
          },
        );
        if (!disposed) setCamStatus('running');
      } catch {
        if (!disposed) setCamStatus('denied');
      }
    })();
    return () => {
      disposed = true;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        s.stop()
          .then(() => s.clear())
          .catch(() => {});
      }
    };
  }, [screen]);

  const toggleTorch = async () => {
    const s = scannerRef.current;
    if (!s) return;
    try {
      await s.applyVideoConstraints({ advanced: [{ torch: !torchOn } as unknown as MediaTrackConstraintSet] });
      setTorchOn((v) => !v);
    } catch {
      toast.error('Torche indisponible sur cet appareil');
    }
  };

  /* Import photo (galerie) */
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const onPhotoPicked = async (file: File | undefined) => {
    if (!file) return;
    try {
      const mod = await import('html5-qrcode');
      const hidden = document.createElement('div');
      hidden.id = `shop-scan-hidden-${Date.now()}`;
      hidden.style.display = 'none';
      document.body.appendChild(hidden);
      const tmp = new mod.Html5Qrcode(hidden.id, { verbose: false });
      const text = await tmp.scanFile(file, false);
      await tmp.clear();
      document.body.removeChild(hidden);
      handleCodeRef.current(text);
    } catch {
      playLoudError();
      toast.error('Aucun code-barres détecté sur cette photo');
    }
  };

  /* ── Actions listes / articles ── */
  const toggleItem = async (item: ShopItem) => {
    if (!activeList) return;
    try {
      const res = await shopApi<{ spentCents: number }>('toggle-item', {
        listId: activeList.id,
        itemId: item.id,
      });
      if (!item.isChecked) playLoudPop();
      void refresh();
      void res;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  const deleteItem = async (item: ShopItem) => {
    if (!activeList) return;
    try {
      await shopApi('delete-item', { listId: activeList.id, itemId: item.id });
      playLoudPop();
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const moveItem = async (item: ShopItem, dir: 'up' | 'down') => {
    if (!activeList) return;
    try {
      await shopApi('move-item', { listId: activeList.id, itemId: item.id, dir });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Déplacement impossible');
    }
  };

  const submitAddManual = async () => {
    if (!addName.trim()) {
      toast.error('Saisissez un produit');
      return;
    }
    /* Aucune liste active → création automatique « Mes courses » */
    let list = activeList;
    if (!list) {
      try {
        const res = await shopApi<{ list: ShopListT }>('create-list', { name: 'Mes courses' });
        list = res.list;
        setActiveListId(res.list.id);
        void refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Création de liste impossible');
        return;
      }
    }
    try {
      await shopApi('add-item', {
        listId: list.id,
        name: addName.trim(),
        quantity: addQty,
        unit: addUnit,
        category: addCat,
        priceCents: Math.round(parseFloat(addPrice.replace(',', '.')) * 100) || 0,
      });
      playLoudPop();
      toast.success(`« ${addName.trim()} » ajouté`);
      setAddName('');
      setAddQty(1);
      setAddPrice('');
      setAddOpen(false);
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const createList = async (name: string) => {
    if (!name.trim()) return;
    setCreatingList(true);
    try {
      const res = await shopApi<{ list: ShopListT }>('create-list', { name: name.trim() });
      setActiveListId(res.list.id);
      playLoudPop();
      toast.success('Liste créée');
      setListModalOpen(false);
      setNewListName('');
      void refresh();
      return res.list;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Création impossible');
      return null;
    } finally {
      setCreatingList(false);
    }
  };

  const toggleGuided = async () => {
    if (!activeList) return;
    try {
      await shopApi('update-list', { listId: activeList.id, guidedMode: !activeList.guidedMode });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action impossible');
    }
  };

  /* ── Produit inconnu : création manuelle ── */
  const submitUnknown = async () => {
    if (!unknownBarcode) return;
    if (!newName.trim()) {
      toast.error('Saisissez le nom du produit');
      return;
    }
    setNewSaving(true);
    try {
      const priceCents = Math.round(parseFloat(newPrice.replace(',', '.')) * 100) || 0;
      if (activeList) {
        await shopApi('add-item', {
          listId: activeList.id,
          name: newName.trim(),
          brand: newBrand.trim() || null,
          category: newCat,
          quantity: newQty,
          barcode: unknownBarcode,
          priceCents,
        });
      }
      if (priceCents > 0) {
        await shopApi('set-price', {
          barcode: unknownBarcode,
          priceCents,
          name: newName.trim(),
          category: newCat,
          brand: newBrand.trim() || null,
        });
      }
      playLoudPop();
      toast.success(`« ${newName.trim()} » enregistré — reconnu au prochain scan`);
      setUnknownBarcode(null);
      void refresh();
      setScreen('list');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    } finally {
      setNewSaving(false);
    }
  };

  /* ── Fiche produit : ajout + prix ── */
  const addProductToList = async () => {
    if (!product || !product.product) return;
    if (!activeList) {
      const l = await createList('Mes courses');
      if (!l) return;
    }
    const listId = activeList?.id;
    if (!listId) return;
    const priceCents =
      pPrice
        ? Math.round(parseFloat(pPrice.replace(',', '.')) * 100)
        : product.lastPriceCents ?? 0;
    if (!priceCents) {
      toast.error('Premier passage : saisissez le prix constaté');
      setPriceModalOpen(true);
      setPriceModalValue('');
      return;
    }
    setAddingProduct(true);
    try {
      await shopApi('add-item', {
        listId,
        name: product.product.name,
        brand: product.product.brand,
        imageUrl: product.product.imageUrl,
        category: product.product.category ?? 'alimentaire',
        barcode: product.barcode,
        quantity: pQty,
        unit: pUnit,
        priceCents,
      });
      playLoudPop();
      toast.success('Ajouté à la liste');
      setProduct(null);
      void refresh();
      setScreen('scanner');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    } finally {
      setAddingProduct(false);
    }
  };

  const submitNewPrice = async () => {
    if (!product) return;
    const cents = Math.round(parseFloat(priceModalValue.replace(',', '.')) * 100);
    if (!cents || cents <= 0) {
      toast.error('Prix invalide');
      return;
    }
    try {
      const res = await shopApi<{ changePercent: number | null; alert: { oldPriceCents: number; newPriceCents: number; changePercent: number } | null }>(
        'set-price',
        {
          barcode: product.barcode,
          priceCents: cents,
          name: product.product?.name,
          category: product.product?.category,
          brand: product.product?.brand,
        },
      );
      playLoudPop();
      toast.success('Prix enregistré');
      setPriceModalOpen(false);
      if (res.alert) {
        speakFr(
          `Attention : le prix de ${product.product?.name ?? 'ce produit'} a augmenté de ${res.alert.changePercent} pour cent.`,
        );
        toast.warning(
          `Hausse de ${res.alert.changePercent} % : ${fmt(res.alert.oldPriceCents)} → ${fmt(res.alert.newPriceCents)}`,
          { icon: '⚠️', duration: 6000 },
        );
      }
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Enregistrement impossible');
    }
  };

  /* Amina annonce la hausse (une seule fois par produit ouvert) */
  useEffect(() => {
    if (!product?.alert || !product.product) return;
    if (alertSpokenRef.current === product.barcode) return;
    alertSpokenRef.current = product.barcode;
    speakFr(
      `Attention : ${product.product.name} a augmenté de ${product.alert.changePercent} pour cent depuis votre dernier achat.`,
    );
  }, [product]);

  /* ── Clôture de session ── */
  const submitClose = async () => {
    if (!activeList) return;
    setClosing(true);
    closingRef.current = true;
    try {
      const res = await shopApi<{
        receipt: TicketData & { sessionId: string };
        fridgeItems: FridgeItemT[];
      }>('close-session', { listId: activeList.id, storeName: storeName.trim() || null });
      playLoudFanfare();
      fireConfetti(2200);
      setCloseResult({ receipt: res.receipt, fridgeItems: res.fridgeItems });
      void refresh();
    } catch (e) {
      closingRef.current = false;
      toast.error(e instanceof Error ? e.message : 'Clôture impossible');
    } finally {
      setClosing(false);
    }
  };

  const updateFridgeItem = async (id: string, patch: { location?: string; expirationDate?: string }) => {
    try {
      await shopApi('update-fridge-item', { itemId: id, ...patch });
      setCloseResult((r) =>
        r
          ? {
              ...r,
              fridgeItems: r.fridgeItems.map((f) => (f.id === id ? { ...f, ...patch } as FridgeItemT : f)),
            }
          : r,
      );
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Mise à jour impossible');
    }
  };

  const finishClose = () => {
    closingRef.current = false;
    setCloseResult(null);
    setStoreName('');
    setScreen('home');
    void refresh();
  };

  const downloadTicket = (t: TicketData | null) => {
    if (!t) return;
    downloadTicketPNG({ ...t, createdAt: t.createdAt ? new Date(t.createdAt) : new Date() });
  };

  const shareTicket = (t: TicketData | null) => {
    if (!t) return;
    shareTicketWhatsApp({ ...t, createdAt: t.createdAt ? new Date(t.createdAt) : new Date() });
  };

  const recreateFromSession = async (session: SessionT) => {
    try {
      const res = await shopApi<{ list: ShopListT }>('recreate-list', { sessionId: session.id });
      setActiveListId(res.list.id);
      playLoudPop();
      toast.success('Liste recréée depuis ce ticket');
      setReceiptModal(null);
      setScreen('list');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Recréation impossible');
    }
  };

  /* ── Favoris ── */
  const addFavorite = async () => {
    if (!favName.trim()) {
      toast.error('Saisissez un produit');
      return;
    }
    try {
      await shopApi('add-favorite', { name: favName.trim(), category: favCat, unit: favUnit });
      playLoudPop();
      toast.success('Favori ajouté');
      setFavName('');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  const deleteFavorite = async (id: string) => {
    try {
      await shopApi('delete-favorite', { id });
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Suppression impossible');
    }
  };

  const addAllFavorites = async () => {
    if (!data?.favorites.length) return;
    let list = activeList;
    if (!list) list = await createList('Mes courses');
    if (!list) return;
    try {
      const res = await shopApi<{ added: number }>('add-favorites-to-list', { listId: list.id });
      playLoudPop();
      toast.success(`${res.added} favori(s) ajouté(s) à « ${list.name} »`);
      setScreen('list');
      void refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ajout impossible');
    }
  };

  /* ═══════════════════════════ RENDU ═══════════════════════════ */

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F5F0]">
        <div className="flex flex-col items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white shadow" style={{ boxShadow: CARD_SHADOW }}>
            <ShoppingCart className="h-8 w-8" style={{ color: PURPLE }} />
          </div>
          <Loader2 className="h-5 w-5 animate-spin" style={{ color: PURPLE }} />
          <p className="text-sm" style={{ color: MUTED }}>Ouverture du SmartShop…</p>
        </div>
      </div>
    );
  }

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bonjour';
    if (h < 18) return 'Bon après-midi';
    return 'Bonsoir';
  })();

  /* ── SPLASH ── */
  if (screen === 'splash') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F5F0]">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, ease: EASE }}
          className="flex flex-col items-center gap-5"
        >
          <div
            className="flex h-24 w-24 items-center justify-center rounded-[28px]"
            style={{ background: `linear-gradient(135deg, ${PURPLE} 0%, #8B5CF6 100%)` }}
          >
            <ShoppingCart className="h-12 w-12 text-white" />
          </div>
          <div className="text-center">
            <h1 className="text-3xl font-extrabold tracking-tight" style={{ color: INK }}>
              SmartShop
            </h1>
            <p className="mt-1 text-sm" style={{ color: MUTED }}>
              Maellis · vos courses, guidées
            </p>
          </div>
          <Loader2 className="mt-4 h-4 w-4 animate-spin" style={{ color: TEAL }} />
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F5F0]" style={{ color: INK }}>
      <div className="relative mx-auto flex min-h-screen w-full max-w-[480px] flex-col">
        <AnimatePresence mode="wait">
          <motion.main
            key={screen + (closeResult ? '-closed' : '')}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE }}
            className={`flex-1 ${screen === 'scanner' ? 'bg-[#07050f]' : ''}`}
          >
            {screen === 'home' && renderHome()}
            {screen === 'list' && renderList()}
            {screen === 'scanner' && renderScanner()}
            {screen === 'product' && renderProduct()}
            {screen === 'history' && renderHistory()}
            {screen === 'favorites' && renderFavorites()}
            {screen === 'close' && renderClose()}
          </motion.main>
        </AnimatePresence>

        {/* Navigation basse — 4 onglets */}
        {screen !== 'scanner' && screen !== 'product' && (
          <nav
            className="sticky bottom-0 z-30 mt-auto border-t border-black/5 bg-white/95 backdrop-blur"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
            aria-label="Navigation principale"
          >
            <div className="mx-auto grid w-full max-w-[480px] grid-cols-4 px-2 py-2">
              <NavBtn icon={<HomeIcon className="h-5 w-5" />} label="Accueil" active={screen === 'home'} onClick={() => setScreen('home')} />
              <NavBtn icon={<ListChecksIcon />} label="Liste" active={screen === 'list'} onClick={() => setScreen('list')} badge={uncheckedCount || undefined} />
              <div className="relative flex flex-col items-center">
                <button
                  onClick={() => setScreen('scanner')}
                  className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition-transform active:scale-95"
                  style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)`, boxShadow: `0 8px 20px ${PURPLE}55` }}
                  aria-label="Ouvrir le scanner"
                >
                  <ScanLine className="h-6 w-6" />
                </button>
                <span className="mt-1 text-[10px] font-semibold" style={{ color: MUTED }}>Scanner</span>
              </div>
              <NavBtn icon={<Star className="h-5 w-5" />} label="Favoris" active={screen === 'favorites'} onClick={() => setScreen('favorites')} />
            </div>
          </nav>
        )}
      </div>

      {/* ── Modales globales ── */}
      {/* Création de liste */}
      <Modal open={listModalOpen} onClose={() => setListModalOpen(false)} title="Nouvelle liste">
        <input
          value={newListName}
          onChange={(e) => setNewListName(e.target.value)}
          placeholder="Ex. Courses de la semaine"
          className="w-full rounded-xl border border-black/10 bg-white px-4 py-3 text-sm outline-none focus:border-[#6B46C1]"
        />
        <button
          onClick={() => void createList(newListName)}
          disabled={creatingList || !newListName.trim()}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}
        >
          {creatingList && <Loader2 className="h-4 w-4 animate-spin" />}
          Créer la liste
        </button>
      </Modal>

      {/* Aperçu frigo */}
      <Modal open={frigoOpen} onClose={() => setFrigoOpen(false)} title="Frigo — aperçu">
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {data?.fridge.length === 0 && (
            <p className="py-6 text-center text-sm" style={{ color: MUTED }}>
              Frigo vide — il se remplira automatiquement à la clôture des courses.
            </p>
          )}
          {data?.fridge.map((f) => (
            <div key={f.id} className="flex items-center justify-between rounded-xl bg-[#F9FAFB] px-3 py-2.5">
              <div>
                <p className="text-sm font-semibold">{f.name}</p>
                <p className="text-xs" style={{ color: MUTED }}>
                  {f.quantity} {f.unit} · {f.location === 'congelateur' ? 'Congélateur' : f.location === 'placard' ? 'Placard' : 'Frigo'}
                </p>
              </div>
              <ExpBadge date={f.expirationDate} />
            </div>
          ))}
        </div>
      </Modal>

      {/* Création produit inconnu */}
      <Modal open={Boolean(unknownBarcode)} onClose={() => setUnknownBarcode(null)} title="Produit inconnu">
        <p className="mb-3 text-xs" style={{ color: MUTED }}>
          Code <span className="font-mono font-bold">{unknownBarcode}</span> — créez la fiche une fois,
          elle sera reconnue automatiquement au prochain scan.
        </p>
        <div className="space-y-2">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nom du produit *"
            className="w-full rounded-xl border border-black/10 px-4 py-3 text-sm outline-none focus:border-[#6B46C1]" />
          <input value={newBrand} onChange={(e) => setNewBrand(e.target.value)} placeholder="Marque"
            className="w-full rounded-xl border border-black/10 px-4 py-3 text-sm outline-none focus:border-[#6B46C1]" />
          <div className="grid grid-cols-2 gap-2">
            <select value={newCat} onChange={(e) => setNewCat(e.target.value)}
              className="rounded-xl border border-black/10 px-3 py-3 text-sm outline-none focus:border-[#6B46C1]">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input value={newPrice} onChange={(e) => setNewPrice(e.target.value)} inputMode="decimal"
              placeholder="Prix (F)" className="rounded-xl border border-black/10 px-4 py-3 text-sm tabular-nums outline-none focus:border-[#6B46C1]" />
          </div>
        </div>
        <button onClick={() => void submitUnknown()} disabled={newSaving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white disabled:opacity-50"
          style={{ background: PURPLE }}>
          {newSaving && <Loader2 className="h-4 w-4 animate-spin" />}
          Enregistrer le produit
        </button>
      </Modal>

      {/* Changement de prix (fiche produit) */}
      <Modal open={priceModalOpen} onClose={() => setPriceModalOpen(false)} title="Prix constaté en caisse">
        <p className="mb-3 text-xs" style={{ color: MUTED }}>
          Le prix est comparé à votre historique — une hausse de plus de 10 % déclenche une alerte Amina.
        </p>
        <input
          value={priceModalValue}
          onChange={(e) => setPriceModalValue(e.target.value)}
          inputMode="decimal"
          autoFocus
          placeholder="Ex. 1250"
          className="w-full rounded-xl border border-black/10 px-4 py-3 text-lg font-bold tabular-nums outline-none focus:border-[#6B46C1]"
        />
        <button onClick={() => void submitNewPrice()}
          className="mt-4 w-full rounded-xl py-3 text-sm font-bold text-white" style={{ background: TEAL, color: '#053734' }}>
          Enregistrer le prix
        </button>
      </Modal>

      {/* Ticket (historique + clôture) */}
      <Modal open={Boolean(receiptModal)} onClose={() => setReceiptModal(null)} title="Ticket de caisse">
        {receiptModal && (
          <>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl bg-[#F9FAFB] p-3">
              {receiptModal.lines.map((l, i) => (
                <div key={i} className="flex items-center justify-between text-sm">
                  <span className="truncate pr-2">{l.name} × {l.quantity}</span>
                  <span className="font-bold tabular-nums">{fmt(l.unitPriceCents * l.quantity)}</span>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-black/10 pt-2 text-base font-extrabold">
                <span>TOTAL</span>
                <span className="tabular-nums">{fmt(receiptModal.totalCents)}</span>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <button onClick={() => downloadTicket(receiptModal)}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#F3F0FF] py-3 text-[11px] font-bold" style={{ color: PURPLE }}>
                <Download className="h-4 w-4" /> Ticket PNG
              </button>
              <button onClick={() => shareTicket(receiptModal)}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#E6FAF6] py-3 text-[11px] font-bold" style={{ color: '#0d9488' }}>
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </button>
              <button onClick={() => {
                const s = data?.sessions.find((x) => x.id === (receiptModal as TicketData & { sessionId?: string }).sessionId);
                if (s) void recreateFromSession(s);
                else setReceiptModal(null);
              }}
                className="flex flex-col items-center gap-1 rounded-xl bg-[#FFF3EF] py-3 text-[11px] font-bold" style={{ color: CORAL }}>
                <RefreshCw className="h-4 w-4" /> Recréer
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );

  /* ═══════════════════════ ÉCRANS ═══════════════════════ */

  function NavBtn({ icon, label, active, onClick, badge }: { icon: ReactNode; label: string; active: boolean; onClick: () => void; badge?: number }) {
    return (
      <button onClick={onClick} className="relative flex flex-col items-center gap-0.5 py-1 transition-transform active:scale-95" aria-current={active ? 'page' : undefined}>
        <span style={{ color: active ? PURPLE : MUTED }}>{icon}</span>
        <span className="text-[10px] font-semibold" style={{ color: active ? PURPLE : MUTED }}>{label}</span>
        {badge ? (
          <span className="absolute -top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white" style={{ background: CORAL }}>
            {badge}
          </span>
        ) : null}
      </button>
    );
  }

  function ListChecksIcon() {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /><path d="M13 6h8" /><path d="M13 12h8" /><path d="M13 18h8" />
      </svg>
    );
  }

  /* ── ACCUEIL ── */
  function renderHome() {
    return (
      <div className="px-4 pb-6 pt-6">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: MUTED }}>{greeting}</p>
            <h1 className="text-2xl font-extrabold tracking-tight">{data?.me ?? 'Maellis'}</h1>
          </div>
          <div className="flex items-center gap-2">
            {rtStatus !== 'online' && <span className="h-2 w-2 rounded-full bg-[#F59E0B]" title="Sync en attente" />}
            <div className="flex h-11 w-11 items-center justify-center rounded-full text-base font-extrabold text-white"
              style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }} aria-hidden="true">
              {(data?.me ?? 'M').charAt(0).toUpperCase()}
            </div>
          </div>
        </header>

        {/* Grille 2×2 photo */}
        <div className="grid grid-cols-2 gap-3">
          <HomeCard img="/smartshop/courses.png" label="Mes Courses"
            sub={activeList ? `${activeList.items.filter((i) => !i.isChecked).length} restant(s)` : 'Aucune liste'}
            icon={<ShoppingCart className="h-5 w-5 text-white" />}
            onClick={() => setScreen('list')} />
          <HomeCard img="/smartshop/scanner.png" label="Scanner"
            sub="Code-barres EAN"
            icon={<ScanLine className="h-5 w-5 text-white" />}
            onClick={() => setScreen('scanner')} />
          <HomeCard img="/smartshop/historique.png" label="Historique"
            sub={`${data?.sessions.length ?? 0} session(s)`}
            icon={<History className="h-5 w-5 text-white" />}
            onClick={() => setScreen('history')} />
          <HomeCard img="/smartshop/favoris.png" label="Favoris"
            sub={`${data?.favorites.length ?? 0} produit(s)`}
            icon={<Star className="h-5 w-5 text-white" />}
            onClick={() => setScreen('favorites')} />
        </div>

        {/* Snapshot frigo */}
        <button
          onClick={() => setFrigoOpen(true)}
          className="mt-4 flex w-full items-center justify-between rounded-[20px] bg-white px-4 py-4 text-left transition-transform active:scale-[0.99]"
          style={{ boxShadow: CARD_SHADOW }}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6FAF6]">
              <Refrigerator className="h-5 w-5" style={{ color: '#0d9488' }} />
            </div>
            <div>
              <p className="text-sm font-bold">Frigo</p>
              <p className="text-xs" style={{ color: MUTED }}>
                {data?.fridgeStats.total ?? 0} produits ·{' '}
                <span style={{ color: (data?.fridgeStats.expiringSoon ?? 0) > 0 ? CORAL : '#10B981' }}>
                  {data?.fridgeStats.expiringSoon ?? 0} expirent bientôt
                </span>
              </p>
            </div>
          </div>
          <ChevronLeft className="h-4 w-4 rotate-180" style={{ color: MUTED }} />
        </button>

        {/* Stats du mois */}
        <div className="mt-4 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="h-4 w-4" style={{ color: PURPLE }} />
              <p className="text-xs font-bold uppercase tracking-wide" style={{ color: MUTED }}>Ce mois-ci</p>
            </div>
            <p className="text-lg font-extrabold tabular-nums">{fmt(data?.stats.monthTotalCents ?? 0)}</p>
          </div>
          <div className="mt-2 flex gap-4 text-xs" style={{ color: MUTED }}>
            <span>{data?.stats.monthSessions ?? 0} session(s)</span>
            <span>Moy. {fmt(data?.stats.avgSessionCents ?? 0)}</span>
            <span>Gaspillage évité : {fmt(data?.fridgeStats.wastePreventedCents ?? 0)}</span>
          </div>
        </div>

        {/* CTA nouvelle liste */}
        {!activeList && (
          <button
            onClick={() => setListModalOpen(true)}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-bold text-white transition-transform active:scale-[0.98]"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}
          >
            <Plus className="h-5 w-5" /> Créer ma première liste
          </button>
        )}

        <p className="mt-6 text-center text-[11px]" style={{ color: MUTED }}>
          Maellis SmartShop v2 · scan, prix guidés, frigo automatique
        </p>
      </div>
    );
  }

  function HomeCard({ img, label, sub, icon, onClick }: { img: string; label: string; sub: string; icon: ReactNode; onClick: () => void }) {
    return (
      <button onClick={onClick} className="relative h-[150px] overflow-hidden rounded-[20px] text-left transition-transform active:scale-[0.98]" style={{ boxShadow: CARD_SHADOW }} aria-label={label}>
        <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(7,5,15,0.72) 0%, rgba(7,5,15,0.18) 55%, rgba(7,5,15,0.05) 100%)' }} />
        <div className="absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/25 backdrop-blur-sm" aria-hidden="true">
          {icon}
        </div>
        <div className="absolute bottom-3 left-3 right-3">
          <p className="text-sm font-extrabold text-white">{label}</p>
          <p className="text-[11px] text-white/70">{sub}</p>
        </div>
      </button>
    );
  }

  /* ── LISTE GUIDÉE ── */
  function renderList() {
    const items = activeList
      ? [...activeList.items].sort((a, b) => {
          if (a.isChecked !== b.isChecked) return a.isChecked ? 1 : -1;
          return a.sortOrder - b.sortOrder;
        })
      : [];
    const done = activeList?.items.filter((i) => i.isChecked).length ?? 0;
    const total = activeList?.items.length ?? 0;
    const pct = total ? Math.round((done / total) * 100) : 0;

    return (
      <div className="pb-6">
        {/* En-tête collant : titre + progression */}
        <div className="sticky top-0 z-20 border-b border-black/5 bg-[#F5F5F0]/95 px-4 pb-3 pt-5 backdrop-blur">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold tracking-tight">{activeList?.name ?? 'Mes courses'}</h1>
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums" style={{ boxShadow: CARD_SHADOW }}>
                {done}/{total}
              </span>
            </div>
            <button onClick={() => setListModalOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-full text-white" style={{ background: PURPLE }} aria-label="Nouvelle liste">
              <Plus className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/5">
            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${TEAL}, #10B981)` }} />
          </div>
          {/* Mode guidé */}
          <button onClick={() => void toggleGuided()} className="mt-2.5 flex w-full items-center justify-between rounded-xl bg-white px-3 py-2.5" style={{ boxShadow: CARD_SHADOW }}>
            <span className="flex items-center gap-2 text-xs font-semibold">
              <MapPin className="h-3.5 w-3.5" style={{ color: PURPLE }} />
              Mode guidé <span style={{ color: MUTED, fontWeight: 400 }}>— surligne le prochain article</span>
            </span>
            <span className={`relative h-5 w-9 rounded-full transition-colors ${activeList?.guidedMode ? '' : 'bg-black/10'}`} style={activeList?.guidedMode ? { background: PURPLE } : undefined}>
              <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${activeList?.guidedMode ? 'left-[18px]' : 'left-0.5'}`} />
            </span>
          </button>
        </div>

        {!activeList || items.length === 0 ? (
          <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-white" style={{ boxShadow: CARD_SHADOW }}>
              <ShoppingCart className="h-8 w-8" style={{ color: PURPLE }} />
            </div>
            <p className="text-sm font-bold">Votre liste est vide</p>
            <p className="text-xs" style={{ color: MUTED }}>Ajoutez un produit manuellement ou scannez un code-barres en magasin.</p>
            <div className="mt-2 flex gap-2">
              <button onClick={() => setAddOpen(true)} className="rounded-xl px-4 py-2.5 text-xs font-bold text-white" style={{ background: PURPLE }}>
                Ajouter un produit
              </button>
              <button onClick={() => setScreen('scanner')} className="rounded-xl bg-white px-4 py-2.5 text-xs font-bold" style={{ color: PURPLE, boxShadow: CARD_SHADOW }}>
                Scanner
              </button>
            </div>
          </div>
        ) : (
          <ul className="space-y-2 px-4 pt-3">
            {items.map((item) => {
              const isNext = nextItem?.id === item.id;
              return (
                <li
                  key={item.id}
                  className={`rounded-[18px] bg-white transition-all ${isNext ? 'border-2' : 'border border-black/5'}`}
                  style={{
                    boxShadow: CARD_SHADOW,
                    ...(isNext ? { borderColor: PURPLE, background: '#EDE9FE' } : {}),
                  }}
                >
                  <div className="flex items-center gap-3 px-3 py-3">
                    {/* Checkbox */}
                    <button
                      onClick={() => void toggleItem(item)}
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-all ${item.isChecked ? 'text-white' : ''}`}
                      style={item.isChecked ? { background: '#10B981', borderColor: '#10B981' } : { borderColor: isNext ? PURPLE : '#D1D5DB' }}
                      aria-label={item.isChecked ? `Décocher ${item.productName}` : `Cocher ${item.productName}`}
                      aria-checked={item.isChecked}
                      role="checkbox"
                    >
                      {item.isChecked && <Check className="h-4 w-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isNext && (
                          <span className="flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white" style={{ background: PURPLE }}>
                            <MapPin className="h-2.5 w-2.5" /> Prochain
                          </span>
                        )}
                        <p className={`truncate text-sm font-bold ${item.isChecked ? 'text-[#9CA3AF] line-through' : ''}`}>
                          {item.productName}
                        </p>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] tabular-nums" style={{ color: MUTED }}>
                          {item.quantity} {item.unit}
                          {item.priceCents > 0 ? ` · ${fmt(item.priceCents)}` : ' · prix ?'}
                        </span>
                        {item.aisle && (
                          <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-[9px] font-semibold" style={{ color: MUTED }}>
                            {item.aisle}
                          </span>
                        )}
                        {item.checkedBy && item.isChecked && (
                          <span className="text-[9px]" style={{ color: TEAL }}>✓ {item.checkedBy}</span>
                        )}
                      </div>
                    </div>
                    {!item.isChecked && (
                      <div className="flex shrink-0 flex-col">
                        <button onClick={() => void moveItem(item, 'up')} className="p-0.5" aria-label="Monter"><ArrowUp className="h-3 w-3" style={{ color: MUTED }} /></button>
                        <button onClick={() => void moveItem(item, 'down')} className="p-0.5" aria-label="Descendre"><ArrowDown className="h-3 w-3" style={{ color: MUTED }} /></button>
                      </div>
                    )}
                    <button onClick={() => void deleteItem(item)} className="shrink-0 p-1" aria-label={`Supprimer ${item.productName}`}>
                      <Trash2 className="h-4 w-4" style={{ color: '#DC2626' }} />
                    </button>
                  </div>
                </li>
              );
            })}

            {/* Total estimé */}
            <li className="flex items-center justify-between rounded-[18px] bg-white px-4 py-3" style={{ boxShadow: CARD_SHADOW }}>
              <span className="text-xs font-bold uppercase tracking-wide" style={{ color: MUTED }}>Total estimé</span>
              <span className="text-lg font-extrabold tabular-nums">{fmt(estimatedTotal)}</span>
            </li>
          </ul>
        )}

        {/* Ajout manuel repliable */}
        {addOpen && (
          <div className="mx-4 mt-3 rounded-[18px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-bold">Ajouter un produit</p>
              <button onClick={() => setAddOpen(false)} aria-label="Fermer"><X className="h-4 w-4" style={{ color: MUTED }} /></button>
            </div>
            <input value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="Nom du produit"
              className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div className="flex items-center rounded-xl border border-black/10">
                <button onClick={() => setAddQty((q) => Math.max(1, q - 1))} className="px-2.5 py-2.5" aria-label="Moins"><Minus className="h-3.5 w-3.5" /></button>
                <span className="flex-1 text-center text-sm font-bold tabular-nums">{addQty}</span>
                <button onClick={() => setAddQty((q) => q + 1)} className="px-2.5 py-2.5" aria-label="Plus"><Plus className="h-3.5 w-3.5" /></button>
              </div>
              <select value={addUnit} onChange={(e) => setAddUnit(e.target.value)} className="rounded-xl border border-black/10 px-2 text-sm outline-none">
                {UNITS.map((u) => <option key={u}>{u}</option>)}
              </select>
              <input value={addPrice} onChange={(e) => setAddPrice(e.target.value)} inputMode="decimal" placeholder="Prix F"
                className="rounded-xl border border-black/10 px-3 text-sm tabular-nums outline-none focus:border-[#6B46C1]" />
            </div>
            <select value={addCat} onChange={(e) => setAddCat(e.target.value)} className="mt-2 w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button onClick={() => void submitAddManual()} className="mt-3 w-full rounded-xl py-2.5 text-sm font-bold text-white" style={{ background: PURPLE }}>
              Ajouter à la liste
            </button>
          </div>
        )}

        {/* CTA flottant bas */}
        <div className="sticky bottom-20 z-20 mt-4 px-4" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {allDone ? (
            <button
              onClick={() => setScreen('close')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
              style={{ background: 'linear-gradient(135deg, #10B981, #059669)', boxShadow: '0 8px 24px rgba(16,185,129,0.35)' }}
            >
              <Sparkles className="h-5 w-5" /> Clôturer la session
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => setAddOpen(true)}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white shadow-lg transition-transform active:scale-95"
                style={{ boxShadow: CARD_SHADOW }} aria-label="Ajouter manuellement"
              >
                <Plus className="h-6 w-6" style={{ color: PURPLE }} />
              </button>
              <button
                onClick={() => setScreen('scanner')}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
                style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)`, boxShadow: `0 8px 24px ${PURPLE}44` }}
              >
                <ScanLine className="h-5 w-5" /> Scanner le prochain article
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── SCANNER ── */
  function renderScanner() {
    return (
      <div className="relative flex min-h-screen flex-col bg-[#07050f]">
        {/* En-tête sombre */}
        <div className="flex items-center justify-between px-4 pb-2 pt-5">
          <button onClick={() => setScreen('list')} className="flex items-center gap-1 text-sm font-semibold text-white/80">
            <ChevronLeft className="h-5 w-5" /> Liste
          </button>
          <p className="text-sm font-bold text-white">Scanner</p>
          <button onClick={() => void toggleTorch()} className="flex items-center gap-1 text-xs font-semibold text-white/80" aria-label="Torche">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 ${torchOn ? 'text-[#22E3C0]' : ''}`} aria-hidden="true">
              <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6" /><path d="M10 22h4" />
            </svg>
            Torche
          </button>
        </div>

        {/* Zone caméra + cadre 4 coins */}
        <div className="relative mx-auto mt-2 w-full max-w-[420px] flex-1 px-4">
          <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-black/40">
            <div id="shop-scan-region" className="min-h-[300px] w-full [&_video]:!w-full [&_video]:!object-cover" />
            {camStatus !== 'running' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#07050f]/90 px-6 text-center">
                {camStatus === 'starting' ? (
                  <>
                    <Loader2 className="h-6 w-6 animate-spin" style={{ color: TEAL }} />
                    <p className="text-xs text-white/60">Ouverture de la caméra…</p>
                  </>
                ) : (
                  <>
                    <Camera className="h-8 w-8 text-white/40" />
                    <p className="text-xs text-white/60">
                      Caméra indisponible ici — tapez le code sous le code-barres, ou importez une photo.
                    </p>
                  </>
                )}
              </div>
            )}
            {/* Cadre de visée */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
              <div className={`relative h-[160px] w-[240px] rounded-xl transition-colors duration-200 ${flash === 'ok' ? 'bg-white/80' : flash === 'err' ? 'bg-red-500/20' : ''}`}
                style={flash === null ? { border: `2px solid ${TEAL}66` } : undefined}>
                {[['-top-px -left-px', 'border-t-2 border-l-2 rounded-tl-xl'], ['-top-px -right-px', 'border-t-2 border-r-2 rounded-tr-xl'], ['-bottom-px -left-px', 'border-b-2 border-l-2 rounded-bl-xl'], ['-bottom-px -right-px', 'border-b-2 border-r-2 rounded-br-xl']].map(([pos, cls], i) => (
                  <span key={i} className={`absolute h-6 w-6 ${pos} ${cls}`} style={{ borderColor: flash === 'err' ? '#EF4444' : TEAL }} />
                ))}
                {flash === null && (
                  <motion.div
                    className="absolute left-2 right-2 h-0.5 rounded-full"
                    style={{ background: TEAL }}
                    initial={{ top: 10 }}
                    animate={{ top: ['10px', '140px', '10px'] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}
                  />
                )}
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-white/60">
            Approchez le code-barres du cadre — le ding-dong confirme chaque scan
          </p>
        </div>

        {/* Saisie manuelle + photo */}
        <div className="mt-4 px-5 pb-8">
          <div className="flex gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3">
              <Keyboard className="h-4 w-4 text-white/40" />
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleCodeRef.current(manualCode);
                    setManualCode('');
                  }
                }}
                inputMode="numeric"
                placeholder="Code EAN manuel…"
                className="w-full bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/35"
                aria-label="Code-barres manuel"
              />
            </div>
            <button
              onClick={() => photoInputRef.current?.click()}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-white/70"
              aria-label="Importer une photo"
            >
              <ImageIcon className="h-5 w-5" />
            </button>
            <button
              onClick={() => {
                handleCodeRef.current(manualCode);
                setManualCode('');
              }}
              className="rounded-xl px-4 text-sm font-bold text-white"
              style={{ background: PURPLE }}
            >
              Go
            </button>
          </div>
          <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void onPhotoPicked(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </div>
    );
  }

  /* ── FICHE PRODUIT ── */
  function renderProduct() {
    if (!product || !product.product) return null;
    const p = product.product;
    const known = product.lastPriceCents ?? 0;
    return (
      <div className="pb-6">
        {/* En-tête */}
        <div className="flex items-center justify-between px-4 pb-3 pt-5">
          <button onClick={() => setScreen('scanner')} className="flex items-center gap-1 text-sm font-semibold" style={{ color: MUTED }}>
            <ChevronLeft className="h-5 w-5" /> Scanner
          </button>
          {product.isFavorite && (
            <span className="flex items-center gap-1 rounded-full bg-[#FFF3EF] px-2 py-1 text-[10px] font-bold" style={{ color: CORAL }}>
              <Star className="h-3 w-3" /> Favori
            </span>
          )}
        </div>

        {/* Image */}
        <div className="mx-4 overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: CARD_SHADOW }}>
          {p.imageUrl ? (
            <img src={p.imageUrl} alt={p.name} className="h-52 w-full object-contain p-3" />
          ) : (
            <div className="flex h-52 items-center justify-center bg-[#F9FAFB]">
              <Package className="h-12 w-12" style={{ color: '#D1D5DB' }} />
            </div>
          )}
        </div>

        {/* Nom + marque */}
        <div className="px-4 pt-4">
          <h1 className="text-lg font-extrabold leading-snug tracking-tight">{p.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {p.brand && <span className="text-xs font-semibold" style={{ color: MUTED }}>{p.brand}</span>}
            <CategoryChip cat={p.category} />
            {p.source === 'openfoodfacts' && (
              <span className="rounded-full bg-[#E6FAF6] px-2 py-0.5 text-[9px] font-bold" style={{ color: '#0d9488' }}>
                OpenFoodFacts
              </span>
            )}
          </div>
        </div>

        {/* Carte prix */}
        <div className="mx-4 mt-4 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: MUTED }}>Prix connu</p>
              <p className="text-[32px] font-extrabold leading-none tabular-nums" style={{ color: '#0d9488' }}>
                {known ? fmt(known) : '—'}
              </p>
            </div>
            <button onClick={() => { setPriceModalOpen(true); setPriceModalValue(''); }}
              className="rounded-xl bg-[#F3F0FF] px-3 py-2 text-[11px] font-bold" style={{ color: PURPLE }}>
              {known ? 'Nouveau prix ?' : 'Saisir le prix'}
            </button>
          </div>
          {product.changePercent !== null && (
            <p className={`mt-2 text-xs font-bold ${product.changePercent > 0 ? 'text-[#DC2626]' : product.changePercent < 0 ? 'text-[#10B981]' : ''}`}
              style={product.changePercent === 0 ? { color: MUTED } : undefined}>
              {product.changePercent > 0 ? '↑' : product.changePercent < 0 ? '↓' : ''} {Math.abs(product.changePercent)} % vs passage précédent
            </p>
          )}
          {/* Alerte hausse ≥ 10 % */}
          {product.alert && (
            <div className="mt-3 flex items-start gap-2 rounded-xl p-3" style={{ background: '#FFF3EF' }}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: CORAL }} />
              <div>
                <p className="text-xs font-extrabold" style={{ color: CORAL }}>
                  Hausse de {product.alert.changePercent} % détectée
                </p>
                <p className="mt-0.5 text-[11px]" style={{ color: MUTED }}>
                  {fmt(product.alert.oldPriceCents)} → {fmt(product.alert.newPriceCents)} · Amina vous prévient de suivre ce prix.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Historique de prix */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <p className="mb-2 text-xs font-extrabold uppercase tracking-widest" style={{ color: MUTED }}>Historique des prix</p>
          <Sparkline points={product.priceHistory} />
        </div>

        {/* Scores + infos */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex items-center gap-4">
            {p.nutriscore && (
              <div className="flex items-center gap-2">
                <NutriChip grade={p.nutriscore} />
                <span className="text-xs font-semibold" style={{ color: MUTED }}>Nutri-Score</span>
              </div>
            )}
            {p.ecoscore && (
              <div className="flex items-center gap-2">
                <NutriChip grade={p.ecoscore} />
                <span className="text-xs font-semibold" style={MUTED_STYLE}>Eco-Score</span>
              </div>
            )}
            {!p.nutriscore && !p.ecoscore && (
              <p className="text-xs" style={{ color: MUTED }}>Scores non disponibles pour ce produit.</p>
            )}
          </div>
          {p.ingredients && (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-bold" style={{ color: INK }}>Ingrédients</summary>
              <p className="mt-1 text-[11px] leading-relaxed" style={{ color: MUTED }}>{p.ingredients}</p>
            </details>
          )}
          {p.allergens && (
            <p className="mt-2 text-[11px]" style={{ color: CORAL }}>
              <span className="font-bold">Allergènes :</span> {p.allergens}
            </p>
          )}
        </div>

        {/* Quantité */}
        <div className="mx-4 mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between rounded-xl border border-black/10 px-2">
              <button onClick={() => setPQty((q) => Math.max(1, q - 1))} className="px-2 py-3" aria-label="Moins"><Minus className="h-4 w-4" /></button>
              <span className="text-base font-extrabold tabular-nums">{pQty}</span>
              <button onClick={() => setPQty((q) => q + 1)} className="px-2 py-3" aria-label="Plus"><Plus className="h-4 w-4" /></button>
            </div>
            <select value={pUnit} onChange={(e) => setPUnit(e.target.value)} className="rounded-xl border border-black/10 px-3 text-sm outline-none">
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
          {!known && (
            <div className="mt-3">
              <label className="mb-1 block text-[11px] font-bold" style={{ color: CORAL }}>
                Premier scan — saisissez le prix constaté (F)
              </label>
              <input value={pPrice} onChange={(e) => setPPrice(e.target.value)} inputMode="decimal" placeholder="Ex. 1250"
                className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm font-bold tabular-nums outline-none focus:border-[#6B46C1]" />
            </div>
          )}
        </div>

        {/* CTA collant */}
        <div className="sticky bottom-0 mt-4 px-4 pb-5" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 16px)' }}>
          <button
            onClick={() => void addProductToList()}
            disabled={addingProduct || product.inList}
            className="flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98] disabled:opacity-60"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}
          >
            {addingProduct ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            {product.inList ? 'Déjà dans la liste' : 'Ajouter à la liste'}
          </button>
        </div>
      </div>
    );
  }

  /* ── HISTORIQUE ── */
  function renderHistory() {
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button onClick={() => setScreen('home')} aria-label="Retour"><ChevronLeft className="h-5 w-5" style={{ color: MUTED }} /></button>
          <h1 className="text-xl font-extrabold tracking-tight">Historique</h1>
        </div>

        {!data?.sessions.length ? (
          <div className="flex flex-col items-center gap-3 py-14 text-center">
            <History className="h-10 w-10" style={{ color: '#D1D5DB' }} />
            <p className="text-sm font-bold">Aucune session clôturée</p>
            <p className="text-xs" style={{ color: MUTED }}>Vos tickets apparaîtront ici après chaque courses terminées.</p>
          </div>
        ) : (
          <div className="relative space-y-3 border-l-2 border-black/5 pl-4">
            {data.sessions.map((s) => (
              <div key={s.id} className="relative">
                <span className="absolute -left-[22px] top-4 h-2.5 w-2.5 rounded-full border-2 border-white" style={{ background: TEAL }} />
                <button
                  onClick={() => {
                    setReceiptModal({
                      ticketId: `#${s.id.slice(0, 8).toUpperCase()}`,
                      householdName: null,
                      buyerName: null,
                      storeName: s.storeName,
                      lines: s.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPriceCents: i.unitPriceCents })),
                      totalCents: s.totalCents,
                      currency: 'XOF',
                      createdAt: s.closedAt ? new Date(s.closedAt) : new Date(),
                    });
                  }}
                  className="w-full rounded-[18px] bg-white p-4 text-left transition-transform active:scale-[0.99]"
                  style={{ boxShadow: CARD_SHADOW }}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-extrabold">{fmtDateTime(s.closedAt)}</p>
                      <p className="text-xs" style={{ color: MUTED }}>
                        {s.items.length} article(s){s.storeName ? ` · ${s.storeName}` : ''}
                      </p>
                    </div>
                    <p className="text-lg font-extrabold tabular-nums" style={{ color: '#0d9488' }}>{fmt(s.totalCents)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {s.items.slice(0, 4).map((i, idx) => (
                      <span key={idx} className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold" style={{ color: MUTED }}>
                        {i.name.length > 18 ? `${i.name.slice(0, 17)}…` : i.name}
                      </span>
                    ))}
                    {s.items.length > 4 && (
                      <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold" style={{ color: MUTED }}>
                        +{s.items.length - 4}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  onClick={() => void recreateFromSession(s)}
                  className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-[11px] font-bold"
                  style={{ color: CORAL, boxShadow: CARD_SHADOW }}
                >
                  <RefreshCw className="h-3 w-3" /> Recréer cette liste
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ── FAVORIS ── */
  function renderFavorites() {
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setScreen('home')} aria-label="Retour"><ChevronLeft className="h-5 w-5" style={{ color: MUTED }} /></button>
            <h1 className="text-xl font-extrabold tracking-tight">Favoris</h1>
          </div>
          {data?.favorites.length ? (
            <button onClick={() => void addAllFavorites()} className="rounded-xl px-3 py-2 text-[11px] font-bold text-white" style={{ background: PURPLE }}>
              Tout ajouter
            </button>
          ) : null}
        </div>

        {/* Ajout */}
        <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
          <div className="flex gap-2">
            <input value={favName} onChange={(e) => setFavName(e.target.value)} placeholder="Ex. Huile de palme"
              className="flex-1 rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            <button onClick={() => void addFavorite()} className="rounded-xl px-4 text-sm font-bold text-white" style={{ background: PURPLE }} aria-label="Ajouter le favori">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select value={favCat} onChange={(e) => setFavCat(e.target.value)} className="rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <select value={favUnit} onChange={(e) => setFavUnit(e.target.value)} className="rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none">
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
          </div>
        </div>

        {/* Liste */}
        <div className="mt-3 space-y-2">
          {!data?.favorites.length && (
            <p className="py-8 text-center text-xs" style={{ color: MUTED }}>
              Vos achats récurrents (huile, riz, sucre…) gagneront un bouton 1-clic ici.
            </p>
          )}
          {data?.favorites.map((f) => {
            const c = CAT_COLORS[f.category] ?? '#6B7280';
            return (
              <div key={f.id} className="flex items-center gap-3 rounded-[18px] bg-white px-3 py-3" style={{ boxShadow: CARD_SHADOW }}>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: `${c}1A` }}>
                  <UtensilsCrossed className="h-4 w-4" style={{ color: c }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{f.name}</p>
                  <p className="text-[11px]" style={{ color: MUTED }}>{f.category} · {f.unit}</p>
                </div>
                <button
                  onClick={() => {
                    let list = activeList;
                    if (!list) {
                      void createList('Mes courses').then((l) => {
                        if (l) void shopApi('add-item', { listId: l.id, name: f.name, quantity: 1, unit: f.unit, category: f.category }).then(() => refresh());
                      });
                      toast.success('Liste créée, favori ajouté');
                      return;
                    }
                    void shopApi('add-item', { listId: list.id, name: f.name, quantity: 1, unit: f.unit, category: f.category })
                      .then(() => { playLoudPop(); toast.success(`« ${f.name} » ajouté à la liste`); void refresh(); })
                      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ajout impossible'));
                  }}
                  className="rounded-xl bg-[#F3F0FF] p-2" aria-label={`Ajouter ${f.name} à la liste`}
                >
                  <Plus className="h-4 w-4" style={{ color: PURPLE }} />
                </button>
                <button onClick={() => void deleteFavorite(f.id)} className="p-1" aria-label={`Supprimer ${f.name}`}>
                  <Trash2 className="h-4 w-4" style={{ color: '#DC2626' }} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── CLÔTURE (confettis + frigo + ticket) ── */
  function renderClose() {
    /* Étape 2 : frigo rempli + ticket */
    if (closeResult) {
      const locations = [
        { key: 'frigo', label: 'Frigo', icon: <Refrigerator className="h-3.5 w-3.5" /> },
        { key: 'congelateur', label: 'Congél.', icon: <Snowflake className="h-3.5 w-3.5" /> },
        { key: 'placard', label: 'Placard', icon: <Package className="h-3.5 w-3.5" /> },
      ];
      return (
        <div className="px-4 pb-8 pt-8">
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease: EASE }}
            className="flex flex-col items-center gap-3 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-full" style={{ background: '#D9FBEF' }}>
              <Check className="h-10 w-10" style={{ color: '#10B981' }} strokeWidth={3} />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Courses terminées !</h1>
            <p className="text-sm" style={{ color: MUTED }}>
              {closeResult.receipt.lines.length} article(s) · <span className="font-extrabold tabular-nums">{fmt(closeResult.receipt.totalCents)}</span>
            </p>
          </motion.div>

          {/* Frigo rempli — emplacements ajustables */}
          <div className="mt-6 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
            <p className="mb-1 text-sm font-extrabold">Frigo rempli automatiquement</p>
            <p className="mb-3 text-[11px]" style={{ color: MUTED }}>
              Emplacement et date de péremption pré-remplis selon la catégorie — ajustez si besoin.
            </p>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {closeResult.fridgeItems.map((f) => (
                <div key={f.id} className="rounded-xl bg-[#F9FAFB] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold">{f.name}</p>
                    <span className="text-[10px] tabular-nums" style={{ color: MUTED }}>{f.quantity} {f.unit}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    {locations.map((loc) => (
                      <button
                        key={loc.key}
                        onClick={() => void updateFridgeItem(f.id, { location: loc.key })}
                        className={`flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition-colors ${f.location === loc.key ? 'text-white' : 'text-[#6B7280] bg-white border border-black/10'}`}
                        style={f.location === loc.key ? { background: PURPLE } : undefined}
                      >
                        {loc.icon} {loc.label}
                      </button>
                    ))}
                    <input
                      type="date"
                      value={new Date(f.expirationDate).toISOString().slice(0, 10)}
                      onChange={(e) => void updateFridgeItem(f.id, { expirationDate: e.target.value })}
                      className="ml-auto rounded-lg border border-black/10 bg-white px-2 py-1 text-[10px] tabular-nums outline-none"
                      aria-label={`Péremption de ${f.name}`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Ticket */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={() => downloadTicket(closeResult.receipt)}
              className="flex items-center justify-center gap-2 rounded-xl bg-white py-3.5 text-xs font-bold" style={{ color: PURPLE, boxShadow: CARD_SHADOW }}>
              <Download className="h-4 w-4" /> Ticket PNG
            </button>
            <button onClick={() => shareTicket(closeResult.receipt)}
              className="flex items-center justify-center gap-2 rounded-xl bg-white py-3.5 text-xs font-bold" style={{ color: '#0d9488', boxShadow: CARD_SHADOW }}>
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </button>
          </div>

          <button onClick={finishClose}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98]"
            style={{ background: `linear-gradient(135deg, ${PURPLE}, #8B5CF6)` }}>
            <CalendarDays className="h-5 w-5" /> Retour à l'accueil
          </button>
        </div>
      );
    }

    /* Étape 1 : récapitulatif avant clôture */
    const checkedItems = activeList?.items.filter((i) => i.isChecked) ?? [];
    const total = checkedItems.reduce((s, i) => s + i.priceCents * i.quantity, 0);
    return (
      <div className="px-4 pb-6 pt-6">
        <div className="mb-4 flex items-center gap-2">
          <button
            onClick={() => {
              closingRef.current = false;
              setScreen('list');
            }}
            aria-label="Retour"
          >
            <ChevronLeft className="h-5 w-5" style={{ color: MUTED }} />
          </button>
          <h1 className="text-xl font-extrabold tracking-tight">Clôturer la session</h1>
        </div>

        {checkedItems.length === 0 ? (
          <p className="py-10 text-center text-sm" style={{ color: MUTED }}>
            Cochez au moins un article acheté pour clôturer.
          </p>
        ) : (
          <>
            <div className="rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide" style={{ color: MUTED }}>Magasin</label>
              <input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Ex. Auchan Liberté 6"
                className="w-full rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-[#6B46C1]" />
            </div>

            <div className="mt-3 rounded-[20px] bg-white p-4" style={{ boxShadow: CARD_SHADOW }}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide" style={{ color: MUTED }}>Récapitulatif</p>
              <div className="space-y-1.5">
                {checkedItems.map((i) => (
                  <div key={i.id} className="flex items-center justify-between text-sm">
                    <span className="truncate pr-2">{i.productName} × {i.quantity}</span>
                    <span className="font-bold tabular-nums">{fmt(i.priceCents * i.quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-black/10 pt-3">
                <span className="text-base font-extrabold">TOTAL</span>
                <span className="text-xl font-extrabold tabular-nums" style={{ color: '#0d9488' }}>{fmt(total)}</span>
              </div>
            </div>

            <p className="mt-3 px-1 text-[11px]" style={{ color: MUTED }}>
              À la clôture : le frigo est rempli automatiquement (emplacements + péremptions), le ticket est généré et le prix des produits scannés est mémorisé.
            </p>

            <button
              onClick={() => void submitClose()}
              disabled={closing}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-sm font-extrabold text-white shadow-xl transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg, #10B981, #059669)' }}
            >
              {closing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Sparkles className="h-5 w-5" />}
              Valider & remplir le frigo
            </button>
          </>
        )}
      </div>
    );
  }
}

/* ── Modale générique ── */
function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] rounded-t-[24px] bg-white p-5 pb-8"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 24px)' }}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-black/10" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer"><X className="h-5 w-5" style={{ color: MUTED }} /></button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}
