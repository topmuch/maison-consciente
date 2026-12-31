'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP SECTION — Onglet « SmartShop » à sous-onglets
   (portails QR salon / cuisine + QR personnel /m/<token>)

   v27 — SMARTSHOP CENTRALISÉ : un seul SmartShop pour toute la
   maison. Les 4 espaces (Dashboard, QR Personnel, QR Salon, QR
   Cuisine) partagent les mêmes listes :

   • LECTURE  : listes actives du foyer fournies par le parent
     (payload scan / scan-zones) + rafraîchissement 30 s ;
   • TEMPS RÉEL : SSE /api/smart-shop/sse par portée (token membre
     ou slug de zone) → les mutations du dashboard et des autres QR
     apparaissent instantanément ;
   • ÉCRITURE : API unifiée /api/smart-shop/portal (créer une liste,
     cocher, quantités, renommer, supprimer) — autorisée par
     zoneSlug OU memberToken ; l'ajout cible la liste sélectionnée ;
   • HISTORIQUE : listes complétées/archivées consultables ;
   • HORS-LIGNE : mutations bloquées + données du dernier état connu.

   Un clic ouvre DEUX sous-onglets :
   • « Liste des courses » → sélecteur de listes + carte interactive ;
   • « Scanner » → scanner EAN plein écran (réservé à la session du
     foyer — API /api/shop-session authentifiée).

   `listeHeader` permet d'insérer un bloc au-dessus de la liste
   (ex. favoris « il manque… » + péremption du QR salon).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  History,
  ListChecks,
  Loader2,
  Lock,
  Plus,
  ScanLine,
  ShoppingCart,
} from 'lucide-react';
import { toast } from 'sonner';
import { ScanSession } from '@/components/smart-shop/scan-session';
import {
  SmartShopPortalCard,
  type CompletedListData,
  type PantryItem,
  type PortalBudget,
  type PurchaseHistoryItem,
} from '@/components/scan/portal-widgets';
import { useShopRealtime } from '@/hooks/use-shop-realtime';

type ShopSub = 'liste' | 'scanner';
type ScanAuth = 'idle' | 'checking' | 'ok' | 'denied';

interface ShopListData {
  id: string;
  name: string;
  items: Array<{ id: string; productName: string; quantity: number; unit: string; isChecked: boolean }>;
}

export function SmartShopSection({
  accent,
  list,
  lists,
  pantry,
  budget,
  history,
  zoneSlug,
  memberToken,
  completedLists,
  delay = 0,
  listeHeader,
  onListChanged,
  canCreateList,
}: {
  accent: string;
  list: ShopListData | null;
  /** TOUTES les listes actives du foyer (SmartShop centralisé) — sinon on retombe sur `list` */
  lists?: ShopListData[];
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
  /** QR de zone (Salon, Cuisine…) — peut être null dans le QR personnel sans zones */
  zoneSlug?: string | null;
  /** QR personnel du membre (/m/<token>) — autorise mutations + création (v27) */
  memberToken?: string;
  /** Historique : listes complétées/archivées conservées (v27) */
  completedLists?: CompletedListData[];
  delay?: number;
  /** Bloc optionnel au-dessus de la liste (favoris courses + péremption du salon) */
  listeHeader?: React.ReactNode;
  /** Appelé quand les données ont changé (mutation locale, SSE, scanner) → rafraîchir le parent */
  onListChanged?: () => void;
  /** Création de liste permise — défaut : dès qu'un QR autorise (zone OU membre) */
  canCreateList?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<ShopSub>('liste');
  const [scanAuth, setScanAuth] = useState<ScanAuth>('idle');
  const [sessionOpen, setSessionOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [savingList, setSavingList] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [online, setOnline] = useState(true);
  const pathname = usePathname();

  /* Autorisation des mutations : QR personnel (token membre) d'abord,
     sinon QR de zone. Aucun scope → lecture seule (visiteur). */
  const hasScope = Boolean(memberToken || zoneSlug);
  const allowCreate = canCreateList ?? hasScope;

  /* Liste effective : la liste sélectionnée parmi les listes du foyer,
     sinon la liste unique fournie par le parent (rétrocompatibilité). */
  const effectiveList = useMemo(() => {
    if (lists && lists.length > 0) {
      return lists.find((l) => l.id === selectedId) ?? lists[0];
    }
    return list;
  }, [lists, list, selectedId]);

  /* ── TEMPS RÉEL (v27) — SSE par portée : les mutations du dashboard
     et des autres espaces QR apparaissent instantanément ici. ── */
  const refreshRef = useRef(onListChanged);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    refreshRef.current = onListChanged;
  });
  useShopRealtime({
    // SSE ouvert UNIQUEMENT quand l'onglet SmartShop est déplié —
    // un flux fermé = zéro requête (pas de boucle 401, pas de
    // saturation des 6 connexions HTTP/1.1 du navigateur)
    enabled: open,
    onEvent: () => {
      // Coalescence : 1 rafraîchissement par rafale d'événements (500 ms)
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => refreshRef.current?.(), 500);
    },
    scope: { memberToken, zoneSlug },
  });

  /* ── Hors-ligne : les mutations sont bloquées, les données du
     dernier état connu restent affichées. ── */
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    setOnline(navigator.onLine);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  /* Synchronisation de secours : rafraîchissement discret toutes les
     30 s quand l'onglet est ouvert (si le SSE est indisponible). */
  useEffect(() => {
    if (!open || !onListChanged || !lists) return;
    const t = setInterval(() => onListChanged(), 30_000);
    return () => clearInterval(t);
  }, [open, onListChanged, lists]);

  /* ── Créer une liste (API unifiée v27 — autorisée par token membre
     OU slug de zone ; plus de dépendance portal-life) ── */
  const createList = async () => {
    const name = newName.trim();
    if (!name || savingList || !online) return;
    setSavingList(true);
    try {
      const body = memberToken
        ? { memberToken, action: 'create-list', name }
        : { zoneSlug, action: 'create-list', name };
      const res = await fetch('/api/smart-shop/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Liste « ${name} » créée`);
        setNewName('');
        setCreating(false);
        setSelectedId(data.list?.id ?? null);
        onListChanged?.();
      } else {
        toast.error(data.error || 'Création impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSavingList(false);
    }
  };

  /* Clic sur le sous-onglet « Scanner » : vérifie la session du foyer
     puis ouvre le scanner plein écran (ou propose la connexion). */
  const openScanner = async () => {
    setSub('scanner');
    if (scanAuth === 'checking') return;
    if (scanAuth === 'ok') {
      setSessionOpen(true);
      return;
    }
    if (scanAuth !== 'idle') return;
    setScanAuth('checking');
    try {
      const res = await fetch('/api/shop-session');
      if (res.ok) {
        setScanAuth('ok');
        setSessionOpen(true);
      } else {
        setScanAuth('denied');
      }
    } catch {
      setScanAuth('denied');
    }
  };

  const activeList = effectiveList
    ? {
        id: effectiveList.id,
        name: effectiveList.name,
        budgetCents: budget.listBudgetCents,
        spentCents: budget.listSpentCents,
      }
    : null;

  return (
    <div className="mb-4">
      {/* ── Niveau 1 : onglet SmartShop ── */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-3xl border p-4 text-left backdrop-blur-xl transition-colors hover:bg-white/[0.06]"
        style={{ borderColor: `${accent}3a`, background: open ? `${accent}14` : 'rgba(14,11,24,0.72)' }}
      >
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
          style={{ background: `${accent}26` }}
        >
          <ShoppingCart className="h-5 w-5" style={{ color: accent }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-white">SmartShop</span>
          <span className="block text-[11px] leading-tight text-white/50">
            Liste des courses · Scanner · stock maison
          </span>
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }}>
          <ChevronDown className="h-4 w-4 text-white/50" />
        </motion.span>
      </button>

      {/* ── Corps dépliable : sous-onglets + contenu ── */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="smartshop-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28 }}
            className="overflow-hidden"
          >
            <div className="pt-3">
              {/* Niveau 2 : sous-onglets « Liste des courses » / « Scanner » */}
              <div className="mb-4 grid grid-cols-2 gap-2">
                <button
                  onClick={() => setSub('liste')}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition-colors"
                  style={
                    sub === 'liste'
                      ? { borderColor: `${accent}66`, background: `${accent}1f`, color: accent }
                      : { borderColor: 'rgba(255,255,255,0.10)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.6)' }
                  }
                >
                  <ListChecks className="h-4 w-4 shrink-0" />
                  Liste des courses
                </button>
                <button
                  onClick={() => void openScanner()}
                  className="flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold transition-colors"
                  style={
                    sub === 'scanner'
                      ? { borderColor: `${accent}66`, background: `${accent}1f`, color: accent }
                      : { borderColor: 'rgba(255,255,255,0.10)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.6)' }
                  }
                >
                  <ScanLine className="h-4 w-4 shrink-0" />
                  Scanner
                </button>
              </div>

              {/* Sous-onglet LISTE DES COURSES */}
              {sub === 'liste' && (
                <div>
                  {/* Sélecteur de listes du foyer (SmartShop centralisé) */}
                  {lists && lists.length > 0 && (
                    <div className="mb-3">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                          Listes du foyer ({lists.length})
                        </p>
                        {allowCreate && !creating && (
                          <button
                            onClick={() => setCreating(true)}
                            disabled={!online}
                            className="flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold disabled:opacity-40"
                            style={{ borderColor: `${accent}55`, color: accent }}
                          >
                            <Plus className="h-3 w-3" /> Nouvelle liste
                          </button>
                        )}
                      </div>
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {lists.map((l) => {
                          const sel = effectiveList?.id === l.id;
                          return (
                            <button
                              key={l.id}
                              onClick={() => setSelectedId(l.id)}
                              className="flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors"
                              style={
                                sel
                                  ? { borderColor: `${accent}88`, background: `${accent}26`, color: '#fff' }
                                  : { borderColor: 'rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.55)' }
                              }
                            >
                              {l.name}
                              <span className="rounded-full px-1.5 py-0.5 text-[10px]" style={{ background: sel ? `${accent}40` : 'rgba(255,255,255,0.08)' }}>
                                {l.items?.filter((i) => !i.isChecked).length ?? 0}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* v51 — CRÉATION DE LISTE TOUJOURS ACCESSIBLE : avant, le
                      bouton « Nouvelle liste » n'existait QUE si au moins une
                      liste active était déjà présente — une fois la dernière
                      liste clôturée/archivée, il devenait IMPOSSIBLE de créer
                      une nouvelle liste depuis les QR Salon/Cuisine/Personnel. */}
                  {allowCreate && (!lists || lists.length === 0) && !creating && (
                    <button
                      onClick={() => setCreating(true)}
                      disabled={!online}
                      className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-3 text-sm font-bold transition-transform active:scale-[0.99] disabled:opacity-40"
                      style={{ borderColor: `${accent}55`, color: accent, background: `${accent}14` }}
                    >
                      <Plus className="h-4 w-4" /> Nouvelle liste de courses
                    </button>
                  )}
                  {creating && (
                    <div className="mb-3 flex gap-2">
                      <input
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') void createList(); }}
                        placeholder="Nom de la liste (ex: Courses du week-end)"
                        maxLength={60}
                        autoFocus
                        className="min-h-[44px] flex-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-sm text-white placeholder-white/35 focus:outline-none"
                      />
                      <button
                        onClick={() => void createList()}
                        disabled={!newName.trim() || savingList}
                        className="flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-sm font-bold disabled:opacity-40"
                        style={{ background: `${accent}dd`, color: '#0a0712' }}
                      >
                        {savingList ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                        Créer
                      </button>
                      <button
                        onClick={() => { setCreating(false); setNewName(''); }}
                        className="flex min-h-[44px] items-center rounded-xl border border-white/15 px-3 text-sm text-white/60"
                      >
                        Annuler
                      </button>
                    </div>
                  )}
                  {listeHeader}
                  <SmartShopPortalCard
                    accent={accent}
                    list={effectiveList}
                    pantry={pantry}
                    budget={budget}
                    history={history}
                    zoneSlug={memberToken ? null : zoneSlug}
                    memberToken={memberToken}
                    delay={delay}
                    onListChanged={onListChanged}
                  />

                  {/* Historique des listes conservées (v27) */}
                  {completedLists && completedLists.length > 0 && (
                    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-4 backdrop-blur-xl">
                      <button
                        onClick={() => setShowHistory((h) => !h)}
                        aria-expanded={showHistory}
                        className="flex w-full items-center gap-2 text-left"
                      >
                        <History className="h-4 w-4 shrink-0" style={{ color: accent }} />
                        <span className="flex-1 text-sm font-bold text-white">
                          Historique des listes ({completedLists.length})
                        </span>
                        <motion.span animate={{ rotate: showHistory ? 180 : 0 }} transition={{ duration: 0.2 }}>
                          <ChevronDown className="h-4 w-4 text-white/50" />
                        </motion.span>
                      </button>
                      <AnimatePresence initial={false}>
                        {showHistory && (
                          <motion.ul
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.25 }}
                            className="overflow-hidden"
                          >
                            <div className="mt-3 space-y-1.5">
                              {completedLists.map((l) => (
                                <li key={l.id} className="flex items-center gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2 text-sm">
                                  <ListChecks className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} />
                                  <span className="min-w-0 flex-1 truncate text-white/75">{l.name}</span>
                                  <span className="shrink-0 text-[11px] text-white/40">
                                    {l.itemCount} article{l.itemCount > 1 ? 's' : ''}
                                    {l.completedAt
                                      ? ` · ${new Date(l.completedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
                                      : ''}
                                  </span>
                                </li>
                              ))}
                            </div>
                          </motion.ul>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </div>
              )}

              {/* Sous-onglet SCANNER */}
              {sub === 'scanner' && scanAuth === 'checking' && (
                <div className="flex items-center justify-center gap-2 rounded-3xl border border-white/10 bg-white/[0.05] p-6 text-sm text-white/60 backdrop-blur-xl">
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: accent }} />
                  Vérification de la session du foyer…
                </div>
              )}

              {sub === 'scanner' && scanAuth === 'denied' && (
                <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-6 text-center backdrop-blur-xl">
                  <Lock className="mx-auto mb-3 h-8 w-8 text-white/40" />
                  <p className="mb-1 text-sm font-bold text-white">Scanner réservé au foyer</p>
                  <p className="mb-4 text-[11px] leading-relaxed text-white/55">
                    Le scanner EAN (mode courses) est lié au compte de votre maison.
                    Connectez-vous sur cet appareil pour ouvrir la session de courses.
                  </p>
                  <a
                    href={`/connexion?next=${encodeURIComponent(pathname)}`}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold"
                    style={{ background: `${accent}dd`, color: '#0a0712' }}
                  >
                    <Lock className="h-4 w-4" />
                    Se connecter au compte du foyer
                  </a>
                </div>
              )}

              {sub === 'scanner' && scanAuth === 'ok' && !sessionOpen && (
                <div className="rounded-3xl border p-6 text-center backdrop-blur-xl" style={{ borderColor: `${accent}3a`, background: `${accent}0f` }}>
                  <ScanLine className="mx-auto mb-3 h-8 w-8" style={{ color: accent }} />
                  <p className="mb-4 text-sm font-bold text-white">Prêt à scanner vos courses</p>
                  <button
                    onClick={() => setSessionOpen(true)}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold"
                    style={{ background: `${accent}dd`, color: '#0a0712' }}
                  >
                    <ScanLine className="h-4 w-4" />
                    Ouvrir le scanner
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scanner EAN plein écran (z-70 — bouton fermer intégré).
          MONTAGE CONDITIONNEL : ScanSession ouvre son propre flux SSE —
          monté en permanence il provoquait une boucle de reconnexion
          401 sur les pages QR (aucune session) et saturait les
          connexions HTTP du navigateur. Fermé = démonté = 0 requête. */}
      {sessionOpen && (
        <ScanSession
          open={sessionOpen}
          onClose={() => setSessionOpen(false)}
          activeList={activeList}
          onListChanged={onListChanged}
        />
      )}
    </div>
  );
}
