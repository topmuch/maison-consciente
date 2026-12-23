'use client';

/* ═══════════════════════════════════════════════════════════════
   FRIGO — CARTE COMPACTE (résumé)

   Utilisée sur :
   • le QR personnel (/m/<token>) — résumé des produits qui expirent
     bientôt + lien « Voir tout » vers /dashboard/frigo
   • le portail QR Cuisine (liste des produits à surveiller sur
     l'écran de la cuisine)
   Données fournies par le parent (scan-zones / api scan) — la carte
   ne fetch rien elle-même.
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, Snowflake } from 'lucide-react';
import { FRIGO_CATEGORY_EMOJI, type FrigoItemDTO } from '@/lib/frigo';

export interface FrigoMiniItem {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  expirationDate: string;
  daysLeft: number;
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
}: {
  items: FrigoMiniItem[];
  /** Couleur d'accent de la zone (portails) */
  accent?: string;
  delay?: number;
  /** Bouton « Voir tout » → /dashboard/frigo (QR personnel) */
  showSeeAll?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (items.length === 0) return null;

  const urgentCount = items.filter((i) => i.daysLeft <= 0).length;
  const soonCount = items.filter((i) => i.daysLeft > 0 && i.daysLeft <= 3).length;
  const subtitle =
    urgentCount > 0
      ? `${urgentCount + soonCount} produit${urgentCount + soonCount > 1 ? 's' : ''} à consommer`
      : `${items.length} produit${items.length > 1 ? 's' : ''} à surveiller`;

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
              {items.slice(0, 6).map((item) => {
                const expiry = miniExpiryLabel(item.daysLeft);
                return (
                  <div key={`${item.name}-${item.expirationDate}`} className="flex items-center gap-2.5 px-1 py-1">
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
                  </div>
                );
              })}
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

/** Convertit un DTO complet en résumé mini */
export function toMiniItems(items: FrigoItemDTO[]): FrigoMiniItem[] {
  return items
    .filter((i) => !i.consumed && i.daysLeft <= 3)
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .map((i) => ({
      name: i.name,
      category: i.category,
      quantity: i.quantity,
      unit: i.unit,
      expirationDate: i.expirationDate,
      daysLeft: i.daysLeft,
    }));
}
