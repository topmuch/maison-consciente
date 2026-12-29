'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { CallFab } from '@/components/scan/call-modal';
import { MessageFab, WifiFab, NightVeil } from '@/components/scan/portal-fabs';
import { useNightMode } from '@/hooks/use-night-mode';
import { CallReceivedOverlay } from '@/components/scan/call-received';
import { IdleScreen } from '@/components/scan/idle/idle-screen';
import { PhotoTabSlideshow } from '@/components/scan/photo-tab-slideshow';
import { bindWakeLockOnVisibility, keepAudioAlive, keepScreenOn } from '@/lib/tablet-mode';
import { playCallAnswered } from '@/lib/ding-dong';
import { speak } from '@/lib/maellis-voice';
import type { InternalCallPayload } from '@/lib/quick-messages';
import {
  MapPin,
  Wrench,
  Hand,
  ListChecks,
  Utensils,
  Bed,
  Bath,
  Sofa,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
  Flower2,
  Coffee,
  Sparkles,
  Loader2,
  AlertCircle,
  Home,
  RefreshCw,
  Lock,
  Unlock,
  Clapperboard,
  Newspaper,
  CalendarDays,
  ShoppingCart,
  UsersRound,
  Tv2,
  Images,
  ChefHat,
  Search,
  ArrowLeft,
  Maximize2,
  Minimize2,
  Play,
  X,
  MessagesSquare,
  Wifi,
  Radio,
  MessageSquareHeart,
  HeartPulse,
  Compass,
  AppWindow,
  Siren,
  WifiOff,
} from 'lucide-react';
import {
  MessagesCard,
  PostItsCard,
  CoursesCard,
  VaultCard,
  RecipesCard,
  AmbianceCard,
  MediaCard,
  NewsCard,
  MediaLibraryCard,
  PhotosCard,
  SosCard,
  WeatherCard,
  WellnessCard,
  TimerCard,
  WifiCard,
  MenuCard,
  PlaylistsCard,
  FamilyPresenceCard,
  MenuTodayCard,
  PortalMessagesCard,
  VoiceRecordButton,
  type HouseholdMenu,
  type FamilyMessage,
  type ShoppingListData,
  type PublicSecret,
  type RecipeData,
  type SoundscapeData,
  type ContactData,
  type WeatherData,
  type MediaData,
  type NewsItem,
  type MediaLibraryItem,
  type PlaylistData,
  type FamilyMemberData,
  type FamilyStatusMember,
  type MenuTodayData,
  type EntryMessageData,
} from '@/components/scan/family-widgets';
import { MaellisVoiceOverlay } from '@/components/voice/maellis-voice-overlay';
import { AssistantNameProvider } from '@/lib/assistant-name-context';
import { AppsGrid } from '@/components/scan/apps-grid';
import type { AppShortcut } from '@/lib/apps-shortcuts';
import { TimeBriefingBand } from '@/components/scan/time-briefing';
import { FamilyTasksCard, type FamilyTaskItem } from '@/components/scan/family-tasks-card';
import { AppliancesCard, type ApplianceItem } from '@/components/scan/appliances-card';
import { PanicButton } from '@/components/scan/panic-button';
import {
  HousekeeperJournal,
  type HousekeeperJournalLog,
} from '@/components/housekeeper/housekeeper-journal';
import { YouTubeShowcaseCard, type ScanYouTubeData, type ScanYouTubeItem } from '@/components/scan/youtube-showcase';
import {
  RadioCard,
  HoroscopeCard,
  EphemeridesCard,
  AgendaCard,
  type RadioStationData,
  type PortalData,
} from '@/components/scan/portal-widgets';
import {
  LifePlacesCard,
  RepairTipsCard,
  RoomTasksCard,
  ShopFavoritesCard,
  type ProxPlaceData,
  type RepairTipData,
  type RoomTaskData,
  type ShoppingFavData,
  type ExpiringProductData,
} from '@/components/scan/life-widgets';
import { SmartShopSection } from '@/components/scan/smart-shop-section';
import { FamilyVoiceRecorder } from '@/components/scan/family-voice-recorder';
import { ZoneVoiceMessages } from '@/components/scan/zone-voice-messages';
import { FrigoMiniCard } from '@/components/frigo/frigo-mini-card';
import { ScanVoiceIntegration } from '@/components/voice/scan-voice-assistant';
import { CastTvModal } from '@/components/scan/cast-tv-modal';
import { SoundBed } from '@/components/ambient/sound-bed';
import { appOffline, dateFR, portalKey } from '@/lib/app-offline';

/* ═══════════════════════════════════════════════════════════════
   PORTAIL FAMILIAL — CONCEPT 1 « COCKPIT IMMERSIF »
   (style Apple Home / Control4 — maquette validée)

   La PHOTO DE LA PIÈCE prend tout l'écran ; les widgets flottent
   par-dessus en glassmorphism ; NAVIGATION VERTICALE à gauche ;
   orbe vocal Maellis centré en bas.

   Vue partagée QR (/scan/[slug]) et TABLETTE (/display/[token]).

   Données 100 % réelles (/api/scan) : zones, météo du foyer,
   famille à la maison (statuts réels), module YouTube, radio,
   mur familial du jour, post-its, courses, coffre-fort public,
   recettes, ambiances, actualités, photos de la famille, SOS.

   ONGLETS PAR ZONE (chaque pièce ne montre que ce qui a du sens) :
   • Salon / défaut  → Accueil · Adresses · Dépannage · Divert. · Infos · Agenda · SmartShop · Famille · Photos · Messages · Santé · Activités
   • Cuisine         → Accueil · Tâches · RECETTES · Divert. · Infos · Agenda · SmartShop · Famille
   • Chambre         → Accueil · Ménage · Divert. · Infos · Agenda · Famille · Photos · PANIQUE (rouge)
   • Entrée/hall     → Accueil · Infos · WiFi · Message · Radio · PANIQUE (rouge)
     (portail INVITÉ — aucune donnée famille privée, filtrage serveur /api/scan)
   • Bain / WC       → Accueil · Infos · Famille
   • Bureau          → Accueil · Divert. · Infos · Agenda · Famille
   • Extérieur       → Accueil · Infos · Agenda · Famille
   ═══════════════════════════════════════════════════════════════ */

const ZONE_ICONS: Record<string, React.ElementType> = {
  Utensils,
  Bed,
  Bath,
  Sofa,
  DoorOpen,
  Lamp,
  WashingMachine,
  Sun,
  Warehouse,
  Gamepad2,
  Flower2,
  Coffee,
};

const ZONE_COLORS: Record<string, { hex: string }> = {
  gold: { hex: '#00e5d0' },
  copper: { hex: '#ff6b4a' },
  violet: { hex: '#8b5cf6' },
  emerald: { hex: '#34d399' },
  rose: { hex: '#fb7185' },
  sky: { hex: '#38bdf8' },
};

/* ── Photos réelles des pièces (public/maellis) — même mapping que le hub ── */
const ROOM_PHOTOS: Array<{ match: RegExp; photo: string }> = [
  { match: /cuisine|kitchen/i, photo: '/maellis/cuisine.jpg' },
  { match: /chambre|bedroom|lit\b|bed\b|couch|sofa/i, photo: '/maellis/chambre.jpg' },
  { match: /salle de bain|bain|bathroom|douche|shower|wc\b|toilette/i, photo: '/maellis/salle-de-bain.jpg' },
  { match: /salle [àa] manger|dining/i, photo: '/maellis/salle-a-manger.jpg' },
  { match: /bureau|office|étude|etude|desk/i, photo: '/maellis/bureau.jpg' },
  { match: /atelier|workshop|bricolage/i, photo: '/maellis/atelier.jpg' },
  { match: /terrasse|terrace|jardin|garden|patio/i, photo: '/maellis/terrasse.jpg' },
  { match: /garage|parking/i, photo: '/maellis/garage.jpg' },
  { match: /entr[ée]e|hall|porch/i, photo: '/maellis/entree.jpg' },
  { match: /salon|living|séjour|sejour/i, photo: '/maellis/salon.jpg' },
];

function roomPhoto(name: string): string | null {
  const hit = ROOM_PHOTOS.find((r) => r.match.test(name));
  return hit ? hit.photo : null;
}

/* ── Onglets disponibles selon le type de pièce ── */
type TabKey =
  | 'accueil'
  | 'adresses'
  | 'depannage'
  | 'menage'
  | 'taches'
  | 'divert'
  | 'recettes'
  | 'infos'
  | 'apps'
  | 'agenda'
  | 'shop'
  | 'famille'
  | 'photos'
  | 'messages'
  | 'sante'
  | 'activites'
  | 'wifi'
  | 'messagerie'
  | 'radio'
  | 'panique';

const TAB_META: Record<TabKey, { label: string; icon: React.ElementType }> = {
  accueil: { label: 'Accueil', icon: Home },
  adresses: { label: 'Adresses', icon: MapPin },
  depannage: { label: 'Dépannage', icon: Wrench },
  menage: { label: 'Ménage', icon: ListChecks },
  taches: { label: 'Tâches', icon: Hand },
  divert: { label: 'Divert.', icon: Clapperboard },
  apps: { label: 'Apps', icon: AppWindow },
  recettes: { label: 'Recettes', icon: ChefHat },
  infos: { label: 'Infos', icon: Newspaper },
  agenda: { label: 'Agenda', icon: CalendarDays },
  shop: { label: 'SmartShop', icon: ShoppingCart },
  famille: { label: 'Famille', icon: UsersRound },
  photos: { label: 'Photos', icon: Images },
  messages: { label: 'Messages', icon: MessagesSquare },
  sante: { label: 'Santé', icon: HeartPulse },
  activites: { label: 'Activités', icon: Compass },
  wifi: { label: 'WiFi', icon: Wifi },
  messagerie: { label: 'Laisser un message', icon: MessageSquareHeart },
  radio: { label: 'Radio', icon: Radio },
  panique: { label: 'Panique', icon: Siren },
};

function zoneTabs(zoneName: string): TabKey[] {
  const n = zoneName.toLowerCase();
  // Cuisine : Recettes (menu + découverte TheMealDB) et Divertissement
  // (Films puis Musique, chacun avec ses onglets)
  if (n.includes('cuisine') || n.includes('kitchen'))
    return ['accueil', 'taches', 'recettes', 'divert', 'infos', 'agenda', 'shop', 'famille'];
  if (n.includes('bain') || n.includes('bathroom') || n.includes('wc') || n.includes('toilette'))
    return ['accueil', 'infos', 'famille'];
  // Entrée : portail INVITÉ — accueil (WiFi) + infos + messagerie vocale
  // (« Laisser un message ») + Radio, puis Bouton PANIQUE ROUGE juste
  // en dessous de la Radio (demande du foyer).
  // Aucune donnée famille privée (mur, post-its, statuts, courses).
  if (n.includes('entr') || n.includes('hall') || n.includes('couloir'))
    return ['accueil', 'infos', 'wifi', 'messagerie', 'radio', 'panique'];
  if (n.includes('chambre') || n.includes('bedroom'))
    return ['accueil', 'menage', 'divert', 'infos', 'agenda', 'famille', 'photos', 'panique'];
  if (n.includes('bureau') || n.includes('office'))
    return ['accueil', 'divert', 'infos', 'agenda', 'famille'];
  if (n.includes('jardin') || n.includes('garage') || n.includes('terrasse') || n.includes('ext'))
    return ['accueil', 'infos', 'agenda', 'famille'];
  // Salon (pièces de vie) : tuiles Apps (Netflix, TikTok, Spotify…)
  // affichées DIRECTEMENT sur l'accueil sous « Diffuser sur TV »
  // (plus d'onglet Apps dédié — demandé par le foyer), puis Vie pratique
  // (adresses + dépannage express remplis dans le dashboard), onglet
  // Messages sous Photos, puis Santé et Activités juste en dessous.
  return ['accueil', 'adresses', 'depannage', 'divert', 'infos', 'agenda', 'shop', 'famille', 'photos', 'messages', 'sante', 'activites'];
}

/** Pièce de vie (branche par défaut de zoneTabs) — détermine si les
 *  tuiles Apps s'affichent directement sur l'accueil du portail. */
function isSalonZone(zoneName: string): boolean {
  const n = zoneName.toLowerCase();
  if (n.includes('cuisine') || n.includes('kitchen')) return false;
  if (n.includes('bain') || n.includes('bathroom') || n.includes('wc') || n.includes('toilette')) return false;
  if (n.includes('entr') || n.includes('hall') || n.includes('couloir')) return false;
  if (n.includes('chambre') || n.includes('bedroom')) return false;
  if (n.includes('bureau') || n.includes('office')) return false;
  if (n.includes('jardin') || n.includes('garage') || n.includes('terrasse') || n.includes('ext')) return false;
  return true;
}

interface ScanFamilyMember {
  name: string;
  avatarColor: string;
  status: string;
}

interface ScanResult {
  zone: {
    id: string;
    name: string;
    icon: string;
    color: string;
    /** v47 — id du foyer : permet au portail de charger le slideshow
        photos dédié (/api/photos/<householdId>/slideshow, guard zone) */
    householdId: string;
    householdName: string;
    interactionCount: number;
  };
  displayInfo?: {
    message: string | null;
  };
  widgets: string[];
  media: MediaData;
  youtube?: ScanYouTubeData;
  radio?: RadioStationData[];
  portal?: PortalData;
  suggestion: {
    title: string;
    message: string;
    actionType: 'music' | 'recipe' | 'note' | 'none';
  };
  fullSuggestion?: {
    greeting?: string;
    suggestion?: string;
    suggestionIcon?: string;
  };
  familyMessages: FamilyMessage[];
  zonePostIts: FamilyMessage[];
  shoppingList: ShoppingListData | null;
  shoppingLists?: ShoppingListData[];
  publicSecrets: PublicSecret[];
  recipes: RecipeData[];
  menu: HouseholdMenu;
  soundscapes: SoundscapeData[];
  emergencyContacts: ContactData[];
  /** Vie pratique : adresses, FAQ dépannage, checklists, favoris courses, péremption */
  life?: {
    places: ProxPlaceData[];
    tips: RepairTipData[];
    tasks: RoomTaskData[];
    favorites: ShoppingFavData[];
    expiring: ExpiringProductData[];
    /** Appareils & garanties (Vie pratique — alerte fin de garantie) */
    appliances?: ApplianceItem[];
  } | null;
  weather: WeatherData;
  context: { hour: number; weekday: string };
  news?: NewsItem[];
  mediaLibrary?: MediaLibraryItem[];
  /** Vidéos du foyer (Mode TV) — séparées des photos (fix covers). */
  mediaVideos?: MediaLibraryItem[];
  /** Messages non lus laissés sur le QR de l'entrée (badge Onglet Messages). */
  entryUnread?: number;
  /** Module 2 « Infos ménage » — mouvements femme de ménage non vus par la famille (badge Onglet Messages). */
  housekeeperUnread?: number;
  /** Message d'urgence pré-rempli (module Panique du dashboard) — 1ʳᵉ ligne du WhatsApp du bouton panique. */
  panicMessage?: string | null;
  /** QR Salon — onglet Santé (rappels du foyer : médicaments, RDV…) */
  health?: ScanHealthItem[];
  /** QR Salon — onglet Activités (sorties & partenaires de la conciergerie) */
  activities?: ScanActivityItem[];
  /** QR Salon — gros boutons Apps (Netflix, TikTok, Spotify… liens profonds) */
  apps?: AppShortcut[];
  /** QR Cuisine — onglet Tâches familiales (« Je prends / Fait ») */
  familyTasks?: FamilyTaskItem[];
  family?: ScanFamilyMember[];
  /** Portail invité : true pour les zones entrée/hall (payload filtré côté serveur). */
  isEntrance?: boolean;
  householdMaisonCode?: string | null;
  /** Template QR du foyer (« nexus-modern » = ancien avec images de fond,
      « dark » = même architecture sur fond noir pur sans images). */
  templateSlug?: string | null;
  /* ── Widgets famille Maellis (sessions HEAD) ── */
  playlists?: PlaylistData[];
  familyMembers?: FamilyMemberData[];
  familyStatus?: {
    members: FamilyStatusMember[];
    presentCount: number;
    absentCount: number;
  };
  menuToday?: MenuTodayData | null;
}

/* ── QR Salon : rappels santé (onglet Santé) ── */
interface ScanHealthItem {
  id: string;
  text: string;
  triggerAt: string;
  type: string;
  isRecurring: boolean;
  notified: boolean;
}

/* ── QR Salon : activités & sorties (onglet Activités) ── */
interface ScanActivityItem {
  id: string;
  title: string;
  category: string;
  description?: string | null;
  distance?: string | null;
  link?: string | null;
  isPartner: boolean;
  whatsappNumber?: string | null;
  image?: string | null;
  priceHint?: string | null;
  hoursHint?: string | null;
  address?: string | null;
}

type ScanState =
  | { status: 'loading' }
  | { status: 'success'; data: ScanResult }
  | { status: 'locked'; householdName?: string }
  | { status: 'error'; message: string };

const ACCESS_CODE_KEY = 'mc-scan-access-code';

function getStoredAccessCode(): string {
  try {
    return sessionStorage.getItem(ACCESS_CODE_KEY) || '';
  } catch {
    return '';
  }
}

/* ── Miniature de photo de famille (accueil) ── */
function PhotoThumb({ item, accent }: { item: MediaLibraryItem; accent: string }) {
  return (
    <a
      href={`/api/media?id=${item.id}`}
      target="_blank"
      rel="noopener noreferrer"
      className="group relative block aspect-square overflow-hidden rounded-2xl border border-white/10 bg-black/40"
      title={item.name}
    >
      { }
      <img
        src={`/api/media?id=${item.id}`}
        alt={item.name}
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <span
        className="absolute inset-0 rounded-2xl opacity-0 transition-opacity group-hover:opacity-100"
        style={{ boxShadow: `inset 0 0 0 2px ${accent}88` }}
      />
    </a>
  );
}

/* ── Recette « découverte » TheMealDB (onglet Recettes de la cuisine) ── */
interface DiscoveryMeal {
  id: string;
  title: string;
  thumbnail: string | null;
  category: string | null;
  area: string | null;
  instructions: string | null;
  tags: string[];
  ingredients: { name: string; measure: string }[];
  ingredientCount: number;
  estimatedDifficulty: 'facile' | 'moyen' | 'avancé';
}

export function ScanPortalView({
  slug,
  voiceOrb = 'scan',
}: {
  slug: string;
  /** 'scan' = orbe SSE intégrée · 'maellis' = overlay vocal Maellis (Web Speech) */
  voiceOrb?: 'scan' | 'maellis';
}) {
  const [state, setState] = useState<ScanState>({ status: 'loading' });
  const [hour, setHour] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // Mode hors-ligne : date du « dernier état connu » IndexedDB affiché
  // (bandeau ambré + menu du jour / recettes sauvegardés par zone)
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState(false);
  // Concept 1 : navigation verticale à gauche — onglet selon la pièce
  const [tab, setTab] = useState<TabKey>('accueil');
  /* v49 — MODE NUIT du portail ACTIF : même hook que la veille
     (22 h–7 h, override localStorage mc-night-mode-override) ; le
     voile NightVeil assombrit l'ensemble du portail en usage actif. */
  const night = useNightMode();
  const [isFullscreen, setIsFullscreen] = useState(false);
  // Lecteur « À la une » (héros multimédia de l'accueil)
  const [heroPlaying, setHeroPlaying] = useState<ScanYouTubeItem | null>(null);
  // Modal « Diffuser sur TV » (Google Cast + Mode TV Samsung)
  const [tvModal, setTvModal] = useState(false);
  // Recettes « découverte » TheMealDB (cuisine — même source que le dashboard)
  const [discovery, setDiscovery] = useState<DiscoveryMeal[]>([]);
  const [discoMeal, setDiscoMeal] = useState<DiscoveryMeal | null>(null);
  // ── Onglet Messages (Feature 3) : messages laissés sur le QR entrée ──
  const [entryMsgs, setEntryMsgs] = useState<EntryMessageData[] | null>(null);
  const [entryMsgsLoading, setEntryMsgsLoading] = useState(false);  // Badge non-lus : null → valeur du payload /api/scan, sinon valeur live (SSE)
  const [entryUnreadState, setEntryUnreadState] = useState<number | null>(null);

  /* ── Module 2 « Infos ménage » : sous-onglets de l'onglet Messages du salon ── */
  const [msgSub, setMsgSub] = useState<'entree' | 'menage'>('entree');
  const [hkUnreadState, setHkUnreadState] = useState<number | null>(null);
  const [hkLogs, setHkLogs] = useState<HousekeeperJournalLog[] | null>(null);
  const [hkName, setHkName] = useState<string | null>(null);
  const [hkLoading, setHkLoading] = useState(false);
  // ── Présence unifiée (FIX) : tenue dans l'état du composant pour se
  // rafraîchir immédiatement après « C'est moi ! » (voir refreshFamilyStatus).
  const [familyStatus, setFamilyStatus] = useState<ScanResult['familyStatus'] | null>(null);
  // ── Sonnette interne (v39) : appels temps réel entre pièces ──
  const [incomingCall, setIncomingCall] = useState<InternalCallPayload | null>(null);
  const [callRefresh, setCallRefresh] = useState(0); // déclenche le rechargement des cards Sonnette
  const incomingCallRef = useRef<InternalCallPayload | null>(null);
  const sentCallIdsRef = useRef<Set<string>>(new Set()); // appels envoyés DEPUIS ce portail
  const dismissedCallsRef = useRef<Set<string>>(new Set()); // appels fermés sans réponse
  const zoneNameRef = useRef<string>('');

  const zoneSlug = decodeURIComponent(slug);

  const fetchScanData = async (accessCode?: string): Promise<ScanResult | { error: string } | { locked: string }> => {
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: zoneSlug,
          accessCode: accessCode || getStoredAccessCode() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        // Ext. 1 : foyer protégé par code d'accès
        if (data?.error === 'CODE_REQUIS') {
          return { locked: data?.householdName || '' };
        }
        return {
          error:
            data?.error === 'QR code non reconnu'
              ? "Ce QR code n'est pas reconnu par la maison."
              : data?.error || 'Une erreur est survenue lors du scan.',
        };
      }
      // Succès : le payload devient le « dernier état connu » (IndexedDB)
      // — menu du jour, recettes et widgets restent lisibles hors-ligne.
      setOfflineSince(null);
      void appOffline.savePayload(portalKey(zoneSlug), { data, savedAt: Date.now() });
      return data as ScanResult;
    } catch {
      // Réseau indisponible : repli sur le dernier état connu de cette zone
      try {
        const payload = await appOffline.getPayload(portalKey(zoneSlug));
        if (payload?.data) {
          setOfflineSince(payload.savedAt);
          return payload.data as ScanResult;
        }
      } catch {
        /* IndexedDB indisponible — on passe à l'erreur réseau classique */
      }
      return {
        error: !appOffline.isOnline()
          ? 'Vous êtes hors ligne et ce QR n\u2019a pas encore été visité. Reconnectez-vous puis réessayez.'
          : 'Connexion impossible. Vérifiez votre réseau.',
      };
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Passe 1 : sans code (ou code mémorisé du foyer) ; passe 2 : découverte du verrou
      const result = await fetchScanData();
      if (cancelled) return;
      if ('error' in result) {
        setState({ status: 'error', message: result.error });
        return;
      }
      if ('locked' in result) {
        // Un code mémorisé pourrait être périmé : 2e tentative à vide pour confirmer le verrou
        try { sessionStorage.removeItem(ACCESS_CODE_KEY); } catch { /* ignore */ }
        setState({ status: 'locked', householdName: result.locked });
        return;
      }
      setHour(new Date().getHours());
      setTab('accueil');
      setState({ status: 'success', data: result });
    })();
    return () => {
      cancelled = true;
    };
  }, [zoneSlug, refreshKey]);

  const submitAccessCode = async () => {
    const code = codeInput.trim();
    if (!code) return;
    setCodeError(false);
    setState({ status: 'loading' });
    const result = await fetchScanData(code);
    if ('locked' in result) {
      setCodeError(true);
      setState({ status: 'locked', householdName: result.locked });
      return;
    }
    if ('error' in result) {
      setState({ status: 'error', message: result.error });
      return;
    }
    // Code valide : mémorisé pour ce foyer (session tablette)
    try { sessionStorage.setItem(ACCESS_CODE_KEY, code); } catch { /* ignore */ }
    setHour(new Date().getHours());
    setState({ status: 'success', data: result });
  };

  const retryScan = async () => {
    setState({ status: 'loading' });
    const result = await fetchScanData();
    if ('error' in result) {
      setState({ status: 'error', message: result.error });
      return;
    }
    if ('locked' in result) {
      setState({ status: 'locked', householdName: result.locked });
      return;
    }
    setHour(new Date().getHours());
    setState({ status: 'success', data: result });
  };

  /* ── Plein écran (bouton demandé) ── */
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // refusé (iframe sans allow) — pas bloquant
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  /* ── Onglet Messages : liste des messages laissés sur le QR entrée ── */
  const fetchEntryMessages = async () => {
    setEntryMsgsLoading(true);
    try {
      const res = await fetch(`/api/scan/entry-messages?slug=${encodeURIComponent(zoneSlug)}`);
      const data = await res.json();
      if (data?.success) {
        setEntryMsgs(data.messages as EntryMessageData[]);
        setEntryUnreadState(data.unread ?? 0);
      }
    } catch {
      /* silencieux — la liste précédente reste affichée */
    } finally {
      setEntryMsgsLoading(false);
    }
  };

  // Ouverture de l'onglet : charge la liste puis marque tout comme lu
  // (le badge visuel repasse à zéro, les non-lus gardent leur chip « Nouveau »)
  const openMessagesTab = () => {
    void fetchEntryMessages().then(() => {
      fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark-entry-messages-read', zoneSlug }),
      })
        .then(() => setEntryUnreadState(0))
        .catch(() => {
          /* le badge restera tel quel — non bloquant */
        });
    });
  };

  const handleTabClick = (t: TabKey) => {
    setTab(t);
    if (t === 'messages') openMessagesTab();
  };

  /* ── Module 2 « Infos ménage » : journal de la femme de ménage ──
     Sous-onglet du salon : charge le journal puis marque les mouvements
     majeurs (arrivée / départ / terminé / anomalie) comme vus → le
     badge ménage de l'onglet Messages repasse à zéro. */
  const fetchHousekeeper = async () => {
    setHkLoading(true);
    try {
      const res = await fetch(`/api/scan/housekeeper?slug=${encodeURIComponent(zoneSlug)}`);
      const data = await res.json();
      if (data?.success) {
        setHkLogs((data.logs ?? []) as HousekeeperJournalLog[]);
        setHkName(data.housekeeperName ?? null);
        setHkUnreadState(data.unread ?? 0);
      }
    } catch {
      /* silencieux — le journal précédent reste affiché */
    } finally {
      setHkLoading(false);
    }
  };

  const openMenageSub = () => {
    setMsgSub('menage');
    void fetchHousekeeper().then(() => {
      fetch('/api/scan/actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark-housekeeper-read', zoneSlug }),
      })
        .then(() => setHkUnreadState(0))
        .catch(() => {
          /* non bloquant */
        });
    });
  };

  /* ── Rafraîchissement silencieux du payload /api/scan (après une
        session scanner SmartShop : liste, budget, stock à jour)
        SANS réinitialiser l'onglet courant ni l'affichage. ── */
  const silentRefresh = async () => {
    const result = await fetchScanData();
    if ('error' in result || 'locked' in result) return;
    setState((prev) => (prev.status === 'success' ? { status: 'success', data: result } : prev));
  };

  // Sync du badge avec chaque nouvelle charge du payload /api/scan
  useEffect(() => {
    if (state.status === 'success') {
      setEntryUnreadState(state.data.entryUnread ?? 0);
      setHkUnreadState(state.data.housekeeperUnread ?? 0);
      // Présence unifiée : réinitialisée à chaque scan de zone
      setFamilyStatus(state.data.familyStatus ?? null);
    }
  }, [state]);

  /* ── Présence en direct : rafraîchit les membres juste après une
        identification « C'est moi ! » (l'API publique renvoie les
        statuts de scan réels — même source que le payload). ── */
  const refreshFamilyStatus = async () => {
    try {
      const res = await fetch(`/api/family/status?zoneSlug=${encodeURIComponent(zoneSlug)}`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.members)) {
        setFamilyStatus({
          members: data.members,
          presentCount: typeof data.presentCount === 'number' ? data.presentCount : 0,
          absentCount: typeof data.absentCount === 'number' ? data.absentCount : 0,
        });
      }
    } catch {
      /* silencieux — l'affichage reste sur les dernières données */
    }
  };

  // Réf. de l'onglet courant pour les écouteurs SSE (sans re-souscrire)
  const tabRef = useRef(tab);
  tabRef.current = tab;
  incomingCallRef.current = incomingCall;
  zoneNameRef.current =
    state.status === 'success' ? state.data.zone.name : zoneNameRef.current;

  /* ── Temps réel (SSE) : un message laissé sur l'QR entrée met à jour
     le badge de l'onglet Messages — et rafraîchit la liste si elle est ouverte ── */
  const portalLive = state.status === 'success';
  useEffect(() => {
    if (!portalLive) return;
    const es = new EventSource(`/api/scan-sse?slug=${encodeURIComponent(zoneSlug)}`);
    es.addEventListener('new-message', () => {
      if (tabRef.current === 'messages') {
        void fetchEntryMessages();
        fetch('/api/scan/actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'mark-entry-messages-read', zoneSlug }),
        })
          .then(() => setEntryUnreadState(0))
          .catch(() => {});
      } else {
        setEntryUnreadState((prev) => (prev ?? 0) + 1);
      }
    });

    /* ── SONNETTE INTERNE (v39) : un appel pour quelqu'un de CETTE pièce
          (ou dont la pièce est inconnue) sonne sur cette tablette ── */
    es.addEventListener('internal-call', (e) => {
      try {
        const call = JSON.parse((e as MessageEvent).data) as InternalCallPayload;
        setCallRefresh((c) => c + 1); // l'historique et les compteurs se rechargent
        const zone = zoneNameRef.current.trim().toLowerCase();
        const target = call.toRoomLabel?.trim().toLowerCase() ?? '';
        if (zone && (target === zone || target === '')) {
          // v40 — l'appel précédent (supplanté, jamais répondu) ne doit pas
          // réapparaître via le polling : on le marque comme écarté
          setIncomingCall((prev) => {
            if (prev && prev.id !== call.id) dismissedCallsRef.current.add(prev.id);
            return call;
          });
        }
      } catch {
        /* payload SSE invalide — ignoré */
      }
    });

    /* Réponse de l'appel : overlay fermé si c'était CETTE tablette,
       notification si CE portail était l'expéditeur */
    es.addEventListener('internal-call-answered', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          callId: string;
          toName: string;
          answerText: string;
          kind?: string;
        };
        setCallRefresh((c) => c + 1);
        if (incomingCallRef.current?.id === data.callId) {
          dismissedCallsRef.current.add(data.callId);
          setIncomingCall(null); // répondu depuis un autre appareil de la pièce
        }
        if (sentCallIdsRef.current.has(data.callId)) {
          playCallAnswered();
          toast.success(
            data.kind === 'later'
              ? `⏰ ${data.toName} répondra plus tard`
              : `✅ ${data.toName} : ${data.answerText}`
          );
          speak(
            data.kind === 'later'
              ? `${data.toName} verra le message plus tard.`
              : `${data.toName} répond : ${data.answerText}.`
          );
        }
      } catch {
        /* payload SSE invalide — ignoré */
      }
    });

    /* Statuts (delivered / read) → badges de l'historique */
    es.addEventListener('internal-call-status', () => setCallRefresh((c) => c + 1));

    return () => es.close();
  }, [portalLive, zoneSlug]);

  /* ── Sonnette : un appel envoyé depuis CE portail est tracé pour
        la notification de réponse (événement émis par CallModal) ── */
  useEffect(() => {
    const onCallSent = (e: Event) => {
      const id = (e as CustomEvent<{ callId: string }>).detail?.callId;
      if (id) sentCallIdsRef.current.add(id);
      setCallRefresh((c) => c + 1);
    };
    window.addEventListener('maellis-call-sent', onCallSent);
    return () => window.removeEventListener('maellis-call-sent', onCallSent);
  }, []);

  /* ── Sonnette : FILET DE SÉCURITÉ — si le SSE a raté un événement
        (Wi-Fi tablette, reconnexion), un polling toutes les 10 s
        récupère les appels en attente destinés à CETTE pièce.
        Les appels fermés sans réponse (60 s) ne se ré-affichent pas. ── */
  useEffect(() => {
    if (!portalLive) return;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=pending`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!data?.success || !Array.isArray(data.calls)) return;
        const zone = zoneNameRef.current.trim().toLowerCase();
        const candidate = (data.calls as Array<{
          id: string;
          toRoomLabel: string | null;
        }>).find((c) => {
          if (dismissedCallsRef.current.has(c.id)) return false;
          const target = c.toRoomLabel?.trim().toLowerCase() ?? '';
          return target === zone || target === '';
        });
        if (candidate && !incomingCallRef.current) {
          // Recharge le payload complet (audio inclus) via history
          const hres = await fetch(
            `/api/calls?zoneSlug=${encodeURIComponent(zoneSlug)}&action=history&limit=10`,
            { cache: 'no-store' }
          );
          const hdata = await hres.json();
          const full = (hdata?.calls ?? []).find(
            (c: { id: string; audioBase64: string | null }) => c.id === candidate.id
          );
          if (full) {
            setIncomingCall({
              id: full.id,
              fromMemberId: null,
              fromName: full.fromName,
              fromRoomLabel: full.fromRoomLabel,
              toMemberId: '',
              toName: full.toName,
              toRoomLabel: full.toRoomLabel,
              kind: full.kind,
              categoryId: full.categoryId,
              messageId: null,
              text: full.text,
              audioBase64: full.audioBase64,
              audioDuration: full.audioDuration,
              urgent: full.urgent,
              silent: false,
              createdAt: full.createdAt,
            });
          }
        }
      } catch {
        /* réseau — le prochain tick réessaie */
      }
    };
    const t = setInterval(() => void poll(), 10000);
    return () => clearInterval(t);
  }, [portalLive, zoneSlug]);

  /* Fermeture SANS réponse (60 s) : mémorise l'appel pour ne pas le ré-afficher */
  const closeIncomingCall = useCallback(() => {
    if (incomingCallRef.current) dismissedCallsRef.current.add(incomingCallRef.current.id);
    setIncomingCall(null);
  }, []);

  /* ── MODE TABLETTE ALWAYS-ON (v39) : écran allumé (Wake Lock) +
        audio toujours prêt (boucle silencieuse) tant que le portail
        est vivant — les appels arrivent même après des heures ── */
  useEffect(() => {
    if (!portalLive) return;
    void keepScreenOn();
    const unbindVis = bindWakeLockOnVisibility();
    const stopAudio = keepAudioAlive();
    return () => {
      unbindVis();
      stopAudio();
    };
  }, [portalLive]);

  /* ── « Lance la playlist X » (voix) → ouvre la modale Diffuser sur TV
     avec le mode d'emploi pas à pas (événement émis par l'orbe vocal) ── */
  useEffect(() => {
    const onTvCast = () => setTvModal(true);
    window.addEventListener('maellis-tv-cast', onTvCast);
    return () => window.removeEventListener('maellis-tv-cast', onTvCast);
  }, []);

  /* ── Recettes découverte TheMealDB : chargées pour la cuisine uniquement ── */
  const isKitchenZone =
    state.status === 'success' && /cuisine|kitchen/i.test(state.data.zone.name);

  useEffect(() => {
    if (!isKitchenZone) return;
    let cancelled = false;
    (async () => {
      try {
        // `seed` unique par chargement → suggestions ALÉATOIRES à chaque connexion
        const res = await fetch(`/api/themealdb?action=discover&count=8&seed=${Date.now()}`);
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.meals)) {
          setDiscovery(data.meals as DiscoveryMeal[]);
        }
      } catch {
        /* silencieux — la section découverte reste cachée */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isKitchenZone]);

  /* ── Recherche TheMealDB depuis le QR (plats, desserts, ingrédients…) ── */
  const [discoQuery, setDiscoQuery] = useState('');
  const [discoSearching, setDiscoSearching] = useState(false);
  // null = mode suggestions ; tableau = résultats de recherche affichés
  const [discoResults, setDiscoResults] = useState<DiscoveryMeal[] | null>(null);

  const searchDisco = async () => {
    const q = discoQuery.trim();
    if (!q || discoSearching) return;
    setDiscoSearching(true);
    try {
      const res = await fetch(`/api/themealdb?action=search&query=${encodeURIComponent(q)}&limit=12`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.external)) {
        setDiscoResults(data.external as DiscoveryMeal[]);
      } else {
        setDiscoResults([]);
      }
    } catch {
      setDiscoResults([]);
    } finally {
      setDiscoSearching(false);
    }
  };

  const accent =
    state.status === 'success'
      ? ZONE_COLORS[state.data.zone.color]?.hex || '#00e5d0'
      : '#00e5d0';

  /* ── Template QR du foyer ──
     « dark » = même architecture que le template ancien (mêmes widgets,
     mêmes onglets, mêmes cartes), mais fond noir pur : ni photo de la
     pièce plein écran, ni halos violets/corail en arrière-plan. */
  const qrIsDark = state.status === 'success' && state.data.templateSlug === 'dark';

  const greeting =
    hour !== null
      ? hour < 6
        ? 'Bonne nuit'
        : hour < 12
          ? 'Bonjour'
          : hour < 18
            ? 'Bon après-midi'
            : 'Bonsoir'
      : 'Bonjour';

  const full = state.status === 'success' ? state.data.fullSuggestion : null;

  /* ── Rendu d'un widget selon sa clé ── */
  const renderWidget = (key: string, i: number) => {
    if (state.status !== 'success') return null;
    const d = state.data;
    switch (key) {
      case 'weather':
        return <WeatherCard key={key} accent={accent} weather={d.weather} delay={0.12 + i * 0.05} />;
      case 'messages':
        return (
          <MessagesCard
            key={key}
            accent={accent}
            zoneSlug={zoneSlug}
            messages={d.familyMessages}
            delay={0.12 + i * 0.05}
          />
        );
      case 'postits':
        return (
          <PostItsCard
            key={key}
            accent={accent}
            zoneSlug={zoneSlug}
            postIts={d.zonePostIts}
            delay={0.12 + i * 0.05}
          />
        );
      case 'courses':
        return (
          <CoursesCard
            key={key}
            accent={accent}
            zoneSlug={zoneSlug}
            list={d.shoppingList}
            delay={0.12 + i * 0.05}
          />
        );
      case 'vault':
        return <VaultCard key={key} accent={accent} secrets={d.publicSecrets} delay={0.12 + i * 0.05} />;
      case 'recipes':
        return <RecipesCard key={key} accent={accent} recipes={d.recipes} delay={0.12 + i * 0.05} />;
      case 'ambiance':
        return (
          <AmbianceCard key={key} accent={accent} soundscapes={d.soundscapes} delay={0.12 + i * 0.05} />
        );
      case 'media':
        return <MediaCard key={key} accent={accent} media={d.media} delay={0.12 + i * 0.05} />;
      case 'news':
        return <NewsCard key={key} accent={accent} news={d.news as NewsItem[] | undefined} delay={0.12 + i * 0.05} />;
      case 'medialib':
        return (
          <MediaLibraryCard
            key={key}
            accent={accent}
            items={d.mediaLibrary as MediaLibraryItem[] | undefined}
            delay={0.12 + i * 0.05}
          />
        );
      case 'sos':
        return (
          <SosCard key={key} accent={accent} contacts={d.emergencyContacts} delay={0.12 + i * 0.05} />
        );
      case 'wellness':
        return (
          <WellnessCard key={key} accent={accent} zoneSlug={zoneSlug} delay={0.12 + i * 0.05} />
        );
      case 'timers':
        // Minuteur réservé à la cuisine (demande du foyer) — filet de
        // sécurité si un ancien payload en cache contient encore « timers »
        if (!isKitchenZone) return null;
        return <TimerCard key={key} accent={accent} delay={0.12 + i * 0.05} />;
      case 'playlists':
        return (
          <PlaylistsCard
            key={key}
            accent={accent}
            zoneSlug={zoneSlug}
            playlists={d.playlists || []}
            members={d.familyMembers || []}
            delay={0.12 + i * 0.05}
          />
        );
      case 'family':
        return (
          <FamilyPresenceCard
            key={key}
            accent={accent}
            members={familyStatus?.members ?? []}
            presentCount={familyStatus?.presentCount ?? 0}
            absentCount={familyStatus?.absentCount ?? 0}
            zoneSlug={zoneSlug}
            onIdentified={() => void refreshFamilyStatus()}
            delay={0.12 + i * 0.05}
          />
        );
      case 'menu':
        return <MenuTodayCard key={key} accent={accent} menu={d.menuToday ?? null} delay={0.12 + i * 0.05} />;
      default:
        return null;
    }
  };

  /* ── Héros multimédia « À la une » — FILM ALÉATOIRE à chaque connexion ── */
  const heroItem: ScanYouTubeItem | null = useMemo(() => {
    if (state.status !== 'success') return null;
    // Priorité aux films/vidéos ; si aucune vidéo, on pioche dans la musique.
    const videoPool: ScanYouTubeItem[] = [];
    const musicPool: ScanYouTubeItem[] = [];
    for (const c of state.data.youtube?.video ?? []) {
      for (const it of c.items ?? []) if (it.youtubeId) videoPool.push(it);
    }
    for (const c of state.data.youtube?.music ?? []) {
      for (const it of c.items ?? []) if (it.youtubeId) musicPool.push(it);
    }
    const pool = videoPool.length > 0 ? videoPool : musicPool;
    if (pool.length === 0) return null;
    // Tirage aléatoire : un nouveau film à chaque chargement (scan/connexion)
    return pool[Math.floor(Math.random() * pool.length)];
     
  }, [state.status]);

  return (
    <div
      className="relative min-h-screen"
      style={{
        background: qrIsDark
          ? '#000000'
          : 'radial-gradient(1200px 800px at 50% -10%, rgba(139,92,246,0.25), transparent 60%), radial-gradient(900px 600px at 90% 110%, rgba(255,107,74,0.18), transparent 55%), linear-gradient(180deg, #14101f 0%, #1a1330 45%, #120e1c 100%)',
      }}
    >
      {/* ═══ PHOTO DE LA PIÈCE PLEIN ÉCRAN (Concept 1 — template ancien
             uniquement) — RESTAURÉE en v50 (ticket utilisateur : « enlève
             le slide en fond d'écran dans les QR codes… restaure l'image
             du fond d'écran ») ; le diaporama des photos du foyer vit
             DÉSORMAIS dans l'onglet Photos (PhotoTabSlideshow) ═══ */}
      {!qrIsDark && state.status === 'success' && roomPhoto(state.data.zone.name) && (
        <div className="fixed inset-0 z-0" aria-hidden>
          <img
            src={roomPhoto(state.data.zone.name) as string}
            alt=""
            className="h-full w-full object-cover"
          />
          {/* Voiles pour la lisibilité : haut + bas + teinte accent */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(10,7,18,0.88) 0%, rgba(10,7,18,0.55) 30%, rgba(10,7,18,0.55) 60%, rgba(10,7,18,0.94) 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{ background: `radial-gradient(900px 500px at 85% 110%, ${accent}1f, transparent 60%)` }}
          />
        </div>
      )}

      <div className="relative z-10 mx-auto flex w-full max-w-[1500px] flex-col px-3 pb-36 pt-4 min-[768px]:px-5 min-[1400px]:px-8 min-[1400px]:pb-40 min-[1400px]:pt-6">
        {/* ─── BANDEAU HORS-LIGNE : dernier état connu IndexedDB (menu, recettes, widgets) ─── */}
        {offlineSince !== null && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.08] px-4 py-2.5 backdrop-blur-xl"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
              <p className="truncate text-xs font-medium text-amber-100/90">
                Mode hors-ligne — données du {dateFR(offlineSince)}
              </p>
            </div>
            <button
              onClick={() => void retryScan()}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Réessayer
            </button>
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          {/* ─── LOADING ─── */}
          {state.status === 'loading' && (
            <motion.div
              key="loading"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col items-center gap-5 py-16"
            >
              <div className="relative">
                <div
                  className="h-20 w-20 animate-pulse rounded-3xl border"
                  style={{ borderColor: `${accent}55`, background: `${accent}11` }}
                />
                <Loader2
                  className="absolute inset-0 m-auto h-8 w-8 animate-spin"
                  style={{ color: accent }}
                />
              </div>
              <p className="text-sm tracking-wide text-white/60">Connexion à la maison…</p>
            </motion.div>
          )}

          {/* ─── ERROR ─── */}
          {state.status === 'error' && (
            <motion.div
              key="error"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-auto w-full max-w-sm rounded-3xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/[0.06] p-7 text-center backdrop-blur-xl"
            >
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff6b4a]/15">
                <AlertCircle className="h-7 w-7 text-[#ff6b4a]" />
              </div>
              <h1 className="mb-2 text-lg font-semibold text-white">Scan impossible</h1>
              <p className="mb-6 text-sm leading-relaxed text-white/60">{state.message}</p>
              <div className="flex flex-col gap-2.5">
                <button
                  onClick={retryScan}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff6b4a]/15 text-sm font-semibold text-[#ff8a6b] transition-colors hover:bg-[#ff6b4a]/25"
                >
                  <RefreshCw className="h-4 w-4" />
                  Réessayer
                </button>
                <Link
                  href="/"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
                >
                  <Home className="h-4 w-4" />
                  Retour à l&apos;accueil
                </Link>
              </div>
            </motion.div>
          )}

          {/* ─── LOCKED — CODE D'ACCÈS FOYER (Ext. 1) ─── */}
          {state.status === 'locked' && (
            <motion.div
              key="locked"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-auto w-full max-w-sm rounded-3xl border border-[#00e5d0]/25 bg-white/[0.04] p-7 text-center backdrop-blur-xl"
            >
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#00e5d0]/15">
                <Lock className="h-7 w-7 text-[#00e5d0]" />
              </div>
              <h1 className="mb-2 text-lg font-semibold text-white">
                {state.householdName ? `${state.householdName} — accès protégé` : 'Accès protégé'}
              </h1>
              <p className="mb-5 text-sm leading-relaxed text-white/60">
                Cette maison demande son code d&apos;accès. Demandez-le au foyer, puis saisissez-le ci-dessous.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitAccessCode();
                }}
                className="flex flex-col gap-2.5"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="Code d'accès"
                  className={`h-12 w-full rounded-xl border bg-black/30 px-4 text-center text-lg tracking-[0.3em] text-white placeholder:text-white/30 focus:outline-none ${
                    codeError ? 'border-[#ff6b4a]/60' : 'border-white/10 focus:border-[#00e5d0]/50'
                  }`}
                />
                {codeError && (
                  <p className="text-xs text-[#ff8a6b]">Code incorrect — réessayez.</p>
                )}
                <button
                  type="submit"
                  disabled={!codeInput.trim()}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00e5d0]/15 text-sm font-semibold text-[#00e5d0] transition-colors hover:bg-[#00e5d0]/25 disabled:opacity-40"
                >
                  <Unlock className="h-4 w-4" />
                  Déverrouiller
                </button>
                <Link
                  href="/"
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 text-sm font-medium text-white/70 transition-colors hover:bg-white/5"
                >
                  <Home className="h-4 w-4" />
                  Retour à l&apos;accueil
                </Link>
              </form>
            </motion.div>
          )}

          {/* ─── SUCCESS — COCKPIT IMMERSIF ─── */}
          {state.status === 'success' && (() => {
            const d = state.data;
            const portal = d.portal;
            const tabsCfg = zoneTabs(d.zone.name);
            const photos = (d.mediaLibrary ?? []).filter((m) => m?.mimeType?.startsWith('image/'));
            const isEntrance = /entr[ée]|hall|couloir/i.test(d.zone.name);
            const isKitchen = /cuisine|kitchen/i.test(d.zone.name);
            const wifiSecret = (d.publicSecrets ?? []).find((s) => s.type === 'wifi');
            // Vidéos du foyer (bibliothèque) jouables par le Mode TV (fichier inline public)
            // — source dédiée mediaVideos depuis le fix « covers dans l'onglet Photo »
            const tvMediaVideos = (d.mediaVideos ?? [])
              .filter((m) => m?.mimeType?.startsWith('video/'))
              .map((m) => ({
                id: `media-${m.id}`,
                title: m.name,
                youtubeId: null as string | null,
                mediaUrl: m.url ?? null,
              }));
            const hasYouTube =
              d.youtube && (d.youtube.video.length > 0 || d.youtube.music.length > 0);
            const radioCount = d.radio?.length ?? 0;
            const agendaCount = (portal?.agenda.length ?? 0) + (portal?.birthdays.length ?? 0);
            const missingCount = portal?.pantry.filter((p) => p.status === 'missing').length ?? 0;
            const familleWidgets = (d.widgets || []).filter(
              (w) => !['weather', 'news', 'courses', 'media', 'medialib', 'recipes', 'timers'].includes(w)
            );
            const entryUnread = entryUnreadState ?? d.entryUnread ?? 0;
            const hkUnread = hkUnreadState ?? d.housekeeperUnread ?? 0;
            const badgeFor: Partial<Record<TabKey, number>> = {
              divert: radioCount,
              agenda: agendaCount,
              shop: missingCount,
              photos: photos.length,
              // Badge Onglet Messages = messages d'entrée non lus
              // + mouvements femme de ménage non vus (Module 2)
              messages: entryUnread + hkUnread,
            };
            const hubHref = d.householdMaisonCode ? `/maison/${d.householdMaisonCode}` : '/';
            let portalMemberName = '';
            try {
              portalMemberName = localStorage.getItem('mc-portal-member') || '';
            } catch {
              /* localStorage indisponible */
            }

            return (
              <AssistantNameProvider zoneSlug={slug}>
              <motion.div
                key="success"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              >
                {/* ══════════ TOP BAR : retour hub · brand · pièce · météo · présents · plein écran ══════════ */}
                <motion.header
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5 }}
                  className="mb-4 flex flex-wrap items-center gap-2 min-[768px]:gap-3"
                >
                  {/* Flèche de navigation : retour au hub « Contrôle de la Maison » */}
                  <Link
                    href={hubHref}
                    aria-label="Retour au Contrôle de la Maison"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] backdrop-blur-xl transition-colors hover:bg-white/[0.12]"
                  >
                    <ArrowLeft className="h-5 w-5 text-white/80" />
                  </Link>
                  <div className="flex min-w-0 items-center gap-2">
                    {/* Logo QRdomotik (blanc) en cartouche sombre — lisible sur la photo */}
                    <span className="flex shrink-0 items-center rounded-xl border border-white/[0.10] bg-black/45 px-2.5 py-1.5 backdrop-blur-xl">
                      <img
                        src="/qrdomotik-logo-white.png"
                        alt="QRdomotik"
                        draggable={false}
                        className="h-6 w-auto min-[1400px]:h-8"
                      />
                    </span>
                    <span className="hidden text-white/30 sm:inline">·</span>
                    <span className="truncate text-sm font-bold text-white min-[1400px]:text-lg">
                      {d.zone.name}
                    </span>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    {/* Météo réelle du foyer */}
                    {d.weather && d.weather.condition !== 'N/A' && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-3 py-2 text-xs font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:text-sm">
                        <span aria-hidden>{d.weather.icon}</span>
                        {Math.round(d.weather.temperature)}°C
                        <span className="hidden text-white/55 sm:inline">{d.weather.condition}</span>
                      </span>
                    )}
                    {/* Famille à la maison — présence unifiée (statuts réels,
                        cachée sur le portail invité de l'entrée) */}
                    {!isEntrance && (familyStatus?.members.length ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.07] px-3 py-2 text-xs font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:text-sm">
                        <UsersRound className="h-3.5 w-3.5" style={{ color: '#34d399' }} />
                        {(familyStatus?.presentCount ?? 0) > 0
                          ? `${familyStatus?.presentCount} à la maison`
                          : `${familyStatus?.members.length} membres`}
                      </span>
                    )}
                    {/* Plein écran */}
                    <button
                      onClick={toggleFullscreen}
                      aria-label={isFullscreen ? 'Quitter le plein écran' : 'Afficher en plein écran'}
                      title="Plein écran"
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] backdrop-blur-xl transition-colors hover:bg-white/[0.12]"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-5 w-5 text-white/80" />
                      ) : (
                        <Maximize2 className="h-5 w-5 text-white/80" />
                      )}
                    </button>
                  </div>
                </motion.header>

                {/* Salutation + infos de la zone (configurées par le foyer) */}
                <div className="mb-4 min-[1400px]:mb-6">
                  <h1
                    className="text-[clamp(30px,6vw,54px)] font-bold leading-tight tracking-[-0.02em] text-white"
                    style={{ textShadow: `0 2px 24px rgba(0,0,0,0.55), 0 0 40px ${accent}44` }}
                  >
                    {full?.greeting ?? `${greeting} — bienvenue`}
                  </h1>
                  <p className="mt-1 text-sm text-white/60 min-[1400px]:text-base">
                    {d.zone.householdName} · {d.zone.interactionCount} scan
                    {d.zone.interactionCount > 1 ? 's' : ''} dans cette pièce
                  </p>
                  {d.displayInfo?.message && (
                    <div
                      className="mt-3 max-w-2xl rounded-2xl border p-4 backdrop-blur-xl"
                      style={{ borderColor: `${accent}3a`, background: `${accent}14` }}
                    >
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
                        Infos de cette zone
                      </p>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-white/90">
                        {d.displayInfo.message}
                      </p>
                    </div>
                  )}
                </div>

                {/* ══════════ QR CAMÉLÉON — bandeau selon l'heure (salon) ══════════ */}
                {tabsCfg.includes('depannage') && !isEntrance && (
                  <TimeBriefingBand
                    accent={accent}
                    zoneSlug={zoneSlug}
                    agenda={d.portal?.agenda ?? []}
                    health={(d.health ?? []).map((h) => ({ id: h.id, text: h.text }))}
                    missingItems={(d.shoppingList?.items ?? [])
                      .filter((i) => !i.isChecked)
                      .map((i) => i.productName)}
                    tasks={(d.life?.tasks ?? []).map((t) => ({
                      title: t.title,
                      zoneName: t.zoneName,
                      lastDoneAt: t.lastDoneAt,
                      frequency: t.frequency,
                    }))}
                    menuDinner={d.menuToday?.dinner?.dishName ?? null}
                    films={(d.youtube?.video ?? []).flatMap((c) => (c.items ?? []).map((i) => i.title))}
                    radios={(d.radio ?? []).map((r) => r.name)}
                    hasSoundscapes={(d.soundscapes?.length ?? 0) > 0}
                    onNavigate={handleTabClick}
                  />
                )}

                {/* ══════════ RAIL VERTICAL (gauche) + CONTENU ══════════ */}
                <div className="flex items-start gap-3 min-[1400px]:gap-5">
                  {/* ── Navigation verticale en verre ── */}
                  <nav
                    className="sticky top-4 flex shrink-0 flex-col items-center gap-1 rounded-3xl border border-white/10 bg-[#12101c]/85 p-2 shadow-xl backdrop-blur-xl min-[1400px]:top-6 min-[1400px]:gap-1.5 min-[1400px]:p-2.5"
                    aria-label="Sections de la pièce"
                  >
                    {tabsCfg.map((t) => {
                      const meta = TAB_META[t];
                      const active = tab === t;
                      const badge = badgeFor[t] ?? 0;
                      // Onglet PANIQUE : toujours rouge (demande du foyer),
                      // même inactif — il doit se repérer d'un coup d'œil.
                      const tabColor = t === 'panique' ? '#ef4444' : accent;
                      // Onglets inactifs en BLANC (demande du foyer — lisibilité
                      // maximale sur tous les QR codes) ; l'onglet actif garde
                      // la couleur d'accent + halo, PANIQUE reste rouge.
                      const idleIconColor = t === 'panique' ? '#ef4444' : '#ffffff';
                      const idleLabelColor = t === 'panique' ? 'rgba(239,68,68,0.85)' : '#ffffff';
                      return (
                        <button
                          key={t}
                          onClick={() => handleTabClick(t)}
                          className="group relative flex min-h-[54px] w-[54px] flex-col items-center justify-center rounded-2xl px-1 py-1.5 transition-all duration-300 min-[1400px]:min-h-16 min-[1400px]:w-16"
                          style={active ? { background: `${tabColor}26`, boxShadow: `0 0 18px ${tabColor}44` } : undefined}
                          aria-current={active ? 'page' : undefined}
                          title={meta.label}
                        >
                          <meta.icon
                            className="h-6 w-6 min-[1400px]:h-7 min-[1400px]:w-7"
                            style={{ color: active ? tabColor : idleIconColor }}
                          />
                          <span
                            className="mt-1 text-center text-[9.5px] font-bold leading-tight min-[1400px]:text-[10.5px]"
                            style={{ color: active ? tabColor : idleLabelColor }}
                          >
                            {meta.label}
                          </span>
                          {badge > 0 && (
                            <span
                              className="absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                              style={{ background: accent, color: '#0a0712' }}
                            >
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </nav>

                  {/* ── Contenu flottant glassmorphism ── */}
                  <div className="min-w-0 flex-1">
                    <AnimatePresence mode="wait">
                      {/* ═════ ACCUEIL — cockpit : À la une · YouTube · Photos · météo ═════ */}
                      {tab === 'accueil' && (
                        <motion.div
                          key="accueil"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {/* ═══ Bannière d'accueil ENTRÉE : bienvenue, message vocal, WiFi ═══ */}
                          {isEntrance && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.05, duration: 0.45 }}
                              className="mb-4 rounded-3xl border p-5 text-center backdrop-blur-xl"
                              style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
                            >
                              <p
                                className="text-[clamp(20px,5.5vw,30px)] font-bold leading-snug text-white"
                                style={{ fontFamily: "Georgia, 'Times New Roman', serif", textShadow: '0 2px 18px rgba(0,0,0,0.6)' }}
                              >
                                Bonjour, bienvenue chez {d.zone.householdName} 👋
                              </p>
                              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                                {/* v49 — les DEUX boutons texte deviennent des SIGLES
                                    discrets dans la rangée du bas (✉️ MessageFab ·
                                    📶 WifiFab), même grammaire que le sigle 📞 :
                                    une ligne d'aide suffit pour les guider. */}
                                <p className="text-[11px] leading-relaxed text-white/55">
                                  Sigles en bas d&apos;écran : ✉️ laisser un message vocal
                                  {wifiSecret ? ' · 📶 se connecter au WiFi' : ''}
                                </p>
                              </div>
                            </motion.section>
                          )}

                          {/* ═══ Menu du jour (Cuisine) — module maison ═══ */}
                          {isKitchen && <MenuCard accent={accent} menu={d.menu} delay={0.08} showWeek={false} />}

                          {/* ═══ SONNETTE INTERNE (v48) — la grande card « APPELER
                              UN MEMBRE » et l'historique « MESSAGES RÉCENTS » sont
                              RETIRÉES de l'accueil (ticket utilisateur : trop visibles).
                              Le sigle téléphone discret CallFab (coin bas-droit,
                              monté une seule fois en bas du portail) ouvre la sonnette
                              au clic ; l'historique complet reste consultable dans le
                              dashboard (Famille → Appels). ═══ */}

                          {/* À la une (héros multimédia réel) */}
                          {heroItem && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.08, duration: 0.45 }}
                              className="mb-4 overflow-hidden rounded-3xl border border-white/10 shadow-2xl backdrop-blur-xl"
                              style={{ background: 'rgba(14,11,24,0.72)' }}
                            >
                              {/* Bandeau PLUS HAUT + affiche complète : l'ancien
                                  aspect 2.6/1 (3.4/1 desktop) rognait la miniature
                                  16:9 en plein visage. Désormais : miniature intacte
                                  (object-contain) sur fond flouté de la même image,
                                  voile noir réservé au bas pour le titre. */}
                              <div className="relative aspect-[16/9] w-full min-[1400px]:aspect-[2.6/1]">
                                {heroItem.thumbnail ? (
                                  <>
                                    <img
                                      src={heroItem.thumbnail}
                                      alt=""
                                      aria-hidden
                                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
                                    />
                                    <img
                                      src={heroItem.thumbnail}
                                      alt={heroItem.title}
                                      className="absolute inset-0 h-full w-full object-contain"
                                    />
                                  </>
                                ) : (
                                  <div
                                    className="absolute inset-0"
                                    style={{ background: `linear-gradient(135deg, ${accent}44, rgba(0,0,0,0.6))` }}
                                  />
                                )}
                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                                <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
                                      À la une
                                    </p>
                                    <p className="truncate text-lg font-bold text-white min-[1400px]:text-2xl">
                                      {heroItem.title}
                                    </p>
                                  </div>
                                  <button
                                    onClick={() => setHeroPlaying(heroItem)}
                                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-110 min-[1400px]:h-14 min-[1400px]:w-14"
                                    style={{ background: accent, boxShadow: `0 0 24px ${accent}77` }}
                                    aria-label={`Lire ${heroItem.title}`}
                                  >
                                    <Play className="h-5 w-5 fill-current text-[#0a0712] min-[1400px]:h-6 min-[1400px]:w-6" />
                                  </button>
                                </div>
                              </div>
                            </motion.section>
                          )}

                          {/* Multimédia configuré pour la zone (URL YouTube du dashboard) */}
                          {(d.widgets || []).includes('media') && !hasYouTube && renderWidget('media', 0)}

                          {/* Module YouTube façon Netflix (+ radio : onglet présent dès
                              que le foyer a des stations, sinon ligne discrète) */}
                          {hasYouTube && d.youtube && (
                            <div className="mb-4">
                              <YouTubeShowcaseCard
                                accent={accent}
                                data={d.youtube}
                                delay={0.12}
                                radio={d.radio ?? []}
                              />
                            </div>
                          )}

                          {/* Diffuser sur TV (Mode TV Samsung : YouTube + médias du foyer) */}
                          {((d.youtube?.video?.length ?? 0) > 0 || tvMediaVideos.length > 0) && (
                            <motion.button
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.16, duration: 0.45 }}
                              onClick={() => setTvModal(true)}
                              className="mb-4 flex w-full items-center justify-center gap-2 rounded-3xl border border-white/10 bg-white/[0.07] p-4 text-sm font-bold text-white backdrop-blur-xl transition-colors hover:bg-white/[0.12]"
                            >
                              <Tv2 className="h-4 w-4" style={{ color: accent }} />
                              Diffuser sur TV
                            </motion.button>
                          )}

                          {/* Applications du téléphone — directement sous « Diffuser sur TV »
                              (salon uniquement ; plus besoin de cliquer l'onglet Apps) */}
                          {isSalonZone(d.zone.name) && d.apps && d.apps.length > 0 && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.18, duration: 0.45 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-xl"
                            >
                              <p className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">
                                <AppWindow className="h-3.5 w-3.5" style={{ color: accent }} />
                                Applications
                              </p>
                              <AppsGrid apps={d.apps} accent={accent} />
                            </motion.section>
                          )}

                          {/* Photos de la maison — compactes sur l'accueil (jamais en cuisine : l'onglet n'existe pas) */}
                          {tabsCfg.includes('photos') && photos.length > 0 && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.2, duration: 0.45 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-xl"
                            >
                              <div className="mb-3 flex items-center justify-between">
                                <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">
                                  <Images className="h-3.5 w-3.5" style={{ color: accent }} />
                                  Photos de la maison ({photos.length})
                                </p>
                                <button
                                  onClick={() => setTab('photos')}
                                  className="text-[11px] font-semibold"
                                  style={{ color: accent }}
                                >
                                  Tout voir ›
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                                {photos.slice(0, 8).map((m) => (
                                  <PhotoThumb key={m.id} item={m} accent={accent} />
                                ))}
                              </div>
                            </motion.section>
                          )}

                          {/* Météo détaillée + suggestion Maellis */}
                          {(d.widgets || []).includes('weather') && renderWidget('weather', 1)}
                        </motion.div>
                      )}

                      {/* ═════ WIFI (portail invité entrée) — mot de passe révélé au clic ═════ */}
                      {tab === 'wifi' && (
                        <motion.div
                          key="wifi"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {wifiSecret ? (
                            <WifiCard
                              accent={accent}
                              wifi={{
                                id: wifiSecret.id,
                                ssid: wifiSecret.title,
                                note: wifiSecret.username,
                                password: wifiSecret.password,
                              }}
                              delay={0.1}
                            />
                          ) : (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.1, duration: 0.45 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 text-center backdrop-blur-xl"
                            >
                              <Wifi className="mx-auto mb-3 h-8 w-8" style={{ color: accent }} />
                              <p className="text-sm font-semibold text-white">WiFi non configuré</p>
                              <p className="mt-1 text-xs leading-relaxed text-white/50">
                                Demandez le mot de passe à vos hôtes — la famille pourra
                                l&apos;ajouter depuis son tableau de bord.
                              </p>
                            </motion.section>
                          )}
                        </motion.div>
                      )}

                      {/* ═════ MESSAGERIE (portail invité entrée) — message vocal
                          transmis à la famille. AUCUNE liste de messages ni
                          mur familial : l'invité ne lit jamais la vie privée. ═════ */}
                      {tab === 'messagerie' && (
                        <motion.div
                          key="messagerie"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.08, duration: 0.45 }}
                            className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
                            style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
                          >
                            <p
                              className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]"
                              style={{ color: accent }}
                            >
                              <MessageSquareHeart className="h-3.5 w-3.5" />
                              Laisser un message
                            </p>
                            <p className="mt-2 text-sm leading-relaxed text-white/70">
                              Parlez, Maellis transmettra votre message à la famille.
                            </p>
                            <div className="mt-4">
                              <VoiceRecordButton
                                zoneSlug={zoneSlug}
                                pinned={true}
                                accent={accent}
                              />
                            </div>
                            <p className="mt-4 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
                              Votre message est épinglé à l&apos;entrée et signalé à la
                              famille — elle le retrouve dès son retour.
                            </p>
                          </motion.section>
                        </motion.div>
                      )}

                      {/* ═════ RADIO (Entrée) : onglet dédié juste sous « Laisser un message » ═════ */}
                      {tab === 'radio' && (
                        <motion.div
                          key="radio"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.08, duration: 0.45 }}
                            className="mb-4 rounded-3xl border p-5 backdrop-blur-xl"
                            style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
                          >
                            <p
                              className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]"
                              style={{ color: accent }}
                            >
                              <Radio className="h-3.5 w-3.5" />
                              Radio du foyer
                            </p>
                            <p className="mt-2 text-sm leading-relaxed text-white/70">
                              Les stations préférées de la maison, en un tap 📻
                            </p>
                          </motion.section>
                          <RadioCard accent={accent} stations={d.radio ?? []} delay={0.14} />
                          {(d.radio ?? []).length === 0 && (
                            <p className="rounded-3xl border border-white/10 bg-white/[0.06] p-6 text-center text-sm text-white/50 backdrop-blur-xl">
                              Aucune station pour le moment — le foyer peut en ajouter dans le
                              module Radio du dashboard.
                            </p>
                          )}
                        </motion.div>
                      )}

                      {/* ═════ DIVERTISSEMENT : Films (onglets) puis Musique (onglets) ═════
                          En cuisine : deux sections séparées — FILMS avec ses rubriques,
                          puis MUSIQUE avec les siennes ; les rubriques font office
                          d'onglets pour choisir film ou musique. Ailleurs : vue mixte. */}
                      {tab === 'divert' && (
                        <motion.div
                          key="divert"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {hasYouTube && d.youtube && isKitchenZone && (
                            <div className="mb-4 flex flex-col gap-4">
                              {(d.youtube.video.length ?? 0) > 0 && (
                                <YouTubeShowcaseCard
                                  accent={accent}
                                  data={d.youtube}
                                  delay={0.1}
                                  scope="video"
                                  sectionTitle="Films & Vidéos"
                                />
                              )}
                              {(d.youtube.music.length ?? 0) > 0 && (
                                <YouTubeShowcaseCard
                                  accent={accent}
                                  data={d.youtube}
                                  delay={0.16}
                                  scope="music"
                                  sectionTitle="Musique"
                                />
                              )}
                            </div>
                          )}
                          {hasYouTube && d.youtube && !isKitchenZone && (
                            <div className="mb-4">
                              <YouTubeShowcaseCard
                                accent={accent}
                                data={d.youtube}
                                delay={0.1}
                                radio={d.radio ?? []}
                              />
                            </div>
                          )}
                          {(d.youtube?.video?.length ?? 0) > 0 && (
                            <motion.button
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.12, duration: 0.45 }}
                              onClick={() => setTvModal(true)}
                              className="mb-4 flex w-full items-center justify-center gap-2 rounded-3xl border border-white/10 bg-white/[0.07] p-4 text-sm font-bold text-white backdrop-blur-xl transition-colors hover:bg-white/[0.12]"
                            >
                              <Tv2 className="h-4 w-4" style={{ color: accent }} />
                              Diffuser sur TV                            </motion.button>
                          )}
                          {/* Radio : onglet dédié dans le module Divertissement (salon) ;
                              reste en rubrique repliée en cuisine et sans module YouTube */}
                          {(!hasYouTube || isKitchenZone) && (
                            <RadioCard accent={accent} stations={d.radio ?? []} delay={0.16} />
                          )}
                          {(d.widgets || []).includes('playlists') && renderWidget('playlists', 4)}
                          {(d.widgets || []).includes('media') && !hasYouTube && renderWidget('media', 1)}
                          {(d.widgets || []).includes('ambiance') && renderWidget('ambiance', 2)}
                          {(d.widgets || []).includes('medialib') && renderWidget('medialib', 3)}
                          {!hasYouTube && radioCount === 0 && (
                            <motion.div
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-6 text-center backdrop-blur-xl"
                            >
                              <Clapperboard className="mx-auto mb-3 h-8 w-8" style={{ color: accent }} />
                              <p className="text-sm font-semibold text-white">Divertissement à venir</p>
                              <p className="mt-1 text-xs leading-relaxed text-white/50">
                                La famille prépare des films, des musiques et des radios pour cette
                                pièce — repassez bientôt !
                              </p>
                            </motion.div>
                          )}
                        </motion.div>
                      )}

                      {/* ═════ RECETTES (onglet dédié Cuisine) ═════ */}
                      {tab === 'recettes' && (
                        <motion.div
                          key="recettes"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {/* Menu de la semaine (module maison) puis recettes */}
                          <MenuCard accent={accent} menu={d.menu} delay={0.08} showWeek />
                          <RecipesCard accent={accent} recipes={d.recipes} delay={0.1} />

                          {/* ═══ Découverte TheMealDB — plats du monde + RECHERCHE ═══ */}
                          {(discovery.length > 0 || discoResults !== null) && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.14, duration: 0.45 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-xl"
                            >
                              <div className="mb-3 flex items-center justify-between gap-3">
                                <div>
                                  <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">
                                    🌍 {discoResults !== null ? 'Résultats de recherche' : 'Découverte — plats du monde'}
                                  </p>
                                  <p className="mt-1 text-xs text-white/45">
                                    {discoResults !== null
                                      ? 'Touchez un plat pour voir la préparation'
                                      : 'Nouvelles suggestions à chaque visite — ou cherchez un plat'}
                                  </p>
                                </div>
                                <ChefHat className="h-5 w-5 shrink-0" style={{ color: accent }} />
                              </div>

                              {/* Barre de recherche TheMealDB */}
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  searchDisco();
                                }}
                                className="mb-4 flex items-center gap-2"
                              >
                                <div className="relative flex-1">
                                  <input
                                    value={discoQuery}
                                    onChange={(e) => setDiscoQuery(e.target.value)}
                                    placeholder="Chercher un plat : poulet yassa, dessert, tarte…"
                                    className="w-full rounded-xl border border-white/15 bg-black/40 py-2.5 pl-9 pr-3 text-sm text-white placeholder-white/35 outline-none backdrop-blur-xl focus:border-white/35"
                                  />
                                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
                                </div>
                                <button
                                  type="submit"
                                  disabled={!discoQuery.trim() || discoSearching}
                                  className="flex h-10 shrink-0 items-center justify-center rounded-xl px-4 text-xs font-bold disabled:opacity-40"
                                  style={{ background: `${accent}dd`, color: '#0a0712' }}
                                >
                                  {discoSearching ? '…' : 'Chercher'}
                                </button>
                                {discoResults !== null && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDiscoResults(null);
                                      setDiscoQuery('');
                                    }}
                                    className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-white/75"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    Suggestions
                                  </button>
                                )}
                              </form>

                              {discoResults !== null && discoResults.length === 0 && (
                                <p className="py-6 text-center text-sm text-white/50">
                                  Aucun plat trouvé pour « {discoQuery} » sur TheMealDB — essayez
                                  « chicken », « cake », « salad »…
                                </p>
                              )}

                              {(discoResults ?? discovery).length > 0 && (
                                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 min-[1400px]:grid-cols-4">
                                  {(discoResults ?? discovery).map((meal) => (
                                    <button
                                      key={meal.id}
                                      onClick={() => setDiscoMeal(meal)}
                                      className="group overflow-hidden rounded-2xl border border-white/10 bg-black/30 text-left transition-all duration-300 hover:border-white/25 hover:shadow-lg"
                                      style={{ boxShadow: `0 0 0 0 ${accent}` }}
                                    >
                                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40">
                                        {meal.thumbnail ? (
                                           
                                          <img
                                            src={meal.thumbnail}
                                            alt={meal.title}
                                            loading="lazy"
                                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                          />
                                        ) : (
                                          <div
                                            className="absolute inset-0 flex items-center justify-center text-3xl"
                                            style={{ background: `linear-gradient(135deg, ${accent}33, rgba(0,0,0,0.5))` }}
                                          >
                                            🍽️
                                          </div>
                                        )}
                                        <span
                                          className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold"
                                          style={{ background: `${accent}e6`, color: '#0a0712' }}
                                        >
                                          {meal.category || 'Plat du monde'}
                                        </span>
                                      </div>
                                      <div className="p-2.5">
                                        <p className="line-clamp-2 min-h-[2.4em] text-xs font-semibold leading-snug text-white">
                                          {meal.title}
                                        </p>
                                        <p className="mt-1 flex items-center gap-1.5 text-[10px] text-white/45">
                                          {meal.area && <span>📍 {meal.area}</span>}
                                          <span
                                            className="rounded-full px-1.5 py-0.5 font-semibold"
                                            style={{ background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.65)' }}
                                          >
                                            {meal.estimatedDifficulty}
                                          </span>
                                        </p>
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </motion.section>
                          )}

                          {(d.widgets || []).includes('timers') && renderWidget('timers', 1)}
                        </motion.div>
                      )}

                      {/* ═════ INFOS : liens du foyer · météo · actualités · horoscope ═════ */}
                      {tab === 'infos' && (
                        <motion.div
                          key="infos"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {(portal?.pinnedNewsLinks.length ?? 0) > 0 && (
                            <motion.section
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.08, duration: 0.45 }}
                              className="mb-4 rounded-3xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-xl"
                            >
                              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
                                À lire — liens du foyer
                              </p>
                              <ul className="space-y-2">
                                {portal!.pinnedNewsLinks.map((l) => (
                                  <li key={l.id}>
                                    <a
                                      href={l.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-2.5 rounded-2xl bg-white/[0.05] p-3 transition-colors hover:bg-white/[0.1]"
                                    >
                                      <Newspaper className="h-4 w-4 shrink-0" style={{ color: accent }} />
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium text-white">
                                          {l.title}
                                        </span>
                                        {l.source && (
                                          <span className="block text-[11px] text-white/40">{l.source}</span>
                                        )}
                                      </span>
                                    </a>
                                  </li>
                                ))}
                              </ul>
                            </motion.section>
                          )}
                          {portal?.cityName && (
                            <p className="mb-1 px-1 text-xs text-white/45">
                              🌦️ Météo à {portal.cityName}
                            </p>
                          )}
                          {renderWidget('weather', 0)}
                          {renderWidget('news', 1)}
                          {/* Radio en direct : infos/radio/météo réunies pour les
                              invités (l'onglet divert n'existe pas partout) —
                              RadioCard ne s'affiche que si des stations existent. */}
                          <RadioCard accent={accent} stations={d.radio ?? []} delay={0.14} />
                          {/* Recettes du foyer (si la zone les propose via ses widgets, hors cuisine qui a son onglet) */}
                          {(d.widgets || []).includes('recipes') && !tabsCfg.includes('recettes') && renderWidget('recipes', 2)}
                          {portal?.horoscope && (
                            <HoroscopeCard accent={accent} horoscope={portal.horoscope} delay={0.2} />
                          )}
                        </motion.div>
                      )}

                      {/* ═════ AGENDA : événements + anniversaires + éphémérides ═════ */}
                      {tab === 'agenda' && portal && (
                        <motion.div
                          key="agenda"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <AgendaCard
                            accent={accent}
                            agenda={portal.agenda}
                            birthdays={portal.birthdays}
                            delay={0.1}
                          />
                          <EphemeridesCard accent={accent} events={portal.ephemerides} delay={0.16} />
                        </motion.div>
                      )}
                      {tab === 'agenda' && !portal && (
                        <motion.p
                          key="agenda-vide"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          className="rounded-3xl border border-white/10 bg-white/[0.06] p-6 text-center text-sm text-white/50 backdrop-blur-xl"
                        >
                          Agenda indisponible pour le moment.
                        </motion.p>
                      )}

                      {/* ═════ SMARTSHOP — onglet → sous-onglets « Liste des courses » / « Scanner » ═════ */}
                      {tab === 'shop' && portal && (
                        <motion.div
                          key="shop"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {/* FRIGO INTELLIGENT — carte cuisine (produits qui expirent bientôt) */}
                          {isKitchenZone && (
                            <FrigoMiniCard
                              items={portal.frigo ?? []}
                              accent={accent}
                              delay={0.05}
                              showSeeAll={false}
                              auth={{ zoneSlug }}
                            />
                          )}
                          <SmartShopSection
                            accent={accent}
                            list={d.shoppingList}
                            lists={d.shoppingLists}
                            canCreateList
                            pantry={portal.pantry}
                            budget={portal.budget}
                            history={portal.purchaseHistory}
                            zoneSlug={zoneSlug}
                            delay={0.06}
                            listeHeader={
                              <ShopFavoritesCard
                                accent={accent}
                                favorites={d.life?.favorites ?? []}
                                expiring={d.life?.expiring ?? []}
                                zoneSlug={zoneSlug}
                                delay={0.06}
                              />
                            }
                            onListChanged={() => void silentRefresh()}
                          />
                        </motion.div>
                      )}
                      {tab === 'shop' && !portal && renderWidget('courses', 0)}

                      {/* ═════ PANIQUE — gros bouton ROUGE (QR entrée & chambre) ═════ */}
                      {tab === 'panique' && (
                        <motion.div
                          key="panique"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <PanicButton
                            variant="panel"
                            zoneName={d.zone.name}
                            householdName={d.zone.householdName}
                            contacts={d.emergencyContacts}
                            memberName={portalMemberName}
                            accent={accent}
                            cityName={d.portal?.cityName ?? null}
                            zoneSlug={zoneSlug}
                            panicMessage={d.panicMessage ?? null}
                          />
                        </motion.div>
                      )}

                      {/* ═════ VIE PRATIQUE : bonnes adresses (QR salon) ═════ */}
                      {/* ═════ APPS — gros boutons Netflix/TikTok/Spotify… (QR salon) ═════ */}
                      {tab === 'apps' && (
                        <motion.div
                          key="apps"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <AppsGrid apps={d.apps ?? []} accent={accent} />
                        </motion.div>
                      )}

                      {/* ═════ TÂCHES FAMILIALES — « Je prends / Fait » (QR cuisine) ═════ */}
                      {tab === 'taches' && (
                        <motion.div
                          key="taches"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <FamilyTasksCard
                            accent={accent}
                            zoneSlug={zoneSlug}
                            members={d.familyMembers ?? []}
                            delay={0.1}
                          />
                        </motion.div>
                      )}

                      {/* ═════ VIE PRATIQUE : adresses proximité (QR salon) ═════ */}
                      {tab === 'adresses' && (
                        <motion.div
                          key="adresses"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <LifePlacesCard accent={accent} places={d.life?.places ?? []} delay={0.1} />
                        </motion.div>
                      )}

                      {/* ═════ VIE PRATIQUE : dépannage express (QR salon) ═════ */}
                      {tab === 'depannage' && (
                        <motion.div
                          key="depannage"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <RepairTipsCard accent={accent} tips={d.life?.tips ?? []} delay={0.1} />
                          <div className="mt-4">
                            <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
                              Appareils &amp; garanties
                            </p>
                            <AppliancesCard
                              appliances={d.life?.appliances ?? []}
                              accent={accent}
                              delay={0.18}
                            />
                          </div>
                        </motion.div>
                      )}

                      {/* ═════ MÉNAGE — checklist de la pièce (QR chambres, toute pièce) ═════ */}
                      {tab === 'menage' && (
                        <motion.div
                          key="menage"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          <RoomTasksCard
                            accent={accent}
                            tasks={d.life?.tasks ?? []}
                            zoneId={d.zone.id}
                            zoneName={d.zone.name}
                            zoneSlug={zoneSlug}
                            delay={0.1}
                          />
                        </motion.div>
                      )}

                      {/* ═════ FAMILLE : mur familial du jour, post-its, coffre-fort, bien-être… ═════ */}
                      {tab === 'famille' && (
                        <motion.div
                          key="famille"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {familleWidgets.map((w, i) => renderWidget(w, i))}
                          {/* Suggestion contextuelle */}
                          <motion.section
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.2, duration: 0.45 }}
                            className="mb-4 rounded-3xl border p-5"
                            style={{ borderColor: `${accent}2a`, background: `${accent}09` }}
                          >
                            <p
                              className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.22em]"
                              style={{ color: accent }}
                            >
                              Maellis vous suggère
                            </p>
                            <h2 className="mb-1.5 text-base font-semibold text-white">
                              {d.suggestion.title}
                            </h2>
                            <p className="text-sm leading-relaxed text-white/65">{d.suggestion.message}</p>
                            {full?.suggestion && (
                              <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-white/[0.05] p-3">
                                <span className="text-lg leading-none">{full.suggestionIcon || '✨'}</span>
                                <p className="text-xs leading-relaxed text-white/60">{full.suggestion}</p>
                              </div>
                            )}
                          </motion.section>
                        </motion.div>
                      )}

                      {/* ═════ PHOTOS — bibliothèque de la famille (upload dashboard) ═════ */}
                      {tab === 'photos' && (
                        <motion.div
                          key="photos"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {/* ═══ v50 — DIAPORAMA DES PHOTOS DU FOYER : il vit
                              ICI, dans l'onglet Photos (ticket utilisateur :
                              « je voulais le slide sur l'onglet photo de la
                              maison, pas en fond d'écran ») — fondu croisé
                              lent 20 s, ?slide=<s> pour kiosques/tests ;
                              masqué si le foyer n'a aucune photo. ═══ */}
                          <PhotoTabSlideshow
                            zoneSlug={zoneSlug}
                            householdId={d.zone.householdId}
                            accent={accent}
                            initialPhotos={(d.mediaLibrary ?? [])
                              .filter((m) => m?.mimeType?.startsWith('image/'))
                              .slice(0, 30)
                              .map((m) => ({ id: m.id, url: `/api/media?id=${m.id}`, filename: m.name }))}
                          />
                          <PhotosCard accent={accent} items={d.mediaLibrary ?? []} delay={0.1} />
                        </motion.div>
                      )}

                      {/* ═════ MESSAGES — textes + vocaux laissés sur le QR entrée ═════ */}
                      {tab === 'messages' && (
                        <motion.div
                          key="messages"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                        >
                          {/* ── Messages vocaux personnalisés (v25.0) : à un membre ou à toute la famille ── */}
                          <FamilyVoiceRecorder accent={accent} zoneSlug={zoneSlug} />

                          {/* ── Enregistrements vocaux de cette pièce (v32.0) : écouter + supprimer ── */}
                          <ZoneVoiceMessages accent={accent} zoneSlug={zoneSlug} />

                          {/* ── Module 2 : deux sous-onglets — Messages de l'entrée | 🏠 Infos ménage ── */}
                          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#12101c]/85 p-1.5 backdrop-blur-xl">
                            <button
                              type="button"
                              onClick={() => {
                                setMsgSub('entree');
                                if (entryMsgs === null) void fetchEntryMessages();
                              }}
                              className="relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-all sm:text-sm"
                              style={
                                msgSub === 'entree'
                                  ? { background: `${accent}26`, color: accent, boxShadow: `0 0 14px ${accent}33` }
                                  : { color: 'rgba(255,255,255,0.55)' }
                              }
                              aria-pressed={msgSub === 'entree'}
                            >
                              <MessagesSquare className="h-4 w-4" />
                              Messages de l&apos;entrée
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (msgSub !== 'menage') openMenageSub();
                              }}
                              className="relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-all sm:text-sm"
                              style={
                                msgSub === 'menage'
                                  ? { background: `${accent}26`, color: accent, boxShadow: `0 0 14px ${accent}33` }
                                  : { color: 'rgba(255,255,255,0.55)' }
                              }
                              aria-pressed={msgSub === 'menage'}
                            >
                              <Sparkles className="h-4 w-4" />
                              Infos ménage
                              {hkUnread > 0 && (
                                <span
                                  className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold"
                                  style={{ background: accent, color: '#0a0712' }}
                                >
                                  {hkUnread}
                                </span>
                              )}
                            </button>
                          </div>

                          {msgSub === 'entree' ? (
                            <PortalMessagesCard
                              accent={accent}
                              messages={entryMsgs ?? []}
                              loading={entryMsgsLoading}
                            />
                          ) : (
                            <motion.section
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.06, duration: 0.4 }}
                              className="rounded-3xl border p-5 backdrop-blur-xl"
                              style={{ borderColor: `${accent}44`, background: 'rgba(14,11,24,0.74)' }}
                            >
                              <div className="mb-3 flex items-center justify-between gap-2">
                                <p
                                  className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]"
                                  style={{ color: accent }}
                                >
                                  <Sparkles className="h-3.5 w-3.5" />
                                  Journal {hkName ? `· ${hkName}` : 'ménage'}
                                </p>
                                <button
                                  type="button"
                                  onClick={() => void fetchHousekeeper()}
                                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-white/70 transition-colors hover:bg-white/[0.12]"
                                  aria-label="Rafraîchir le journal ménage"
                                >
                                  <RefreshCw className={`h-3 w-3 ${hkLoading ? 'animate-spin' : ''}`} />
                                  Actualiser
                                </button>
                              </div>
                              {hkLoading && hkLogs === null ? (
                                <div className="flex items-center justify-center py-10">
                                  <Loader2 className="h-6 w-6 animate-spin" style={{ color: accent }} aria-label="Chargement du journal" />
                                </div>
                              ) : (
                                <HousekeeperJournal
                                  logs={hkLogs ?? []}
                                  housekeeperName={hkName}
                                  accent={accent}
                                  scrollClass="max-h-[520px]"
                                  emptyLabel="Aucune activité pour le moment — quand votre aide ménagère pointera (arrivée, pièces faites, terminé, anomalie), tout apparaîtra ici."
                                />
                              )}
                              <p className="mt-3 border-t border-white/10 pt-3 text-[11px] leading-relaxed text-white/45">
                                Le journal complet se gère dans le dashboard — Zones &amp; QR →
                                Femme de ménage. Chaque arrivée, départ et anomalie prévient
                                aussi la famille par email.
                              </p>
                            </motion.section>
                          )}
                        </motion.div>
                      )}

                      {/* ═════ SANTÉ — rappels du foyer (QR salon, sous Messages) ═════ */}
                      {tab === 'sante' && (
                        <motion.section
                          key="sante"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                          className="mb-4 rounded-3xl border border-rose-500/25 bg-rose-500/[0.07] p-5"
                        >
                          <p className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-rose-300">
                            <HeartPulse className="h-3.5 w-3.5" />
                            Santé du foyer — rappels du jour
                          </p>
                          {(d.health ?? []).length === 0 ? (
                            <p className="py-4 text-sm text-white/55">
                              Aucun rappel santé configuré. Les rappels se gèrent dans le
                              <span className="text-white/80"> Module maison</span> du dashboard
                              (section Santé) et apparaissent ici automatiquement.
                            </p>
                          ) : (
                            <ul className="mt-2.5 space-y-2">
                              {(d.health ?? []).map((r) => {
                                const time = new Date(r.triggerAt).toLocaleTimeString('fr-FR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                });
                                const dayLabel = new Date(r.triggerAt).toLocaleDateString('fr-FR', {
                                  weekday: 'long',
                                  day: 'numeric',
                                  month: 'short',
                                });
                                const isMed = r.type === 'medication';
                                const isAppt = r.type === 'appointment';
                                return (
                                  <li
                                    key={r.id}
                                    className="flex items-start gap-3 rounded-2xl border border-white/10 bg-black/30 px-3.5 py-3"
                                  >
                                    <span className="text-xl leading-none">{isMed ? '💊' : isAppt ? '📅' : r.type === 'birthday' ? '❤️' : '⏰'}</span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-sm font-semibold text-white/90">{r.text}</p>
                                      <p className="mt-0.5 text-[11px] text-white/50">
                                        {time} · {dayLabel}
                                        {r.isRecurring ? ' · quotidien' : ''}
                                      </p>
                                    </div>
                                    {isMed && (
                                      <span className="shrink-0 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                                        Médicament
                                      </span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </motion.section>
                      )}

                      {/* ═════ ACTIVITÉS — sorties & partenaires (QR salon) ═════ */}
                      {tab === 'activites' && (
                        <motion.section
                          key="activites"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -8 }}
                          transition={{ duration: 0.35 }}
                          className="mb-4 rounded-3xl border border-emerald-500/25 bg-emerald-500/[0.06] p-5"
                        >
                          <p className="mb-1.5 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                            <Compass className="h-3.5 w-3.5" />
                            Activités &amp; sorties — recommandations du foyer
                          </p>
                          {(d.activities ?? []).length === 0 ? (
                            <p className="py-4 text-sm text-white/55">
                              Aucune activité pour le moment. Les sorties et partenaires se
                              gèrent dans le<span className="text-white/80"> Module maison</span>{' '}
                              du dashboard (section Activités).
                            </p>
                          ) : (
                            <ul className="mt-2.5 space-y-2.5">
                              {(d.activities ?? []).map((a) => (
                                <li
                                  key={a.id}
                                  className="rounded-2xl border border-white/10 bg-black/30 p-4"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-white/90">
                                        {a.category} · {a.title}
                                      </p>
                                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-white/50">
                                        {a.distance && <span>📍 {a.distance}</span>}
                                        {a.priceHint && <span>💰 {a.priceHint}</span>}
                                        {a.hoursHint && <span>🕒 {a.hoursHint}</span>}
                                      </div>
                                    </div>
                                    {a.isPartner && (
                                      <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                        Partenaire
                                      </span>
                                    )}
                                  </div>
                                  {a.description && (
                                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-white/60">
                                      {a.description}
                                    </p>
                                  )}
                                  <div className="mt-2.5 flex flex-wrap gap-2">
                                    {a.link && (
                                      <a
                                        href={a.link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-lg border border-white/15 bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/[0.12]"
                                      >
                                        Ouvrir le lien
                                      </a>
                                    )}
                                    {a.whatsappNumber && (
                                      <a
                                        href={`https://wa.me/${a.whatsappNumber.replace(/[^+\d]/g, '')}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-lg bg-[#25D366]/85 px-3 py-1.5 text-[11px] font-bold text-[#04201c]"
                                      >
                                        Réserver WhatsApp
                                      </a>
                                    )}
                                    {a.address && (
                                      <a
                                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-lg border border-white/15 bg-white/[0.07] px-3 py-1.5 text-[11px] font-semibold text-white/80 transition-colors hover:bg-white/[0.12]"
                                      >
                                        Itinéraire
                                      </a>
                                    )}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </motion.section>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Footer */}
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.5 }}
                  className="mt-6 text-center text-xs text-white/35"
                >
                  QRdomotik — Votre maison intelligente · Scan du{' '}
                  {new Date().toLocaleDateString('fr-FR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </motion.p>

                {/* ═══ SONNETTE INTERNE (v39) — écran de réception plein écran
                       (ding dong + Amina + J'arrive / Plus tard) ═══ */}
                <AnimatePresence>
                  {incomingCall && (
                    <CallReceivedOverlay
                      call={incomingCall}
                      zoneSlug={zoneSlug}
                      onClose={closeIncomingCall}
                    />
                  )}
                </AnimatePresence>

                {/* ═══ MODE TABLETTE (v42) — ÉCRAN DE VEILLE PREMIUM :
                       photo de famille en fond, 9 zones glassmorphism
                       (sidebar pièces · horloge · météo · présences ·
                       menu · RDV · frigo · orbe Amina · appels en attente),
                       mode nuit veilleuse 22 h–7 h ; se dissout au moindre
                       toucher et laisse passer les appels entrants ═══ */}
                <IdleScreen
                  zoneSlug={zoneSlug}
                  zoneName={zoneNameRef.current || 'Maison'}
                  accent={accent}
                  enabled={!incomingCall && state.status === 'success'}
                  fallbackWeather={state.status === 'success' ? state.data.weather : null}
                  fallbackPhotos={(state.status === 'success' ? state.data.mediaLibrary : undefined) ?? []}
                />

                {/* ═══ Lecteur « À la une » plein écran ═══ */}
                <AnimatePresence>
                  {heroPlaying && (
                    <motion.div
                      key="hero-player"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
                      onClick={() => setHeroPlaying(null)}
                    >
                      <motion.div
                        initial={{ scale: 0.94, y: 12 }}
                        animate={{ scale: 1, y: 0 }}
                        exit={{ scale: 0.94, y: 12 }}
                        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                        className="w-full max-w-lg"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-3">
                          <p className="truncate text-sm font-semibold text-white">{heroPlaying.title}</p>
                          <button
                            type="button"
                            onClick={() => setHeroPlaying(null)}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
                            aria-label="Fermer le lecteur"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
                          <iframe
                            src={`https://www.youtube-nocookie.com/embed/${heroPlaying.youtubeId}?rel=0&autoplay=1`}
                            title={heroPlaying.title}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                            allowFullScreen
                            className="aspect-video w-full"
                          />
                        </div>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ═══ Modale « découverte » : préparation d'une recette TheMealDB ═══ */}
                <AnimatePresence>
                  {discoMeal && (
                    <motion.div
                      key="disco-modal"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm"
                      onClick={() => setDiscoMeal(null)}
                    >
                      <motion.div
                        initial={{ scale: 0.94, y: 12 }}
                        animate={{ scale: 1, y: 0 }}
                        exit={{ scale: 0.94, y: 12 }}
                        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                        className="max-h-[86vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#120e1c] shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="relative aspect-[16/9] w-full overflow-hidden">
                          {discoMeal.thumbnail ? (
                             
                            <img
                              src={discoMeal.thumbnail}
                              alt={discoMeal.title}
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                          ) : (
                            <div
                              className="absolute inset-0"
                              style={{ background: `linear-gradient(135deg, ${accent}44, rgba(0,0,0,0.6))` }}
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                          <button
                            type="button"
                            onClick={() => setDiscoMeal(null)}
                            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/50 text-white transition-colors hover:bg-black/70"
                            aria-label="Fermer la recette"
                          >
                            <X className="h-4 w-4" />
                          </button>
                          <div className="absolute bottom-3 left-4 right-4">
                            <p className="text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
                              {discoMeal.category || 'Plat du monde'}{discoMeal.area ? ` · ${discoMeal.area}` : ''}
                            </p>
                            <p className="text-lg font-bold text-white">{discoMeal.title}</p>
                          </div>
                        </div>
                        <div className="p-5">
                          {discoMeal.ingredients.length > 0 && (
                            <>
                              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">
                                Ingrédients ({discoMeal.ingredientCount})
                              </p>
                              <div className="mb-4 grid grid-cols-2 gap-1.5">
                                {discoMeal.ingredients.map((ing, i) => (
                                  <p
                                    key={`${ing.name}-${i}`}
                                    className="rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-[11px] text-white/75"
                                  >
                                    {ing.name}
                                    {ing.measure ? <span className="text-white/40"> — {ing.measure}</span> : null}
                                  </p>
                                ))}
                              </div>
                            </>
                          )}
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em] text-white/55">
                            Préparation
                          </p>
                          <p className="whitespace-pre-line text-sm leading-relaxed text-white/75">
                            {discoMeal.instructions || 'Préparation indisponible pour cette recette.'}
                          </p>
                          <a
                            href={`https://www.themealdb.com/meal/${discoMeal.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
                            style={{ background: `${accent}dd`, color: '#0a0712' }}
                          >
                            🌍 Recette complète sur TheMealDB
                          </a>
                        </div>
                      </motion.div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ═══ Musique de fond douce (ducking pendant la voix) ═══ */}
                <SoundBed />

                {/* ═══ SONNETTE INTERNE (v48) — sigle téléphone DISCRET (coin bas-droit) :
                    remplace la grande card « APPELER UN MEMBRE » de l'accueil.
                    Monté une seule fois ici → présent sur tous les onglets du
                    portail QR (accueil, photos, messagerie…), jamais au-dessus
                    de l'écran de veille. Un clic ouvre « Appeler un membre ». ═══ */}
                <CallFab accent={accent} zoneSlug={zoneSlug} zoneName={d.zone.name} refreshKey={callRefresh} />

                {/* ═══ V49 — SIGLES DISCRETS ÉTENDUS (même rangée que le 📞) :
                    ✉️ « Laisser un message vocal » sur TOUTES les zones
                    (module épinglé sur l'entrée invité, recorder famille
                    ailleurs) · 📶 WiFi quand le foyer expose un secret
                    public · 🌙 voile nuit du portail actif (22 h–7 h). ═══ */}
                <MessageFab accent={accent} zoneSlug={zoneSlug} isEntrance={isEntrance} />
                {tabsCfg.includes('wifi') && wifiSecret && (
                  <WifiFab accent={accent} onOpen={() => setTab('wifi')} />
                )}
                <NightVeil active={night} />

                {/* ═══ Orbe vocal Maellis — centré en bas (maquette) ═══ */}
                {voiceOrb === 'maellis' ? (
                  <MaellisVoiceOverlay zoneSlug={zoneSlug} accent={accent} />
                ) : (
                  <ScanVoiceIntegration
                    slug={zoneSlug}
                    householdName={d.zone.householdName}
                    align="center"
                  />
                )}
                <CastTvModal
                  open={tvModal}
                  onClose={() => setTvModal(false)}
                  zoneSlug={zoneSlug}
                  zoneName={d.zone.name}
                  videos={[
                    ...[
                      ...(d.youtube?.video ?? []),
                      ...(d.youtube?.music ?? []),
                    ].flatMap((cat) =>
                      (cat.items ?? []).map((it) => ({
                        id: it.id,
                        title: it.title,
                        youtubeId: it.youtubeId,
                        mediaUrl: null as string | null,
                      }))
                    ),
                    ...tvMediaVideos,
                  ]}
                />
              </motion.div>
              </AssistantNameProvider>
            );
          })()}
        </AnimatePresence>
      </div>
    </div>
  );
}
