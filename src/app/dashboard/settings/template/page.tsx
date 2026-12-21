'use client';

import { motion } from 'framer-motion';
import { Check, Moon, Sparkles, Palette, ChevronLeft, Images, Info } from 'lucide-react';
import Link from 'next/link';
import { TemplateSelector } from '@/components/themes/TemplateSelector';
import { useTemplate } from '@/components/themes/TemplateProvider';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Onglet « Template » des Paramètres

   Deux choix principaux :
   - LUXE   : le template historique (design néon violet &
              cyan, halos lumineux, images de fond).
   - DARK   : le même design / la même architecture, mais
              fond noir pur, sans images ni halos de fond.

   Les autres templates existants restent disponibles
   plus bas (« Autres templates » + saisonniers).
   ═══════════════════════════════════════════════════════ */

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
};

/* ── Aperçu miniature fidèle au design réel du dashboard ── */

function MiniPreview({ variant }: { variant: 'luxe' | 'dark' }) {
  const isDark = variant === 'dark';
  return (
    <div
      className={cn(
        'relative h-36 overflow-hidden rounded-xl border',
        isDark ? 'bg-black border-white/10' : 'border-purple-500/30',
      )}
      style={
        isDark
          ? undefined
          : {
              backgroundColor: '#160a2e',
              backgroundImage:
                'radial-gradient(ellipse 70% 55% at 82% 100%, rgba(139,44,230,0.28), transparent 70%), radial-gradient(ellipse 50% 40% at 10% 88%, rgba(0,229,208,0.10), transparent 70%)',
            }
      }
    >
      {/* Sidebar miniature (architecture conservée dans les deux) */}
      <div
        className={cn(
          'absolute left-0 top-0 bottom-0 w-12 border-r flex flex-col items-center gap-2 py-2.5',
          isDark ? 'bg-[#0a0a0c] border-white/10' : 'bg-[#140726] border-purple-500/20',
        )}
      >
        <div className="w-6 h-6 rounded-lg bg-[#00e5d0]/20 border border-[#00e5d0]/40" />
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={cn(
              'w-7 h-1.5 rounded-full',
              i === 0
                ? 'bg-[#00e5d0]/70'
                : isDark
                  ? 'bg-white/15'
                  : 'bg-white/20',
            )}
          />
        ))}
      </div>

      {/* Contenu miniature */}
      <div className="absolute left-14 right-3 top-3 bottom-3 space-y-2">
        {/* Halo décoratif — uniquement en Luxe */}
        {!isDark && (
          <div className="absolute -top-8 -right-8 w-28 h-28 rounded-full bg-purple-500/25 blur-2xl" />
        )}
        <div className={cn('h-2.5 w-24 rounded-full', isDark ? 'bg-white/25' : 'bg-white/35')} />
        <div className="flex gap-2">
          <div
            className={cn(
              'flex-1 h-14 rounded-lg border',
              isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white/[0.06] border-purple-400/20',
            )}
          >
            <div className="p-2 space-y-1.5">
              <div className="h-1.5 w-10 rounded-full bg-[#00e5d0]/60" />
              <div className={cn('h-1.5 w-14 rounded-full', isDark ? 'bg-white/20' : 'bg-white/30')} />
            </div>
          </div>
          <div
            className={cn(
              'flex-1 h-14 rounded-lg border',
              isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white/[0.06] border-purple-400/20',
            )}
          >
            <div className="p-2 space-y-1.5">
              <div className="h-1.5 w-12 rounded-full bg-[#ff6b4a]/60" />
              <div className={cn('h-1.5 w-10 rounded-full', isDark ? 'bg-white/20' : 'bg-white/30')} />
            </div>
          </div>
        </div>
        <div
          className={cn(
            'h-9 rounded-lg border',
            isDark ? 'bg-white/[0.04] border-white/10' : 'bg-white/[0.06] border-purple-400/20',
          )}
        >
          <div className="p-2 flex items-center gap-2">
            <div className="w-4 h-4 rounded-full bg-[#3ee6a0]/40" />
            <div className={cn('h-1.5 flex-1 rounded-full', isDark ? 'bg-white/15' : 'bg-white/25')} />
          </div>
        </div>
      </div>

      {/* Étiquette du variant */}
      <div
        className={cn(
          'absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[9px] font-semibold border',
          isDark
            ? 'bg-black/80 border-white/15 text-white/80'
            : 'bg-[#2a1747]/80 border-purple-400/30 text-purple-200',
        )}
      >
        {isDark ? 'Fond noir — sans images' : 'Halos & images de fond'}
      </div>
    </div>
  );
}

/* ── Page ── */

export default function TemplateSettingsPage() {
  const { template, setTemplate, isTransitioning } = useTemplate();

  const mainChoices = [
    {
      slug: 'nexus-modern',
      name: 'Luxe',
      subtitle: 'Template actuel (ancien)',
      description:
        'Votre design historique, conservé à l\u2019identique : fond violet profond, halos lumineux, images de fond décoratives, accents cyan & corail.',
      icon: Sparkles,
      variant: 'luxe' as const,
    },
    {
      slug: 'dark',
      name: 'Dark',
      subtitle: 'Nouveau — fond noir sans images',
      description:
        'Exactement la même architecture et le même design que Luxe (mêmes menus, mêmes cartes, mêmes couleurs d\u2019accent), mais sur un fond noir pur, sans aucune image ni halo de fond.',
      icon: Moon,
      variant: 'dark' as const,
    },
  ];

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <Link
          href="/dashboard/settings"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-3"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Retour aux paramètres
        </Link>
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
            <Palette className="w-6 h-6 text-purple-400" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-bold text-foreground">Template</h1>
            <p className="text-sm text-muted-foreground">
              Choisissez l&apos;habillage de votre interface — deux designs principaux
            </p>
          </div>
        </div>
      </motion.div>

      {/* Les 2 choix principaux */}
      <motion.div variants={fadeUp} initial="initial" animate="animate" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {mainChoices.map((choice) => {
          const isSelected = template.slug === choice.slug;
          const Icon = choice.icon;
          return (
            <button
              key={choice.slug}
              onClick={() => setTemplate(choice.slug)}
              disabled={isTransitioning}
              className={cn(
                'relative text-left rounded-2xl border p-4 transition-all duration-300 group',
                'hover:scale-[1.01] active:scale-[0.99] focus:outline-none focus:ring-2 focus:ring-[#00e5d0]/60',
                isSelected
                  ? 'border-[#00e5d0] shadow-lg shadow-[#00e5d0]/10 bg-card'
                  : 'border-border bg-card hover:border-[#00e5d0]/50',
              )}
            >
              {/* Bandeau « Actif » */}
              {isSelected && (
                <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#00e5d0]/15 text-[#00e5d0] border border-[#00e5d0]/30">
                  <Check className="w-3 h-3" />
                  Actif
                </span>
              )}

              <div className="flex items-center gap-2 mb-3">
                <Icon className={cn('w-4 h-4', isSelected ? 'text-[#00e5d0]' : 'text-muted-foreground')} />
                <div>
                  <h3 className="text-base font-bold text-foreground leading-tight">{choice.name}</h3>
                  <p className="text-[10px] text-muted-foreground">{choice.subtitle}</p>
                </div>
              </div>

              <MiniPreview variant={choice.variant} />

              <p className="text-xs text-muted-foreground mt-3 leading-relaxed">{choice.description}</p>
            </button>
          );
        })}
      </motion.div>

      {/* Info */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 p-3.5">
        <Info className="w-4 h-4 text-[#00e5d0] mt-0.5 shrink-0" />
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Le template est enregistré pour <strong className="text-foreground/80">tout votre foyer</strong> (tous
          les membres connectés voient le même habillage) et s&apos;applique instantanément — un clic suffit pour
          basculer entre Luxe et Dark.
        </p>
      </div>

      {/* Autres templates conservés */}
      <motion.div variants={fadeUp} initial="initial" animate="animate">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4 flex items-center gap-2">
          <Images className="w-4 h-4" />
          Autres templates
        </h2>
        <TemplateSelector showSeasonal excludeSlugs={['nexus-modern', 'dark']} />
      </motion.div>
    </div>
  );
}
