"use client";

/* ═════════════════════════════════════════════════════════
   MAISON CONSCIENTE — Dashboard Widget Configuration Page

   Liste UNIQUE des widgets du portail (QR + tablette) :
   ce qui est activé ici s'affiche sur le QR de chaque pièce
   ET sur la tablette (/display), qui rendent le même portail.

   - Activation/désactivation par widget
   - Réorganisation par glisser-déposer (@dnd-kit)
   - Boutons « Tout activer » / « Tout désactiver » / « Réinitialiser »
   - Sauvegarde dans Household.displayConfig.dashboardWidgets
     = [{ id, type: clé du portail, enabled, order }]
     (les anciennes clés kiosque tablette sont relues et
      converties : weather/news/messages, emergency → sos)

   Protected route (requires authentication via dashboard layout).
   ═════════════════════════════════════════════════════════ */

import { useEffect, useState, useCallback } from "react";
import { motion } from "framer-motion";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Save,
  Loader2,
  Check,
  RefreshCw,
  Eye,
  EyeOff,
  Info,
  LayoutGrid,
  GripVertical,
  RotateCcw,
} from "lucide-react";
import { PORTAL_WIDGETS, PORTAL_WIDGET_KEYS } from "@/lib/widget-types";

/* ─── Main Page ─── */

interface SavedWidget {
  id?: string;
  type?: string;
  enabled?: boolean;
  order?: number;
}

interface PortalMeta {
  key: string;
  label: string;
  description: string;
  icon: string;
}

/* Anciennes clés kiosque tablette qui correspondent à un widget du portail */
const LEGACY_SAME: Record<string, string> = {
  weather: "weather",
  news: "news",
  messages: "messages",
  emergency: "sos",
};

/* ─── Sortable Widget Item (glisser-déposer) ─── */

function SortableWidgetItem({
  meta,
  on,
  onToggle,
}: {
  meta: PortalMeta;
  on: boolean;
  onToggle: (key: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: meta.key });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.85 : on ? 1 : 0.6,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3.5 px-4 py-3.5 transition-colors ${
        isDragging
          ? "bg-[var(--accent-primary)]/[0.06]"
          : ""
      }`}
    >
      {/* Drag Handle */}
      <button
        {...attributes}
        {...listeners}
        className="p-1.5 rounded-lg hover:bg-white/[0.06] transition-colors cursor-grab active:cursor-grabbing min-w-[36px] min-h-[36px] flex items-center justify-center touch-none"
        aria-label={`Réorganiser ${meta.label}`}
      >
        <GripVertical className="w-4 h-4 text-muted-foreground" />
      </button>

      {/* Icon */}
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-lg">
        {meta.icon}
      </span>

      {/* Info */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
          {meta.label}
        </p>
        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
          {meta.description}
        </p>
      </div>

      {/* Enable/Disable Toggle */}
      <button
        onClick={() => onToggle(meta.key)}
        className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-2 transition-all ${
          on
            ? "bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
            : "bg-muted text-muted-foreground hover:bg-accent"
        }`}
        aria-label={on ? `Désactiver ${meta.label}` : `Activer ${meta.label}`}
      >
        {on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
      </button>
    </div>
  );
}

export default function DashboardWidgetsPage() {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [order, setOrder] = useState<string[]>(PORTAL_WIDGET_KEYS);
  const [hasLegacy, setHasLegacy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* ─── Sensors for DnD ─── */
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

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
      const savedOrder: { type: string; order: number }[] = [];
      if (hasSaved) {
        for (const w of savedList) {
          if (w?.type && typeof w.enabled === "boolean") {
            savedByType.set(w.type, w.enabled);
          }
          if (w?.type && typeof w.order === "number") {
            savedOrder.push({ type: w.type as string, order: w.order as number });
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

      // Ordre d'affichage : ordre sauvegardé d'abord, puis les widgets
      // du portail manquants dans leur ordre par défaut.
      const known = new Set(PORTAL_WIDGET_KEYS);
      const orderedSaved = savedOrder
        .filter((w) => known.has(w.type))
        .sort((a, b) => a.order - b.order)
        .map((w) => w.type);
      const ordered = [
        ...orderedSaved,
        ...PORTAL_WIDGET_KEYS.filter((k) => !orderedSaved.includes(k)),
      ];
      setOrder(ordered);
    } catch {
      setError("Erreur de connexion au serveur");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWidgets();
  }, [fetchWidgets]);

  /* ─── Drag end handler ─── */
  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrder((prev) => {
      const oldIndex = prev.indexOf(active.id as string);
      const newIndex = prev.indexOf(over.id as string);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
    setSaved(false);
  }, []);

  /* ─── Save ─── */
  const saveWidgets = async () => {
    try {
      setSaving(true);
      setError(null);
      const widgets = order
        .map((key) => PORTAL_WIDGETS.find((m) => m.key === key))
        .filter((m): m is PortalMeta => Boolean(m))
        .map((meta, i) => ({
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
      setHasLegacy(false);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError("Erreur de connexion au serveur");
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: string) => {
    setEnabled((prev) => ({ ...prev, [key]: !prev[key] }));
    setSaved(false);
  };

  const setAll = (value: boolean) => {
    const next: Record<string, boolean> = {};
    for (const meta of PORTAL_WIDGETS) next[meta.key] = value;
    setEnabled(next);
    setSaved(false);
  };

  /* ─── Reset to defaults (tout activé, ordre par défaut) ─── */
  const handleReset = useCallback(() => {
    if (!confirm("Réinitialiser tous les widgets du portail ?")) return;
    const next: Record<string, boolean> = {};
    for (const meta of PORTAL_WIDGETS) next[meta.key] = true;
    setEnabled(next);
    setOrder(PORTAL_WIDGET_KEYS);
    setHasLegacy(false);
    setSaved(false);
  }, []);

  const orderedMetas = order
    .map((key) => PORTAL_WIDGETS.find((m) => m.key === key))
    .filter((m): m is PortalMeta => Boolean(m));

  const enabledCount = PORTAL_WIDGETS.filter(
    (meta) => enabled[meta.key] ?? true,
  ).length;

  /* ─── Loading ─── */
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
            Glissez pour réorganiser l&apos;ordre d&apos;affichage.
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
        <button
          onClick={handleReset}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-white/5"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Réinitialiser
        </button>
        <span className="ml-auto text-xs font-medium text-[var(--text-secondary)]">
          {enabledCount}/{PORTAL_WIDGETS.length} activés
        </span>
      </div>

      {/* ─── Widget list with DnD ─── */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={orderedMetas.map((m) => m.key)}
          strategy={verticalListSortingStrategy}
        >
          <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.03]">
            {orderedMetas.map((meta, i) => (
              <div
                key={meta.key}
                className={i > 0 ? "border-t border-white/[0.06]" : ""}
              >
                <SortableWidgetItem
                  meta={meta}
                  on={enabled[meta.key] ?? true}
                  onToggle={toggle}
                />
              </div>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {/* ─── Error ─── */}
      {error && (
        <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {/* ─── Save bar ─── */}
      <div className="sticky bottom-4 z-10">
        <motion.button
          whileTap={{ scale: 0.98 }}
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
        </motion.button>
      </div>
    </div>
  );
}
