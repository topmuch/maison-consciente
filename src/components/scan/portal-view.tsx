'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  MapPin,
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
} from '@/components/scan/family-widgets';
import { YouTubeShowcaseCard, type ScanYouTubeData } from '@/components/scan/youtube-showcase';
import {
  RadioCard,
  HoroscopeCard,
  EphemeridesCard,
  AgendaCard,
  SmartShopPortalCard,
  type RadioStationData,
  type PortalData,
} from '@/components/scan/portal-widgets';
import { ScanVoiceIntegration } from '@/components/voice/scan-voice-assistant';
import { CastTvModal } from '@/components/scan/cast-tv-modal';

/* ═══════════════════════════════════════════════════════════════
   PORTAIL FAMILIAL — vue partagée QR (/scan/[slug]) et TABLETTE
   (/display/[token]) : même design, mêmes widgets, mêmes onglets.

   PORTAIL FAMILIAL : chaque QR collé dans la maison ouvre la
   page de sa pièce, avec les infos de la famille sans compte :
   - Mur Familial + messages, post-its de la pièce
   - Liste de courses (cocher / ajouter)
   - Coffre-fort public — Wi-Fi, codes… copiables sans mot de passe
   - Recettes du foyer, ambiances sonores, multimédia (YouTube)
   - Contacts famille & services + SOS
   - Météo + suggestion contextuelle (Moteur de Conscience)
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

interface ScanResult {
  zone: {
    id: string;
    name: string;
    icon: string;
    color: string;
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
  publicSecrets: PublicSecret[];
  recipes: RecipeData[];
  soundscapes: SoundscapeData[];
  emergencyContacts: ContactData[];
  weather: WeatherData;
  context: { hour: number; weekday: string };
  news?: NewsItem[];
  mediaLibrary?: MediaLibraryItem[];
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

export function ScanPortalView({ slug }: { slug: string }) {
  const [state, setState] = useState<ScanState>({ status: 'loading' });
  const [hour, setHour] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState(false);
  // Onglets du portail : Divertissement | Infos | Agenda | SmartShop | Famille
  const [tab, setTab] = useState<'fun' | 'infos' | 'agenda' | 'shop' | 'famille' | 'photos'>('fun');
  // Modal « Diffuser sur TV » (Google Cast + Mode TV Samsung)
  const [tvModal, setTvModal] = useState(false);

  const fetchScanData = async (accessCode?: string): Promise<ScanResult | { error: string } | { locked: string }> => {
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: decodeURIComponent(slug),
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
      return data as ScanResult;
    } catch {
      return { error: 'Connexion impossible. Vérifiez votre réseau.' };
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
      setState({ status: 'success', data: result });
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, refreshKey]);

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

  const accent =
    state.status === 'success'
      ? ZONE_COLORS[state.data.zone.color]?.hex || '#00e5d0'
      : '#00e5d0';

  const ZoneIcon =
    state.status === 'success'
      ? ZONE_ICONS[state.data.zone.icon] || MapPin
      : MapPin;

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
    const zoneSlug = decodeURIComponent(slug);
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
        return <TimerCard key={key} accent={accent} delay={0.12 + i * 0.05} />;
      default:
        return null;
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-start p-4 py-8 sm:p-6"
      style={{
        background:
          'radial-gradient(1200px 800px at 50% -10%, rgba(139,92,246,0.25), transparent 60%), radial-gradient(900px 600px at 90% 110%, rgba(255,107,74,0.18), transparent 55%), linear-gradient(180deg, #14101f 0%, #1a1330 45%, #120e1c 100%)',
      }}
    >
      {/* Brand header */}
      <motion.header
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-6 flex items-center gap-2"
      >
        <Sparkles className="h-5 w-5" style={{ color: '#00e5d0', filter: 'drop-shadow(0 0 8px rgba(0,229,208,0.6))' }} />
        <span className="text-sm font-bold uppercase tracking-[0.3em] text-white/90">Maellis</span>
      </motion.header>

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
            className="w-full max-w-sm rounded-3xl border border-[#ff6b4a]/30 bg-[#ff6b4a]/[0.06] p-7 text-center backdrop-blur"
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
                Retour à l'accueil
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
            className="w-full max-w-sm rounded-3xl border border-[#00e5d0]/25 bg-white/[0.04] p-7 text-center backdrop-blur"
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

        {/* ─── SUCCESS — PORTAIL FAMILIAL ─── */}
        {state.status === 'success' && (
          <motion.div
            key="success"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md"
          >
            {/* Zone hero */}
            <div className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.1 }}
                className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl"
                style={{
                  background: `${accent}1a`,
                  boxShadow: `0 0 32px ${accent}40, inset 0 0 18px ${accent}22`,
                }}
              >
                <ZoneIcon className="h-7 w-7" style={{ color: accent }} />
              </motion.div>

              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.25em] text-white/40">
                {state.data.zone.householdName}
              </p>
              <h1 className="text-3xl font-bold text-white" style={{ textShadow: `0 0 24px ${accent}55` }}>
                {state.data.zone.name}
              </h1>
              <p className="mt-1.5 text-sm text-white/55">
                {greeting}
                {full?.greeting ? ` — ${full.greeting}` : ' — bienvenue'}
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs text-white/60">
                <MapPin className="h-3 w-3" style={{ color: accent }} />
                {state.data.zone.interactionCount} scan
                {state.data.zone.interactionCount > 1 ? 's' : ''} dans cette pièce
              </p>
            </div>

            {/* Infos configurées par le foyer pour cette zone */}
            {state.data.displayInfo?.message && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.45 }}
                className="mb-4 rounded-3xl border p-5"
                style={{ borderColor: `${accent}33`, background: `${accent}0d` }}
              >
                <p
                  className="mb-2 text-[10px] font-bold uppercase tracking-[0.22em]"
                  style={{ color: accent }}
                >
                  Infos de cette zone
                </p>
                <p className="whitespace-pre-line text-sm leading-relaxed text-white/85">
                  {state.data.displayInfo.message}
                </p>
              </motion.div>
            )}

            {/* ═══ ONGLETS DU PORTAIL ═══
                Divertissement | Infos | Agenda | Courses | Famille | Photos */}
            {(() => {
              const d = state.data;
              const portal = d.portal;
              const hasYouTube =
                d.youtube && (d.youtube.video.length > 0 || d.youtube.music.length > 0);
              const radioCount = d.radio?.length ?? 0;
              const agendaCount = (portal?.agenda.length ?? 0) + (portal?.birthdays.length ?? 0);
              const missingCount = portal?.pantry.filter((p) => p.status === 'missing').length ?? 0;
              const photoCount = (d.mediaLibrary ?? []).filter((m) =>
                m.mimeType?.startsWith('image/'),
              ).length;
              const tabs = [
                { key: 'fun' as const, label: 'Divert.', icon: Clapperboard, badge: radioCount },
                { key: 'infos' as const, label: 'Infos', icon: Newspaper, badge: 0 },
                { key: 'agenda' as const, label: 'Agenda', icon: CalendarDays, badge: agendaCount },
                { key: 'shop' as const, label: 'Courses', icon: ShoppingCart, badge: missingCount },
                { key: 'famille' as const, label: 'Famille', icon: UsersRound, badge: 0 },
                { key: 'photos' as const, label: 'Photos', icon: Images, badge: photoCount },
              ];
              const familleWidgets = (d.widgets || []).filter(
                (w) => !['weather', 'news', 'courses', 'media', 'medialib'].includes(w)
              );
              return (
                <>
                  {/* Barre d'onglets (collante) */}
                  <div className="sticky top-2 z-30 mb-4 grid grid-cols-6 gap-1 rounded-2xl border border-white/[0.1] bg-[#181226]/95 p-1.5 shadow-lg backdrop-blur-xl">
                    {tabs.map((t) => {
                      const active = tab === t.key;
                      return (
                        <button
                          key={t.key}
                          onClick={() => setTab(t.key)}
                          className="relative flex flex-col items-center gap-1 rounded-xl py-2 transition-colors"
                          style={active ? { background: `${accent}1f` } : undefined}
                          aria-current={active ? 'page' : undefined}
                        >
                          <t.icon
                            className="h-4 w-4"
                            style={{ color: active ? accent : 'rgba(255,255,255,0.55)' }}
                          />
                          <span
                            className={`text-[10px] font-bold tracking-wide ${
                              active ? 'text-white' : 'text-white/50'
                            }`}
                          >
                            {t.label}
                          </span>
                          {t.badge > 0 && (
                            <span
                              className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold"
                              style={{ background: `${accent}2e`, color: accent }}
                            >
                              {t.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* ── ONGLET DIVERTISSEMENT : Films + Musique (Netflix) + Radio ── */}
                  {tab === 'fun' && (
                    <div>
                      {/* Météo du jour dès l'accueil (si widget activé) */}
                      {(d.widgets || []).includes('weather') && renderWidget('weather', 0)}
                      {hasYouTube && d.youtube && (
                        <div className="mb-4">
                          <YouTubeShowcaseCard accent={accent} data={d.youtube} delay={0.1} />
                        </div>
                      )}
                      {/* Diffuser sur TV (Cast + Mode TV Samsung) */}
                      {(d.youtube?.video?.length ?? 0) > 0 && (
                        <motion.button
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12, duration: 0.45 }}
                          onClick={() => setTvModal(true)}
                          className="mb-4 flex w-full items-center justify-center gap-2 rounded-3xl border border-white/[0.1] bg-white/[0.05] p-4 text-sm font-bold text-white backdrop-blur-xl transition-colors hover:bg-white/[0.09]"
                        >
                          <Tv2 className="h-4 w-4" style={{ color: accent }} />
                          Diffuser sur TV
                        </motion.button>
                      )}
                      <RadioCard accent={accent} stations={d.radio ?? []} delay={0.16} />
                      {!hasYouTube && radioCount === 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center backdrop-blur-xl"
                        >
                          <Clapperboard className="mx-auto mb-3 h-8 w-8" style={{ color: accent }} />
                          <p className="text-sm font-semibold text-white">Divertissement à venir</p>
                          <p className="mt-1 text-xs leading-relaxed text-white/50">
                            La famille prépare des films, des musiques et des radios pour cette
                            pièce — repassez bientôt !
                          </p>
                        </motion.div>
                      )}
                      {(d.widgets || []).includes('media') && renderWidget('media', 0)}
                      {(d.widgets || []).includes('medialib') && renderWidget('medialib', 1)}
                    </div>
                  )}

                  {/* ── ONGLET INFOS : Actualités + Météo + Horoscope ── */}
                  {tab === 'infos' && (
                    <div>
                      {/* Liens épinglés par le foyer */}
                      {(portal?.pinnedNewsLinks.length ?? 0) > 0 && (
                        <motion.section
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.08, duration: 0.45 }}
                          className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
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
                                  className="flex items-center gap-2.5 rounded-2xl bg-white/[0.04] p-3 transition-colors hover:bg-white/[0.08]"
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
                      {/* Météo du jour (+ ville du foyer) */}
                      {portal?.cityName && (
                        <p className="mb-1 px-1 text-xs text-white/45">
                          🌦️ Météo à {portal.cityName}
                        </p>
                      )}
                      {renderWidget('weather', 0)}
                      {renderWidget('news', 1)}
                      {/* Horoscope quotidien */}
                      {portal?.horoscope && (
                        <HoroscopeCard accent={accent} horoscope={portal.horoscope} delay={0.2} />
                      )}
                    </div>
                  )}

                  {/* ── ONGLET AGENDA : événements + anniversaires + éphémérides ── */}
                  {tab === 'agenda' && portal && (
                    <div>
                      <AgendaCard
                        accent={accent}
                        agenda={portal.agenda}
                        birthdays={portal.birthdays}
                        delay={0.1}
                      />
                      <EphemeridesCard accent={accent} events={portal.ephemerides} delay={0.16} />
                    </div>
                  )}
                  {tab === 'agenda' && !portal && (
                    <p className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-6 text-center text-sm text-white/50">
                      Agenda indisponible pour le moment.
                    </p>
                  )}

                  {/* ── ONGLET SMARTSHOP : liste + stocks + budget + historique ── */}
                  {tab === 'shop' && portal && (
                    <SmartShopPortalCard
                      accent={accent}
                      list={d.shoppingList}
                      pantry={portal.pantry}
                      budget={portal.budget}
                      history={portal.purchaseHistory}
                      zoneSlug={decodeURIComponent(slug)}
                      delay={0.1}
                    />
                  )}
                  {tab === 'shop' && !portal && renderWidget('courses', 0)}

                  {/* ── ASSISTANT VOCAL Maellis (orbe + MUTE + annonces) ── */}
                  <ScanVoiceIntegration
                    slug={decodeURIComponent(slug)}
                    householdName={d.zone.householdName}
                  />
                  <CastTvModal
                    open={tvModal}
                    onClose={() => setTvModal(false)}
                    videos={[
                      ...(d.youtube?.video ?? []),
                      ...(d.youtube?.music ?? []),
                    ].flatMap((cat) =>
                      (cat.items ?? []).map((it) => ({
                        id: it.id,
                        title: it.title,
                        youtubeId: it.youtubeId,
                      }))
                    )}
                  />

                  {/* ── ONGLET PHOTOS : bibliothèque de la famille (upload via dashboard) ── */}
                  {tab === 'photos' && (
                    <PhotosCard accent={accent} items={d.mediaLibrary ?? []} delay={0.1} />
                  )}

                  {/* ── ONGLET FAMILLE : mur, post-its, coffre-fort, recettes… ── */}
                  {tab === 'famille' && (
                    <div>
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
                    </div>
                  )}
                </>
              );
            })()}

            {/* Footer */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="mt-4 text-center text-xs text-white/35"
            >
              Maellis — L'Assistant Intelligent · Scan du{' '}
              {new Date().toLocaleDateString('fr-FR', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
