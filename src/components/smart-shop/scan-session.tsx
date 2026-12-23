'use client';

/* ═══════════════════════════════════════════════════════════════
   SCAN SESSION — Mode courses plein écran (Smart Shop × Scanner)

   Le flux du foyer au supermarché :
   1. SCAN    → code-barres EAN (caméra, html5-qrcode)
   2. FICHE   → produit reconnu (base du foyer puis OpenFoodFacts)
                prix pré-rempli avec le dernier connu — quantité, unité
                Produit inconnu → saisie manuelle 15 s (la base apprend)
   3. PANIER  → total EN DIRECT, compteur, budget du foyer affiché
                Panier stocké en localStorage → fonctionne HORS-LIGNE,
                synchronisation silencieuse dès que le réseau revient
   4. CLÔTURE → ticket récapitulatif (articles × prix = total, pour
                vérifier le ticket de caisse) + mise à jour automatique
                du stock maison, de l'historique d'achats et des prix

   Devises : XOF (FCFA, défaut) / EUR — mémorisé.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlertCircle,
  Check,
  Camera,
  Download,
  ListChecks,
  Loader2,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  Receipt,
  ScanLine,
  Share2,
  ShoppingCart,
  Tag,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import BarcodeScannerModal from '@/components/shared/barcode-scanner-modal';
import { triggerHaptic } from '@/lib/haptic';
import { playShopSfx } from '@/lib/ambient-sounds';
import { fireConfetti } from '@/lib/confetti';
import { useShopRealtime, type ShopRealtimeEvent } from '@/hooks/use-shop-realtime';
import { downloadTicketPNG, shareTicketWhatsApp, ticketNumber } from '@/lib/ticket-receipt';

/* ── Types ── */
type Currency = 'XOF' | 'EUR';

interface SessionItem {
  key: string;
  barcode?: string;
  name: string;
  brand?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  source: 'scan' | 'manual';
}

interface SheetState {
  barcode: string;
  found: boolean;
  source?: 'catalog' | 'openfoodfacts';
  name: string;
  brand?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  lastPriceCents?: number | null;
}

interface TicketState {
  items: SessionItem[];
  totalCents: number;
  currency: Currency;
  pricesRecorded: number;
  pantryUpdated: number;
  synced: boolean;
}

/* Article de la liste de courses du foyer (panneau « Ma liste » du mode courses) */
interface ListItemRow {
  id: string;
  productName: string;
  brand?: string | null;
  quantity: number;
  unit: string;
  priceCents: number;
  isChecked: boolean;
}

interface ScanSessionProps {
  open: boolean;
  onClose: () => void;
  activeList: {
    id: string;
    name: string;
    budgetCents?: number;
    spentCents?: number;
    storeName?: string | null;
  } | null;
  onListChanged?: () => void;
  /** Page autonome /shop (QR SmartShop) : pas de bouton fermer du dashboard */
  standalone?: boolean;
  /** Code-barres pré-scanné via /shop?ean=… (appareil photo natif du téléphone) */
  initialEan?: string | null;
}

const CART_KEY = 'maellis-shop-cart-v1';
const CURRENCY_KEY = 'maellis-shop-currency';
const CLOSE_QUEUE_KEY = 'maellis-shop-close-queue';

const UNITS = ['pièce', 'kg', 'litre', 'pack', 'boîte', 'sachet'];
const CATEGORIES = ['alimentaire', 'boissons', 'hygiène', 'entretien', 'autre'];

/* ── Argent : les montants sont stockés ×100 quelle que soit la devise ── */
function formatMoney(cents: number, currency: Currency): string {
  if (currency === 'EUR') {
    return (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  }
  return `${Math.round(cents / 100).toLocaleString('fr-FR')} F`;
}

function parsePriceInput(raw: string): number | null {
  const v = parseFloat(raw.replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) : null;
}

const uid = () => Math.random().toString(36).slice(2, 10);

/* ═══════════════════════ Temps réel /shop autonome ═══════════════════════
   Sur la page autonome /shop (QR SmartShop), le membre du foyer voit ce
   que les autres font en direct : ajouts, coches, scans, clôtures —
   toasts + sons + indicateur de connexion discret. */
function ScanSessionRealtime() {
  const ownRef = useRef<string | null>(null);
  const handler = useCallback(
    (data: ShopRealtimeEvent) => {
      const mine = !!data.byUserId && data.byUserId === ownRef.current;
      switch (data.action) {
        case 'item-scanned':
          if (!mine) {
            toast(`${data.byName || 'Un membre'} a scanné ${(data.productName as string) || 'un produit'}`, { icon: '📷' });
            playShopSfx('bip');
          }
          break;
        case 'item-added':
          if (!mine) {
            toast(`${data.byName || 'Un membre'} a ajouté ${(data.item as { productName?: string } | undefined)?.productName ?? 'un article'}`, { icon: '🛒' });
          }
          break;
        case 'item-toggled':
          if (!mine && data.isChecked) {
            toast(`${data.byName || 'Un membre'} a coché ${(data.productName as string) || 'un article'}`, { icon: '✅' });
            playShopSfx('ding');
          }
          break;
        case 'list-completed':
          if (!mine) {
            toast.success(`Courses terminées ! ${data.byName || 'Un membre'} 🎉`);
            playShopSfx('fanfare');
            fireConfetti();
          }
          break;
        case 'session-closed':
          if (!mine) {
            toast.success(`${data.byName || 'Un membre'} a clôturé une session de courses 🧾`);
          }
          break;
        default:
          break;
      }
    },
    [],
  );
  const { status, ownUserId } = useShopRealtime({ onEvent: handler });
  // Synchronisation après rendu — jamais pendant le rendu (règle react-hooks)
  useEffect(() => {
    ownRef.current = ownUserId;
  }, [ownUserId]);
  return (
    <div className="fixed top-3 right-3 z-[70] flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 backdrop-blur">
      <span className={`h-1.5 w-1.5 rounded-full ${status === 'online' ? 'bg-emerald-400' : 'animate-pulse bg-red-400'}`} />
      <span className="text-[9px] text-white/60">
        {status === 'online' ? 'temps réel' : status === 'reconnecting' ? 'reconnexion…' : 'hors ligne'}
      </span>
    </div>
  );
}

/* ═══════════════════════ Composant ═══════════════════════ */
export function ScanSession({ open, onClose, activeList, onListChanged, standalone = false, initialEan }: ScanSessionProps) {
  const [cart, setCart] = useState<SessionItem[]>([]);
  const [currency, setCurrency] = useState<Currency>('XOF');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [view, setView] = useState<'home' | 'sheet' | 'ticket'>('home');
  const [showScanner, setShowScanner] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetPrice, setSheetPrice] = useState('');
  const [sheetQty, setSheetQty] = useState(1);
  const [sheetUnit, setSheetUnit] = useState('pièce');
  const [manualName, setManualName] = useState('');
  const [manualCat, setManualCat] = useState('alimentaire');
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState(false);
  const [ticket, setTicket] = useState<TicketState | null>(null);
  const closeQueueRef = useRef(false);
  // Nom de l'acheteur (ticket de caisse) — /api/auth/me
  const [buyerName, setBuyerName] = useState<string>('');
  // Panneau « Ma liste » : articles de la liste active du foyer, cochables au rayon
  const [listItems, setListItems] = useState<ListItemRow[]>([]);
  const [showMyList, setShowMyList] = useState(false);
  // spentCents recalé par les coches (la page /shop ne rafraîchit pas ce champ toute seule)
  const [spentOverride, setSpentOverride] = useState<number | null>(null);

  /* ── « Ma liste » : articles de la liste active (chargés + cochables) ── */
  const reloadListItems = useCallback(async () => {
    if (!activeList?.id) {
      setListItems([]);
      return;
    }
    try {
      const res = await fetch('/api/smart-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-list', listId: activeList.id }),
      });
      const data = await res.json().catch(() => null);
      const items = (data?.list?.items ?? []) as Array<Record<string, unknown>>;
      setListItems(
        items.map((it) => ({
          id: String(it.id),
          productName: String(it.productName ?? ''),
          brand: (it.brand as string | null) ?? null,
          quantity: Number(it.quantity ?? 1),
          unit: String(it.unit ?? 'pièce'),
          priceCents: Number(it.priceCents ?? 0),
          isChecked: !!it.isChecked,
        })),
      );
    } catch {
      /* hors-ligne : on garde les articles déjà chargés */
    }
  }, [activeList?.id]);

  /* Temps réel : ajouts/coches/suppressions des autres membres → liste à jour en direct */
  useShopRealtime({
    onEvent: (data) => {
      if (data.listId !== undefined && data.listId !== activeList?.id) return;
      switch (data.action) {
        case 'item-added': {
          const it = data.item as Record<string, unknown> | undefined;
          if (it?.id) {
            setListItems((prev) =>
              prev.some((x) => x.id === String(it.id))
                ? prev
                : [
                    ...prev,
                    {
                      id: String(it.id),
                      productName: String(it.productName ?? ''),
                      brand: (it.brand as string | null) ?? null,
                      quantity: Number(it.quantity ?? 1),
                      unit: String(it.unit ?? 'pièce'),
                      priceCents: Number(it.priceCents ?? 0),
                      isChecked: !!it.isChecked,
                    },
                  ],
            );
          }
          break;
        }
        case 'item-toggled':
          setListItems((prev) => prev.map((x) => (x.id === data.itemId ? { ...x, isChecked: !!data.isChecked } : x)));
          if (typeof data.spentCents === 'number') setSpentOverride(data.spentCents);
          break;
        case 'item-deleted':
          setListItems((prev) => prev.filter((x) => x.id !== data.itemId));
          if (typeof data.spentCents === 'number') setSpentOverride(data.spentCents);
          break;
        case 'item-scanned': {
          // Scan d'un article déjà dans la liste → état à jour (coché, quantité)
          const it = data.item as Record<string, unknown> | undefined;
          if (it?.id) {
            setListItems((prev) =>
              prev.map((x) =>
                x.id === String(it.id)
                  ? { ...x, isChecked: !!it.isChecked, quantity: Number(it.quantity ?? x.quantity) }
                  : x,
              ),
            );
          }
          break;
        }
        case 'list-completed':
          void reloadListItems();
          break;
        default:
          break;
      }
    },
    onReconnect: () => void reloadListItems(),
  });

  const totalCents = useMemo(
    () => cart.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0),
    [cart],
  );

  /* Persistance locale du panier (hors-ligne d'abord) */
  const persistCart = useCallback((items: SessionItem[]) => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch {
      /* stockage indisponible */
    }
  }, []);

  /* Sync silencieuse vers le serveur (best-effort) */
  const syncSession = useCallback(
    (items: SessionItem[], total: number, cur: Currency, sid: string | null) => {
      void fetch('/api/shop-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync',
          sessionId: sid,
          items,
          totalCents: total,
          currency: cur,
          storeName: activeList?.storeName || undefined,
        }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error('sync');
          const data = await res.json().catch(() => null);
          // Session créée côté serveur (première connexion de la session)
          if (data?.session?.id) setSessionId(data.session.id);
          setOnline(true);
        })
        .catch(() => setOnline(false));
    },
    [activeList?.storeName],
  );

  /* Ouverture : reprise du panier local + session serveur + queue de clôture */
  useEffect(() => {
    if (!open) return;
    setView('home');
    setTicket(null);
    try {
      const savedCart = localStorage.getItem(CART_KEY);
      if (savedCart) setCart(JSON.parse(savedCart) as SessionItem[]);
      const savedCur = localStorage.getItem(CURRENCY_KEY);
      if (savedCur === 'EUR' || savedCur === 'XOF') setCurrency(savedCur);
    } catch {
      /* stockage indisponible */
    }
    // File de clôture hors-ligne : retente la synchronisation
    try {
      const queued = localStorage.getItem(CLOSE_QUEUE_KEY);
      if (queued && !closeQueueRef.current) {
        closeQueueRef.current = true;
        void fetch('/api/shop-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(JSON.parse(queued)),
        })
          .then((res) => {
            if (res.ok) {
              localStorage.removeItem(CLOSE_QUEUE_KEY);
              toast.success('Session précédente synchronisée ✅');
            }
          })
          .catch(() => {
            /* retentera à la prochaine ouverture */
          });
      }
    } catch {
      /* ignore */
    }
    // Reprendre la session ouverte côté serveur
    void fetch('/api/shop-session')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.session) {
          setSessionId(data.session.id);
          setOnline(true);
        }
      })
      .catch(() => setOnline(false));
    // Nom de l'acheteur pour le ticket de caisse
    fetch('/api/auth/me')
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => setBuyerName(String(data?.user?.name || '')))
      .catch(() => setBuyerName(''));
  }, [open]);

  /* Articles de la liste active : chargés à l'ouverture (et si la liste change) */
  useEffect(() => {
    if (!open) return;
    setSpentOverride(null);
    void reloadListItems();
  }, [open, reloadListItems]);

  /* Nouvelle session (bouton après clôture / première ouverture sans panier) */
  const startNewSession = useCallback(async () => {
    setTicket(null);
    setView('home');
    setCart([]);
    persistCart([]);
    try {
      const res = await fetch('/api/shop-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'open',
          currency,
          storeName: activeList?.storeName || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.session) setSessionId(data.session.id);
      setOnline(res.ok);
    } catch {
      setSessionId(null);
      setOnline(false);
      toast.info('Mode hors-ligne — le panier reste sur votre appareil 🛒');
    }
  }, [currency, activeList?.storeName, persistCart]);

  /* ── SCAN → fiche produit ── */
  const handleScanResult = useCallback(
    async (code: string) => {
      setLookupLoading(true);
      const barcode = code.trim();
      try {
        const res = await fetch(`/api/products/lookup?ean=${encodeURIComponent(barcode)}`);
        const data = await res.json().catch(() => null);
        const lastPriceCents: number | null = data?.lastPriceCents ?? null;
        setSheetPrice(lastPriceCents ? String(lastPriceCents / 100) : '');
        setSheetQty(1);
        setSheetUnit('pièce');
        setManualName('');
        setManualCat(data?.product?.category || 'alimentaire');
        if (data?.found && data?.product) {
          setSheet({
            barcode,
            found: true,
            source: data.source,
            name: data.product.name,
            brand: data.product.brand ?? null,
            imageUrl: data.product.imageUrl ?? null,
            category: data.product.category ?? null,
            lastPriceCents,
          });
          playShopSfx('bip');
        } else {
          setSheet({
            barcode,
            found: false,
            name: '',
            lastPriceCents,
          });
          playShopSfx('error');
          toast.info('Produit inconnu — renseignez-le, votre base l\u2019apprendra 📚');
        }
        setView('sheet');
      } catch {
        // Hors-ligne : fiche manuelle avec le code scanné
        setSheet({ barcode, found: false, name: '', lastPriceCents: null });
        setSheetPrice('');
        setSheetQty(1);
        setManualName('');
        setManualCat('alimentaire');
        setView('sheet');
        playShopSfx('error');
        toast.info('Réseau indisponible — saisie manuelle possible ✍️');
      } finally {
        setLookupLoading(false);
      }
    },
    [],
  );

  /* Code-barres arrivé via l'URL (/shop?ean=…) → fiche produit directe */
  const initialEanDoneRef = useRef(false);
  useEffect(() => {
    if (!open || !initialEan || initialEanDoneRef.current) return;
    initialEanDoneRef.current = true;
    void handleScanResult(initialEan);
  }, [open, initialEan, handleScanResult]);

  /* ── FICHE → panier ── */
  const addToCart = useCallback(async () => {
    if (!sheet || adding) return;
    const name = sheet.found ? sheet.name : manualName.trim();
    if (!name) {
      toast.error('Renseignez le nom du produit');
      return;
    }
    const price = parsePriceInput(sheetPrice);
    if (price === null) {
      toast.error('Entrez le prix (ex: 1500 ou 12,50)');
      return;
    }
    setAdding(true);
    const item: SessionItem = {
      key: uid(),
      barcode: sheet.barcode,
      name,
      brand: sheet.brand ?? null,
      imageUrl: sheet.imageUrl ?? null,
      category: sheet.found ? sheet.category : manualCat,
      quantity: Math.max(1, sheetQty),
      unit: sheetUnit,
      unitPriceCents: price,
      source: sheet.found ? 'scan' : 'manual',
    };
    const next = [...cart, item];
    setCart(next);
    persistCart(next);
    syncSession(next, next.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0), currency, sessionId);
    triggerHaptic('light');
    playShopSfx('pop');
    toast.success(`${name} — ${formatMoney(price * item.quantity, currency)}`);
    setSheet(null);
    setView('home');
    setAdding(false);
  }, [sheet, adding, manualName, manualCat, sheetPrice, sheetQty, sheetUnit, cart, persistCart, syncSession, currency, sessionId]);

  /* ── FICHE → liste de courses classique ── */
  const addToList = useCallback(async () => {
    if (!sheet || !activeList || adding) return;
    const name = sheet.found ? sheet.name : manualName.trim();
    if (!name) {
      toast.error('Renseignez le nom du produit');
      return;
    }
    const price = parsePriceInput(sheetPrice) ?? 0;
    setAdding(true);
    try {
      // Action scan-item : coche automatiquement l'article s'il est déjà
      // dans la liste, sinon l'ajoute — et diffuse le scan au foyer en direct
      const res = await fetch('/api/smart-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan-item',
          listId: activeList.id,
          productName: name,
          brand: sheet.brand || undefined,
          imageUrl: sheet.imageUrl || undefined,
          priceCents: price,
          quantity: Math.max(1, sheetQty),
          unit: sheetUnit,
          category: (sheet.found ? sheet.category : manualCat) || 'alimentaire',
          barcode: sheet.barcode,
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        triggerHaptic('light');
        playShopSfx('pop');
        const mode = String(data?.mode || 'added');
        if (mode === 'checked') {
          toast.success(`« ${name} » était déjà dans la liste — coché ✅`);
        } else if (mode === 'already') {
          toast.info(`« ${name} » est déjà coché dans « ${activeList.name} »`);
        } else {
          toast.success(`« ${name} » ajouté à la liste « ${activeList.name} »`);
        }
        onListChanged?.();
        setSheet(null);
        setView('home');
      } else {
        toast.error('Ajout à la liste impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setAdding(false);
    }
  }, [sheet, activeList, adding, manualName, manualCat, sheetPrice, sheetQty, sheetUnit, onListChanged]);

  /* ── PANNEAU « MA LISTE » : cocher un article acheté au rayon ── */
  const toggleListItem = useCallback(
    async (row: ListItemRow) => {
      if (!activeList) return;
      const nextChecked = !row.isChecked;
      // Optimiste — revert si le serveur ne confirme pas
      setListItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, isChecked: nextChecked } : x)));
      try {
        const res = await fetch('/api/smart-shop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'toggle-item', listId: activeList.id, itemId: row.id }),
        });
        if (!res.ok) throw new Error('toggle');
        const data = await res.json().catch(() => null);
        if (data?.isChecked !== undefined) {
          setListItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, isChecked: !!data.isChecked } : x)));
        }
        if (typeof data?.spentCents === 'number') setSpentOverride(data.spentCents);
        triggerHaptic('light');
        if (nextChecked) playShopSfx('ding');
        onListChanged?.();
      } catch {
        setListItems((prev) => prev.map((x) => (x.id === row.id ? { ...x, isChecked: row.isChecked } : x)));
        toast.error('Cochage impossible — vérifiez le réseau');
      }
    },
    [activeList, onListChanged],
  );

  /* Supprimer un article de la liste (depuis le panneau) */
  const deleteListItem = useCallback(
    async (row: ListItemRow) => {
      if (!activeList) return;
      setListItems((prev) => prev.filter((x) => x.id !== row.id));
      try {
        const res = await fetch('/api/smart-shop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete-item', listId: activeList.id, itemId: row.id }),
        });
        if (!res.ok) throw new Error('delete');
        const data = await res.json().catch(() => null);
        if (typeof data?.spentCents === 'number') setSpentOverride(data.spentCents);
        triggerHaptic('light');
        onListChanged?.();
      } catch {
        toast.error('Suppression impossible — vérifiez le réseau');
        void reloadListItems();
      }
    },
    [activeList, onListChanged, reloadListItems],
  );

  /* ── Panier : quantité / prix / suppression ── */
  const updateItem = useCallback(
    (key: string, patch: Partial<SessionItem>) => {
      const next = cart.map((it) => (it.key === key ? { ...it, ...patch } : it));
      setCart(next);
      persistCart(next);
      syncSession(next, next.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0), currency, sessionId);
    },
    [cart, persistCart, syncSession, currency, sessionId],
  );

  const removeItem = useCallback(
    (key: string) => {
      const next = cart.filter((it) => it.key !== key);
      setCart(next);
      persistCart(next);
      syncSession(next, next.reduce((s, it) => s + it.unitPriceCents * it.quantity, 0), currency, sessionId);
    },
    [cart, persistCart, syncSession, currency, sessionId],
  );

  /* ── CLÔTURE : ticket + stock + historiques ── */
  const closeSession = useCallback(async () => {
    if (cart.length === 0 || closing) return;
    setClosing(true);
    const payload = {
      action: 'close',
      sessionId,
      items: cart,
      totalCents: totalCents,
      currency,
      storeName: activeList?.storeName || undefined,
    };
    try {
      const res = await fetch('/api/shop-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        triggerHaptic('success');
        playShopSfx('ticket');
        fireConfetti();
        setTicket({
          items: cart,
          totalCents: totalCents,
          currency,
          pricesRecorded: data.ticket?.pricesRecorded ?? 0,
          pantryUpdated: data.ticket?.pantryUpdated ?? 0,
          synced: true,
        });
        toast.success(
          `Session clôturée — ${data.ticket?.pantryUpdated ?? 0} produit(s) au stock, ${data.ticket?.pricesRecorded ?? 0} prix enregistré(s) ✅`,
        );
        onListChanged?.();
      } else {
        throw new Error('close failed');
      }
      // Dans tous les cas le panier local est vidé (le ticket reste à l'écran)
      setCart([]);
      persistCart([]);
      setSessionId(null);
      try {
        localStorage.removeItem(CLOSE_QUEUE_KEY);
      } catch {
        /* ignore */
      }
      setView('ticket');
    } catch {
      // Hors-ligne : clôture locale + mise en file pour la prochaine synchro
      try {
        localStorage.setItem(CLOSE_QUEUE_KEY, JSON.stringify(payload));
      } catch {
        /* ignore */
      }
      setTicket({
        items: cart,
        totalCents: totalCents,
        currency,
        pricesRecorded: cart.filter((it) => it.barcode && it.unitPriceCents > 0).length,
        pantryUpdated: 0,
        synced: false,
      });
      setCart([]);
      persistCart([]);
      setSessionId(null);
      setView('ticket');
      toast.info('Clôturé hors-ligne — synchronisation dès le retour du réseau 📶');
    } finally {
      setClosing(false);
    }
  }, [cart, closing, sessionId, totalCents, currency, activeList?.storeName, persistCart, onListChanged]);

  const changeCurrency = useCallback(
    (cur: Currency) => {
      setCurrency(cur);
      try {
        localStorage.setItem(CURRENCY_KEY, cur);
      } catch {
        /* ignore */
      }
    },
    [],
  );

  const budget = activeList?.budgetCents ?? 0;
  const spent = (spentOverride ?? activeList?.spentCents ?? 0) + totalCents;
  const budgetPct = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        key="scan-session"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[70] flex flex-col bg-[#0b0817]/98 backdrop-blur-2xl"
      >
        {/* ═══ Header ═══ */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3 min-[1400px]:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15">
              <ShoppingCart className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-bold text-white">Mode courses</p>
              <p className="truncate text-[11px] text-white/50">
                {activeList ? activeList.name : 'Session libre'}
                {activeList?.storeName ? ` · ${activeList.storeName}` : ''}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {/* Devise */}
            <div className="flex overflow-hidden rounded-xl border border-white/15">
              {(['XOF', 'EUR'] as Currency[]).map((c) => (
                <button
                  key={c}
                  onClick={() => changeCurrency(c)}
                  className={`px-2.5 py-1.5 text-xs font-bold transition-colors ${
                    currency === c ? 'bg-emerald-500/25 text-emerald-300' : 'text-white/45 hover:text-white/70'
                  }`}
                >
                  {c === 'XOF' ? 'F' : '€'}
                </button>
              ))}
            </div>
            {/* Statut réseau */}
            {!online && (
              <span className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-400">
                <WifiOff className="h-3 w-3" /> hors-ligne
              </span>
            )}
            {!standalone && (
              <button
                onClick={onClose}
                aria-label="Fermer le mode courses"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 text-white/60 transition-colors hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* ═══ Contenu ═══ */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 min-[1400px]:px-8">
          {view === 'home' && (
            <div className="mx-auto flex max-w-2xl flex-col gap-4">
              {/* Scanner + saisie manuelle */}
              <div className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2">
                <button
                  onClick={() => setShowScanner(true)}
                  className="flex min-h-[92px] items-center justify-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/15 px-4 py-4 transition-colors hover:bg-emerald-500/25"
                >
                  {lookupLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin text-emerald-300" />
                  ) : (
                    <ScanLine className="h-6 w-6 text-emerald-300" />
                  )}
                  <span className="text-left">
                    <span className="block text-sm font-bold text-white">Scanner un produit</span>
                    <span className="block text-[11px] text-white/55">Code-barres du rayon</span>
                  </span>
                </button>
                <button
                  onClick={() => {
                    setSheet({ barcode: '', found: false, name: '', lastPriceCents: null });
                    setSheetPrice('');
                    setSheetQty(1);
                    setSheetUnit('pièce');
                    setManualName('');
                    setManualCat('alimentaire');
                    setView('sheet');
                  }}
                  className="flex min-h-[92px] items-center justify-center gap-3 rounded-2xl border border-white/15 bg-white/[0.05] px-4 py-4 transition-colors hover:bg-white/[0.1]"
                >
                  <Pencil className="h-6 w-6 text-white/70" />
                  <span className="text-left">
                    <span className="block text-sm font-bold text-white">Saisie manuelle</span>
                    <span className="block text-[11px] text-white/55">Sans code-barres</span>
                  </span>
                </button>
              </div>

              {/* Ma liste — articles à acheter, cochables au rayon */}
              {activeList && (
                <button
                  onClick={() => setShowMyList(true)}
                  className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 px-4 py-3 text-left transition-colors hover:bg-cyan-500/20"
                >
                  <ListChecks className="h-6 w-6 shrink-0 text-cyan-300" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-white">
                      Ma liste — {listItems.filter((x) => !x.isChecked).length} à acheter
                      {listItems.length > 0 ? ` · ${listItems.length} article(s)` : ''}
                    </span>
                    <span className="block truncate text-[11px] text-white/55">
                      {listItems.length === 0
                        ? 'Liste vide — créez-la dans Smart Shop'
                        : listItems
                            .filter((x) => !x.isChecked)
                            .slice(0, 4)
                            .map((x) => x.productName)
                            .join(' · ') || 'Tout est coché 🎉'}
                    </span>
                  </span>
                </button>
              )}

              {/* Budget du foyer */}
              {budget > 0 && (
                <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/60">Budget « {activeList?.name} »</span>
                    <span className={budgetPct >= 100 ? 'font-bold text-rose-400' : 'font-bold text-white/80'}>
                      {formatMoney(spent, currency)} / {formatMoney(budget, currency)}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${budgetPct}%`,
                        background: budgetPct >= 100 ? '#fb7185' : 'linear-gradient(90deg,#34d399,#22e3c0)',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Panier */}
              {cart.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
                  Panier vide — scannez votre premier produit 🛒
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {cart.map((it) => (
                    <div
                      key={it.key}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{it.name}</p>
                        <p className="truncate text-[11px] text-white/45">
                          {it.brand ? `${it.brand} · ` : ''}
                          {formatMoney(it.unitPriceCents, currency)} / {it.unit}
                          {it.source === 'manual' ? ' · manuel' : ''}
                        </p>
                      </div>
                      {/* Quantité */}
                      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-white/15 px-1 py-0.5">
                        <button
                          onClick={() => updateItem(it.key, { quantity: Math.max(1, it.quantity - 1) })}
                          className="p-1 text-white/60 hover:text-white"
                          aria-label="Diminuer la quantité"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-6 text-center text-sm font-bold text-white">{it.quantity}</span>
                        <button
                          onClick={() => updateItem(it.key, { quantity: Math.min(999, it.quantity + 1) })}
                          className="p-1 text-white/60 hover:text-white"
                          aria-label="Augmenter la quantité"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {/* Prix modifiable */}
                      <input
                        value={it.unitPriceCents ? String(it.unitPriceCents / 100) : ''}
                        onChange={(e) => {
                          const v = parsePriceInput(e.target.value);
                          updateItem(it.key, { unitPriceCents: v ?? 0 });
                        }}
                        inputMode="decimal"
                        className="w-20 shrink-0 rounded-xl border border-white/15 bg-black/25 px-2 py-1.5 text-right text-sm font-semibold text-white focus:outline-none focus:border-emerald-500/40"
                        aria-label={`Prix de ${it.name}`}
                        placeholder="prix"
                      />
                      <button
                        onClick={() => removeItem(it.key)}
                        className="shrink-0 rounded-xl p-2 text-rose-400/70 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                        aria-label={`Retirer ${it.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══ FICHE PRODUIT ═══ */}
          {view === 'sheet' && sheet && (
            <div className="mx-auto flex max-w-lg flex-col gap-4">
              <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-5">
                <div className="flex items-start gap-4">
                  {sheet.imageUrl ? (
                     
                    <img
                      src={sheet.imageUrl}
                      alt={sheet.found ? sheet.name : 'Produit'}
                      className="h-20 w-20 shrink-0 rounded-2xl border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-black/30">
                      <Camera className="h-7 w-7 text-white/30" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      {sheet.found && sheet.source && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          {sheet.source === 'catalog' ? '📚 Base du foyer' : '🌐 OpenFoodFacts'}
                        </span>
                      )}
                      {!sheet.found && (
                        <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                          <AlertCircle className="h-3 w-3" /> inconnu — à compléter
                        </span>
                      )}
                    </p>
                    {sheet.found ? (
                      <>
                        <p className="mt-1 text-base font-bold leading-snug text-white">{sheet.name}</p>
                        {sheet.brand && <p className="text-xs text-white/50">{sheet.brand}</p>}
                      </>
                    ) : (
                      <input
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="Nom du produit (ex: Lait 1L)"
                        autoFocus
                        className="mt-2 w-full rounded-xl border border-white/15 bg-black/25 px-3 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-emerald-500/40"
                      />
                    )}
                    {sheet.barcode && (
                      <p className="mt-1 font-mono text-[10px] text-white/30">EAN {sheet.barcode}</p>
                    )}
                  </div>
                </div>

                {/* Prix + quantité */}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/50">
                      <Tag className="h-3 w-3" /> Prix unitaire
                      {sheet.lastPriceCents ? ' (dernier connu)' : ''}
                    </label>
                    <input
                      value={sheetPrice}
                      onChange={(e) => setSheetPrice(e.target.value)}
                      inputMode="decimal"
                      placeholder={currency === 'XOF' ? 'ex: 1500' : 'ex: 2,50'}
                      className="w-full rounded-xl border border-white/15 bg-black/25 px-3 py-2.5 text-sm font-semibold text-white placeholder-white/35 focus:outline-none focus:border-emerald-500/40"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                      Quantité
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setSheetQty(Math.max(1, sheetQty - 1))}
                        className="rounded-xl border border-white/15 p-2 text-white/70 hover:text-white"
                        aria-label="Diminuer"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-8 text-center text-lg font-bold text-white">{sheetQty}</span>
                      <button
                        onClick={() => setSheetQty(Math.min(999, sheetQty + 1))}
                        className="rounded-xl border border-white/15 p-2 text-white/70 hover:text-white"
                        aria-label="Augmenter"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Unité + catégorie (produit inconnu) */}
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                      Unité
                    </label>
                    <select
                      value={sheetUnit}
                      onChange={(e) => setSheetUnit(e.target.value)}
                      className="w-full rounded-xl border border-white/15 bg-black/25 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/40"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u} className="bg-[#14111f]">
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-white/50">
                      Catégorie
                    </label>
                    <select
                      value={sheet.found ? sheet.category || 'alimentaire' : manualCat}
                      onChange={(e) => {
                        if (sheet.found) setSheet({ ...sheet, category: e.target.value });
                        else setManualCat(e.target.value);
                      }}
                      className="w-full rounded-xl border border-white/15 bg-black/25 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500/40"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c} className="bg-[#14111f]">
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-1 gap-2.5">
                <button
                  onClick={addToCart}
                  disabled={adding}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500/25 text-sm font-bold text-emerald-300 transition-colors hover:bg-emerald-500/35 disabled:opacity-40"
                >
                  {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Ajouter au panier —{' '}
                  {parsePriceInput(sheetPrice)
                    ? formatMoney((parsePriceInput(sheetPrice) ?? 0) * Math.max(1, sheetQty), currency)
                    : 'prix ?'}
                </button>
                {activeList && (
                  <button
                    onClick={addToList}
                    disabled={adding}
                    className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] text-sm font-semibold text-white/75 transition-colors hover:bg-white/[0.1] disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                    Ajouter à la liste « {activeList.name} »
                  </button>
                )}
                <button
                  onClick={() => {
                    setSheet(null);
                    setView('home');
                  }}
                  className="text-xs text-white/40 transition-colors hover:text-white/70"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          {/* ═══ TICKET DE CLÔTURE ═══ */}
          {view === 'ticket' && ticket && (
            <div className="mx-auto flex max-w-lg flex-col gap-4">
              <div className="rounded-3xl border border-emerald-500/25 bg-white/[0.05] p-5 text-center">
                <Receipt className="mx-auto h-8 w-8 text-emerald-300" />
                <p className="mt-2 text-lg font-bold text-white">Session clôturée</p>
                <p className="text-3xl font-black text-emerald-300">
                  {formatMoney(ticket.totalCents, ticket.currency)}
                </p>
                <p className="mt-1 text-xs text-white/50">
                  {ticket.items.length} article(s)
                  {!ticket.synced && ' · en attente de synchronisation'}
                </p>
              </div>

              {/* Ticket détaillé */}
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-white/[0.04]">
                {ticket.items.map((it) => (
                  <div
                    key={it.key}
                    className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-2.5 last:border-0"
                  >
                    <p className="min-w-0 flex-1 truncate text-sm text-white/85">
                      <span className="font-bold text-white/60">×{it.quantity}</span> {it.name}
                    </p>
                    <p className="shrink-0 text-sm font-semibold text-white">
                      {formatMoney(it.unitPriceCents * it.quantity, ticket.currency)}
                    </p>
                  </div>
                ))}
                <div className="flex items-center justify-between bg-emerald-500/10 px-4 py-3">
                  <p className="text-sm font-bold text-white">TOTAL</p>
                  <p className="text-base font-black text-emerald-300">
                    {formatMoney(ticket.totalCents, ticket.currency)}
                  </p>
                </div>
              </div>

              {/* Mises à jour automatiques */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center">
                  <PackageCheck className="mx-auto h-4 w-4 text-cyan-300" />
                  <p className="mt-1 text-sm font-bold text-white">{ticket.pantryUpdated}</p>
                  <p className="text-[10px] text-white/50">produit(s) au stock maison</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-center">
                  <Tag className="mx-auto h-4 w-4 text-amber-300" />
                  <p className="mt-1 text-sm font-bold text-white">{ticket.pricesRecorded}</p>
                  <p className="text-[10px] text-white/50">prix enregistré(s) pour les tendances</p>
                </div>
              </div>

              {/* Ticket téléchargeable + partageable */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() =>
                    downloadTicketPNG({
                      ticketId: ticketNumber(),
                      buyerName: buyerName || undefined,
                      storeName: activeList?.storeName || undefined,
                      lines: ticket.items.map((it) => ({
                        name: it.name,
                        quantity: it.quantity,
                        unitPriceCents: it.unitPriceCents,
                      })),
                      totalCents: ticket.totalCents,
                      currency: ticket.currency,
                    })
                  }
                  className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/[0.05] text-sm font-semibold text-white/75 transition-colors hover:bg-white/[0.1]"
                >
                  <Download className="h-4 w-4" />
                  Télécharger PNG
                </button>
                <button
                  onClick={() =>
                    shareTicketWhatsApp({
                      ticketId: ticketNumber(),
                      buyerName: buyerName || undefined,
                      storeName: activeList?.storeName || undefined,
                      lines: ticket.items.map((it) => ({
                        name: it.name,
                        quantity: it.quantity,
                        unitPriceCents: it.unitPriceCents,
                      })),
                      totalCents: ticket.totalCents,
                      currency: ticket.currency,
                    })
                  }
                  className="flex h-11 items-center justify-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-sm font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/20"
                >
                  <Share2 className="h-4 w-4" />
                  WhatsApp
                </button>
              </div>

              <button
                onClick={() => void startNewSession()}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-500/25 text-sm font-bold text-emerald-300 transition-colors hover:bg-emerald-500/35"
              >
                <ScanLine className="h-4 w-4" />
                Nouvelle session de courses
              </button>
            </div>
          )}
        </div>

        {/* ═══ Footer sticky : total + clôture (vue accueil) ═══ */}
        {view === 'home' && (
          <footer className="shrink-0 border-t border-white/10 bg-black/40 px-4 py-3 backdrop-blur-xl min-[1400px]:px-8">
            <div className="mx-auto flex max-w-2xl items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider text-white/45">
                  {cart.length} article(s) · total estimé caisse
                </p>
                <p className="text-2xl font-black leading-tight text-emerald-300">
                  {formatMoney(totalCents, currency)}
                </p>
              </div>
              <button
                onClick={() => void closeSession()}
                disabled={cart.length === 0 || closing}
                className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-emerald-500/30 px-5 text-sm font-bold text-emerald-200 transition-colors hover:bg-emerald-500/40 disabled:opacity-35"
              >
                {closing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
                Clôturer
              </button>
            </div>
          </footer>
        )}

        {/* ═══ Panneau « Ma liste » (bottom sheet cochable) ═══ */}
        <AnimatePresence>
          {showMyList && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm"
              onClick={() => setShowMyList(false)}
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                onClick={(e) => e.stopPropagation()}
                className="absolute inset-x-0 bottom-0 max-h-[78%] overflow-hidden rounded-t-3xl border-t border-white/10 bg-[#12101c]"
              >
                {/* En-tête */}
                <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-base font-bold text-white">{activeList?.name ?? 'Ma liste'}</p>
                    <p className="text-[11px] text-white/50">
                      {listItems.filter((x) => x.isChecked).length}/{listItems.length} coché(s)
                      {activeList?.storeName ? ` · ${activeList.storeName}` : ''}
                    </p>
                  </div>
                  <button
                    onClick={() => setShowMyList(false)}
                    aria-label="Fermer la liste"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 text-white/60 transition-colors hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {/* Articles — tap = cocher / décocher */}
                <div className="max-h-[52vh] overflow-y-auto px-3 py-2">
                  {listItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-white/45">
                      Liste vide — ajoutez des articles dans Smart Shop 📝
                    </div>
                  ) : (
                    listItems.map((row) => (
                      <div
                        key={row.id}
                        className={`flex items-center gap-2 rounded-2xl px-2 transition-opacity ${
                          row.isChecked ? 'opacity-45' : ''
                        }`}
                      >
                        <button
                          onClick={() => void toggleListItem(row)}
                          aria-label={row.isChecked ? `Décocher ${row.productName}` : `Cocher ${row.productName}`}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                            row.isChecked
                              ? 'border-emerald-400 bg-emerald-400/25 text-emerald-300'
                              : 'border-white/25 text-transparent hover:border-white/50'
                          }`}
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => void toggleListItem(row)}
                          className="min-w-0 flex-1 py-3 text-left"
                        >
                          <p
                            className={`truncate text-sm font-semibold text-white ${
                              row.isChecked ? 'line-through' : ''
                            }`}
                          >
                            {row.productName}
                            {row.quantity > 1 ? ` ×${row.quantity}` : ''}
                          </p>
                          <p className="truncate text-[11px] text-white/45">
                            {row.brand ? `${row.brand} · ` : ''}
                            {row.priceCents > 0 ? `${formatMoney(row.priceCents, currency)} / ${row.unit}` : row.unit}
                          </p>
                        </button>
                        <button
                          onClick={() => void deleteListItem(row)}
                          aria-label={`Retirer ${row.productName} de la liste`}
                          className="shrink-0 rounded-xl p-2 text-rose-400/60 transition-colors hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Temps réel — uniquement sur la page autonome /shop
            (le dashboard a déjà son propre listener) */}
        {standalone && open && <ScanSessionRealtime />}

        {/* Scanner code-barres (composant partagé) */}
        {showScanner && (
          <BarcodeScannerModal
            onClose={() => setShowScanner(false)}
            onResult={(code) => {
              setShowScanner(false);
              void handleScanResult(code);
            }}
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
}
