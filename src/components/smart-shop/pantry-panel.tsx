'use client';

/* ═══════════════════════════════════════════════════════════════
   PANTRY PANEL — Dashboard : stock de la maison (SmartShop)

   - Chaque produit a une quantité et un seuil d'alerte
   - quantity <= seuil        → MANQUANT (rouge) — bouton « + Liste »
   - quantity <= seuil × 2    → BIENTÔT ÉPUISÉ (orange)
   - Consommer (-1), réapprovisionner, pousser dans la liste,
     créer / supprimer — le QR (onglet Courses) affiche tout ça
     avec lecture + ajout pour les visiteurs.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Boxes,
  ListPlus,
  Loader2,
  Minus,
  PackageX,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';

interface PantryProduct {
  id: string;
  name: string;
  quantity: number;
  minQuantity: number;
  unit: string;
  category?: string | null;
  status: 'ok' | 'low' | 'missing';
}

const CATEGORIES = ['alimentaire', 'boissons', 'hygiène', 'entretien', 'autre'];

export function PantryPanel() {
  const [products, setProducts] = useState<PantryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [minQuantity, setMinQuantity] = useState('1');
  const [unit, setUnit] = useState('pièce');
  const [category, setCategory] = useState('alimentaire');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/pantry');
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (body: Record<string, unknown>, successMsg?: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/pantry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Action impossible');
        return false;
      }
      if (successMsg) toast.success(successMsg);
      await load();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const addProduct = async () => {
    if (!name.trim()) {
      toast.error('Nom du produit requis');
      return;
    }
    const ok = await act(
      {
        action: 'add',
        name: name.trim(),
        quantity: Number(quantity) || 1,
        minQuantity: Number(minQuantity) || 1,
        unit,
        category,
      },
      `${name} ajouté au stock 📦`
    );
    if (ok) {
      setName('');
      setQuantity('1');
      setMinQuantity('1');
    }
  };

  const toList = async (p: PantryProduct) => {
    await act({ action: 'to-list', id: p.id }, `${p.name} ajouté à la liste de courses 🛒`);
  };

  const statusBadge = (p: PantryProduct) => {
    if (p.status === 'missing')
      return { label: 'MANQUANT', cls: 'bg-red-500/15 text-red-400' };
    if (p.status === 'low')
      return { label: 'BIENTÔT ÉPUISÉ', cls: 'bg-orange-500/15 text-orange-400' };
    return { label: 'OK', cls: 'bg-emerald-500/15 text-emerald-400' };
  };

  const missingCount = products.filter((p) => p.status === 'missing').length;
  const lowCount = products.filter((p) => p.status === 'low').length;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-24 sm:p-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Boxes className="h-6 w-6 text-[var(--accent-primary)]" />
            Stock de la maison
          </h1>
          <p className="mt-1 text-sm text-[#64748b]">
            Suivi des produits avec alertes d&apos;épuisement. Le QR (onglet Courses) affiche les
            produits manquants et permet d&apos;ajouter à la liste.
          </p>
          <div className="mt-2 flex gap-2 text-xs">
            {missingCount > 0 && (
              <span className="rounded-full bg-red-500/15 px-3 py-1 font-semibold text-red-400">
                {missingCount} manquant{missingCount > 1 ? 's' : ''}
              </span>
            )}
            {lowCount > 0 && (
              <span className="rounded-full bg-orange-500/15 px-3 py-1 font-semibold text-orange-400">
                {lowCount} bientôt épuisé{lowCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={() => void load()}
          className="rounded-xl border border-white/10 p-2.5 transition-colors hover:bg-white/5"
          aria-label="Rafraîchir"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* Formulaire d'ajout */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
        <p className="mb-3 text-sm font-semibold">Ajouter un produit au stock</p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Produit (ex: Lait)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none sm:col-span-1"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min="0"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              title="Quantité actuelle"
              className="h-10 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            />
            <input
              type="number"
              min="0"
              value={minQuantity}
              onChange={(e) => setMinQuantity(e.target.value)}
              title="Seuil d'alerte"
              className="h-10 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            />
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-black/30 px-1 text-sm focus:outline-none"
            >
              {['pièce', 'kg', 'litre', 'pack', 'boîte'].map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-2 text-sm focus:outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              onClick={() => void addProduct()}
              disabled={busy || !name.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] disabled:opacity-40"
              aria-label="Ajouter au stock"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-[#64748b]">
          Quantité actuelle · seuil d&apos;alerte · unité — alerte quand la quantité passe sous le
          seuil.
        </p>
      </div>

      {/* Liste des produits */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <Boxes className="mx-auto mb-3 h-8 w-8 text-white/30" />
          <p className="text-sm text-white/60">
            Stock vide. Ajoutez vos produits courants (lait, riz, huile…) pour suivre les stocks.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {products.map((p, i) => {
            const badge = statusBadge(p);
            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.02 }}
                className={`rounded-2xl border p-4 ${
                  p.status === 'missing'
                    ? 'border-red-500/25 bg-red-500/[0.06]'
                    : p.status === 'low'
                      ? 'border-orange-500/25 bg-orange-500/[0.05]'
                      : 'border-white/[0.08] bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-3">
                  {p.status === 'missing' ? (
                    <PackageX className="h-5 w-5 shrink-0 text-red-400" />
                  ) : p.status === 'low' ? (
                    <AlertTriangle className="h-5 w-5 shrink-0 text-orange-400" />
                  ) : (
                    <Boxes className="h-5 w-5 shrink-0 text-white/40" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {p.name}
                      <span className="ml-2 text-xs font-normal text-white/50">
                        {p.quantity} {p.unit} · seuil {p.minQuantity} {p.unit}
                        {p.category ? ` · ${p.category}` : ''}
                      </span>
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
                  <button
                    onClick={() => void act({ action: 'consume', id: p.id })}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs transition-colors hover:bg-white/5 disabled:opacity-40"
                  >
                    <Minus className="h-3 w-3" /> Consommer
                  </button>
                  <button
                    onClick={() => void act({ action: 'restock', id: p.id, addQuantity: p.minQuantity || 1 })}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs transition-colors hover:bg-white/5 disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" /> Réappro ({p.minQuantity || 1} {p.unit})
                  </button>
                  <button
                    onClick={() => void toList(p)}
                    disabled={busy}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] transition-opacity disabled:opacity-40"
                  >
                    <ListPlus className="h-3 w-3" /> + Liste de courses
                  </button>
                  <button
                    onClick={() => void act({ action: 'delete', id: p.id }, 'Produit supprimé')}
                    disabled={busy}
                    className="ml-auto rounded-lg border border-red-500/20 p-2 text-red-400 transition-colors hover:bg-red-500/10 disabled:opacity-40"
                    aria-label={`Supprimer ${p.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
