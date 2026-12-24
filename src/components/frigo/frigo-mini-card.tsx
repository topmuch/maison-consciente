'use client';

/* ═══════════════════════════════════════════════════════════════
   FRIGO — CARTE COMPACTE (résumé + INTERACTIVE v29)

   Utilisée sur :
   • le QR personnel (/m/<token>) — résumé des produits qui expirent
     bientôt + actions (Consommé / Ajouter) via /api/frigo-portal
     avec le token du membre
   • le portail QR Cuisine — mêmes actions autorisées par le zoneSlug

   Mode lecture seule (pas d'auth) : données fournies par le parent
   (scan-zones / api scan) — la carte ne fetch rien elle-même.
   Mode interactif (auth fournie) : fetch initial get-fridge, bouton
   ✅ par produit, mini-formulaire d'ajout avec péremption pré-remplie
   selon la catégorie, rafraîchissement après chaque action + synchro
   SSE frigo:updated émise côté serveur (les autres espaces suivent).
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Loader2, Minus, Plus, Snowflake } from 'lucide-react';
import {
  FRIGO_CATEGORIES,
  FRIGO_CATEGORY_EMOJI,
  FRIGO_CATEGORY_LABELS,
  FRIGO_EXPIRY_DAYS,
  type FrigoItemDTO,
} from '@/lib/frigo';

export interface FrigoMiniItem {
  id?: string;
  name: string;
  category: string;
  quantity: number;
  unit: string;
  expirationDate: string;
  daysLeft: number;
}

export interface FrigoPortalAuth {
  zoneSlug?: string;
  memberToken?: string;
}

/** Libellé court de péremption pour la liste compacte */
function miniExpiryLabel(daysLeft: number): { text: string; tone: 'red' | 'orange' } {
  if (daysLeft < 0) return { text: `dépassé (${-daysLeft} j)`, tone: 'red' };
  if (daysLeft === 0) return { text: "Aujourd'hui", tone: 'red' };
  if (daysLeft === 1) return { text: 'Demain', tone: 'orange' };
  if (daysLeft <= 3) return { text: `dans ${daysLeft} j`, tone: 'orange' };
  return { text: `dans ${daysLeft} j`, tone: 'orange' };
}

export function FrigoMiniCard({
  items,
  accent = '#8B5CF6',
  delay = 0,
  showSeeAll = true,
  defaultOpen = false,
  auth,
  onUpdated,
}: {
  items: FrigoMiniItem[];
  /** Couleur d'accent de la zone (portails) */
  accent?: string;
  delay?: number;
  /** Bouton « Voir tout » → /dashboard/frigo (QR personnel) */
  showSeeAll?: boolean;
  defaultOpen?: boolean;
  /** Mode INTERACTIF — autorisation du portail (zone OU membre) */
  auth?: FrigoPortalAuth;
  /** Callback après mutation (parent peut recharger son payload) */
  onUpdated?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [live, setLive] = useState<FrigoItemDTO[] | null>(null); // mode interactif
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'autre' as (typeof FRIGO_CATEGORIES)[number],
    quantity: 1,
    unit: 'pièce',
    expiry: '',
  });
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const interactive = Boolean(auth?.zoneSlug || auth?.memberToken);
  const displayItems: FrigoMiniItem[] = interactive && live
    ? live.map((i) => ({
        id: i.id,
        name: i.name,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        expirationDate: i.expirationDate,
        daysLeft: i.daysLeft,
      }))
    : items;

  const refresh = useCallback(async () => {
    if (!auth) return;
    try {
      const res = await fetch('/api/frigo-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-fridge', ...(auth.zoneSlug ? { zoneSlug: auth.zoneSlug } : { memberToken: auth.memberToken }) }),
      });
      const data = await res.json();
      if (mounted.current && data?.success) setLive(data.items as FrigoItemDTO[]);
    } catch { /* réseau — garde l'affichage courant */ }
  }, [auth]);

  /* Fetch initial en mode interactif — différé (macrotask) pour éviter
     un setState synchrone dans le corps de l'effet (react-hooks). */
  useEffect(() => {
    if (!interactive) return;
    const t = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(t);
  }, [interactive, refresh]);

  const portalPost = async (payload: Record<string, unknown>): Promise<boolean> => {
    if (!auth) return false;
    try {
      const res = await fetch('/api/frigo-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(auth.zoneSlug ? { zoneSlug: auth.zoneSlug } : { memberToken: auth.memberToken }), ...payload }),
      });
      const data = await res.json();
      if (!data?.success) {
        if (mounted.current) setError(data?.error ?? 'Action impossible');
        return false;
      }
      return true;
    } catch {
      if (mounted.current) setError('Erreur réseau');
      return false;
    }
  };

  const consume = async (item: FrigoMiniItem) => {
    if (!item.id || busyId || !interactive) return;
    setBusyId(item.id);
    setError(null);
    const ok = await portalPost({ action: 'consume', id: item.id });
    if (ok) {
      await refresh();
      onUpdated?.();
    }
    if (mounted.current) setBusyId(null);
  };

  const openAdd = () => {
    setAdding(true);
    setError(null);
    // péremption pré-remplie selon la catégorie sélectionnée
    setForm((f) => ({ ...f, name: '', quantity: 1, expiry: '' }));
  };

  const submitAdd = async () => {
    const name = form.name.trim();
    if (!name || saving) return;
    setSaving(true);
    setError(null);
    const d = new Date();
    if (form.expiry && !Number.isNaN(Date.parse(form.expiry))) {
      const parsed = new Date(form.expiry);
      d.setDate(d.getDate());
      d.setMonth(parsed.getMonth());
      d.setDate(parsed.getDate());
      d.setFullYear(parsed.getFullYear());
    } else {
      d.setDate(d.getDate() + (FRIGO_EXPIRY_DAYS[form.category] ?? 7));
    }
    const ok = await portalPost({
      action: 'add',
      name,
      category: form.category,
      quantity: form.quantity,
      unit: form.unit,
      expirationDate: d.toISOString(),
    });
    if (ok) {
      setAdding(false);
      setForm({ name: '', category: 'autre', quantity: 1, unit: 'pièce', expiry: '' });
      await refresh();
      onUpdated?.();
    }
    if (mounted.current) setSaving(false);
  };

  if (displayItems.length === 0 && !adding && !interactive) return null;

  const urgentCount = displayItems.filter((i) => i.daysLeft <= 0).length;
  const soonCount = displayItems.filter((i) => i.daysLeft > 0 && i.daysLeft <= 3).length;
  const subtitle =
    urgentCount > 0
      ? `${urgentCount + soonCount} produit${urgentCount + soonCount > 1 ? 's' : ''} à consommer`
      : `${displayItems.length} produit${displayItems.length > 1 ? 's' : ''} à surveiller`;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.35 }}
      className="mb-4"
    >
      {/* ── Niveau 1 : onglet Frigo ── */}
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
          <Snowflake className="h-5 w-5" style={{ color: accent }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="text-sm font-bold text-white">🧊 Frigo</span>
            {urgentCount > 0 && (
              <span className="rounded-full bg-[#EF4444] px-2 py-0.5 text-[10px] font-bold text-white">
                {urgentCount} urgent{urgentCount > 1 ? 's' : ''}
              </span>
            )}
          </span>
          <span className={`block text-[11px] leading-tight ${urgentCount > 0 ? 'text-red-400' : 'text-white/50'}`}>
            {subtitle}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {/* ── Niveau 2 : détail ── */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-2 space-y-2 rounded-3xl border border-white/[0.08] bg-black/40 p-3">
              {/* ── En-tête actions (mode interactif) ── */}
              {interactive && (
                <div className="flex items-center justify-between gap-2 px-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    {displayItems.length} produit{displayItems.length > 1 ? 's' : ''}
                  </p>
                  {!adding && (
                    <button
                      onClick={openAdd}
                      className="flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors"
                      style={{ borderColor: `${accent}55`, color: accent }}
                    >
                      <Plus className="h-3 w-3" /> Ajouter
                    </button>
                  )}
                </div>
              )}

              {/* ── Mini-formulaire d'ajout ── */}
              {adding && interactive && (
                <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
                  <input
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') void submitAdd(); }}
                    placeholder="Nom du produit (ex: Lait)"
                    maxLength={80}
                    autoFocus
                    className="min-h-[40px] w-full rounded-lg border border-white/15 bg-black/30 px-3 text-sm text-white placeholder-white/35 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FRIGO_CATEGORIES.map((c) => (
                      <button
                        key={c}
                        onClick={() => setForm((f) => ({ ...f, category: c }))}
                        className={`rounded-full border px-2 py-1 text-[10px] font-bold transition-colors ${
                          form.category === c ? 'text-white' : 'text-white/50'
                        }`}
                        style={{
                          borderColor: form.category === c ? `${accent}88` : 'rgba(255,255,255,0.12)',
                          background: form.category === c ? `${accent}26` : 'transparent',
                        }}
                      >
                        {FRIGO_CATEGORY_EMOJI[c]} {FRIGO_CATEGORY_LABELS[c].split(' ')[0]}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-white/15 bg-black/30">
                      <button
                        onClick={() => setForm((f) => ({ ...f, quantity: Math.max(1, f.quantity - 1) }))}
                        className="flex h-9 w-9 items-center justify-center text-white/60"
                        aria-label="Diminuer la quantité"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center text-sm font-bold text-white">{form.quantity}</span>
                      <button
                        onClick={() => setForm((f) => ({ ...f, quantity: Math.min(99, f.quantity + 1) }))}
                        className="flex h-9 w-9 items-center justify-center text-white/60"
                        aria-label="Augmenter la quantité"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <select
                      value={form.unit}
                      onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                      className="h-9 rounded-lg border border-white/15 bg-black/30 px-2 text-sm text-white focus:outline-none"
                    >
                      <option value="pièce">pièce</option>
                      <option value="litre">litre</option>
                      <option value="kg">kg</option>
                      <option value="paquet">paquet</option>
                    </select>
                    <span className="text-[10px] text-white/40">
                      péremption auto : +{FRIGO_EXPIRY_DAYS[form.category]} j
                    </span>
                  </div>
                  {error && <p className="text-[11px] text-red-400">{error}</p>}
                  <div className="flex gap-2">
                    <button
                      onClick={() => void submitAdd()}
                      disabled={!form.name.trim() || saving}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-bold disabled:opacity-40"
                      style={{ background: `${accent}dd`, color: '#0a0712' }}
                    >
                      {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                      Ajouter au frigo
                    </button>
                    <button
                      onClick={() => { setAdding(false); setError(null); }}
                      className="flex h-9 items-center rounded-lg border border-white/15 px-3 text-xs text-white/60"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {/* ── Produits ── */}
              {displayItems.slice(0, 6).map((item) => {
                const expiry = miniExpiryLabel(item.daysLeft);
                return (
                  <div key={`${item.id ?? item.name}-${item.expirationDate}`} className="flex items-center gap-2.5 px-1 py-1">
                    <span className="text-base" aria-hidden>
                      {FRIGO_CATEGORY_EMOJI[item.category as keyof typeof FRIGO_CATEGORY_EMOJI] ?? '📦'}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-white/85">
                      {item.name}
                      <span className="ml-1.5 text-[11px] font-normal text-white/35">
                        {item.quantity} {item.unit}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 text-[11px] font-bold ${
                        expiry.tone === 'red' ? 'text-red-400' : 'text-amber-400'
                      }`}
                    >
                      {expiry.text}
                    </span>
                    {interactive && item.id && (
                      <button
                        onClick={() => void consume(item)}
                        disabled={busyId !== null}
                        aria-label={`Marquer ${item.name} comme consommé`}
                        className="flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 text-[11px] font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-40"
                      >
                        {busyId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <>✅ Consommé</>
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
              {interactive && error && !adding && <p className="px-1 text-[11px] text-red-400">{error}</p>}

              {showSeeAll && (
                <a
                  href="/dashboard/frigo"
                  className="mt-1 flex h-10 items-center justify-center rounded-xl text-xs font-bold transition-colors"
                  style={{ color: accent, background: `${accent}1f` }}
                >
                  Voir tout le frigo →
                </a>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
