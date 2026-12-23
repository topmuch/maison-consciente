'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Sparkles,
  ArrowRight,
  Home,
  MapPin,
  Tablet,
  Grid3X3,
  BookOpen,
  ShoppingCart,
  Boxes,
  Refrigerator,
  MessageSquare,
  CalendarDays,
  AlarmClock,
  User,
  Clock,
  Clapperboard,
  Youtube,
  Radio,
  Images,
  Newspaper,
  LifeBuoy,
  Siren,
  CreditCard,
  Settings,
  Check,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SiteNavbar } from '@/components/layout/SiteNavbar';
import { SiteFooter } from '@/components/layout/SiteFooter';

/* ── Noise texture SVG data URI ── */
const NOISE_TEXTURE = `url("data:image/svg+xml,%3Csvg viewBox='0 0 512 512' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.035'/%3E%3C/svg%3E")`;

/* ── Grid pattern background ── */
const GRID_BG = `linear-gradient(to right, rgba(180,131,70,0.04) 1px, transparent 1px),
                 linear-gradient(to bottom, rgba(180,131,70,0.04) 1px, transparent 1px)`;

/* ── Animation helpers ── */
const easeOut = [0.22, 1, 0.36, 1] as [number, number, number, number];

const fadeUp = {
  initial: { opacity: 0, y: 30 },
  whileInView: { opacity: 1, y: 0, transition: { duration: 0.6, ease: easeOut } },
  viewport: { once: true, amount: 0.2 },
};

/* Orchestration canonique framer-motion : le parent orchestre
   "hidden" → "visible", les enfants héritent de la machine d'états.
   (l'ancien whileInView="animate" référençait une variante
   inexistante — les cartes restaient à opacity 0) */
const stagger = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

const staggerItem = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: easeOut } },
};

/* ── Types & data ── */

type ModuleItem = {
  icon: LucideIcon;
  title: string;
  desc: string;
};

type Category = {
  id: string;
  title: string;
  intro: string;
  /** Pastille de l'icône dans les cartes */
  pill: string;
  /** Point de couleur dans l'entête de section */
  dot: string;
  /** Orb décoratif pour les sections alternées */
  orb: string;
  modules: ModuleItem[];
};

const categories: Category[] = [
  {
    id: 'maison',
    title: 'Maison & pièces',
    intro: 'Les fondations de votre foyer connecté, pièce par pièce.',
    pill: 'bg-amber-50 dark:bg-amber-900/30 text-amber-500',
    dot: 'bg-amber-500',
    orb: 'bg-amber-200/10 dark:bg-amber-500/5',
    modules: [
      {
        icon: Home,
        title: 'Menu du jour & WiFi',
        desc: 'Menu de la semaine, WiFi du foyer et ville (météo exacte) — diffusés automatiquement sur vos QR codes.',
      },
      {
        icon: MapPin,
        title: 'Zones & QR',
        desc: 'Créez vos pièces, générez et imprimez les QR codes, gérez les invités temporaires et le personnel de maison.',
      },
      {
        icon: Tablet,
        title: 'Tablette',
        desc: "Réglages de l'écran tablette : fond d'écran dynamique, mode nuit et comportement de l'affichage.",
      },
      {
        icon: Grid3X3,
        title: 'Widgets',
        desc: "Composez l'écran d'accueil de la tablette : horloge, météo, messages, actualités et raccourcis.",
      },
    ],
  },
  {
    id: 'cuisine',
    title: 'Cuisine & courses',
    intro: 'De la recette au placard, sans jamais rien manquer.',
    pill: 'bg-orange-50 dark:bg-orange-900/30 text-orange-500',
    dot: 'bg-orange-500',
    orb: 'bg-orange-200/10 dark:bg-orange-500/5',
    modules: [
      {
        icon: BookOpen,
        title: 'Recettes',
        desc: "Recettes du quotidien et suggestions du jour — pour ne plus jamais demander « qu'est-ce qu'on mange ? ».",
      },
      {
        icon: ShoppingCart,
        title: 'Smart Shop',
        desc: 'Courses intelligentes : scan des produits, prix enregistrés, liste partagée et passage en caisse.',
      },
      {
        icon: Boxes,
        title: 'Stock maison',
        desc: "Inventaire des placards et produits de la maison : sachez toujours ce qu'il faut racheter.",
      },
      {
        icon: Refrigerator,
        title: 'Frigo Intelligent',
        desc: 'Produits du frigo avec dates de péremption : alertes J-3/J-1/J-0, ajout automatique depuis les courses et gaspillage évité en FCFA.',
      },
    ],
  },
  {
    id: 'famille',
    title: 'Famille & organisation',
    intro: "Toute la famille sur la même longueur d'onde.",
    pill: 'bg-rose-50 dark:bg-rose-900/30 text-rose-500',
    dot: 'bg-rose-500',
    orb: 'bg-rose-200/10 dark:bg-rose-500/5',
    modules: [
      {
        icon: MessageSquare,
        title: 'Mur Familial',
        desc: 'Messages, photos et notes vocales de toute la famille, réunis sur un mur commun.',
      },
      {
        icon: CalendarDays,
        title: 'Agenda',
        desc: 'Rendez-vous, événements et sorties de la famille, partagés avec tout le foyer.',
      },
      {
        icon: AlarmClock,
        title: 'Rappels',
        desc: 'Rappels programmés et récurrents : vaccins, factures, anniversaires, entretien de la maison.',
      },
      {
        icon: User,
        title: 'Famille',
        desc: 'Membres du foyer, badges QR personnels, détection de présence et carnet santé.',
      },
      {
        icon: Clock,
        title: 'Historique',
        desc: "Retrouvez tout ce qui s'est passé : scans des QR, demandes, interactions et alertes.",
      },
    ],
  },
  {
    id: 'medias',
    title: 'Médias & ambiance',
    intro: "La bande-son et l'image de vos soirées.",
    pill: 'bg-purple-50 dark:bg-purple-900/30 text-purple-500',
    dot: 'bg-purple-500',
    orb: 'bg-purple-200/10 dark:bg-purple-500/5',
    modules: [
      {
        icon: Clapperboard,
        title: 'Playlists & Films',
        desc: 'Playlists de la maison et recommandations de films pour vos soirées en famille.',
      },
      {
        icon: Youtube,
        title: 'YouTube',
        desc: 'Chaînes et vidéos approuvées par le foyer, diffusables sur la télévision.',
      },
      {
        icon: Radio,
        title: 'Radio',
        desc: 'Radios et ambiances sonores pour accompagner chaque moment de la journée.',
      },
      {
        icon: Images,
        title: 'Médiathèque',
        desc: 'Photos et vidéos de la famille, à diffuser sur les QR codes et la tablette.',
      },
    ],
  },
  {
    id: 'pratique',
    title: 'Infos & vie pratique',
    intro: 'Le quotidien simplifié, du matin au soir.',
    pill: 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-500',
    dot: 'bg-emerald-500',
    orb: 'bg-emerald-200/10 dark:bg-emerald-500/5',
    modules: [
      {
        icon: Newspaper,
        title: 'Infos & Actualités',
        desc: 'Titres du jour, horoscope et éphéméride, glissés dans vos espaces du quotidien.',
      },
      {
        icon: LifeBuoy,
        title: 'Vie pratique',
        desc: 'Électroménager, entretien et organisateur de la vie de la maison.',
      },
      {
        icon: Siren,
        title: 'Panique',
        desc: "Bouton d'urgence : alerte immédiate de la famille et appel automatique aux secours.",
      },
    ],
  },
  {
    id: 'compte',
    title: 'Compte & réglages',
    intro: 'Vous gardez la main sur tout.',
    pill: 'bg-copper/10 dark:bg-copper/10 text-copper',
    dot: 'bg-copper',
    orb: 'bg-copper/10 dark:bg-copper/5',
    modules: [
      {
        icon: CreditCard,
        title: 'Abonnement',
        desc: 'Votre plan Maellis, les factures et les moyens de paiement du foyer.',
      },
      {
        icon: Settings,
        title: 'Paramètres',
        desc: "Emails du foyer, voix de l'assistant, template et connaissances de la maison.",
      },
      {
        icon: Sparkles,
        title: 'Configuration guidée',
        desc: "Parcours d'installation pas à pas : pièces, QR codes et réglages essentiels.",
      },
    ],
  },
];

/* ═══ HERO ═══ */

function ModulesHero() {
  return (
    <section className="relative overflow-hidden pt-28 sm:pt-36 pb-16 sm:pb-24">
      {/* Dramatic multi-layer gradient background */}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-br from-amber-50 via-orange-50/60 to-background dark:from-amber-950/30 dark:via-amber-900/15 dark:to-background" />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent" />

      {/* Subtle grid pattern overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: GRID_BG,
          backgroundSize: '64px 64px',
          maskImage: 'linear-gradient(to bottom, black 30%, transparent 90%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 30%, transparent 90%)',
        }}
      />

      {/* Noise/grain texture overlay */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none mix-blend-overlay dark:mix-blend-soft-light"
        style={{
          backgroundImage: NOISE_TEXTURE,
          backgroundRepeat: 'repeat',
          backgroundSize: '256px 256px',
          opacity: 0.6,
        }}
      />

      {/* Background orbs — warm & dramatic */}
      <div aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-amber-200/25 dark:bg-amber-500/10 rounded-full blur-[160px] pointer-events-none" />
      <div aria-hidden="true" className="absolute top-20 right-0 w-[400px] h-[400px] bg-yellow-200/15 dark:bg-yellow-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div aria-hidden="true" className="absolute bottom-0 left-0 w-[500px] h-[300px] bg-rose-200/10 dark:bg-rose-500/5 rounded-full blur-[120px] pointer-events-none" />
      <div aria-hidden="true" className="absolute bottom-10 right-1/4 w-[300px] h-[300px] bg-orange-200/10 dark:bg-orange-500/5 rounded-full blur-[100px] pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: easeOut }}
          className="text-center max-w-3xl mx-auto"
        >
          {/* Badge pill */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100/80 dark:bg-amber-900/40 border border-amber-200/60 dark:border-amber-700/40 mb-6"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 tracking-wide">
              Tout Maellis réuni
            </span>
          </motion.div>

          {/* Title */}
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-foreground mb-6 leading-tight">
            Tous les modules de votre maison{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500">
              intelligente
            </span>
          </h1>

          {/* Subtitle */}
          <p className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto mb-10 leading-relaxed">
            Vingt-trois modules regroupés par univers : maison, cuisine, famille, médias,
            vie pratique et réglages — pour piloter toute la maison sans effort.
          </p>

          {/* CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link href="/demo">
              <Button size="lg" className="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-8 h-12 shadow-lg shadow-amber-500/25 hover:shadow-xl hover:shadow-amber-500/30 text-base transition-all duration-300">
                Découvrir la démo
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </Link>
            <Link href="/pricing">
              <Button variant="outline" size="lg" className="border-border text-muted-foreground hover:bg-muted h-12 px-8 text-base">
                Voir les tarifs
              </Button>
            </Link>
          </div>

          {/* Trust badges */}
          <motion.div
            variants={stagger}
            initial="hidden"
            animate="visible"
            className="flex flex-wrap items-center justify-center gap-6 mt-12"
          >
            {[
              { icon: Grid3X3, label: '23 modules' },
              { icon: Sparkles, label: '6 univers' },
              { icon: Check, label: 'Dès 0 €/mois' },
            ].map((item) => (
              <motion.div key={item.label} variants={staggerItem} className="flex items-center gap-2 text-sm text-muted-foreground">
                <item.icon className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>{item.label}</span>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ SECTIONS PAR CATÉGORIE ═══ */

function CategorySection({ category, alternate }: { category: Category; alternate: boolean }) {
  return (
    <section
      id={category.id}
      aria-labelledby={`${category.id}-title`}
      className={`py-16 sm:py-24 scroll-mt-16 relative ${alternate ? 'bg-muted/50 overflow-hidden' : ''}`}
    >
      {/* Orb décoratif */}
      {alternate && (
        <div
          aria-hidden="true"
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] ${category.orb} rounded-full blur-[120px] pointer-events-none`}
        />
      )}

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp} className="text-center mb-10 sm:mb-12">
          <div className="flex items-center justify-center gap-2 mb-4">
            <span aria-hidden="true" className={`w-2 h-2 rounded-full ${category.dot}`} />
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {category.modules.length} modules
            </span>
          </div>
          <h2 id={`${category.id}-title`} className="text-3xl sm:text-4xl font-bold text-foreground mb-3">
            {category.title}
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">{category.intro}</p>
        </motion.div>

        <motion.div
          variants={stagger}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.1 }}
          className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {category.modules.map((m) => (
            <motion.div key={m.title} variants={staggerItem}>
              <Card className="h-full border-border bg-card hover:border-amber-200 dark:hover:border-amber-800 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 p-6 py-0">
                <div className={`w-11 h-11 rounded-xl ${category.pill} flex items-center justify-center mb-4`}>
                  <m.icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-semibold text-foreground mb-2">{m.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{m.desc}</p>
                <div className="flex items-center gap-1.5 mt-4 text-xs font-medium text-muted-foreground/70">
                  <Check className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                  <span>Inclus dans Maellis</span>
                </div>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ CTA FINALE ═══ */

function FinalCTA() {
  return (
    <section className="py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeUp}>
          <div className="relative rounded-2xl border border-amber-200 dark:border-amber-800 bg-card p-[1px] overflow-hidden">
            <div aria-hidden="true" className="absolute inset-0 rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500 opacity-20 dark:opacity-30 pointer-events-none" />
            <div aria-hidden="true" className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500" />
            <div className="relative bg-card rounded-2xl p-8 sm:p-12 lg:p-16 text-center">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-900/40 border border-amber-200/60 dark:border-amber-700/40 mb-6">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">Expérience interactive</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-bold text-foreground mb-4">
                Prêt à tout essayer ?
              </h2>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
                Chaque module présenté ici est disponible dans la démonstration :
                parcourez les univers et testez Maellis en conditions réelles.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                <Link href="/demo">
                  <Button size="lg" className="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-10 h-12 shadow-lg shadow-amber-500/25 hover:shadow-xl hover:shadow-amber-500/30 text-base transition-all duration-300">
                    <Sparkles className="w-4 h-4 mr-2" />
                    Lancer la démo
                  </Button>
                </Link>
              </div>
              <div className="flex items-center justify-center gap-2 mt-8 text-sm text-muted-foreground">
                <Check className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                <span>Dès 0 €/mois — sans engagement</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ═══ MAIN PAGE ═══ */

export default function ModulesPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <SiteNavbar activePage="/modules" />
      <main className="flex-1">
        <ModulesHero />
        {categories.map((category, i) => (
          <CategorySection key={category.id} category={category} alternate={i % 2 === 1} />
        ))}
        <FinalCTA />
      </main>
      <SiteFooter />
    </div>
  );
}
