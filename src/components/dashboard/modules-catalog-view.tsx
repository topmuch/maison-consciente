'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ChevronRight, LayoutGrid, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  modulesByCategory,
  type ModuleCategory,
} from '@/lib/modules-catalog';

/* ═══════════════════════════════════════════════════════
   PAGE « TOUS LES MODULES » — /dashboard/modules

   Le hub central : chaque module de la maison y est
   présenté par univers et renvoie vers sa VRAIE page
   (/dashboard/<module>). Recherche instantanée incluse.
   ═══════════════════════════════════════════════════════ */

const CATEGORY_CHIP: Record<ModuleCategory, string> = {
  foyer: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/25',
  maison: 'bg-amber-500/10 text-amber-400 border-amber-500/25',
  cuisine: 'bg-orange-500/10 text-orange-400 border-orange-500/25',
  famille: 'bg-rose-500/10 text-rose-400 border-rose-500/25',
  medias: 'bg-purple-500/10 text-purple-400 border-purple-500/25',
  pratique: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25',
  compte: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/25',
};

const fadeUp = {
  hidden: { opacity: 0, y: 12 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.05,
      duration: 0.4,
      ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
    },
  }),
};

export function ModulesCatalogView() {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => modulesByCategory(), []);
  const total = useMemo(
    () => groups.reduce((acc, g) => acc + g.modules.length, 0),
    [groups],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        modules: g.modules.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.modules.length > 0);
  }, [groups, query]);

  const resultsCount = filtered.reduce((acc, g) => acc + g.modules.length, 0);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* ── En-tête de page ── */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#00e5d0]/15 to-[#a855f7]/15 border border-[#00e5d0]/30 flex items-center justify-center shrink-0">
            <LayoutGrid className="w-6 h-6 text-[#00e5d0]" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-bold text-foreground">
              Tous les modules
            </h1>
            <p className="text-sm text-muted-foreground">
              {total} modules pour piloter toute la maison — chacun a sa
              page dédiée
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un module…"
            aria-label="Rechercher un module"
            className="pl-9 rounded-xl bg-black/20 border-border"
          />
        </div>
      </motion.div>

      {/* ── Résultat vide ── */}
      {filtered.length === 0 && (
        <Card className="rounded-2xl border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Aucun module ne correspond à «&nbsp;{query}&nbsp;».
          </p>
          <button
            onClick={() => setQuery('')}
            className="mt-3 text-sm font-semibold text-[#00e5d0] hover:underline"
          >
            Effacer la recherche
          </button>
        </Card>
      )}

      {/* ── Univers de modules ── */}
      {filtered.map((group, gi) => (
        <motion.section
          key={group.category}
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={gi * 0.3}
          aria-labelledby={`modules-${group.category}`}
        >
          <div className="flex items-center justify-between mb-4">
            <h2
              id={`modules-${group.category}`}
              className="text-sm font-semibold uppercase tracking-wider text-muted-foreground"
            >
              {group.label}
            </h2>
            <span
              className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${CATEGORY_CHIP[group.category]}`}
            >
              {group.modules.length} module{group.modules.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {group.modules.map((m, mi) => {
              const Icon = m.icon;
              return (
                <motion.div
                  key={m.href}
                  variants={fadeUp}
                  initial="hidden"
                  animate="visible"
                  custom={gi * 0.3 + mi * 0.08}
                >
                  <Link href={m.href} className="group block h-full">
                    <Card className="h-full rounded-2xl border-border bg-card transition-all duration-300 hover:border-[#00e5d0]/40 hover:shadow-lg hover:shadow-[#00e5d0]/5 hover:-translate-y-0.5 p-0">
                      <div className="p-5 flex flex-col h-full">
                        <div className="flex items-start gap-3 mb-3">
                          <div
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${CATEGORY_CHIP[group.category]}`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <h3 className="text-sm font-semibold text-foreground leading-snug pt-1.5">
                            {m.label}
                          </h3>
                        </div>
                        <p className="text-[13px] text-muted-foreground leading-relaxed flex-1">
                          {m.description}
                        </p>
                        <div className="flex items-center justify-between mt-4">
                          <span className="text-[11px] text-muted-foreground/70">
                            Ouvrir le module
                          </span>
                          <ChevronRight className="w-4 h-4 text-muted-foreground opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300" />
                        </div>
                      </div>
                    </Card>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </motion.section>
      ))}

      {/* ── Compteur de recherche ── */}
      {query.trim() && (
        <p className="text-center text-xs text-muted-foreground">
          {resultsCount} résultat{resultsCount > 1 ? 's' : ''} pour «&nbsp;
          {query}&nbsp;»
        </p>
      )}
    </div>
  );
}
