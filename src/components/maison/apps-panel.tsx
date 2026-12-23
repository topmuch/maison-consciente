'use client';

/* ═══════════════════════════════════════════════════════════════
   APPS PANEL — Module maison → « Apps du QR salon »

   Le foyer personnalise les grandes tuiles affichées dans le QR
   salon (onglet Apps) : nom, lien profond de l'appli, site web de
   secours, couleur. Liste par défaut pré-remplie (Netflix, TikTok,
   Spotify, Prime Video, YouTube, Facebook, Instagram, WhatsApp,
   Telegram, Google).
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AppWindow, GripVertical, Loader2, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { DEFAULT_APP_SHORTCUTS, type AppShortcut } from '@/lib/apps-shortcuts';
import { fadeUp } from '@/components/maison/maison-modules';

interface EditableApp extends AppShortcut {
  /** Marqueur d'ordre local (drag simple = boutons haut/bas) */
  _key: string;
}

let keySeq = 0;
const nextKey = () => `app-${++keySeq}-${Date.now()}`;

function toEditable(list: AppShortcut[]): EditableApp[] {
  keySeq = 0;
  return list.map((a) => ({ ...a, _key: nextKey() }));
}

export function AppsPanel() {
  const [apps, setApps] = useState<EditableApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/apps-shortcuts');
        if (res.ok) {
          const data = await res.json();
          setApps(toEditable(Array.isArray(data.apps) ? data.apps : DEFAULT_APP_SHORTCUTS));
        } else {
          setApps(toEditable(DEFAULT_APP_SHORTCUTS));
        }
      } catch {
        setApps(toEditable(DEFAULT_APP_SHORTCUTS));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const update = (key: string, patch: Partial<EditableApp>) => {
    setApps((prev) => prev.map((a) => (a._key === key ? { ...a, ...patch } : a)));
  };

  const remove = (key: string) => setApps((prev) => prev.filter((a) => a._key !== key));

  const add = () => {
    setApps((prev) => [
      ...prev,
      { id: `app-${Date.now()}`, name: '', scheme: '', fallbackUrl: 'https://', color: '#6366f1', imageUrl: '', _key: nextKey() },
    ]);
  };

  const move = (key: string, dir: -1 | 1) => {
    setApps((prev) => {
      const idx = prev.findIndex((a) => a._key === key);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const save = async () => {
    const valid = apps.filter((a) => a.name.trim() && /^https?:\/\//.test(a.fallbackUrl.trim()));
    if (valid.length !== apps.length) {
      toast.error('Chaque appli a besoin d’un nom et d’une URL valide (https://…)');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/apps-shortcuts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apps: valid.map((a) => ({
            id: a.id,
            name: a.name.trim(),
            scheme: (a.scheme || '').trim(),
            fallbackUrl: a.fallbackUrl.trim(),
            color: a.color,
            imageUrl: (a.imageUrl || '').trim(),
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        toast.success('Apps enregistrées — visibles sur le QR Salon, sous « Diffuser sur TV »');
      } else {
        toast.error(data?.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setApps(toEditable(DEFAULT_APP_SHORTCUTS));
    toast.info('Liste par défaut restaurée — cliquez sur Enregistrer pour l’appliquer');
  };

  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible" custom={0.42}>
      <Card className="rounded-2xl border-border bg-card">
        <CardContent className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-violet-500/10 flex items-center justify-center">
                <AppWindow className="w-5 h-5 text-violet-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Apps du QR salon</p>
                <p className="text-[11px] text-muted-foreground">
                  Tuiles affichées directement sous « Diffuser sur TV » — logo, couleur et liens personnalisables
                </p>
              </div>
            </div>
            <button
              onClick={reset}
              className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/40"
            >
              <RotateCcw className="w-3 h-3" /> Réinitialiser
            </button>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-2.5">
              {apps.map((a, i) => (
                <div
                  key={a._key}
                  className="flex items-center gap-2 rounded-xl border border-border bg-black/10 p-2"
                >
                  <div className="flex flex-col items-center gap-0.5 px-0.5">
                    <button
                      onClick={() => move(a._key, -1)}
                      disabled={i === 0}
                      aria-label="Monter"
                      className="text-muted-foreground/60 hover:text-foreground disabled:opacity-20 text-[9px]"
                    >
                      ▲
                    </button>
                    <GripVertical className="w-3 h-3 text-muted-foreground/40" />
                    <button
                      onClick={() => move(a._key, 1)}
                      disabled={i === apps.length - 1}
                      aria-label="Descendre"
                      className="text-muted-foreground/60 hover:text-foreground disabled:opacity-20 text-[9px]"
                    >
                      ▼
                    </button>
                  </div>
                  <input
                    value={a.color}
                    onChange={(e) => update(a._key, { color: e.target.value })}
                    aria-label="Couleur"
                    className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-border bg-black/20 p-1"
                    type="color"
                  />
                  {/* Aperçu du logo si une URL image valide est renseignée */}
                  {(a.imageUrl || '').trim().startsWith('http') ? (
                    <img
                      src={(a.imageUrl || '').trim()}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-lg border border-border object-cover"
                    />
                  ) : null}
                  <input
                    value={a.name}
                    onChange={(e) => update(a._key, { name: e.target.value })}
                    placeholder="Nom (ex: Netflix)"
                    className="w-28 shrink-0 rounded-lg border border-border bg-black/20 px-2.5 py-2 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-violet-500/40"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      value={a.scheme}
                      onChange={(e) => update(a._key, { scheme: e.target.value })}
                      placeholder="Lien appli (ex: nflx://) — optionnel"
                      className="w-full rounded-lg border border-border bg-black/20 px-2.5 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-violet-500/40"
                    />
                    <input
                      value={a.fallbackUrl}
                      onChange={(e) => update(a._key, { fallbackUrl: e.target.value })}
                      placeholder="Site web (ex: https://www.netflix.com)"
                      className="w-full rounded-lg border border-border bg-black/20 px-2.5 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-violet-500/40"
                    />
                    <input
                      value={a.imageUrl ?? ''}
                      onChange={(e) => update(a._key, { imageUrl: e.target.value })}
                      placeholder="URL image/logo (ex: https://…/logo.png) — optionnel"
                      className="w-full rounded-lg border border-border bg-black/20 px-2.5 py-1.5 text-xs text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-violet-500/40"
                    />
                  </div>
                  <button
                    onClick={() => remove(a._key)}
                    aria-label={`Supprimer ${a.name || 'cette appli'}`}
                    className="shrink-0 rounded-lg p-2 text-red-400/80 transition-colors hover:bg-red-500/10 hover:text-red-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}

              <div className="flex gap-2 pt-1">
                <button
                  onClick={add}
                  className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:bg-muted/30"
                >
                  <Plus className="w-4 h-4" /> Ajouter une appli
                </button>
                <button
                  onClick={save}
                  disabled={saving}
                  className="flex h-10 items-center justify-center gap-2 rounded-xl bg-violet-500/15 px-5 text-sm font-semibold text-violet-400 transition-colors hover:bg-violet-500/25 disabled:opacity-40"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Enregistrer
                </button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  );
}
