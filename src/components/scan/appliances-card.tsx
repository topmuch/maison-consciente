'use client';

/* ═══════════════════════════════════════════════════════════════
   APPLIANCES CARD — « Appareil / Garantie » du QR salon (Vie pratique)

   Fiches des appareils du foyer : date d'achat, numéro de série,
   contact SAV cliquable (tel:) et fin de garantie avec ALERTE :
   • badge orange → garantie qui expire dans moins de 30 jours
   • badge rouge  → garantie expirée
   ═══════════════════════════════════════════════════════════════ */

import { motion } from 'framer-motion';
import { Phone, ShieldCheck, ShieldAlert, ShieldX } from 'lucide-react';

export interface ApplianceItem {
  id: string;
  name: string;
  brand: string | null;
  purchaseDate: string | null;
  serialNumber: string | null;
  savName: string | null;
  savPhone: string | null;
  warrantyEnd: string | null;
  notes: string | null;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** État de la garantie : ok / bientôt (≤ 30 j) / expirée / inconnue. */
function warrantyState(warrantyEnd: string | null): {
  key: 'ok' | 'soon' | 'expired' | 'none';
  label: string;
  days: number | null;
} {
  if (!warrantyEnd) return { key: 'none', label: 'Garantie non renseignée', days: null };
  const end = new Date(warrantyEnd);
  if (isNaN(end.getTime())) return { key: 'none', label: 'Garantie non renseignée', days: null };
  const days = Math.ceil((end.getTime() - Date.now()) / 86400000);
  if (days < 0) return { key: 'expired', label: 'Garantie expirée', days };
  if (days <= 30) return { key: 'soon', label: `Expire dans ${days} j`, days };
  return { key: 'ok', label: `Garantie jusqu'au ${fmtDate(warrantyEnd)}`, days };
}

const BADGE: Record<string, { cls: string; icon: React.ReactNode }> = {
  ok: { cls: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
  soon: { cls: 'border-amber-400/50 bg-amber-500/15 text-amber-300', icon: <ShieldAlert className="h-3.5 w-3.5" /> },
  expired: { cls: 'border-red-400/50 bg-red-500/15 text-red-300', icon: <ShieldX className="h-3.5 w-3.5" /> },
  none: { cls: 'border-white/15 bg-white/[0.06] text-white/50', icon: <ShieldCheck className="h-3.5 w-3.5" /> },
};

export function AppliancesCard({
  appliances,
  accent,
  delay = 0,
}: {
  appliances: ApplianceItem[];
  accent: string;
  delay?: number;
}) {
  if (appliances.length === 0) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-6 text-center">
        <p className="text-sm text-white/60">Aucun appareil enregistré.</p>
        <p className="mt-1 text-xs text-white/40">
          Ajoutez vos appareils et garanties depuis le dashboard — Vie pratique, onglet Garanties.
        </p>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
      className="space-y-2.5"
    >
      {appliances.map((a) => {
        const w = warrantyState(a.warrantyEnd);
        const badge = BADGE[w.key];
        return (
          <motion.div
            key={a.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-3xl border border-white/10 bg-white/[0.05] p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-white">
                  {a.name}
                  {a.brand ? <span className="font-medium text-white/50"> · {a.brand}</span> : null}
                </p>
                <p className="mt-0.5 text-[11px] text-white/50">
                  Acheté{a.purchaseDate ? ` le ${fmtDate(a.purchaseDate)}` : ' — date inconnue'}
                  {a.serialNumber ? ` · S/N ${a.serialNumber}` : ''}
                </p>
              </div>
              <span
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold ${badge.cls}`}
              >
                {badge.icon}
                {w.key === 'ok' || w.key === 'none' ? (w.key === 'ok' ? 'Sous garantie' : w.label) : w.label}
              </span>
            </div>

            {a.savName || a.savPhone ? (
              <div className="mt-3 flex items-center gap-2">
                {a.savPhone ? (
                  <a
                    href={`tel:${a.savPhone.replace(/\s+/g, '')}`}
                    className="flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors"
                    style={{ borderColor: `${accent}66`, color: accent, background: `${accent}14` }}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    {a.savName ? `SAV ${a.savName}` : 'Contacter le SAV'} · {a.savPhone}
                  </a>
                ) : (
                  <p className="text-[11px] text-white/60">SAV : {a.savName}</p>
                )}
              </div>
            ) : null}

            {a.notes ? (
              <p className="mt-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[11px] leading-relaxed text-white/60">
                {a.notes}
              </p>
            ) : null}
          </motion.div>
        );
      })}
    </motion.div>
  );
}
