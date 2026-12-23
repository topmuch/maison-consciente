'use client';

/* ═══════════════════════════════════════════════════════════════
   LIFE WIDGETS — Vie pratique sur les QR des pièces

   • LifePlacesCard    → QR salon, onglet « Adresses »
                         (restaurants, pharmacies, livraison, taxi)
   • RepairTipsCard    → QR salon, onglet « Dépannage »
                         (2-3 manipulations avant le technicien)
   • RoomTasksCard     → QR chambres (toute pièce) : checklist ménage
                         avec « fait le … » (POST /api/portal-life)
   • ShopFavoritesCard → QR cuisine : boutons rapides « il manque … »
                         + bandeau produits qui périment bientôt
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Check,
  ChevronDown,
  Clock,
  Loader2,
  MapPin,
  Phone,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { Shell } from './portal-widgets';

/* ── Types (miroirs du payload /api/scan → life) ── */
export interface ProxPlaceData {
  id: string;
  name: string;
  category: string;
  address: string | null;
  phone: string | null;
  hours: string | null;
  note: string | null;
}
export interface RepairTipData {
  id: string;
  problem: string;
  steps: string;
  category: string;
}
export interface RoomTaskData {
  id: string;
  zoneId: string | null;
  zoneName: string;
  title: string;
  frequency: string;
  customDays: number | null;
  lastDoneAt: string | null;
}
export interface ShoppingFavData {
  id: string;
  name: string;
  unit: string;
  category: string;
}
export interface ExpiringProductData {
  id: string;
  name: string;
  expiresAt: string | null;
  unit: string;
}

const PLACE_CAT_EMOJI: Record<string, string> = {
  restaurant: '🍽️',
  pharmacie: '💊',
  livraison: '🛵',
  taxi: '🚕',
  'supermarché': '🛒',
  autre: '📍',
};
const PLACE_CAT_ORDER = ['restaurant', 'pharmacie', 'livraison', 'taxi', 'supermarché', 'autre'];
const TIP_CAT_EMOJI: Record<string, string> = {
  tv: '📺',
  wifi: '📶',
  courant: '⚡',
  eau: '💧',
  clim: '❄️',
  autre: '🔧',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/* ═════════ ADRESSES — bonnes adresses à proximité ═════════ */
export function LifePlacesCard({
  accent,
  places,
  delay,
}: {
  accent: string;
  places: ProxPlaceData[];
  delay?: number;
}) {
  if (!places.length) {
    return (
      <Shell label="Bonnes adresses" icon={MapPin} accent={accent} delay={delay}>
        <p className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-white/45">
          Le foyer n&apos;a pas encore partagé ses bonnes adresses.
        </p>
      </Shell>
    );
  }
  return (
    <Shell label="Bonnes adresses" icon={MapPin} accent={accent} delay={delay}>
      <p className="mb-3 text-[11px] text-white/45">
        Les adresses de confiance de la maison — touchez le numéro pour appeler.
      </p>
      <div className="flex flex-col gap-3">
        {PLACE_CAT_ORDER.map((cat) => {
          const group = places.filter((p) => p.category === cat);
          if (group.length === 0) return null;
          return (
            <div key={cat}>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40">
                {PLACE_CAT_EMOJI[cat] ?? '📍'} {cat}
              </p>
              <div className="flex flex-col gap-2">
                {group.map((p) => (
                  <motion.div
                    key={p.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3"
                  >
                    <p className="text-sm font-bold text-white">{p.name}</p>
                    {p.address && <p className="text-[11px] text-white/50">📍 {p.address}</p>}
                    {p.hours && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-white/40">
                        <Clock className="h-3 w-3" /> {p.hours}
                      </p>
                    )}
                    {p.note && <p className="mt-0.5 text-[11px] italic text-teal-300/70">{p.note}</p>}
                    {p.phone && (
                      <a
                        href={`tel:${p.phone}`}
                        className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-teal-500/15 px-2.5 py-1.5 text-[11px] font-bold text-teal-300 transition-colors hover:bg-teal-500/25"
                      >
                        <Phone className="h-3 w-3" /> {p.phone}
                      </a>
                    )}
                  </motion.div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

/* ═════════ DÉPANNAGE EXPRESS — FAQ avant le technicien ═════════ */
export function RepairTipsCard({
  accent,
  tips,
  delay,
}: {
  accent: string;
  tips: RepairTipData[];
  delay?: number;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!tips.length) {
    return (
      <Shell label="Dépannage express" icon={TriangleAlert} accent={accent} delay={delay}>
        <p className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-white/45">
          Pas encore de fiches dépannage — demandez au foyer de les remplir.
        </p>
      </Shell>
    );
  }
  return (
    <Shell label="Dépannage express" icon={TriangleAlert} accent={accent} delay={delay}>
      <p className="mb-3 text-[11px] text-white/45">
        Un problème courant ? Essayez ces manipulations rapides avant d&apos;appeler un technicien.
      </p>
      <div className="flex flex-col gap-2">
        {tips.map((t) => {
          const open = openId === t.id;
          return (
            <div key={t.id} className="overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.04]">
              <button
                onClick={() => setOpenId(open ? null : t.id)}
                className="flex w-full items-center justify-between gap-2 p-3 text-left"
                aria-expanded={open}
              >
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-white">
                  {TIP_CAT_EMOJI[t.category] ?? '🔧'} {t.problem}
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-white/40 transition-transform ${open ? 'rotate-180' : ''}`}
                />
              </button>
              {open && (
                <ol className="border-t border-white/[0.06] px-3 py-2.5">
                  {t.steps.split('\n').filter(Boolean).map((step, i) => (
                    <li key={i} className="flex gap-2.5 py-1 text-[13px] leading-relaxed text-white/75">
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                        style={{ background: `${accent}26`, color: accent }}
                      >
                        {i + 1}
                      </span>
                      {step}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

/* ═════════ CHECKLIST MÉNAGE — « fait le … » (QR chambres) ═════════ */
export function RoomTasksCard({
  accent,
  tasks,
  zoneId,
  zoneName,
  zoneSlug,
  delay,
}: {
  accent: string;
  tasks: RoomTaskData[];
  zoneId: string;
  zoneName: string;
  zoneSlug: string;
  delay?: number;
}) {
  // Tâches de CETTE pièce : rattachement par zoneId, sinon par nom
  const mine = tasks.filter(
    (t) => t.zoneId === zoneId || t.zoneName.toLowerCase() === zoneName.toLowerCase(),
  );
  const [local, setLocal] = useState<RoomTaskData[]>(mine);
  const [savingId, setSavingId] = useState<string | null>(null);

  const markDone = async (id: string) => {
    setSavingId(id);
    setLocal((prev) =>
      prev.map((t) => (t.id === id ? { ...t, lastDoneAt: new Date().toISOString() } : t)),
    );
    try {
      const res = await fetch('/api/portal-life', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'done-task', zoneSlug, taskId: id }),
      });
      if (!res.ok) throw new Error('failed');
    } catch {
      setLocal((prev) =>
        prev.map((t) => (t.id === id ? { ...t, lastDoneAt: null } : t)),
      );
      toast.error('Enregistrement impossible — réessayez');
    } finally {
      setSavingId(null);
    }
  };

  if (mine.length === 0) return null;

  return (
    <Shell label="Ménage & rangement" icon={Check} accent={accent} delay={delay}>
      <p className="mb-3 text-[11px] text-white/45">
        Checklist de la pièce — touchez « Fait » après avoir rangé, l&apos;historique garde la date.
      </p>
      <div className="flex flex-col gap-2">
        {local.map((t) => {
          const freqLabel =
            t.frequency === 'daily'
              ? 'quotidien'
              : t.frequency === 'weekly'
                ? 'hebdo'
                : t.customDays
                  ? `tous les ${t.customDays} j`
                  : 'ponctuel';
          return (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{t.title}</p>
                <p className="text-[11px] text-white/45">
                  {freqLabel}
                  {t.lastDoneAt ? ` · fait le ${fmtDate(t.lastDoneAt)}` : ' · jamais fait'}
                </p>
              </div>
              <button
                onClick={() => void markDone(t.id)}
                disabled={savingId === t.id}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 text-[11px] font-bold text-emerald-300 transition-colors hover:bg-emerald-500/30 disabled:opacity-50"
              >
                {savingId === t.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Fait
              </button>
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

/* ═════════ COURSES RAPIDES — favoris + péremption (QR cuisine) ═════════ */
export function ShopFavoritesCard({
  accent,
  favorites,
  expiring,
  zoneSlug,
  delay,
}: {
  accent: string;
  favorites: ShoppingFavData[];
  expiring: ExpiringProductData[];
  zoneSlug: string;
  delay?: number;
}) {
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const quickAdd = async (fav: ShoppingFavData) => {
    setBusyId(fav.id);
    try {
      const res = await fetch('/api/portal-life', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'quick-add',
          zoneSlug,
          name: fav.name,
          unit: fav.unit,
          category: fav.category,
        }),
      });
      if (!res.ok) throw new Error('failed');
      setAdded((prev) => ({ ...prev, [fav.id]: true }));
      toast.success(`« ${fav.name} » ajouté à la liste de courses 🛒`);
    } catch {
      toast.error('Ajout impossible — réessayez');
    } finally {
      setBusyId(null);
    }
  };

  if (!favorites.length && !expiring.length) return null;

  return (
    <Shell label="Il manque…" icon={Plus} accent={accent} delay={delay}>
      {favorites.length > 0 && (
        <>
          <p className="mb-3 text-[11px] text-white/45">
            Un tap et l&apos;article arrive dans la liste de courses de la maison.
          </p>
          <div className="flex flex-wrap gap-2">
            {favorites.map((f) => (
              <motion.button
                key={f.id}
                whileTap={{ scale: 0.94 }}
                onClick={() => void quickAdd(f)}
                disabled={busyId === f.id || added[f.id]}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-2xl px-4 text-sm font-bold transition-colors ${
                  added[f.id]
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'border border-white/10 bg-white/[0.06] text-white/85 hover:bg-white/[0.12]'
                }`}
              >
                {busyId === f.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : added[f.id] ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {f.name}
              </motion.button>
            ))}
          </div>
        </>
      )}

      {expiring.length > 0 && (
        <div className="mt-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
            <TriangleAlert className="h-3.5 w-3.5" /> À consommer vite (péremption ≤ 3 jours)
          </p>
          <div className="flex flex-col gap-1">
            {expiring.map((p) => (
              <p key={p.id} className="flex items-center justify-between text-[12px] text-white/70">
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 text-amber-300/80">{fmtDate(p.expiresAt)}</span>
              </p>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}
