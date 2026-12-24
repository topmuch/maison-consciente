'use client';

/* ═══════════════════════════════════════════════════════
   MODULE MENU DU JOUR — onglet autonome (extrait de la
   vue maison, v25.0). Semaine éditable midi/soir, diffusée
   dans le QR Cuisine et utilisée par Amina.
   ═══════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { UtensilsCrossed, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';

interface MenuDayEntry {
  date: string;
  label: string;
  midi: string;
  soir: string;
}

export function MenuPanel() {
  const [days, setDays] = useState<MenuDayEntry[]>([]);
  const [loadingMenu, setLoadingMenu] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // 7 prochains jours (aujourd'hui → +6) + menus existants
    const week: MenuDayEntry[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.now() + i * 86400000);
      const iso = d.toISOString().slice(0, 10);
      week.push({
        date: iso,
        label:
          i === 0
            ? `Aujourd'hui — ${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}`
            : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }),
        midi: '',
        soir: '',
      });
    }
    (async () => {
      try {
        const res = await fetch('/api/menu');
        if (res.ok) {
          const data = await res.json();
          const stored = (data.menu || {}) as Record<string, { midi?: string; soir?: string }>;
          for (const day of week) {
            day.midi = stored[day.date]?.midi ?? '';
            day.soir = stored[day.date]?.soir ?? '';
          }
        }
      } catch {
        /* chargement silencieux */
      } finally {
        setDays(week);
        setLoadingMenu(false);
      }
    })();
  }, []);

  const saveMenu = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const payload: Record<string, { midi: string; soir: string }> = {};
      for (const d of days) {
        if (d.midi.trim() || d.soir.trim()) {
          payload[d.date] = { midi: d.midi.trim(), soir: d.soir.trim() };
        }
      }
      const res = await fetch('/api/menu', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ menu: payload }),
      });
      if (res.ok) {
        toast.success('Menu enregistré — visible dans le QR Cuisine 🍽️');
      } else {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial="hidden" animate="visible">
      <Card className="rounded-2xl border-border bg-card">
        <CardContent className="p-5">
          {loadingMenu ? (
            <div className="flex items-center gap-3">
              <Loader2 className="w-5 h-5 text-primary animate-spin" />
              <span className="text-sm text-muted-foreground">Chargement du menu…</span>
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {days.map((d) => (
                  <div key={d.date} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr] sm:items-center">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{d.label}</p>
                    <input
                      value={d.midi}
                      onChange={(e) => setDays((prev) => prev.map((p) => (p.date === d.date ? { ...p, midi: e.target.value } : p)))}
                      placeholder="Midi"
                      className="w-full rounded-xl border border-border bg-black/20 px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 focus:border-cyan-500/40 focus:outline-none"
                    />
                    <input
                      value={d.soir}
                      onChange={(e) => setDays((prev) => prev.map((p) => (p.date === d.date ? { ...p, soir: e.target.value } : p)))}
                      placeholder="Soir"
                      className="w-full rounded-xl border border-border bg-black/20 px-3 py-2 text-sm text-foreground placeholder-muted-foreground/50 focus:border-cyan-500/40 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
              <button
                onClick={saveMenu}
                disabled={saving}
                className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/15 text-sm font-semibold text-cyan-400 transition-colors hover:bg-cyan-500/25 disabled:opacity-40 sm:w-auto sm:px-6"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Enregistrer le menu de la semaine
              </button>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Laissez vide un jour sans menu — la carte du QR Cuisine n&apos;affiche que les
                jours renseignés.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
