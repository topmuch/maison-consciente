'use client';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP — SUGGESTIONS D'AMINA + STATS (v31.0, Phase 4)

   • SUGGESTIONS : ruptures de stock détectées par le frigo (Phase 2)
     → Amina propose d'ajouter les produits à la liste active.
     [Tout ajouter] accepte toutes les suggestions en attente ;
     chaque ligne peut être ajoutée ou ignorée individuellement.
     L'acceptation crée l'article avec suggestedBy: 'amina' (badge
     « Suggéré par Amina ») et diffuse l'événement SSE — les QR et
     les autres appareils suivent en temps réel.
   • STATS (spéc Phase 4) : listes du mois · total dépensé (FCFA) ·
     gaspillage évité (FCFA — valeur des produits frigo consommés
     au lieu d'être jetés).

   Réservé au dashboard (session) — les QR voient leurs bannières
   dédiées (SmartShopPortalCard v29).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Leaf, Lightbulb, Loader2, Plus, Sparkles, TrendingUp, X } from 'lucide-react';
import { toast } from 'sonner';

interface ShoppingSuggestion {
  id: string;
  type: string;
  title: string;
  description: string;
  payload: string;
  status: string;
  createdAt: string;
}

interface ShopStats {
  totalLists: number;
  completedLists: number;
  totalSpent: number; // centimes
  avgPerList: number;
}

function parsePayload(raw: string): { productName?: string; quantity?: number; unit?: string; priceCents?: number } {
  try {
    return JSON.parse(raw) as never;
  } catch {
    return {};
  }
}

export function AminaSuggestionsCard({ onChanged }: { onChanged?: () => void }) {
  const [suggestions, setSuggestions] = useState<ShoppingSuggestion[]>([]);
  const [stats, setStats] = useState<ShopStats | null>(null);
  const [wastePreventedCents, setWastePreventedCents] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [sugRes, fridgeRes] = await Promise.all([
        fetch('/api/amina/suggestions'),
        fetch('/api/fridge'),
      ]);
      const sug = await sugRes.json();
      const fridge = await fridgeRes.json().catch(() => null);
      if (sug?.success) {
        setSuggestions((sug.pending ?? []).filter((s: ShoppingSuggestion) => s.type === 'shopping'));
      }
      if (fridge?.success && fridge.stats) {
        setWastePreventedCents(fridge.stats.wastePreventedCents ?? 0);
      }
    } catch {
      /* réseau — carte simplement absente */
    }
    try {
      const { getSmartShopStats } = await import('@/actions/smart-shop-actions');
      const s = await getSmartShopStats();
      setStats(s as ShopStats);
    } catch {
      /* stats non bloquantes */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(t);
  }, [load]);

  const review = async (s: ShoppingSuggestion, action: 'accept' | 'reject') => {
    setBusy(s.id);
    try {
      const res = await fetch('/api/amina/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: s.id, action }),
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        toast.success(
          action === 'accept'
            ? `🛒 ${parsePayload(s.payload).productName ?? 'Article'} ajouté à la liste (suggéré par Amina)`
            : 'Suggestion ignorée — Amina ne la reproposera pas',
        );
        onChanged?.();
      } else {
        toast.error(data?.error || 'Action impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    }
    setBusy(null);
    void load();
  };

  const acceptAll = async () => {
    for (const s of suggestions) {
      // séquentiel : chaque acceptation recharge l'état côté serveur
      await review(s, 'accept');
    }
  };

  const fcfa = (cents: number | null | undefined): string =>
    cents === null || cents === undefined ? '—' : `${Math.round(cents / 100).toLocaleString('fr-FR')} FCFA`;

  if (loading) return null;

  return (
    <AnimatePresence>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
        {/* ═══ SUGGESTIONS D'AMINA (ruptures de stock) ═══ */}
        {suggestions.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-400" />
                <p className="text-sm font-bold text-foreground">
                  Suggestions d&apos;Amina
                  <span className="ml-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    {suggestions.length} rupture{suggestions.length > 1 ? 's' : ''}
                  </span>
                </p>
              </div>
              <button
                onClick={() => void acceptAll()}
                disabled={busy !== null}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-bold text-black disabled:opacity-50"
              >
                {busy !== null ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Tout ajouter à la liste
              </button>
            </div>
            <ul className="space-y-2">
              {suggestions.map((s) => {
                const p = parsePayload(s.payload);
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.08] bg-black/20 p-2.5">
                    <span className="text-base" aria-hidden>🥫</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {p.productName ?? s.title}
                        {p.quantity && p.unit ? <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">× {p.quantity} {p.unit}</span> : null}
                      </p>
                      <p className="text-[11px] text-muted-foreground">{s.description}</p>
                    </div>
                    {p.priceCents ? (
                      <span className="shrink-0 text-[11px] font-semibold text-cyan-400">{fcfa(p.priceCents)}</span>
                    ) : null}
                    <div className="flex shrink-0 gap-1.5">
                      <button
                        onClick={() => void review(s, 'accept')}
                        disabled={busy !== null}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white disabled:opacity-50"
                      >
                        {busy === s.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />} Ajouter
                      </button>
                      <button
                        onClick={() => void review(s, 'reject')}
                        disabled={busy !== null}
                        className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-white/15 px-2.5 text-xs text-muted-foreground disabled:opacity-50"
                        aria-label="Ignorer la suggestion"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* ═══ STATS DU MOIS ═══ */}
        {stats && (
          <div className="glass rounded-xl p-4 inner-glow">
            <div className="flex items-center gap-1.5 mb-2.5">
              <TrendingUp className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">SmartShop ce mois</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-black/20 p-2.5">
                <p className="text-[10px] text-muted-foreground">Listes ce mois</p>
                <p className="text-lg font-bold text-foreground">{stats.totalLists || 0}</p>
              </div>
              <div className="rounded-lg bg-black/20 p-2.5">
                <p className="text-[10px] text-muted-foreground">Total dépensé</p>
                <p className="text-lg font-bold text-cyan-400">{fcfa(stats.totalSpent)}</p>
              </div>
              <div className="rounded-lg bg-black/20 p-2.5">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Leaf className="w-3 h-3 text-emerald-400" /> Gaspillage évité
                </p>
                <p className="text-lg font-bold text-emerald-400">{fcfa(wastePreventedCents)}</p>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  );
}
