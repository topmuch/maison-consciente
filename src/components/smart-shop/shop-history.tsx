'use client';

/* ═══════════════════════════════════════════════════════
   SHOP HISTORY PANEL — Historique détaillé des courses
   Ouvrable depuis le bouton « 📜 Historique » du header.
   3 sections :
   A. Timeline chronologique (jours dépliables)
   B. Articles récurrents (ajout rapide à la liste active)
   C. Statistiques mensuelles (total, Δ vs mois dernier)
   Données : POST /api/smart-shop { action: 'get-history' }
   Montants en FCFA (XOF).
   ═══════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ChevronDown,
  Clock,
  History,
  Loader2,
  Plus,
  Repeat,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';

interface HistoryItem {
  id: string;
  name: string;
  category: string | null;
  priceCents: number | null;
  barcode: string | null;
  at: string;
}

interface HistoryDay {
  dateKey: string;
  label: string;
  totalCents: number;
  itemCount: number;
  items: HistoryItem[];
}

interface HistoryStats {
  monthLabel: string;
  monthTotalCents: number;
  monthItems: number;
  monthLists: number;
  mostExpensive: { name: string; priceCents: number } | null;
  prevMonthTotalCents: number;
  deltaPct: number | null;
}

interface RecurringItem {
  productName: string;
  category: string | null;
  purchaseCount: number;
  daysSinceLastPurchase: number;
}

interface HistoryPayload {
  timeline: HistoryDay[];
  stats: HistoryStats;
  recurring: RecurringItem[];
}

const fmtFcfa = (cents: number): string =>
  `${Math.round(cents / 100).toLocaleString('fr-FR')} F`;

export function ShopHistoryPanel({
  onClose,
  onAddToActive,
  activeListName,
}: {
  onClose: () => void;
  /** Ajout rapide d'un récurrent à la liste active (si une liste active existe) */
  onAddToActive?: (data: { productName: string; category?: string }) => Promise<void> | void;
  activeListName?: string | null;
}) {
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoryPayload | null>(null);
  const [openDays, setOpenDays] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/smart-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-history', daysBack: 45 }),
      });
      if (res.ok) {
        const data = await res.json();
        setHistory(data.history ?? null);
        // Déplier le jour le plus récent par défaut
        const first = data.history?.timeline?.[0]?.dateKey;
        if (first) setOpenDays(new Set([first]));
      }
    } catch {
      toast.error("Impossible de charger l'historique");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const toggleDay = (dateKey: string) => {
    setOpenDays((prev) => {
      const next = new Set(prev);
      if (next.has(dateKey)) next.delete(dateKey);
      else next.add(dateKey);
      return next;
    });
  };

  const handleQuickAdd = async (item: RecurringItem) => {
    if (!onAddToActive) return;
    setAdding(item.productName);
    try {
      await onAddToActive({ productName: item.productName, category: item.category ?? undefined });
    } finally {
      setAdding(null);
    }
  };

  const { stats, timeline, recurring } = history ?? {};

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.95, opacity: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="glass rounded-2xl border border-white/[0.08] w-full max-w-2xl max-h-[85vh] flex flex-col"
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between p-5 pb-4 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-cyan-500/10 rounded-xl">
              <History className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-lg font-serif font-semibold text-cyan-50">
                Historique des courses
              </h3>
              <p className="text-[11px] text-[#64748b]">45 derniers jours · FCFA</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748b] hover:text-white hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Contenu ── */}
        <div className="flex-1 overflow-y-auto scrollbar-luxe p-5 space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
            </div>
          ) : (
            <>
              {/* ═══ Section C — Stats mensuelles ═══ */}
              {stats && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#64748b] font-medium mb-2.5">
                    📊 {stats.monthLabel}
                  </p>
                  <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] text-[#64748b]">Total dépensé</p>
                        <p className="text-xl font-bold text-cyan-400">
                          {fmtFcfa(stats.monthTotalCents)}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <p className="text-[10px] text-[#64748b]">Listes</p>
                          <p className="text-sm font-semibold text-foreground">{stats.monthLists}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#64748b]">Articles</p>
                          <p className="text-sm font-semibold text-foreground">{stats.monthItems}</p>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#94a3b8]">
                        Produit le plus cher :{' '}
                        {stats.mostExpensive
                          ? `${stats.mostExpensive.name} (${fmtFcfa(stats.mostExpensive.priceCents)})`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      {stats.deltaPct !== null ? (
                        <>
                          <span className="text-[#94a3b8]">vs mois dernier :</span>
                          <span
                            className={`flex items-center gap-1 font-semibold ${
                              stats.deltaPct <= 0 ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {stats.deltaPct <= 0 ? (
                              <TrendingDown className="w-3.5 h-3.5" />
                            ) : (
                              <TrendingUp className="w-3.5 h-3.5" />
                            )}
                            {stats.deltaPct > 0 ? '+' : ''}
                            {stats.deltaPct}%
                          </span>
                          <span className="text-[#64748b]">
                            ({fmtFcfa(stats.prevMonthTotalCents)} le mois passé)
                          </span>
                        </>
                      ) : (
                        <span className="text-[#64748b]">Pas de comparaison (mois dernier vide)</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ═══ Section B — Articles récurrents ═══ */}
              {recurring && recurring.length > 0 && (
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#64748b] font-medium mb-2.5 flex items-center gap-1.5">
                    <Repeat className="w-3 h-3" /> Souvent achetés (30 jours)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {recurring.map((item) => (
                      <div
                        key={item.productName}
                        className="flex items-center gap-1.5 pl-3 pr-1.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs"
                      >
                        <span className="text-[#94a3b8] max-w-[150px] truncate">
                          {item.productName}
                        </span>
                        <span className="text-[10px] text-[#475569]">×{item.purchaseCount}</span>
                        {onAddToActive && activeListName && (
                          <button
                            onClick={() => void handleQuickAdd(item)}
                            disabled={adding === item.productName}
                            className="p-1 rounded-full bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 transition-colors disabled:opacity-50"
                            title={`Ajouter à « ${activeListName} »`}
                          >
                            {adding === item.productName ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Plus className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ═══ Section A — Timeline chronologique ═══ */}
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#64748b] font-medium mb-2.5 flex items-center gap-1.5">
                  <Clock className="w-3 h-3" /> Timeline
                </p>
                {timeline && timeline.length > 0 ? (
                  <div className="space-y-2">
                    {timeline.map((day) => {
                      const open = openDays.has(day.dateKey);
                      return (
                        <div
                          key={day.dateKey}
                          className="rounded-xl border border-white/[0.06] bg-white/[0.03] overflow-hidden"
                        >
                          <button
                            onClick={() => toggleDay(day.dateKey)}
                            className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/[0.03] transition-colors text-left"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-foreground capitalize truncate">
                                {day.label}
                              </p>
                              <p className="text-[11px] text-[#64748b]">
                                {day.itemCount} article{day.itemCount !== 1 ? 's' : ''}
                                {day.totalCents > 0 ? ` · ${fmtFcfa(day.totalCents)}` : ''}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 ml-2">
                              <span className="text-[10px] text-[#64748b]">
                                {open ? 'Réduire ▴' : 'Voir détail ▾'}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-[#64748b] transition-transform ${open ? 'rotate-180' : ''}`}
                              />
                            </div>
                          </button>
                          {open && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              className="border-t border-white/[0.05]"
                            >
                              {day.items.map((item) => (
                                <div
                                  key={item.id}
                                  className="flex items-center justify-between gap-3 px-4 py-2 border-b border-white/[0.04] last:border-0"
                                >
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs text-foreground truncate">{item.name}</p>
                                    <p className="text-[10px] text-[#475569]">
                                      {item.category || 'autre'}
                                      {item.barcode ? ` · ${item.barcode}` : ''}
                                    </p>
                                  </div>
                                  <span className="text-xs font-medium text-[#94a3b8] shrink-0">
                                    {item.priceCents ? fmtFcfa(item.priceCents) : '—'}
                                  </span>
                                </div>
                              ))}
                            </motion.div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/[0.06] bg-black/20 py-8 text-center">
                    <p className="text-xs text-[#64748b]">
                      Aucun achat enregistré — cochez des articles ou clôturez une session de
                      courses pour alimenter l&apos;historique.
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
