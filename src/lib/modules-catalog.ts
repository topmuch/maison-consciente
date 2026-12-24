import type { AppView } from '@/store/app-store';
import {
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
  UtensilsCrossed,
  Wifi,
  ClipboardList,
  Tv,
  PartyPopper,
  HeartPulse,
  CreditCard,
  Receipt,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════
   CATALOGUE DES MODULES MAELLIS

   Source de vérité unique pour :
   • la page « Tous les modules » (/dashboard/modules)
   • les routes réelles de chaque module (/dashboard/<module>)
   • le fil d'Ariane du shell dashboard
   • la page publique /modules

   Chaque module = une VRAIE page (multi-pages), pas une
   vue cachée derrière /dashboard?view=… (les liens
   ?view=… restent supportés en rétrocompatibilité).
   ═══════════════════════════════════════════════════════ */

export const MODULE_CATEGORY_LABELS = {
  foyer: 'Vie du foyer',
  maison: 'Maison & pièces',
  cuisine: 'Cuisine & courses',
  famille: 'Famille & organisation',
  medias: 'Médias & ambiance',
  pratique: 'Infos & vie pratique',
  compte: 'Compte & réglages',
} as const;

export type ModuleCategory = keyof typeof MODULE_CATEGORY_LABELS;

/** Ordre d'affichage des catégories */
export const MODULE_CATEGORY_ORDER: ModuleCategory[] = [
  'foyer',
  'maison',
  'cuisine',
  'famille',
  'medias',
  'pratique',
  'compte',
];

export interface ModuleDef {
  /** Vue du store app (undefined pour les pages qui ne passent pas par le ViewRouter) */
  view?: AppView;
  /** Route réelle de la page */
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  category: ModuleCategory;
}

export const MODULES_CATALOG: ModuleDef[] = [
  /* ── Maison & pièces ── */
  {
    href: '/dashboard/menu',
    label: 'Menu du jour',
    description:
      'Menu de la semaine (midi/soir) — diffusé automatiquement dans le QR Cuisine et utilisé par Amina.',
    icon: UtensilsCrossed,
    category: 'cuisine',
  },
  {
    href: '/dashboard/wifi',
    label: 'Wi-Fi',
    description:
      'Réseau et mot de passe du foyer — affichés sur le QR d\'Entrée et le QR Maison, révélés au clic.',
    icon: Wifi,
    category: 'foyer',
  },
  {
    href: '/dashboard/family-tasks',
    label: 'Tâches familiales',
    description:
      '« Je prends / Fait » — les tâches du foyer que chacun coche depuis les QR et le dashboard.',
    icon: ClipboardList,
    category: 'foyer',
  },
  {
    href: '/dashboard/apps-salon',
    label: 'Apps QR Salon',
    description:
      'Grosses tuiles Netflix, TikTok, Spotify… configurables et lancées d\'un tap sur le QR du salon.',
    icon: Tv,
    category: 'foyer',
  },
  {
    href: '/dashboard/activities',
    label: 'Activités',
    description:
      'Activités & sorties du foyer, partenaires, horaires — visibles dans le QR Salon.',
    icon: PartyPopper,
    category: 'foyer',
  },
  {
    href: '/dashboard/health',
    label: 'Santé et rappels',
    description:
      'Santé du foyer : rappels médicaments, documents et infos de santé partagées.',
    icon: HeartPulse,
    category: 'foyer',
  },
  {
    view: 'zones',
    href: '/dashboard/zones',
    label: 'Zones & QR',
    description:
      'Créez vos pièces, générez et imprimez les QR codes, gérez les invités temporaires et le personnel de maison.',
    icon: MapPin,
    category: 'maison',
  },
  {
    view: 'display',
    href: '/dashboard/display',
    label: 'Tablette',
    description:
      "Réglages de l'écran tablette : fond d'écran dynamique, mode nuit et comportement de l'affichage.",
    icon: Tablet,
    category: 'maison',
  },
  {
    href: '/dashboard/widgets',
    label: 'Widgets',
    description:
      "Composez l'écran d'accueil de la tablette : horloge, météo, messages, actualités et raccourcis.",
    icon: Grid3X3,
    category: 'maison',
  },

  /* ── Cuisine & courses ── */
  {
    view: 'recipes',
    href: '/dashboard/recipes',
    label: 'Recettes',
    description:
      'Recettes du quotidien et suggestions du jour — pour ne plus jamais demander « qu\u2019est-ce qu\u2019on mange ? ».',
    icon: BookOpen,
    category: 'cuisine',
  },
  {
    view: 'smart-shop',
    href: '/dashboard/smart-shop',
    label: 'Smart Shop',
    description:
      'Courses intelligentes : scan des produits, prix enregistrés, liste partagée et passage en caisse.',
    icon: ShoppingCart,
    category: 'cuisine',
  },
  {
    view: 'stock',
    href: '/dashboard/stock',
    label: 'Stock maison',
    description:
      'Inventaire des placards et produits de la maison : sachez toujours ce qu\u2019il faut racheter.',
    icon: Boxes,
    category: 'cuisine',
  },
  {
    view: 'frigo',
    href: '/dashboard/frigo',
    label: 'Frigo Intelligent',
    description:
      'Produits du frigo avec dates de péremption : alertes J-3/J-1/J-0, ajout automatique depuis les courses et gaspillage évité en FCFA.',
    icon: Refrigerator,
    category: 'cuisine',
  },

  /* ── Famille & organisation ── */
  {
    view: 'messages',
    href: '/dashboard/messages',
    label: 'Mur Familial',
    description:
      'Messages, photos et notes vocales de toute la famille, réunis sur un mur commun.',
    icon: MessageSquare,
    category: 'famille',
  },
  {
    view: 'agenda',
    href: '/dashboard/agenda',
    label: 'Agenda',
    description:
      'Rendez-vous, événements et sorties de la famille, partagés avec tout le foyer.',
    icon: CalendarDays,
    category: 'famille',
  },
  {
    view: 'reminders',
    href: '/dashboard/reminders',
    label: 'Rappels',
    description:
      'Rappels programmés et récurrents : vaccins, factures, anniversaires, entretien de la maison.',
    icon: AlarmClock,
    category: 'famille',
  },
  {
    href: '/dashboard/family',
    label: 'Famille',
    description:
      'Membres du foyer, badges QR personnels, détection de présence et carnet santé.',
    icon: User,
    category: 'famille',
  },
  {
    view: 'interactions',
    href: '/dashboard/interactions',
    label: 'Historique',
    description:
      'Retrouvez tout ce qui s\u2019est passé : scans des QR, demandes, interactions et alertes.',
    icon: Clock,
    category: 'famille',
  },

  /* ── Médias & ambiance ── */
  {
    href: '/dashboard/playlists',
    label: 'Playlists & Films',
    description:
      'Playlists de la maison et recommandations de films pour vos soirées en famille.',
    icon: Clapperboard,
    category: 'medias',
  },
  {
    view: 'youtube',
    href: '/dashboard/youtube',
    label: 'YouTube',
    description:
      'Chaînes et vidéos approuvées par le foyer, diffusables sur la télévision.',
    icon: Youtube,
    category: 'medias',
  },
  {
    view: 'radio',
    href: '/dashboard/radio',
    label: 'Radio',
    description:
      'Radios et ambiances sonores pour accompagner chaque moment de la journée.',
    icon: Radio,
    category: 'medias',
  },
  {
    view: 'media',
    href: '/dashboard/media',
    label: 'Médiathèque',
    description:
      'Photos et vidéos de la famille, à diffuser sur les QR codes et la tablette.',
    icon: Images,
    category: 'medias',
  },

  /* ── Infos & vie pratique ── */
  {
    view: 'infos',
    href: '/dashboard/infos',
    label: 'Infos & Actualités',
    description:
      'Titres du jour, horoscope et éphéméride, glissés dans vos espaces du quotidien.',
    icon: Newspaper,
    category: 'pratique',
  },
  {
    view: 'life-hub',
    href: '/dashboard/life-hub',
    label: 'Vie pratique',
    description:
      'Électroménager, entretien et organisateur de la vie de la maison.',
    icon: LifeBuoy,
    category: 'pratique',
  },
  {
    view: 'panic',
    href: '/dashboard/panic',
    label: 'Panique',
    description:
      'Bouton d\u2019urgence : alerte immédiate de la famille et appel automatique aux secours.',
    icon: Siren,
    category: 'pratique',
  },

  /* ── Compte & réglages ── */
  {
    view: 'pricing',
    href: '/dashboard/pricing',
    label: 'Abonnement',
    description:
      'Votre plan Maellis, les factures et les moyens de paiement du foyer.',
    icon: CreditCard,
    category: 'compte',
  },
  {
    view: 'billing',
    href: '/dashboard/billing',
    label: 'Abonnement & factures',
    description:
      'Historique des factures, reçus et gestion du paiement du foyer.',
    icon: Receipt,
    category: 'compte',
  },
  {
    href: '/dashboard/settings',
    label: 'Paramètres',
    description:
      "Emails du foyer, voix de l'assistant, template et connaissances de la maison.",
    icon: Settings,
    category: 'compte',
  },
  {
    view: 'wizard',
    href: '/dashboard/wizard',
    label: 'Configuration guidée',
    description:
      "Parcours d'installation pas à pas : pièces, QR codes et réglages essentiels.",
    icon: Sparkles,
    category: 'compte',
  },
];

/** Modules regroupés par catégorie (ordre stable) */
export function modulesByCategory(): Array<{
  category: ModuleCategory;
  label: string;
  modules: ModuleDef[];
}> {
  return MODULE_CATEGORY_ORDER.map((category) => ({
    category,
    label: MODULE_CATEGORY_LABELS[category],
    modules: MODULES_CATALOG.filter((m) => m.category === category),
  }));
}

/** Trouve le module correspondant à un pathname réel (fil d'Ariane) */
export function findModuleByPathname(pathname: string): ModuleDef | undefined {
  return MODULES_CATALOG.find(
    (m) => pathname === m.href || pathname.startsWith(m.href + '/'),
  );
}
