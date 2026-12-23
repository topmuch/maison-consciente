'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP SECTION — Onglet « SmartShop » à sous-onglets
   (portails QR salon / cuisine + QR personnel /m/<token>)

   Demande du foyer : UN onglet « SmartShop ». Un clic l'ouvre et
   affiche DEUX sous-onglets :
   • « Liste des courses » → liste commune, produits manquants,
     stock maison, budget et historique (SmartShopPortalCard) ;
   • « Scanner » → ouvre directement le scanner EAN plein écran
     (mode courses ScanSession). Le scanner est réservé au compte
     du foyer : vérification de session avant ouverture, carte de
     connexion sinon (l'API /api/shop-session est authentifiée).

   `listeHeader` permet d'insérer un bloc au-dessus de la liste
   (ex. favoris « il manque… » + péremption du QR salon).
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ListChecks,
  Loader2,
  Lock,
  ScanLine,
  ShoppingCart,
} from 'lucide-react';
import { ScanSession } from '@/components/smart-shop/scan-session';
import {
  SmartShopPortalCard,
  type PantryItem,
  type PortalBudget,
  type PurchaseHistoryItem,
} from '@/components/scan/portal-widgets';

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
  pantry,
  budget,
  history,
  zoneSlug,
  delay = 0,
  listeHeader,
  onListChanged,
}: {
  accent: string;
  list: ShopListData | null;
  pantry: PantryItem[];
  budget: PortalBudget;
  history: PurchaseHistoryItem[];
  zoneSlug: string;
  delay?: number;
  /** Bloc optionnel au-dessus de la liste (favoris courses + péremption du salon) */
  listeHeader?: React.ReactNode;
  /** Appelé quand le scanner a modifié la liste / le budget → rafraîchir les données parentes */
  onListChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<ShopSub>('liste');
  const [scanAuth, setScanAuth] = useState<ScanAuth>('idle');
  const [sessionOpen, setSessionOpen] = useState(false);
  const pathname = usePathname();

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

  const activeList = list
    ? {
        id: list.id,
        name: list.name,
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
                  {listeHeader}
                  <SmartShopPortalCard
                    accent={accent}
                    list={list}
                    pantry={pantry}
                    budget={budget}
                    history={history}
                    zoneSlug={zoneSlug}
                    delay={delay}
                  />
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

      {/* Scanner EAN plein écran (au-dessus de tout, z-70 — bouton fermer intégré) */}
      <ScanSession
        open={sessionOpen}
        onClose={() => setSessionOpen(false)}
        activeList={activeList}
        onListChanged={onListChanged}
      />
    </div>
  );
}
