"use client";

/* ═════════════════════════════════════════════════════════
   MAISON CONSCIENTE — Dashboard Widget Configuration Page

   Liste UNIQUE des widgets du portail (QR + tablette) :
   ce qui est activé ici s'affiche sur le QR de chaque pièce
   ET sur la tablette (/display), qui rendent le même portail.

   - Activation/désactivation par widget
   - Boutons « Tout activer » / « Tout désactiver »
   - Sauvegarde dans Household.displayConfig.dashboardWidgets
     = [{ id, type: clé du portail, enabled, order }]
     (les anciennes clés kiosque tablette sont relues et
      converties : weather/news/messages, emergency → sos)

   Protected route (requires authentication via dashboard layout).
   ═════════════════════════════════════════════════════════ */

import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import {
  Save,
  Loader2,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
  Info,
  LayoutGrid,
} from "lucide-react";
import { PORTAL_WIDGETS } from "@/lib/widget-types";

/* ─── Main Page ─── */

interface SavedWidget {
  id?: string;
  type?: string;
  enabled?: boolean;
  order?: number;
}

/* Anciennes clés kiosque tablette qui correspondent à un widget du portail */
const LEGACY_SAME: Record<string, string> = {
  weather: "weather",
  news: "news",
  messages: "messages",
  emergency: "sos",
};

export default function DashboardWidgetsPage() {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [hasLegacy, setHasLegacy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ─── Fetch saved config ─── */
  const fetchWidgets = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/dashboard/widgets");
      if (!res.ok) {
        setError("Erreur lors du chargement de la configuration");
        return;
      }
      const data = await res.json();

      // État sauvegardé par type (anciennes clés kiosque incluses)
      const savedList: SavedWidget[] = Array.isArray(data.widgets)
        ? data.widgets
        : [];
      // Sans configuration sauvegardée, l'API renvoie des défauts kiosque :
      // on ne les traite pas comme une ancienne config à convertir.
      const hasSaved = Boolean(data.hasSavedConfig);
      const savedByType = new Map<string, boolean>();
      if (hasSaved) {
        for (const w of savedList) {
          if (w?.type && typeof w.enabled === "boolean") {
            savedByType.set(w.type, w.enabled);
          }
        }
      }

      // État initial pour chaque widget du portail :
      // 1. valeur sauvegardée avec la même clé ;
      // 2. sinon valeur héritée d'une ancienne clé kiosque (emergency → sos…) ;
      // 3. sinon activé par défaut.
      const next: Record<string, boolean> = {};
      let legacy = false;
      for (const meta of PORTAL_WIDGETS) {
        if (savedByType.has(meta.key)) {
          next[meta.key] = savedByType.get(meta.key) as boolean;
        } else {
          const oldKey = Object.values(LEGACY_SAME).includes(meta.key)
            ? Object.entries(LEGACY_SAME).find(
                ([, portalKey]) => portalKey === meta.key,
              )?.[0]
            : undefined;
          if (oldKey && savedByType.has(oldKey)) {
            next[meta.key] = savedByType.get(oldKey) as boolean;
            legacy = true;
          } else {
            next[meta.key] = true;
          }
        }
      }
      setEnabled(next);
      setHasLegacy(legacy);
    } catch {
      setError("Erreur de connexion au serveur");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWidgets();
  }, [fetchWidgets]);

  /* ─── Save ─── */
  const saveWidgets = async () => {
    try {
      setSaving(true);
      setError(null);
      const widgets = PORTAL_WIDGETS.map((meta, i) => ({
        id: `portal-${meta.key}`,
        type: meta.key,
        enabled: enabled[meta.key] ?? true,
        order: i,
      }));
      const res = await fetch("/api/dashboard/widgets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ widgets }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data?.error || "Erreur lors de la sauvegarde");
        return;
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError("Erreur de connexion au serveur");
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: string) =>
    setEnabled((prev) => ({ ...prev, [key]: !prev[key] }));

  const setAll = (value: boolean) => {
    const next: Record<string, boolean> = {};
    for (const meta of PORTAL_WIDGETS) next[meta.key] = value;
    setEnabled(next);
  };

  const enabledCount = PORTAL_WIDGETS.filter(
    (meta) => enabled[meta.key] ?? true,
  ).length;

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-primary)]" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-4 pb-24 sm:p-6">
      {/* ─── Header ─── */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold text-[var(--text-primary)]">
            <LayoutGrid className="h-6 w-6 text-[var(--accent-primary)]" />
            Widgets du portail
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
            Ces widgets s&apos;affichent sur les QR de toutes les pièces et sur la
            tablette — ils rendent le même portail. Un widget activé ici est
            ajouté à chaque pièce ; un widget désactivé ici est retiré partout.
          </p>
        </div>
        <button
          onClick={fetchWidgets}
          className="rounded-xl border border-white/10 p-2.5 text-[var(--text-secondary)] transition-colors hover:bg-white/5"
          aria-label="Recharger"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {/* ─── Info legacy ─── */}
      {hasLegacy && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--accent-primary)]/20 bg-[var(--accent-primary)]/[0.06] p-3.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Une ancienne configuration tablette (kiosque) a été convertie :
            Météo, Actualités, Mur Familial et Urgence reprennent l&apos;état
            enregistré. Ajustez puis enregistrez pour l&apos;appliquer au portail.
          </p>
        </div>
      )}

      {/* ─── Bulk actions ─── */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setAll(true)}
          className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-white/5"
        >
          Tout activer
        </button>
        <button
          onClick={() => setAll(false)}
          className="rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-white/5"
        >
          Tout désactiver
        </button>
        <span className="ml-auto text-xs font-medium text-[var(--text-secondary)]">
          {enabledCount}/{PORTAL_WIDGETS.length} activés
        </span>
      </div>

      {/* ─── Widget list ─── */}
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.03]">
        {PORTAL_WIDGETS.map((meta, i) => {
          const on = enabled[meta.key] ?? true;
          return (
            <motion.div
              key={meta.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03, duration: 0.25 }}
              className={`flex items-center gap-3.5 px-4 py-3.5 ${
                i > 0 ? "border-t border-white/[0.06]" : ""
              } ${on ? "" : "opacity-60"}`}
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-lg">
                {meta.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                  {meta.label}
                </p>
                <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                  {meta.description}
                </p>
              </div>
              <button
                onClick={() => toggle(meta.key)}
                className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 transition-all ${
                  on
                    ? "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                    : "bg-muted text-muted-foreground hover:bg-accent"
                }`}
                aria-label={
                  on ? `Désactiver ${meta.label}` : `Activer ${meta.label}`
                }
              >
                {on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
            </motion.div>
          );
        })}
      </div>

      {/* ─── Error ─── */}
      {error && (
        <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {/* ─── Save bar ─── */}
      <div className="sticky bottom-4 z-10">
        <button
          onClick={saveWidgets}
          disabled={saving}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-primary)] text-sm font-bold text-[#04201c] shadow-lg transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : saved ? (
            <Check className="h-4 w-4" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saved
            ? "Enregistré — appliqué au QR et à la tablette"
            : "Enregistrer la configuration"}
        </button>
      </div>
    </div>
  );
}
