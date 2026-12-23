'use client';

/* ═══════════════════════════════════════════════════════════════
   FRIGO — MODAL AJOUT / ÉDITION D'UN PRODUIT

   Réutilisé par :
   • la vue complète /dashboard/frigo (ajout manuel, édition, scan)
   • le SmartShop (« Acheté » → « Ajouter au frigo ? » avec champs
     pré-remplis : nom, catégorie mappée, quantité, date d'achat =
     aujourd'hui, péremption selon la catégorie)
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, Snowflake } from 'lucide-react';
import { toast } from 'sonner';
import {
  FRIGO_CATEGORIES,
  FRIGO_CATEGORY_EMOJI,
  FRIGO_CATEGORY_LABELS,
  FRIGO_EXPIRY_DAYS,
  FRIGO_LOCATIONS,
  FRIGO_LOCATION_LABELS,
  FRIGO_UNITS,
  defaultExpiryFor,
  type FrigoCategory,
  type FrigoLocation,
} from '@/lib/frigo';

export interface FrigoModalValues {
  name: string;
  category: FrigoCategory;
  quantity: number;
  unit: string;
  purchaseDate: string; // yyyy-mm-dd
  expirationDate: string; // yyyy-mm-dd
  location: FrigoLocation;
  barcode?: string | null;
  estimatedPriceFcfa?: string; // saisie utilisateur en FCFA (pas centimes)
}

function todayIso(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function isoPlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function defaultFrigoValues(overrides?: Partial<FrigoModalValues>): FrigoModalValues {
  const category: FrigoCategory = overrides?.category ?? 'autre';
  const purchase = overrides?.purchaseDate ?? todayIso();
  return {
    name: overrides?.name ?? '',
    category,
    quantity: overrides?.quantity ?? 1,
    unit: overrides?.unit ?? 'pièce',
    purchaseDate: purchase,
    expirationDate:
      overrides?.expirationDate ??
      (() => {
        const d = defaultExpiryFor(category, new Date(purchase));
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${d.getFullYear()}-${mm}-${dd}`;
      })(),
    location: overrides?.location ?? 'frigo',
    barcode: overrides?.barcode ?? null,
    estimatedPriceFcfa: overrides?.estimatedPriceFcfa ?? '',
  };
}

interface FrigoAddModalProps {
  open: boolean;
  onClose: () => void;
  /** Valeurs initiales (préremplissage SmartShop / scan / édition) */
  initial?: Partial<FrigoModalValues> | null;
  /** Édition d'un produit existant (id) — sinon création */
  editingId?: string | null;
  /** Titre personnalisé (ex : « Ajouter au frigo ? » depuis SmartShop) */
  title?: string;
  /** Sous-titre personnalisé */
  subtitle?: string;
  /** Bouton primaire personnalisé */
  confirmLabel?: string;
  onSaved?: () => void;
}

export function FrigoAddModal(props: FrigoAddModalProps) {
  const { open, onClose, initial, editingId, title, subtitle, confirmLabel, onSaved } = props;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={title ?? 'Ajouter un produit au frigo'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#120d1f] p-5 shadow-2xl shadow-[#6B46C1]/20 sm:rounded-3xl"
          >
            <FrigoAddModalForm
              onClose={onClose}
              initial={initial}
              editingId={editingId}
              title={title}
              subtitle={subtitle}
              confirmLabel={confirmLabel}
              onSaved={onSaved}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );}

/* ── Formulaire interne — monté à CHAQUE ouverture → le useState
   s'initialise avec les valeurs initiales du moment (préremplissage
   SmartShop : chaque article coché repart de zéro), sans effet. ── */
function FrigoAddModalForm({
  onClose,
  initial,
  editingId,
  title,
  subtitle,
  confirmLabel,
  onSaved,
}: Omit<FrigoAddModalProps, 'open'>) {
  const [values, setValues] = useState<FrigoModalValues>(() => defaultFrigoValues(initial ?? undefined));
  const [saving, setSaving] = useState(false);

  /* Changement de catégorie → péremption par défaut recalculée
     (sauf si l'utilisateur a déjà fixé une date explicite en édition) */
  const handleCategoryChange = (cat: FrigoCategory) => {
    setValues((v) => ({
      ...v,
      category: cat,
      expirationDate: editingId
        ? v.expirationDate
        : (() => {
            const d = defaultExpiryFor(cat, new Date(v.purchaseDate || todayIso()));
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            return `${d.getFullYear()}-${mm}-${dd}`;
          })(),
    }));
  };

  const canSave = useMemo(() => values.name.trim().length > 0 && values.expirationDate !== '',  [values]);

  const save = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    const priceCents =
      values.estimatedPriceFcfa && values.estimatedPriceFcfa.trim() !== ''
        ? Math.round(parseFloat(values.estimatedPriceFcfa.replace(',', '.')) * 100)
        : null;
    const payload = editingId
      ? {
          action: 'update' as const,
          id: editingId,
          name: values.name.trim(),
          category: values.category,
          quantity: Number(values.quantity) || 1,
          unit: values.unit,
          purchaseDate: values.purchaseDate ? new Date(values.purchaseDate).toISOString() : null,
          expirationDate: new Date(values.expirationDate).toISOString(),
          location: values.location,
          estimatedPriceCents: Number.isFinite(priceCents as number) ? priceCents : null,
        }
      : {
          action: 'add' as const,
          name: values.name.trim(),
          category: values.category,
          quantity: Number(values.quantity) || 1,
          unit: values.unit,
          purchaseDate: values.purchaseDate ? new Date(values.purchaseDate).toISOString() : undefined,
          expirationDate: new Date(values.expirationDate).toISOString(),
          location: values.location,
          barcode: values.barcode || null,
          addedFrom: initial?.barcode ? 'scan' : 'manual',
          estimatedPriceCents: Number.isFinite(priceCents as number) ? priceCents : null,
        };
    try {
      const res = await fetch('/api/fridge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        toast.error(json.error ?? 'Impossible d\u2019enregistrer le produit');
        setSaving(false);
        return;
      }
      toast.success(
        editingId
          ? 'Produit mis à jour ✅'
          : `✅ ${values.name.trim()} ajouté au frigo — expire le ${values.expirationDate.split('-').reverse().join('/')}`
      );
      onSaved?.();
      onClose();
    } catch {
      toast.error('Erreur réseau — produit non enregistré');
    }
    setSaving(false);
  };

  const inputCls =
    'h-11 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-[#8B5CF6]/60 focus:ring-2 focus:ring-[#8B5CF6]/20';
  const labelCls = 'mb-1.5 block text-xs font-semibold uppercase tracking-wide text-white/50';

  return (
    <>
      {/* En-tête */}
      <div className="mb-4 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#6B46C1]/20">
          <Snowflake className="h-5 w-5 text-[#A78BFA]" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold text-white">
            {title ?? (editingId ? 'Modifier le produit' : 'Ajouter au frigo')}
          </h3>
          <p className="text-xs text-white/50">
            {subtitle ?? 'Péremption pré-remplie selon la catégorie — ajustez si besoin.'}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fermer"
          className="rounded-lg p-1.5 text-white/40 transition-colors hover:bg-white/5 hover:text-white"
        >
          ✕
        </button>
      </div>

  {/* Formulaire */}
  <div className="space-y-3.5">
    <div>
      <label htmlFor="frigo-name" className={labelCls}>Produit</label>
      <input
        id="frigo-name"
        value={values.name}
        onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
        placeholder="Ex : Lait demi-écrémé"
        className={inputCls}
        autoFocus
      />
    </div>

    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor="frigo-category" className={labelCls}>Catégorie</label>
        <select
          id="frigo-category"
          value={values.category}
          onChange={(e) => handleCategoryChange(e.target.value as FrigoCategory)}
          className={inputCls}
        >
          {FRIGO_CATEGORIES.map((c) => (
            <option key={c} value={c} className="bg-[#120d1f]">
              {FRIGO_CATEGORY_EMOJI[c]} {FRIGO_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="frigo-location" className={labelCls}>Emplacement</label>
        <select
          id="frigo-location"
          value={values.location}
          onChange={(e) => setValues((v) => ({ ...v, location: e.target.value as FrigoLocation }))}
          className={inputCls}
        >
          {FRIGO_LOCATIONS.map((l) => (
            <option key={l} value={l} className="bg-[#120d1f]">
              {FRIGO_LOCATION_LABELS[l]}
            </option>
          ))}
        </select>
      </div>
    </div>

    <div className="grid grid-cols-3 gap-3">
      <div>
        <label htmlFor="frigo-qty" className={labelCls}>Quantité</label>
        <input
          id="frigo-qty"
          type="number"
          min="0.01"
          step="0.5"
          value={values.quantity}
          onChange={(e) => setValues((v) => ({ ...v, quantity: parseFloat(e.target.value) || 1 }))}
          className={inputCls}
        />
      </div>
      <div>
        <label htmlFor="frigo-unit" className={labelCls}>Unité</label>
        <select
          id="frigo-unit"
          value={values.unit}
          onChange={(e) => setValues((v) => ({ ...v, unit: e.target.value }))}
          className={inputCls}
        >
          {FRIGO_UNITS.map((u) => (
            <option key={u} value={u} className="bg-[#120d1f]">{u}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="frigo-price" className={labelCls}>Prix (F)</label>
        <input
          id="frigo-price"
          inputMode="numeric"
          value={values.estimatedPriceFcfa ?? ''}
          onChange={(e) => setValues((v) => ({ ...v, estimatedPriceFcfa: e.target.value }))}
          placeholder="1500"
          className={inputCls}
        />
      </div>
    </div>

    <div className="grid grid-cols-2 gap-3">
      <div>
        <label htmlFor="frigo-purchase" className={labelCls}>Date d&apos;achat</label>
        <input
          id="frigo-purchase"
          type="date"
          value={values.purchaseDate}
          onChange={(e) => setValues((v) => ({ ...v, purchaseDate: e.target.value }))}
          className={inputCls}
        />
      </div>
      <div>
        <label htmlFor="frigo-expiry" className={labelCls}>
          Péremption{' '}
          <span className="font-normal normal-case text-white/35">
            (défaut {FRIGO_EXPIRY_DAYS[values.category]} j)
          </span>
        </label>
        <input
          id="frigo-expiry"
          type="date"
          value={values.expirationDate}
          onChange={(e) => setValues((v) => ({ ...v, expirationDate: e.target.value }))}
          className={inputCls}
        />
      </div>
    </div>
  </div>

  {/* Actions */}
  <div className="mt-5 flex gap-3">
    <button
      onClick={onClose}
      className="h-[50px] flex-1 rounded-2xl border border-white/10 text-sm font-semibold text-white/70 transition-colors hover:bg-white/5"
    >
      Annuler
    </button>
    <button
      onClick={() => void save()}
      disabled={!canSave || saving}
      className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#6B46C1] text-sm font-bold text-white transition-all hover:bg-[#8B5CF6] disabled:opacity-40"
    >
      {saving && <Loader2 className="h-4 w-4 animate-spin" />}
      {confirmLabel ?? (editingId ? 'Enregistrer' : 'Ajouter au frigo')}
    </button>
  </div>
    </>
  );
}
