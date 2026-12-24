'use client';

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Home,
  Thermometer,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { HealthPanel } from '@/components/maison/health-panel';
import { ActivitiesPanel } from '@/components/maison/activities-panel';
import { AppsPanel } from '@/components/maison/apps-panel';
import { TasksPanel } from '@/components/maison/tasks-panel';
import { MenuPanel } from '@/components/maison/menu-panel';
import { WifiPanel } from '@/components/maison/wifi-panel';

/* ═══════════════════════════════════════════════════════
   MODULE MAISON — page dédiée du dashboard

   Regroupe les réglages « maison » autrefois éparpillés :
   • Ville / coordonnées (météo exacte — Dakar 25°C et non Paris)
   + les panels autonomes (WiFi, Menu, Santé, Activités, Tâches,
     Apps QR salon) — chacun a désormais SON onglet dédié (v25.0)
   ═══════════════════════════════════════════════════════ */

export const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.08,
      duration: 0.4,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  }),
};

/* ─── Ville du foyer (météo exacte) ─── */
function HouseholdModulesCard() {
  const [cityName, setCityName] = useState('');
  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const loadHouseholdData = useCallback(async () => {
    setLoadError(false);
    try {
      // Ville du foyer (météo) — renvoyée sous `settings.cityName` (+ coordonnées)
      const res2 = await fetch('/api/household/settings');
      if (res2.ok) {
        const data2 = await res2.json();
        const st = (data2.settings || data2) as {
          cityName?: string | null;
          coordinates?: { lat?: number; lon?: number } | null;
        };
        if (st.cityName) setCityName(st.cityName);
        if (st.coordinates && typeof st.coordinates.lat === 'number') {
          setLat(String(st.coordinates.lat));
          setLon(String(st.coordinates.lon));
        }
      }
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    loadHouseholdData();
  }, [loadHouseholdData]);

  const saveCity = async () => {
    if (!cityName.trim() || saving) return;
    setSaving(true);
    try {
      const hasCoords = lat.trim() && lon.trim();
      const res = await fetch('/api/household/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cityName: cityName.trim(),
          coordinates: hasCoords
            ? { lat: parseFloat(lat), lon: parseFloat(lon) }
            : null,
        }),
      });
      if (res.ok) {
        toast.success('Ville enregistrée — la météo des QR correspond à votre lieu');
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
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.15}>
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
        <Thermometer className="w-4 h-4" />
        Ville du foyer (météo exacte)
      </h2>
      {loadError && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3">
          <p className="text-sm text-rose-400">
            Impossible de charger la ville — vérifiez votre connexion.
          </p>
          <button
            onClick={loadHouseholdData}
            className="shrink-0 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/15"
          >
            Réessayer
          </button>
        </div>
      )}
      <Card className="rounded-2xl border-border bg-card">
        <CardContent className="p-5">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 flex items-center justify-center">
              <Thermometer className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">Ville du foyer (météo)</p>
              <p className="text-[11px] text-muted-foreground">Corrige la météo affichée sur tous les QR (ex: Dakar)</p>
            </div>
          </div>
          <div className="space-y-2.5">
            <input
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              placeholder="Ville (ex: Dakar)"
              className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <input
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="Latitude (opt.)"
                inputMode="decimal"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
              />
              <input
                value={lon}
                onChange={(e) => setLon(e.target.value)}
                placeholder="Longitude (opt.)"
                inputMode="decimal"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-amber-500/40"
              />
            </div>
            <button
              onClick={saveCity}
              disabled={!cityName.trim() || saving}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 text-sm font-semibold text-amber-400 transition-colors hover:bg-amber-500/25 disabled:opacity-40"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Enregistrer la ville
            </button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════
   PAGE — MODULE MAISON
   ═══════════════════════════════════════════════════════ */

export function MaisonModules() {
  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex items-center gap-4"
      >
        <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
          <Home className="w-6 h-6 text-cyan-400" />
        </div>
        <div>
          <h1 className="text-2xl font-serif font-bold text-foreground">
            Menu du jour, WiFi &amp; maison
          </h1>
          <p className="text-sm text-muted-foreground">
            Menu de la semaine, WiFi du foyer, ville (météo), Santé &amp; Activités — diffusés sur vos QR codes
          </p>
        </div>
      </motion.div>

      {/* Wi-Fi du foyer (module autonome) */}
      <WifiPanel />

      {/* Ville du foyer (météo exacte) */}
      <HouseholdModulesCard />

      {/* Menu de la semaine (QR Cuisine) — module autonome */}
      <MenuPanel />

      {/* ── Santé & rappels (déplacé des Paramètres — visible dans le QR Salon) ── */}
      <div id="module-sante">
        <HealthPanel />
      </div>

      {/* ── Activités & sorties (déplacé des Paramètres — visible dans le QR Salon) ── */}
      <div id="module-activites">
        <ActivitiesPanel />
      </div>

      {/* ── Tâches familiales « Je prends / Fait » (QR cuisine) ── */}
      <TasksPanel />

      {/* ── Apps du QR salon (grosses tuiles Netflix/TikTok/Spotify… configurables) ── */}
      <AppsPanel />
    </div>
  );
}
