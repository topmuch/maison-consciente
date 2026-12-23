'use client';

import { motion } from 'framer-motion';
import { Check, Moon, QrCode, ChevronLeft, Info } from 'lucide-react';
import Link from 'next/link';
import { useTemplate } from '@/components/themes/TemplateProvider';
import { cn } from '@/lib/utils';

/* ═══════════════════════════════════════════════════════
   MAISON CONSCIENTE — Onglet « Template » des Paramètres

   Ce choix pilote le DESIGN DES PAGES QR (portails salon,
   chambre, cuisine, entrée…) — PAS le dashboard, qui garde
   toujours son design Luxe historique.

   Deux choix :
   - ANCIEN : le template QR historique — photo de la pièce
     en fond plein écran + halos violets/corail.
   - DARK : exactement la même architecture (mêmes widgets,
     mêmes onglets, mêmes cartes), mais fond noir pur, sans
     aucune image ni halo de fond.
   ═══════════════════════════════════════════════════════ */

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] } },
};

/* ── Aperçu miniature fidèle au portail QR réel ── */

function MiniPreviewQr({ variant }: { variant: 'ancien' | 'dark' }) {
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
              backgroundColor: '#14101f',
              backgroundImage:
                'linear-gradient(180deg, rgba(90,60,140,0.55) 0%, rgba(70,45,110,0.35) 45%, rgba(20,14,32,0.9) 100%), radial-gradient(ellipse 80% 60% at 50% 0%, rgba(139,92,246,0.30), transparent 65%)',
            }
      }
    >
      {/* Bandeau « photo de la pièce » — uniquement dans l'ancien template */}
      {!isDark && (
        <div
          className="absolute inset-x-0 top-0 h-16"
          style={{
            backgroundImage:
              'linear-gradient(180deg, rgba(255,140,90,0.18), rgba(120,80,160,0.25)), linear-gradient(100deg, #3a2a55 0%, #54386f 40%, #2c2140 100%)',
          }}
        >
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/35 px-2 py-0.5 text-[9px] font-medium text-white/70">
              photo de la pièce en fond
            </span>
          </div>
        </div>
      )}

      {/* Salutation */}
      <div className="absolute left-3 top-3 flex flex-col gap-1">
        <div className="h-2.5 w-28 rounded-full bg-white/70" />
        <div className={cn('h-1.5 w-20 rounded-full', isDark ? 'bg-white/25' : 'bg-white/40')} />
      </div>

      {/* Cartes widgets (même architecture dans les deux) */}
      <div className="absolute left-3 right-3 top-20 flex gap-2">
        {[0, 1].map((i) => (
          <div
            key={i}
            className={cn(
              'flex-1 rounded-lg border p-2',
              isDark ? 'border-white/10 bg-white/[0.05]' : 'border-white/15 bg-white/[0.10] backdrop-blur-sm',
            )}
          >
            <div
              className={cn(
                'mb-1.5 h-1.5 w-10 rounded-full',
                i === 0 ? 'bg-[#00e5d0]/70' : 'bg-[#ff6b4a]/70',
              )}
            />
            <div className={cn('h-1.5 w-full rounded-full', isDark ? 'bg-white/15' : 'bg-white/30')} />
          </div>
        ))}
      </div>

      {/* Barre d'onglets du bas (identique dans les deux) */}
      <div
        className={cn(
          'absolute inset-x-3 bottom-2 flex items-center justify-around rounded-lg border px-2 py-1.5',
          isDark ? 'border-white/10 bg-white/[0.04]' : 'border-white/15 bg-white/[0.08]',
        )}
      >
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={cn(
              'h-1.5 w-7 rounded-full',
              i === 0 ? 'bg-[#00e5d0]/80' : isDark ? 'bg-white/20' : 'bg-white/35',
            )}
          />
        ))}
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
        {isDark ? 'Fond noir — sans images' : 'Photo & halos'}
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
      name: 'Ancien',
      subtitle: 'Le template QR actuel (avec images)',
      description:
        'Le design historique de vos pages QR : photo de la pièce en fond plein écran, halos violets & corail, voiles de lisibilité — conservé à l\u2019identique.',
      icon: QrCode,
      variant: 'ancien' as const,
    },
    {
      slug: 'dark',
      name: 'Dark',
      subtitle: 'Nouveau — fond noir sans images',
      description:
        'Exactement la même architecture que l\u2019ancien template (mêmes widgets, mêmes onglets, mêmes cartes, mêmes couleurs d\u2019accent), mais sur un fond noir pur, sans photo ni halo de fond.',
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
            <QrCode className="w-6 h-6 text-purple-400" />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-bold text-foreground">Template</h1>
            <p className="text-sm text-muted-foreground">
              Choisissez le design de vos <strong className="text-foreground/80">pages QR</strong> — deux habillages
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

              <MiniPreviewQr variant={choice.variant} />

              <p className="text-xs text-muted-foreground mt-3 leading-relaxed">{choice.description}</p>
            </button>
          );
        })}
      </motion.div>

      {/* Info */}
      <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 p-3.5">
        <Info className="w-4 h-4 text-[#00e5d0] mt-0.5 shrink-0" />
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Ce choix s&apos;applique aux <strong className="text-foreground/80">pages ouvertes par vos QR codes</strong>{' '}
          (salon, chambre, cuisine, entrée…) pour <strong className="text-foreground/80">tout votre foyer</strong>, et
          prend effet au prochain scan ou rechargement de la page. Le tableau de bord garde toujours son design Luxe.
        </p>
      </div>
    </div>
  );
}
