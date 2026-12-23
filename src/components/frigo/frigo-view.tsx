'use client';

/* ═══════════════════════════════════════════════════════════════
   FRIGO INTELLIGENT — VUE COMPLÈTE (dashboard / QR Cuisine)

   Sections : 🚨 À consommer urgemment · ⚠️ Bientôt périmé ·
   ✅ Frais · 📊 Statistiques (gaspillage évité en FCFA).
   Recherche + filtres (catégorie / emplacement / tri), ajout
   manuel, scan code-barres (OpenFoodFacts), édition, « consommé »,
   partage WhatsApp, export imprimable (PDF via impression).
   Temps réel : SSE — quand Aminata ajoute un produit, Ousmane
   le voit instantanément.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Camera,
  Check,
  ChefHat,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Share2,
  Snowflake,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  FRIGO_CATEGORIES,
  FRIGO_CATEGORY_EMOJI,
  FRIGO_CATEGORY_LABELS,
  FRIGO_LOCATIONS,
  FRIGO_LOCATION_LABELS,
  centsToFcfa,
  expiryLabel,
  smartShopToFrigoCategory,
  type FrigoCategory,
  type FrigoItemDTO,
  type FrigoLocation,
  type FrigoStatsDTO,
} from '@/lib/frigo';
import { FrigoAddModal, defaultFrigoValues, type FrigoModalValues } from '@/components/frigo/frigo-add-modal';
import { useFrigoRealtime } from '@/hooks/use-frigo-realtime';

type StatusFilter = 'tous' | 'urgent' | 'soon' | 'fresh';

/* ── Recherche produit par code-barres (modal) ── */
function ScanBarcodeModal({
  open,
  onClose,
  onFound,
}: {
  open: boolean;
  onClose: () => void;
  onFound: (p: { name: string; brand: string | null; category: FrigoCategory; barcode: string; estimatedPriceFcfa: string }) => void;
}) {
  const [ean, setEan] = useState('');
  const [loading, setLoading] = useState(false);

  const lookup = async () => {
    const code = ean.trim();
    if (!code || loading) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/products/lookup?ean=${encodeURIComponent(code)}`);
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        found?: boolean;
        barcode?: string;
        product?: { name: string; brand: string | null; category: string | null };
        lastPriceCents?: number | null;
        error?: string;
      };
      if (!res.ok || !json.success) {
        toast.error(json.error ?? 'Recherche impossible');
        setLoading(false);
        return;
      }
      if (!json.found || !json.product?.name) {
        toast.info('Produit inconnu — saisissez-le manuellement');
        onFound({
          name: '',
          brand: null,
          category: 'autre',
          barcode: code,
          estimatedPriceFcfa: '',
        });
        setEan('');
        setLoading(false);
        onClose();
        return;
      }
      onFound({
        name: json.product.brand
          ? `${json.product.name} — ${json.product.brand}`
          : json.product.name,
        brand: json.product.brand ?? null,
        category: smartShopToFrigoCategory(json.product.category) ?? 'autre',
        barcode: json.barcode ?? code,
        estimatedPriceFcfa:
          json.lastPriceCents && json.lastPriceCents > 0 ? String(Math.round(json.lastPriceCents / 100)) : '',
      });
      setEan('');
      setLoading(false);
      onClose();
    } catch {
      toast.error('Erreur réseau — réessayez');
      setLoading(false);
    }
  };

  if (!open) return null;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Scanner un produit"
        className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#120d1f] p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6B46C1]/20">
            <Camera className="h-5 w-5 text-[#A78BFA]" />
          </span>
          <div>
            <h3 className="text-lg font-bold text-white">Scanner un produit</h3>
            <p className="text-xs text-white/50">Saisissez le code-barres (EAN)</p>
          </div>
        </div>
        <input
          value={ean}
          onChange={(e) => setEan(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && void lookup()}
          placeholder="3017620422003"
          inputMode="numeric"
          autoFocus
          className="h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#8B5CF6]/60"
        />
        <div className="mt-4 flex gap-3">
          <button
            onClick={onClose}
            className="h-11 flex-1 rounded-xl border border-white/10 text-sm font-semibold text-white/70 hover:bg-white/5"
          >
            Annuler
          </button>
          <button
            onClick={() => void lookup()}
            disabled={!ean.trim() || loading}
            className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#6B46C1] text-sm font-bold text-white hover:bg-[#8B5CF6] disabled:opacity-40"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            Rechercher
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ── Carte produit ── */
function FrigoCard({
  item,
  showRecipes,
  onConsume,
  onEdit,
  onDelete,
  compact,
}: {
  item: FrigoItemDTO;
  showRecipes?: boolean;
  onConsume: (item: FrigoItemDTO) => void;
  onEdit: (item: FrigoItemDTO) => void;
  onDelete: (item: FrigoItemDTO) => void;
  compact?: boolean;
}) {
  const expiry = expiryLabel(item.expirationDate);
  const toneCls = expiry.tone === 'red' ? 'text-red-400' : expiry.tone === 'orange' ? 'text-amber-400' : 'text-emerald-400';

  if (compact) {
    /* Liste compacte section FRAIS */
    return (
      <div className="group flex items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-white/[0.04]">
        <span className="text-lg" aria-hidden>{FRIGO_CATEGORY_EMOJI[item.category]}</span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-white/85">{item.name}</span>
        <span className={`shrink-0 text-xs font-semibold ${toneCls}`}>
          Expire {expiry.text.startsWith('dans') ? '' : ''}{expiry.text}
        </span>
        <button
          onClick={() => onConsume(item)}
          aria-label={`Marquer ${item.name} comme consommé`}
          title="Consommé"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 opacity-0 transition-opacity hover:bg-emerald-500/25 group-hover:opacity-100 focus:opacity-100"
        >
          <Check className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.25 }}
      className="rounded-2xl border border-white/[0.08] bg-white/[0.05] p-4 backdrop-blur-xl transition-colors hover:border-white/[0.15]"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-black/30 text-xl" aria-hidden>
          {FRIGO_CATEGORY_EMOJI[item.category]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="truncate text-sm font-bold text-white">{item.name}</h4>
            <div className="flex shrink-0 gap-1">
              <button
                onClick={() => onEdit(item)}
                aria-label={`Modifier ${item.name}`}
                title="Modifier"
                className="rounded-lg p-1.5 text-white/40 transition-colors hover:bg-white/5 hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => onDelete(item)}
                aria-label={`Supprimer ${item.name}`}
                title="Supprimer"
                className="rounded-lg p-1.5 text-white/40 transition-colors hover:bg-red-500/10 hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className={`font-semibold ${toneCls}`}>
              Expire le {new Date(item.expirationDate).toLocaleDateString('fr-FR')} · {expiry.text}
            </span>
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-white/60">
              {item.quantity} {item.unit}
            </span>
            <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-white/60">
              {FRIGO_LOCATION_LABELS[item.location]}
            </span>
            {item.addedBy && (
              <span className="text-white/35">ajouté par {item.addedBy}</span>
            )}
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="mt-3 flex gap-2">
        {showRecipes && (
          <a
            href="/dashboard/recipes"
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#8B5CF6]/40 text-xs font-semibold text-[#A78BFA] transition-colors hover:bg-[#8B5CF6]/10"
          >
            <ChefHat className="h-4 w-4" />
            Voir recettes
          </a>
        )}
        <button
          onClick={() => onConsume(item)}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 text-xs font-bold text-emerald-400 transition-colors hover:bg-emerald-500/25 ${showRecipes ? 'flex-1' : 'w-full'}`}
        >
          <Check className="h-4 w-4" />
          Consommé
        </button>
      </div>
    </motion.div>
  );
}

/* ── En-tête de section ── */
function SectionHeader({
  tone,
  badge,
  title,
  count,
}: {
  tone: 'red' | 'orange' | 'green';
  badge: string;
  title: string;
  count: number;
}) {
  const styles = {
    red: { box: 'border-[#EF4444]/30 bg-[#EF4444]/[0.08]', badgeCls: 'bg-[#EF4444] text-white', text: 'text-red-400' },
    orange: { box: 'border-[#F59E0B]/30 bg-[#F59E0B]/[0.08]', badgeCls: 'bg-[#F59E0B] text-white', text: 'text-amber-400' },
    green: { box: 'border-emerald-500/20 bg-emerald-500/[0.05]', badgeCls: 'bg-emerald-500 text-white', text: 'text-emerald-400' },
  }[tone];
  if (count === 0 && tone !== 'red') return null;
  return (
    <div className="mb-3 flex items-center gap-2.5">
      <span className={`rounded-full px-3 py-1 text-[11px] font-bold tracking-wide ${styles.badgeCls}`}>
        {badge}
      </span>
      <h3 className={`text-sm font-bold uppercase tracking-wide ${styles.text}`}>{title}</h3>
      <span className="rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-semibold text-white/60">{count}</span>
    </div>
  );
}

/* ═══ VUE PRINCIPALE ═══ */
export default function FrigoView() {
  const [items, setItems] = useState<FrigoItemDTO[]>([]);
  const [stats, setStats] = useState<FrigoStatsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'tous' | FrigoCategory>('tous');
  const [locFilter, setLocFilter] = useState<'tous' | FrigoLocation>('tous');

  /* Modals */
  const [addOpen, setAddOpen] = useState(false);
  const [addInitial, setAddInitial] = useState<Partial<FrigoModalValues> | null>(null);
  const [editItem, setEditItem] = useState<FrigoItemDTO | null>(null);
  const [scanOpen, setScanOpen] = useState(false);

  const householdName = useMemo(() => {
    try {
      const stored = localStorage.getItem('maellis-household-name');
      return stored ?? 'Votre maison';
    } catch {
      return 'Votre maison';
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/fridge');
      const json = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        items?: FrigoItemDTO[];
        stats?: FrigoStatsDTO;
      };
      if (json.success && json.items) {
        setItems(json.items);
        setStats(json.stats ?? null);
      }
    } catch {
      /* réseau — le SW gère le mode hors-ligne */
    }
    setLoading(false);
  }, []);

  /* Chargement initial — fonction locale (les refresh passent par `load`) */
  useEffect(() => {
    let cancelled = false;
    const initial = async () => {
      try {
        const res = await fetch('/api/fridge');
        const json = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          items?: FrigoItemDTO[];
          stats?: FrigoStatsDTO;
        };
        if (cancelled) return;
        if (json.success && json.items) {
          setItems(json.items);
          setStats(json.stats ?? null);
        }
      } catch {
        /* réseau — le SW gère le mode hors-ligne */
      }
      if (!cancelled) setLoading(false);
    };
    void initial();
    return () => {
      cancelled = true;
    };
  }, []);

  /* Temps réel SSE — mutations d'un autre appareil */
  useFrigoRealtime({
    onEvent: () => void load(),
    onReconnect: () => void load(),
  });

  /* Actions */
  const consume = async (item: FrigoItemDTO) => {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, consumed: true } : i)));
    try {
      await fetch('/api/fridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'consume', id: item.id }),
      });
      toast.success(`${item.name} consommé — bien joué ✅`);
      void load();
    } catch {
      toast.error('Erreur réseau');
      void load();
    }
  };

  const removeItem = async (item: FrigoItemDTO) => {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    try {
      await fetch('/api/fridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', id: item.id }),
      });
      toast.success('Produit supprimé');
      void load();
    } catch {
      toast.error('Erreur réseau');
      void load();
    }
  };

  /* Filtrage / recherche */
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (q && !i.name.toLowerCase().includes(q)) return false;
      if (catFilter !== 'tous' && i.category !== catFilter) return false;
      if (locFilter !== 'tous' && i.location !== locFilter) return false;
      return true;
    });
  }, [items, search, catFilter, locFilter]);

  const urgent = filtered.filter((i) => i.status === 'urgent');
  const soon = filtered.filter((i) => i.status === 'soon');
  const fresh = filtered.filter((i) => i.status === 'fresh');

  /* Partage WhatsApp */
  const shareWhatsApp = () => {
    const urgentLines = urgent.map((i) => `🚨 ${i.name} — ${expiryLabel(i.expirationDate).text}`).join('\n');
    const soonLines = soon.map((i) => `⚠️ ${i.name} — ${expiryLabel(i.expirationDate).text}`).join('\n');
    const freshLines = fresh.slice(0, 8).map((i) => `✅ ${FRIGO_CATEGORY_EMOJI[i.category]} ${i.name} — expire le ${new Date(i.expirationDate).toLocaleDateString('fr-FR')}`).join('\n');
    const text = [
      `🧊 Frigo de ${householdName} — voici ce qu'il reste :`,
      urgentLines && `\nÀ consommer urgemment :\n${urgentLines}`,
      soonLines && `\nBientôt périmé :\n${soonLines}`,
      freshLines && `\nFrais :\n${freshLines}`,
      stats && stats.totalItems === 0 ? '\n(rien pour le moment)' : '',
      '\n— envoyé depuis Maellis',
    ]
      .filter(Boolean)
      .join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  };

  /* Export imprimable (impression → PDF) */
  const exportPrintable = () => {
    const win = window.open('', '_blank', 'width=640,height=800');
    if (!win) {
      toast.error('Fenêtre bloquée — autorisez les pop-ups');
      return;
    }
    const row = (i: FrigoItemDTO) => `<li>${FRIGO_CATEGORY_EMOJI[i.category]} <b>${i.name}</b> — ${i.quantity} ${i.unit} · expire le ${new Date(i.expirationDate).toLocaleDateString('fr-FR')} · ${FRIGO_LOCATION_LABELS[i.location]}</li>`;
    win.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Frigo — ${householdName}</title>
      <style>body{font-family:system-ui,sans-serif;max-width:640px;margin:40px auto;color:#1F2937}h1{color:#6B46C1}h2{color:#6B7280;font-size:15px;margin:24px 0 8px}li{margin:6px 0}.meta{color:#6B7280;font-size:13px}</style></head><body>
      <h1>🧊 Frigo de ${householdName}</h1><p class="meta">Édité le ${new Date().toLocaleDateString('fr-FR')} · ${stats?.totalItems ?? 0} produits · ${stats ? `${Math.round(stats.wastePreventedCents / 100).toLocaleString('fr-FR')} F de gaspillage évité ce mois` : ''}</p>
      ${urgent.length ? `<h2>🚨 À consommer urgemment</h2><ul>${urgent.map(row).join('')}</ul>` : ''}
      ${soon.length ? `<h2>⚠️ Bientôt périmé</h2><ul>${soon.map(row).join('')}</ul>` : ''}
      ${fresh.length ? `<h2>✅ Frais</h2><ul>${fresh.map(row).join('')}</ul>` : ''}
      </body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
  };

  const selectCls =
    'h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-xs text-white outline-none focus:border-[#8B5CF6]/60';

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Snowflake className="h-8 w-8 animate-pulse text-[#A78BFA]" />
          <span className="text-xs tracking-wide text-white/50">Chargement du frigo…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-10">
      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h1 className="flex items-center gap-3 text-2xl font-extrabold text-[#A78BFA] sm:text-[32px]">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#6B46C1]/20 text-2xl" aria-hidden>🧊</span>
            Frigo Intelligent
          </h1>
          <p className="mt-1 text-sm text-white/50">
            {householdName} · {stats?.totalItems ?? 0} produit{(stats?.totalItems ?? 0) > 1 ? 's' : ''}
            {(stats?.urgentItems ?? 0) > 0 && (
              <span className="ml-2 rounded-full bg-[#EF4444]/15 px-2 py-0.5 text-xs font-bold text-red-400">
                {stats?.urgentItems} urgent{(stats?.urgentItems ?? 0) > 1 ? 's' : ''}
              </span>
            )}
          </p>
        </div>
        <div className="flex gap-2.5">
          <button
            onClick={() => setScanOpen(true)}
            className="flex h-11 items-center gap-2 rounded-2xl border border-[#8B5CF6]/40 px-4 text-sm font-semibold text-[#A78BFA] transition-colors hover:bg-[#8B5CF6]/10"
          >
            <Camera className="h-4 w-4" />
            Scanner
          </button>
          <button
            onClick={() => {
              setAddInitial(null);
              setAddOpen(true);
            }}
            className="flex h-11 items-center gap-2 rounded-2xl bg-[#6B46C1] px-5 text-sm font-bold text-white shadow-lg shadow-[#6B46C1]/30 transition-all hover:bg-[#8B5CF6]"
          >
            <Plus className="h-4 w-4" />
            Ajouter
          </button>
        </div>
      </motion.div>

      {/* ── Recherche + filtres ── */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un produit…"
            aria-label="Rechercher un produit du frigo"
            className="h-11 w-full rounded-xl border border-white/10 bg-black/30 pl-9 pr-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#8B5CF6]/60"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as FrigoCategory | 'tous')}
          aria-label="Filtrer par catégorie"
          className={`${selectCls} min-w-[150px]`}
        >
          <option value="tous">Toutes catégories</option>
          {FRIGO_CATEGORIES.map((c) => (
            <option key={c} value={c}>{FRIGO_CATEGORY_EMOJI[c]} {FRIGO_CATEGORY_LABELS[c]}</option>
          ))}
        </select>
        <select
          value={locFilter}
          onChange={(e) => setLocFilter(e.target.value as FrigoLocation | 'tous')}
          aria-label="Filtrer par emplacement"
          className={`${selectCls} min-w-[130px]`}
        >
          <option value="tous">Tous emplacements</option>
          {FRIGO_LOCATIONS.map((l) => (
            <option key={l} value={l}>{FRIGO_LOCATION_LABELS[l]}</option>
          ))}
        </select>
        <button
          onClick={() => void load()}
          aria-label="Rafraîchir"
          title="Rafraîchir"
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 text-white/50 hover:bg-white/5 hover:text-white"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* ── 🚨 URGENT ── */}
      <section aria-labelledby="frigo-urgent">
        <SectionHeader tone="red" badge="URGENT" title="À consommer urgemment" count={urgent.length} />
        {urgent.length === 0 ? (
          <p className="rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-sm text-white/40">
            Rien d&apos;urgent — tout est sous contrôle 🎉
          </p>
        ) : (
          <div className={`grid gap-3 ${urgent.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}>
            <AnimatePresence mode="popLayout">
              {urgent.map((item) => (
                <FrigoCard key={item.id} item={item} showRecipes onConsume={consume} onEdit={(i) => setEditItem(i)} onDelete={removeItem} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>

      {/* ── ⚠️ BIENTÔT ── */}
      <section aria-labelledby="frigo-soon">
        {soon.length > 0 && (
          <>
            <SectionHeader tone="orange" badge="BIENTÔT" title="Bientôt périmé" count={soon.length} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {soon.map((item) => (
                  <FrigoCard key={item.id} item={item} onConsume={consume} onEdit={(i) => setEditItem(i)} onDelete={removeItem} />
                ))}
              </AnimatePresence>
            </div>
          </>
        )}
      </section>

      {/* ── ✅ FRAIS ── */}
      <section aria-labelledby="frigo-fresh">
        {fresh.length > 0 && (
          <>
            <SectionHeader tone="green" badge="FRAIS" title="Bien frais" count={fresh.length} />
            <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3 backdrop-blur-xl">
              {fresh.map((item) => (
                <FrigoCard key={item.id} item={item} compact onConsume={consume} onEdit={(i) => setEditItem(i)} onDelete={removeItem} />
              ))}
            </div>
          </>
        )}
      </section>

      {/* ── 📊 STATISTIQUES ── */}
      {stats && (
        <section aria-label="Statistiques du frigo">
          <div className="grid gap-3 rounded-3xl border border-white/10 bg-white/[0.05] p-5 backdrop-blur-xl sm:grid-cols-4">
            <div className="text-center">
              <p className="text-2xl font-extrabold text-[#A78BFA]">{stats.totalItems}</p>
              <p className="text-xs text-white/50">produits au total</p>
            </div>
            <div className="text-center">
              <p className="flex items-center justify-center gap-1.5 text-2xl font-extrabold text-red-400">
                {stats.urgentItems + stats.expiringSoon > 0 && <AlertTriangle className="h-5 w-5" />}
                {stats.urgentItems + stats.expiringSoon}
              </p>
              <p className="text-xs text-white/50">à consommer vite</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-extrabold text-emerald-400">{stats.freshItems}</p>
              <p className="text-xs text-white/50">bien frais</p>
            </div>
            <div className="text-center">
              <p className="text-2xl font-extrabold text-[#22e3c0]">{centsToFcfa(stats.wastePreventedCents) || '0 F'}</p>
              <p className="text-xs text-white/50">gaspillage évité ce mois ({stats.consumedThisMonth} consommés)</p>
            </div>
          </div>
        </section>
      )}

      {/* ── Actions secondaires ── */}
      <div className="flex flex-wrap gap-2.5">
        <button
          onClick={shareWhatsApp}
          className="flex h-11 items-center gap-2 rounded-2xl border border-[#8B5CF6]/40 px-4 text-sm font-semibold text-[#A78BFA] transition-colors hover:bg-[#8B5CF6]/10"
        >
          <Share2 className="h-4 w-4" />
          Partager sur WhatsApp
        </button>
        <button
          onClick={exportPrintable}
          className="flex h-11 items-center gap-2 rounded-2xl border border-[#8B5CF6]/40 px-4 text-sm font-semibold text-[#A78BFA] transition-colors hover:bg-[#8B5CF6]/10"
        >
          <Printer className="h-4 w-4" />
          Exporter (PDF)
        </button>
        <button
          onClick={() => {
            setAddInitial(null);
            setAddOpen(true);
          }}
          className="flex h-11 items-center gap-2 rounded-2xl border border-[#8B5CF6]/40 px-4 text-sm font-semibold text-[#A78BFA] transition-colors hover:bg-[#8B5CF6]/10"
        >
          <Undo2 className="h-4 w-4 rotate-90" />
          Synchroniser SmartShop
        </button>
      </div>

      {/* ── Modals ── */}
      <FrigoAddModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        initial={addInitial}
        onSaved={() => void load()}
      />
      <FrigoAddModal
        open={editItem !== null}
        onClose={() => setEditItem(null)}
        editingId={editItem?.id ?? null}
        initial={
          editItem
            ? {
                name: editItem.name,
                category: editItem.category,
                quantity: editItem.quantity,
                unit: editItem.unit,
                purchaseDate: editItem.purchaseDate ? editItem.purchaseDate.slice(0, 10) : '',
                expirationDate: editItem.expirationDate.slice(0, 10),
                location: editItem.location,
                estimatedPriceFcfa:
                  editItem.estimatedPriceCents && editItem.estimatedPriceCents > 0
                    ? String(Math.round(editItem.estimatedPriceCents / 100))
                    : '',
              }
            : null
        }
        onSaved={() => void load()}
      />
      <AnimatePresence>
        <ScanBarcodeModal
          open={scanOpen}
          onClose={() => setScanOpen(false)}
          onFound={(p) => {
            setAddInitial({
              ...defaultFrigoValues(),
              ...p,
            });
            setAddOpen(true);
          }}
        />
      </AnimatePresence>
    </div>
  );
}
