'use client';

import { useEffect, useRef, useState } from 'react';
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
  Loader2,
  AlertCircle,
  Sparkles,
  Home,
  RefreshCw,
  ChevronRight,
  Users,
} from 'lucide-react';
import { ScanVoiceAssistant } from '@/components/voice/scan-voice-assistant';
import { VoiceMuteButton } from '@/components/voice/voice-mute-button';
import { WifiCard, type WifiSecret } from '@/components/scan/family-widgets';
import { SoundBed } from '@/components/ambient/sound-bed';

/* ═══════════════════════════════════════════════════════════════
   HUB MAISON « CONTRÔLE DE LA MAISON » — design Maellis premium

   Vue partagée /maison/[code] (QR maître) et TABLETTE
   (/display/[token] par défaut). Liste toutes les zones du foyer
   en tuiles photo ; au clic, portail de la zone (/scan/{slug}).

   Design system Maellis (variables locales à ce composant) :
   fond profond #0a0712, teal #22e3c0, corail #ff7a59, police Sora,
   glassmorphism. 100 % données réelles de l'API /api/maison/{code} :
   nom du foyer, zones (compteurs d'interactions en badges corail,
   messages d'affichage), MÉTÉO du foyer (Open-Meteo) et FAMILLE
   À LA MAISON (statuts de présence réels).

   Responsive (maquette validée) :
   • Mobile  <768px  → hero météo « Ma Maison » + liste de tuiles
     photo (image RÉELLE à gauche) + badges corail, tailles XXL
   • Tablette 768-1399 → bento 2 colonnes : carte météo + carte
     « Famille à la maison » (avatars + statuts réels) + tuiles photo
   • TV ≥1400px → horloge + météo en haut, carrousel de grandes
     tuiles photo, anneau de focus teal, navigation flèches
     télécommande (texte x1.5), orbe « Appuyez pour parler »
   ═══════════════════════════════════════════════════════════════ */

/* ── Design tokens Maellis (scope hub, n'influencent pas le reste de l'app) ── */
const HUB_BG =
  'radial-gradient(120% 120% at 20% 0%, #1b1130 0%, #0a0712 60%), radial-gradient(900px 600px at 90% 110%, rgba(255,122,89,0.10), transparent 55%), #0a0712';
const TEAL = '#22e3c0';
const CORAL = '#ff7a59';

const ZONE_ICONS: Record<string, React.ElementType> = {
  utensils: Utensils,
  kitchen: Utensils,
  bed: Bed,
  bath: Bath,
  sofa: Sofa,
  couch: Sofa,
  door: DoorOpen,
  dooropen: DoorOpen,
  lamp: Lamp,
  washer: WashingMachine,
  washingmachine: WashingMachine,
  sun: Sun,
  warehouse: Warehouse,
  garage: Warehouse,
  gamepad: Gamepad2,
  gamepad2: Gamepad2,
  flower: Flower2,
  flower2: Flower2,
  coffee: Coffee,
  home: Home,
  mapPin: MapPin,
};

const ZONE_COLORS: Record<string, string> = {
  gold: '#00e5d0',
  copper: '#ff6b4a',
  violet: '#8b5cf6',
  emerald: '#34d399',
  rose: '#fb7185',
  sky: '#38bdf8',
};

/* ── Photos réelles des pièces (public/maellis) — mapping par mots-clés ── */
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

function accentOf(zone: MaisonZone): string {
  const byName = ZONE_COLORS[zone.color];
  if (byName) return byName;
  if (zone.color && zone.color.startsWith('#')) return zone.color;
  return TEAL;
}

/* ── Statuts de présence réels (FamilyMember.status) ── */
const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  home: { label: 'À la maison', color: '#34d399' },
  work: { label: 'Au travail', color: '#fbbf24' },
  school: { label: "À l'école", color: '#38bdf8' },
  en_route: { label: 'En route', color: '#22e3c0' },
  away: { label: 'Dehors', color: '#a78bfa' },
  offline: { label: 'Hors ligne', color: '#64748b' },
};

interface MaisonZone {
  id: string;
  name: string;
  icon: string;
  color: string;
  qrCode: string;
  displayMessage: string | null;
  interactionCount: number;
}

interface HubWeather {
  temp: number;
  condition: string;
  icon: string;
  humidity?: number;
  windSpeed?: number;
}

interface HubFamilyMember {
  name: string;
  avatarColor: string;
  status: string;
  role: string;
}

type MaisonState =
  | { status: 'loading' }
  | {
      status: 'success';
      householdName: string;
      zones: MaisonZone[];
      weather: HubWeather | null;
      family: HubFamilyMember[];
      wifi: WifiSecret | null;
    }
  | { status: 'error'; message: string };

export function MaisonHubView({ code }: { code: string }) {
  const [state, setState] = useState<MaisonState>({ status: 'loading' });
  const [clock, setClock] = useState('--:--');
  const rootRef = useRef<HTMLDivElement>(null);

  /* ── Horloge réelle ── */
  useEffect(() => {
    const tick = () =>
      setClock(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const applyData = (data: {
    success: boolean;
    error?: string;
    household?: { name: string };
    weather?: HubWeather | null;
    family?: HubFamilyMember[];
    wifi?: WifiSecret | null;
    zones?: MaisonZone[];
  }) => {
    if (!data.success) {
      setState({
        status: 'error',
        message:
          data?.error === 'Maison non trouvée'
            ? "Cette maison n'est pas reconnue. Vérifiez le QR code."
            : data?.error || 'Une erreur est survenue.',
      });
      return;
    }
    setState({
      status: 'success',
      householdName: data.household?.name || 'Maison',
      zones: data.zones || [],
      weather: data.weather ?? null,
      family: data.family ?? [],
      wifi: data.wifi ?? null,
    });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/maison/${encodeURIComponent(code)}`);
        const data = await res.json();
        if (cancelled) return;
        applyData(data);
      } catch {
        if (!cancelled) {
          setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  const retryMaison = () => {
    setState({ status: 'loading' });
    (async () => {
      try {
        const res = await fetch(`/api/maison/${encodeURIComponent(code)}`);
        const data = await res.json();
        applyData(data);
      } catch {
        setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
      }
    })();
  };

  /* ── TV 10-foot : navigation flèches (télécommande) ──
     Flèches = focus suivant/précédent parmi les éléments focusables
     visibles du hub ; Entrée suit le comportement natif des <a>. */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    const root = rootRef.current;
    if (!root) return;
    const focusables = Array.from(
      root.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'),
    ).filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;
    const current = focusables.indexOf(document.activeElement as HTMLElement);
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const next = current < 0 ? 0 : (current + (forward ? 1 : -1) + focusables.length) % focusables.length;
    e.preventDefault();
    const target = focusables[next];
    target.focus();
    target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const zones = state.status === 'success' ? state.zones : [];
  const householdName = state.status === 'success' ? state.householdName : 'Maison';
  const weather = state.status === 'success' ? state.weather : null;
  const family = state.status === 'success' ? state.family : [];
  const wifi = state.status === 'success' ? state.wifi : null;
  const homeCount = family.filter((f) => f.status === 'home' || f.status === 'en_route').length;
  const voiceSlug = zones[0]?.qrCode ?? '';

  /* ── Vignette de zone : photo RÉELLE à gauche, fallback dégradé + icône ── */
  const ZoneThumb = ({ zone, size }: { zone: MaisonZone; size: number }) => {
    const photo = roomPhoto(zone.name);
    const accent = accentOf(zone);
    const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
    if (photo) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt={zone.name}
          width={size}
          height={size}
          loading="lazy"
          className="shrink-0 rounded-2xl object-cover"
          style={{ width: size, height: size, boxShadow: `0 0 18px ${accent}30` }}
        />
      );
    }
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-2xl"
        style={{
          width: size,
          height: size,
          background: `linear-gradient(140deg, ${accent}38, rgba(20,16,32,0.9))`,
          boxShadow: `0 0 18px ${accent}30, inset 0 0 12px ${accent}18`,
        }}
      >
        <Icon className="h-7 w-7" style={{ color: accent }} />
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      className="maellis-hub min-h-screen"
      style={{
        background: HUB_BG,
        fontFamily: "'Sora', 'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      {/* Polices Sora + Playfair Display (titres façon maquette hôtel) — scope hub */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sora:wght@300;400;600;700&family=Playfair+Display:wght@600;700&display=swap" />
      <style>{`
        .maellis-hub a:focus-visible,
        .maellis-hub button:focus-visible {
          outline: 3px solid ${TEAL};
          outline-offset: 2px;
        }
        .maellis-hub .tv-tile:focus-visible {
          outline: none;
          border-color: ${TEAL};
          box-shadow: 0 0 0 3px ${TEAL}, 0 0 40px -8px rgba(34,227,192,.45);
          transform: translateY(-6px) scale(1.02);
        }
        .maellis-hub .tv-row::-webkit-scrollbar { display: none; }
        .maellis-hub .tv-row { scrollbar-width: none; }
      `}</style>

      <div className="mx-auto w-full max-w-[1800px] px-5 pb-32 pt-6 min-[1400px]:px-12 min-[1400px]:pb-40 min-[1400px]:pt-10">
        {/* ─── Brand header ─── */}
        <motion.header
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mb-7 flex items-center justify-between gap-3 min-[1400px]:mb-10"
        >
          <div className="flex items-center gap-2">
            <Sparkles
              className="h-5 w-5 min-[1400px]:h-6 min-[1400px]:w-6"
              style={{ color: TEAL, filter: 'drop-shadow(0 0 8px rgba(34,227,192,0.6))' }}
            />
            <span className="text-sm font-bold uppercase tracking-[0.3em] text-white/90 min-[1400px]:text-lg">
              Maellis
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            {/* Météo réelle du foyer — chip visible dès qu'elle est disponible */}
            {weather && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-[15px] font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:text-base">
                <span aria-hidden className="text-[17px]">{weather.icon}</span>
                {weather.temp}°C
              </span>
            )}
            <span
              className="rounded-full border border-white/10 bg-white/[0.05] px-3.5 py-2 text-[15px] font-semibold text-white backdrop-blur-xl min-[1400px]:px-4 min-[1400px]:py-2 min-[1400px]:text-lg"
              aria-label="Heure locale"
            >
              {clock}
            </span>
          </div>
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
                  style={{ borderColor: 'rgba(34,227,192,0.35)', background: 'rgba(34,227,192,0.08)' }}
                />
                <Loader2 className="absolute inset-0 m-auto h-8 w-8 animate-spin" style={{ color: TEAL }} />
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
              className="mx-auto w-full max-w-sm rounded-3xl border border-[#ff7a59]/30 bg-[#ff7a59]/[0.06] p-7 text-center backdrop-blur-xl"
            >
              <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ff7a59]/15">
                <AlertCircle className="h-7 w-7 text-[#ff7a59]" />
              </div>
              <h1 className="mb-2 text-lg font-semibold text-white">Maison introuvable</h1>
              <p className="mb-6 text-sm leading-relaxed text-white/60">{state.message}</p>
              <div className="flex flex-col gap-2.5">
                <button
                  onClick={retryMaison}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#ff7a59]/15 text-sm font-semibold text-[#ff9a7b] transition-colors hover:bg-[#ff7a59]/25"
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

          {/* ─── SUCCESS ─── */}
          {state.status === 'success' && (
            <motion.div
              key="success"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* ═══ MOBILE + TABLETTE (<1400px) ═══ */}
              <div className="min-[1400px]:hidden">
                {/* Hero météo « Ma Maison » (maquette) */}
                <div
                  className="mb-5 rounded-3xl border border-white/[0.08] p-6 backdrop-blur-xl md:p-7"
                  style={{
                    background:
                      'linear-gradient(135deg, rgba(139,92,246,0.28), rgba(34,227,192,0.18))',
                  }}
                >
                  <div className="mb-1.5 flex items-center gap-2.5">
                    <Home className="h-6 w-6" style={{ color: TEAL }} />
                    <span className="text-[17px] font-semibold text-white/85">
                      {householdName}
                    </span>
                  </div>
                  {weather ? (
                    <>
                      <p className="text-[clamp(36px,9vw,52px)] font-bold leading-none tracking-[-0.02em] text-white">
                        {weather.temp}°C
                      </p>
                      <p className="mt-2 text-[15px] text-white/70">
                        {weather.condition} · Tout est en ordre
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[clamp(26px,7vw,40px)] font-bold leading-tight text-white">
                      Tout est en ordre
                    </p>
                  )}
                  <p className="mt-2.5 text-[15px] text-white/60">
                    Choisissez une pièce pour l&apos;explorer — {zones.length} zone
                    {zones.length > 1 ? 's' : ''}
                  </p>
                </div>

                {/* WiFi de la maison — mot de passe révélé au clic, copiable */}
                {wifi && <WifiCard accent={TEAL} wifi={wifi} delay={0.08} />}

                {/* Carte « Famille à la maison » (statuts de présence réels) */}
                {family.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1, duration: 0.4 }}
                    className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
                  >
                    <div className="mb-4 flex items-center gap-2">
                      <Users className="h-6 w-6" style={{ color: TEAL }} />
                      <p className="text-[16px] font-semibold text-white/85">
                        Famille à la maison
                      </p>
                      {homeCount > 0 && (
                        <span
                          className="ml-auto rounded-full px-2.5 py-0.5 text-[13px] font-bold"
                          style={{ background: 'rgba(52,211,153,0.22)', color: '#6ee7b7' }}
                        >
                          {homeCount} présent{homeCount > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-5">
                      {family.map((m) => {
                        const st = STATUS_LABELS[m.status] || STATUS_LABELS.offline;
                        return (
                          <div key={m.name} className="flex flex-col items-center gap-1">
                            <div className="relative">
                              <div
                                className="flex h-14 w-14 items-center justify-center rounded-full text-lg font-bold text-white"
                                style={{
                                  background: `linear-gradient(140deg, ${m.avatarColor}, ${m.avatarColor}88)`,
                                  boxShadow: `0 0 14px ${m.avatarColor}55`,
                                }}
                              >
                                {m.name.trim().charAt(0).toUpperCase() || '?'}
                              </div>
                              <span
                                className="absolute -bottom-0.5 -right-0.5 h-4 w-4 rounded-full border-2"
                                style={{ background: st.color, borderColor: '#0a0712' }}
                              />
                            </div>
                            <p className="mt-0.5 max-w-[86px] truncate text-[14px] font-medium text-white/90">
                              {m.name}
                            </p>
                            <p className="text-[12px]" style={{ color: st.color }}>
                              {st.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* Tuiles zones — MOBILE : GRANDES PHOTOS pleine largeur (maquette hôtel :
                    numéro, icône, titre serif et badge « infos » SUR la photo) */}
                <div className="flex flex-col gap-4 md:hidden">
                  {zones.length > 0 ? (
                    zones.map((zone, i) => {
                      const photo = roomPhoto(zone.name);
                      const accent = accentOf(zone);
                      const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
                      return (
                        <motion.div
                          key={zone.id}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12 + i * 0.06, duration: 0.4 }}
                        >
                          <Link
                            href={`/scan/${zone.qrCode}`}
                            className="group relative block overflow-hidden rounded-[26px] border border-white/[0.1] shadow-xl transition-transform duration-300 active:scale-[0.985]"
                            style={{ touchAction: 'manipulation' }}
                          >
                            <div className="relative h-[200px] w-full">
                              {photo ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={photo}
                                  alt={zone.name}
                                  loading="lazy"
                                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                                />
                              ) : (
                                <div
                                  className="absolute inset-0 flex items-center justify-center"
                                  style={{ background: `linear-gradient(160deg, ${accent}44, rgba(20,16,32,0.92))` }}
                                >
                                  <Icon className="h-14 w-14" style={{ color: accent }} />
                                </div>
                              )}
                              <div
                                className="absolute inset-0"
                                style={{
                                  background:
                                    'linear-gradient(180deg, rgba(10,7,18,0.10) 0%, rgba(10,7,18,0.30) 45%, rgba(10,7,18,0.92) 100%)',
                                }}
                              />
                              {/* Numéro de la pièce */}
                              <span className="absolute left-4 top-3.5 text-[12px] font-bold tracking-[0.18em] text-white/70">
                                {String(i + 1).padStart(2, '0')}
                              </span>
                              {/* Bandeau bas : icône + titre serif + badge infos */}
                              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 p-4">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Icon
                                    className="h-7 w-7 shrink-0"
                                    style={{ color: accent, filter: `drop-shadow(0 0 6px ${accent}88)` }}
                                  />
                                  <span
                                    className="truncate text-[21px] font-bold text-white"
                                    style={{
                                      fontFamily: "'Playfair Display', Georgia, serif",
                                      textShadow: '0 1px 12px rgba(0,0,0,0.65)',
                                    }}
                                  >
                                    {zone.name}
                                  </span>
                                </div>
                                <span className="shrink-0 rounded-full border border-white/20 bg-black/50 px-3.5 py-1.5 text-[13px] font-bold text-white backdrop-blur">
                                  {zone.interactionCount} infos
                                </span>
                              </div>
                            </div>
                          </Link>
                        </motion.div>
                      );
                    })
                  ) : (
                    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8 text-center backdrop-blur-xl">
                      <MapPin className="mx-auto mb-3 h-8 w-8 text-white/25" />
                      <p className="text-[15px] text-white/55">Aucune zone configurée pour le moment</p>
                      <p className="mt-1 text-[13px] text-white/35">
                        Les zones apparaîtront ici dès leur création dans le dashboard
                      </p>
                    </div>
                  )}
                </div>

                {/* Tuiles zones — TABLETTE : bento 2 colonnes avec vignette photo */}
                <div className="hidden gap-3.5 md:grid md:grid-cols-2">
                  {zones.length > 0 ? (
                    zones.map((zone, i) => {
                      const accent = accentOf(zone);
                      return (
                        <motion.div
                          key={zone.id}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12 + i * 0.06, duration: 0.4 }}
                        >
                          <Link
                            href={`/scan/${zone.qrCode}`}
                            className="group flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4 backdrop-blur-xl transition-all duration-300 hover:border-white/[0.16] hover:bg-white/[0.08] active:scale-[0.98]"
                            style={{ touchAction: 'manipulation' }}
                          >
                            <ZoneThumb zone={zone} size={76} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[19px] font-semibold text-white">{zone.name}</p>
                              {zone.displayMessage ? (
                                <p className="mt-0.5 truncate text-[14px] text-white/60">
                                  {zone.displayMessage}
                                </p>
                              ) : zone.interactionCount > 0 ? (
                                <p className="mt-0.5 text-[14px] text-white/50">
                                  {zone.interactionCount} interaction
                                  {zone.interactionCount > 1 ? 's' : ''}
                                </p>
                              ) : (
                                <p className="mt-0.5 text-[13.5px] text-white/45">Scanner pour découvrir</p>
                              )}
                            </div>
                            {zone.interactionCount > 0 && (
                              <span
                                className="flex h-9 min-w-9 shrink-0 items-center justify-center rounded-full px-2.5 text-[15px] font-bold text-white"
                                style={{ background: CORAL, boxShadow: `0 0 14px ${CORAL}55` }}
                              >
                                {zone.interactionCount}
                              </span>
                            )}
                            <ChevronRight
                              className="h-6 w-6 shrink-0 text-white/25 transition-all duration-300 group-hover:translate-x-1"
                              style={{ color: `${accent}88` }}
                            />
                          </Link>
                        </motion.div>
                      );
                    })
                  ) : (
                    <div className="col-span-full rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8 text-center backdrop-blur-xl">
                      <MapPin className="mx-auto mb-3 h-8 w-8 text-white/25" />
                      <p className="text-[15px] text-white/55">Aucune zone configurée pour le moment</p>
                      <p className="mt-1 text-[13px] text-white/35">
                        Les zones apparaîtront ici dès leur création dans le dashboard
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* ═══ TV ≥1400px : horloge + météo, carrousel photo « Contrôle de la Maison » ═══ */}
              <div className="hidden min-[1400px]:block">
                <h2 className="mb-6 text-[40px] font-bold tracking-[-0.02em] text-white">
                  Contrôle de la Maison
                </h2>
                <div className="tv-row flex gap-6 overflow-x-auto pb-6">
                  {zones.length > 0 ? (
                    zones.map((zone, i) => {
                      const photo = roomPhoto(zone.name);
                      const accent = accentOf(zone);
                      const Icon = ZONE_ICONS[zone.icon.toLowerCase()] || MapPin;
                      return (
                        <motion.div
                          key={zone.id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.1 + i * 0.07, duration: 0.45 }}
                        >
                          <Link
                            href={`/scan/${zone.qrCode}`}
                            tabIndex={0}
                            className="tv-tile group relative flex h-[500px] w-[340px] shrink-0 flex-col overflow-hidden rounded-[28px] border border-white/[0.09] transition-all duration-300"
                            style={{
                              background: photo
                                ? '#14101f'
                                : `linear-gradient(160deg, ${accent}2e 0%, rgba(20,16,32,0.9) 55%, #0a0712 100%)`,
                            }}
                          >
                            {photo ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={photo}
                                alt={zone.name}
                                width={340}
                                height={252}
                                className="w-full shrink-0 object-cover"
                                style={{ height: 252 }}
                              />
                            ) : (
                              <div
                                className="flex w-full shrink-0 items-center justify-center"
                                style={{
                                  height: 252,
                                  background: `linear-gradient(160deg, ${accent}38, rgba(20,16,32,0.9))`,
                                }}
                              >
                                <Icon className="h-16 w-16" style={{ color: accent }} />
                              </div>
                            )}
                            <div className="flex flex-1 flex-col p-5">
                              <h3 className="text-[26px] font-bold leading-tight text-white">{zone.name}</h3>
                              <p className="mt-1 text-[15px] text-white/50">
                                {zone.interactionCount > 0
                                  ? `${zone.interactionCount} interaction${zone.interactionCount > 1 ? 's' : ''}`
                                  : 'Scannez le QR de la pièce'}
                              </p>
                              {zone.displayMessage && (
                                <p className="mt-2 line-clamp-2 text-[14px] leading-snug text-white/60">
                                  {zone.displayMessage}
                                </p>
                              )}
                              <span
                                className="mt-auto inline-flex w-fit items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold"
                                style={{ borderColor: `${accent}55`, color: accent }}
                              >
                                Ouvrir la pièce
                                <ChevronRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                              </span>
                            </div>
                          </Link>
                        </motion.div>
                      );
                    })
                  ) : (
                    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-10 text-center backdrop-blur-xl">
                      <MapPin className="mx-auto mb-3 h-10 w-10 text-white/25" />
                      <p className="text-lg text-white/55">Aucune zone configurée pour le moment</p>
                    </div>
                  )}
                </div>
                <p className="mt-2 text-sm text-white/35">
                  Utilisez les flèches ← → de la télécommande pour naviguer, OK pour ouvrir une pièce
                </p>
              </div>

              {/* Footer */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.5 }}
                className="mt-7 text-center text-xs text-white/35 min-[1400px]:text-sm"
              >
                Maellis — L&apos;Assistant Intelligent · Contrôle de la Maison
              </motion.p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ─── Musique de fond douce (ducking pendant la voix) ─── */}
      <SoundBed />

      {/* ─── Orbe vocal Maellis (production : STT → /api/scan-voice) ─── */}
      {state.status === 'success' && zones.length > 0 && (
        <>
          <VoiceMuteButton position="fixed" />
          <ScanVoiceAssistant slug={voiceSlug} householdName={householdName} />
        </>
      )}
    </div>
  );
}
