'use client';

/* ═══════════════════════════════════════════════════════════════
   RADIO MANAGER — Dashboard : stations de radio en direct

   - Liste des stations (nom, flux, genre, zones, active)
   - Ajout / modification / suppression
   - Bouton « Radios sénégalaises » : pré-remplit les flux
     vérifiés (RFM, Sud FM, Zik FM…)
   - Association multi-zones : la station s'affiche sur le QR
     des zones choisies (aucune zone = toutes les zones)
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  Loader2,
  Plus,
  Radio as RadioIcon,
  RefreshCw,
  Trash2,
  Zap,
} from 'lucide-react';

interface Station {
  id: string;
  name: string;
  streamUrl: string;
  logoUrl?: string | null;
  genre?: string | null;
  isActive: boolean;
  zoneIds: string[];
}

interface ZoneLite {
  id: string;
  name: string;
}

interface DefaultStation {
  name: string;
  streamUrl: string;
  genre: string;
}

const GENRES = ['Info', 'Musique', 'Généraliste', 'Religieux'];

export function RadioManager() {
  const [stations, setStations] = useState<Station[]>([]);
  const [zones, setZones] = useState<ZoneLite[]>([]);
  const [defaults, setDefaults] = useState<DefaultStation[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Formulaire d'ajout
  const [name, setName] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [genre, setGenre] = useState('Info');
  const [zoneIds, setZoneIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [radioRes, zoneRes] = await Promise.all([
        fetch('/api/radio'),
        fetch('/api/zones'),
      ]);
      if (radioRes.ok) {
        const data = await radioRes.json();
        setStations(data.stations || []);
        setDefaults(data.defaults || []);
      }
      if (zoneRes.ok) {
        const data = await zoneRes.json();
        setZones(
          (data.zones || []).map((z: { id: string; name: string }) => ({
            id: z.id,
            name: z.name,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const addStation = async (payload?: { name: string; streamUrl: string; genre: string }) => {
    const body = payload ?? { name: name.trim(), streamUrl: streamUrl.trim(), genre };
    if (!body.name || !body.streamUrl) {
      toast.error('Nom et URL du flux requis');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/radio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload ? { ...payload, zoneIds } : { ...body, zoneIds }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Ajout impossible');
        return;
      }
      toast.success(`${body.name} ajoutée 📻`);
      setName('');
      setStreamUrl('');
      setZoneIds([]);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const patchStation = async (id: string, patch: Partial<Station>) => {
    const res = await fetch(`/api/radio/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await load();
    } else {
      toast.error('Modification impossible');
    }
  };

  const deleteStation = async (id: string, stationName: string) => {
    if (!confirm(`Supprimer « ${stationName} » ?`)) return;
    const res = await fetch(`/api/radio/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Station supprimée');
      await load();
    } else {
      toast.error('Suppression impossible');
    }
  };

  const toggleZone = (id: string, zoneId: string) => {
    const station = stations.find((s) => s.id === id);
    if (!station) return;
    const next = station.zoneIds.includes(zoneId)
      ? station.zoneIds.filter((z) => z !== zoneId)
      : [...station.zoneIds, zoneId];
    void patchStation(id, { zoneIds: next });
  };

  const zoneName = (zoneId: string) => zones.find((z) => z.id === zoneId)?.name || 'Zone';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-24 sm:p-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <RadioIcon className="h-6 w-6 text-[var(--accent-primary)]" />
            Radio en direct
          </h1>
          <p className="mt-1 text-sm text-[#64748b]">
            Stations jouables depuis les QR codes (onglet Divertissement). Flux audio intégrés à la
            page — les visiteurs écoutent sans quitter l&apos;application.
          </p>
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
        <p className="mb-3 text-sm font-semibold">Ajouter une station</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom (ex: RFM)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:border-[var(--accent-primary)]/50 focus:outline-none"
          />
          <input
            value={streamUrl}
            onChange={(e) => setStreamUrl(e.target.value)}
            placeholder="URL du flux (https://…)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:border-[var(--accent-primary)]/50 focus:outline-none"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
          >
            {GENRES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <button
            onClick={() => void addStation()}
            disabled={saving || !name.trim() || !streamUrl.trim()}
            className="flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)]/15 px-4 text-sm font-semibold text-[var(--accent-primary)] transition-opacity disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Ajouter
          </button>
        </div>
        {zones.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-xs text-[#64748b]">
              Zones (aucune sélection = toutes les pièces)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {zones.map((z) => {
                const on = zoneIds.includes(z.id);
                return (
                  <button
                    key={z.id}
                    onClick={() =>
                      setZoneIds((prev) =>
                        prev.includes(z.id) ? prev.filter((x) => x !== z.id) : [...prev, z.id]
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      on
                        ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                        : 'border-white/10 text-white/60 hover:bg-white/5'
                    }`}
                  >
                    {z.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Radios sénégalaises prévérifiées */}
      {defaults.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
          <p className="mb-1 text-sm font-semibold">🇸🇳 Radios sénégalaises — flux vérifiés</p>
          <p className="mb-3 text-xs text-[#64748b]">
            Un clic pour pré-remplir le formulaire (nom + flux testé), puis « Ajouter ».
          </p>
          <div className="flex flex-wrap gap-1.5">
            {defaults.map((s) => (
              <button
                key={s.streamUrl}
                onClick={() => {
                  setName(s.name);
                  setStreamUrl(s.streamUrl);
                  setGenre(s.genre);
                  toast.info(`« ${s.name} » prêt — cliquez sur Ajouter`);
                }}
                className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-xs text-white/70 transition-colors hover:bg-white/5"
              >
                <Zap className="h-3 w-3 text-[var(--accent-primary)]" />
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Liste des stations */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-primary)]" />
        </div>
      ) : stations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center">
          <RadioIcon className="mx-auto mb-3 h-8 w-8 text-white/30" />
          <p className="text-sm text-white/60">
            Aucune station. Ajoutez vos radios préférées ci-dessus.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {stations.map((s, i) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
              className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.name}</p>
                  <p className="truncate text-xs text-[#64748b]">{s.streamUrl}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {s.genre && (
                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/60">
                        {s.genre}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        s.isActive
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-white/[0.06] text-white/40'
                      }`}
                    >
                      {s.isActive ? 'Active' : 'En pause'}
                    </span>
                    <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/60">
                      {s.zoneIds.length === 0
                        ? 'Toutes les zones'
                        : s.zoneIds.map(zoneName).join(', ')}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => void patchStation(s.id, { isActive: !s.isActive })}
                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs transition-colors hover:bg-white/5"
                  >
                    {s.isActive ? 'Pause' : 'Activer'}
                  </button>
                  <button
                    onClick={() => void deleteStation(s.id, s.name)}
                    className="rounded-lg border border-red-500/20 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                    aria-label={`Supprimer ${s.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {/* Zones par station */}
              {zones.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/[0.06] pt-3">
                  {zones.map((z) => {
                    const on = s.zoneIds.includes(z.id);
                    return (
                      <button
                        key={z.id}
                        onClick={() => toggleZone(s.id, z.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                          on
                            ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]'
                            : 'border-white/10 text-white/45 hover:bg-white/5'
                        }`}
                      >
                        {on ? '✓ ' : ''}
                        {z.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
