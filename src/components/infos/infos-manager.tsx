'use client';

/* ═══════════════════════════════════════════════════════════════
   INFOS MANAGER — Dashboard : réglages « Infos » du QR

   - Ville de la météo (ex: Dakar)
   - Signe de l'horoscope quotidien
   - Sources RSS actives (APS, SeneNews, France Info…)
   - Liens épinglés affichés sur l'onglet Infos du QR
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import {
  ExternalLink,
  Link2,
  Loader2,
  Newspaper,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';

interface NewsLinkItem {
  id: string;
  title: string;
  url: string;
  source?: string | null;
  isActive: boolean;
}

const SIGNS = [
  'Bélier',
  'Taureau',
  'Gémeaux',
  'Cancer',
  'Lion',
  'Vierge',
  'Balance',
  'Scorpion',
  'Sagittaire',
  'Capricorne',
  'Verseau',
  'Poissons',
];

export function InfosManager() {
  const [cityName, setCityName] = useState('');
  const [sign, setSign] = useState('');
  const [links, setLinks] = useState<NewsLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkSource, setLinkSource] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/infos');
      if (res.ok) {
        const data = await res.json();
        setCityName(data.cityName || '');
        setSign(data.horoscopeSign || '');
        setLinks(data.links || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/infos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cityName: cityName.trim(), horoscopeSign: sign || null }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data?.error || 'Enregistrement impossible');
        return;
      }
      toast.success('Réglages enregistrés ✅');
    } finally {
      setSaving(false);
    }
  };

  const addLink = async () => {
    if (!linkTitle.trim() || !linkUrl.trim()) {
      toast.error('Titre et URL requis');
      return;
    }
    const res = await fetch('/api/infos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: linkTitle.trim(),
        url: linkUrl.trim(),
        source: linkSource.trim() || null,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      toast.error(data?.error || 'Ajout impossible');
      return;
    }
    toast.success('Lien épinglé 📌');
    setLinkTitle('');
    setLinkUrl('');
    setLinkSource('');
    await load();
  };

  const deleteLink = async (id: string) => {
    const res = await fetch(`/api/infos/${id}`, { method: 'DELETE' });
    if (res.ok) {
      await load();
    } else {
      toast.error('Suppression impossible');
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-24 sm:p-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Newspaper className="h-6 w-6 text-[var(--accent-primary)]" />
            Infos & Actualités
          </h1>
          <p className="mt-1 text-sm text-[#64748b]">
            Ce que le QR affiche dans l&apos;onglet Infos : météo de votre ville, horoscope du
            jour, actualités et liens épinglés.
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

      {/* Ville + signe */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium">
              🌦️ Ville de la météo
            </label>
            <input
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              placeholder="Ex: Dakar"
              className="h-10 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:border-[var(--accent-primary)]/50 focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-[#64748b]">
              Renseignez aussi les coordonnées GPS dans les réglages de la maison pour une météo
              précise (sinon valeur par défaut).
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium">🔮 Horoscope quotidien</label>
            <select
              value={sign}
              onChange={(e) => setSign(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
            >
              <option value="">— Aucun —</option>
              {SIGNS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-[#64748b]">
              Le tirage change chaque jour automatiquement.
            </p>
          </div>
        </div>
        <button
          onClick={() => void saveSettings()}
          disabled={saving}
          className="mt-4 flex h-10 items-center gap-2 rounded-xl bg-[var(--accent-primary)]/15 px-4 text-sm font-semibold text-[var(--accent-primary)] transition-opacity disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Enregistrer
        </button>
      </div>

      {/* Liens épinglés */}
      <div className="rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Link2 className="h-4 w-4 text-[var(--accent-primary)]" />
          Liens épinglés (affichés en haut de l&apos;onglet Infos)
        </p>
        <div className="grid gap-2.5 sm:grid-cols-3">
          <input
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder="Titre (ex: Le Soleil du jour)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
          />
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="URL (https://…)"
            className="h-10 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              value={linkSource}
              onChange={(e) => setLinkSource(e.target.value)}
              placeholder="Source (option)"
              className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 text-sm focus:outline-none"
            />
            <button
              onClick={() => void addLink()}
              disabled={!linkTitle.trim() || !linkUrl.trim()}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] disabled:opacity-40"
              aria-label="Épingler le lien"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {links.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/15 p-4 text-center text-xs text-white/45">
              Aucun lien épinglé. Les actualités RSS s&apos;affichent quand même.
            </p>
          ) : (
            links.map((l, i) => (
              <motion.div
                key={l.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className="flex items-center gap-3 rounded-xl bg-white/[0.04] p-3"
              >
                <ExternalLink className="h-4 w-4 shrink-0 text-white/40" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.title}</p>
                  <p className="truncate text-[11px] text-[#64748b]">
                    {l.source ? `${l.source} — ` : ''}
                    {l.url}
                  </p>
                </div>
                <button
                  onClick={() => void deleteLink(l.id)}
                  className="rounded-lg border border-red-500/20 p-2 text-red-400 transition-colors hover:bg-red-500/10"
                  aria-label={`Supprimer ${l.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))
          )}
        </div>
      </div>

      {/* Aide sources RSS */}
      <p className="text-center text-xs text-[#64748b]">
        💡 Les sources RSS (APS, SeneNews, France Info…) se choisissent dans Paramètres →
        Actualités. Elles s&apos;affichent automatiquement sur l&apos;onglet Infos du QR.
      </p>
    </div>
  );
}
