'use client';

import { useEffect, useState, use } from 'react';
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
  Droplets,
  Wind,
  ChefHat,
  Music,
  NotebookPen,
  Sparkles,
  Loader2,
  AlertCircle,
  Home,
  RefreshCw,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════
   PAGE SCAN QR — /scan/[slug]

   Destination publique de chaque QR code imprimé dans la maison.
   - Fonctionne sans compte (scan anonyme)
   - Affiche la suggestion contextuelle (Moteur de Conscience)
   - Design néon cohérent avec le dashboard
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
  suggestion: {
    title: string;
    message: string;
    actionType: 'music' | 'recipe' | 'note' | 'none';
  };
  fullSuggestion?: {
    greeting?: string;
    suggestion?: string;
    suggestionIcon?: string;
    recipe?: {
      id?: string;
      title: string;
      description?: string;
      prepTimeMin?: number | null;
      imageUrl?: string | null;
    } | null;
    soundscape?: {
      id: string;
      title: string;
      category: string;
      url?: string | null;
    } | null;
  };
  weather: {
    temperature: number;
    condition: string;
    icon: string;
    humidity: number;
    windSpeed: number;
  };
  context: { hour: number; weekday: string };
}

type ScanState =
  | { status: 'loading' }
  | { status: 'success'; data: ScanResult }
  | { status: 'error'; message: string };

export default function ScanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [state, setState] = useState<ScanState>({ status: 'loading' });
  const [hour, setHour] = useState<number | null>(null);

  const retryScan = async () => {
    setState({ status: 'loading' });
    try {
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: decodeURIComponent(slug) }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setState({
          status: 'error',
          message:
            data?.error === 'QR code non reconnu'
              ? "Ce QR code n'est pas reconnu par la maison."
              : data?.error || 'Une erreur est survenue lors du scan.',
        });
        return;
      }
      setHour(new Date().getHours());
      setState({ status: 'success', data });
    } catch {
      setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug: decodeURIComponent(slug) }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) {
          setState({
            status: 'error',
            message:
              data?.error === 'QR code non reconnu'
                ? "Ce QR code n'est pas reconnu par la maison."
                : data?.error || 'Une erreur est survenue lors du scan.',
          });
          return;
        }
        setHour(new Date().getHours());
        setState({ status: 'success', data });
      } catch {
        if (!cancelled) {
          setState({ status: 'error', message: 'Connexion impossible. Vérifiez votre réseau.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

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
  const weatherTip =
    state.status === 'success' && state.data.weather && state.data.weather.condition !== 'N/A'
      ? state.data.weather.temperature <= 6
        ? 'Bien vous couvrir en sortant 🧣'
        : state.data.weather.temperature >= 28
          ? 'Pensez à bien vous hydrater 💧'
          : state.data.weather.windSpeed >= 35
            ? 'Vent fort dehors — prudence 🌬️'
            : null
      : null;

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6"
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
        className="flex items-center gap-2 mb-8"
      >
        <Sparkles className="h-5 w-5" style={{ color: '#00e5d0', filter: 'drop-shadow(0 0 8px rgba(0,229,208,0.6))' }} />
        <span className="text-sm font-bold tracking-[0.3em] text-white/90 uppercase">Maellis</span>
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
                className="h-20 w-20 rounded-3xl border animate-pulse"
                style={{ borderColor: `${accent}55`, background: `${accent}11` }}
              />
              <Loader2
                className="h-8 w-8 absolute inset-0 m-auto animate-spin"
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
                onClick={() => retryScan()}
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

        {/* ─── SUCCESS ─── */}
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
            <div className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-7 text-center backdrop-blur-xl">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.1 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl"
                style={{
                  background: `${accent}1a`,
                  boxShadow: `0 0 32px ${accent}40, inset 0 0 18px ${accent}22`,
                }}
              >
                <ZoneIcon className="h-9 w-9" style={{ color: accent }} />
              </motion.div>

              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.25em] text-white/40">
                {state.data.zone.householdName}
              </p>
              <h1 className="text-3xl font-bold text-white" style={{ textShadow: `0 0 24px ${accent}55` }}>
                {state.data.zone.name}
              </h1>
              <p className="mt-2 text-sm text-white/55">
                {greeting} — vous êtes dans cette zone
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs text-white/60">
                <MapPin className="h-3 w-3" style={{ color: accent }} />
                {state.data.zone.interactionCount} interaction
                {state.data.zone.interactionCount > 1 ? 's' : ''} enregistrée
                {state.data.zone.interactionCount > 1 ? 's' : ''}
              </p>
            </div>

            {/* Infos configurées par le foyer pour cette zone */}
            {state.data.displayInfo?.message && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2, duration: 0.45 }}
                className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
              >
                <div className="mb-2.5 flex items-center gap-2">
                  <MapPin className="h-4 w-4" style={{ color: accent }} />
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
                    Infos de cette zone
                  </p>
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-white/85">
                  {state.data.displayInfo.message}
                </p>
              </motion.div>
            )}

            {/* Suggestion contextuelle */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.45 }}
              className="mb-4 rounded-3xl border p-6"
              style={{ borderColor: `${accent}33`, background: `${accent}0d` }}
            >
              <p
                className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.22em]"
                style={{ color: accent }}
              >
                Conscience
              </p>
              <h2 className="mb-2 text-lg font-semibold text-white">
                {state.data.suggestion.title}
              </h2>
              <p className="text-sm leading-relaxed text-white/70">
                {state.data.suggestion.message}
              </p>

              {/* Astuce contextuelle du moteur (fullSuggestion.suggestion) */}
              {full?.suggestion && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-white/[0.05] p-3">
                  <span className="text-lg leading-none">{full.suggestionIcon || '✨'}</span>
                  <p className="text-xs leading-relaxed text-white/65">{full.suggestion}</p>
                </div>
              )}

              {state.data.suggestion.actionType === 'recipe' && (
                <Link
                  href="/dashboard?view=recipes"
                  className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-transform hover:scale-[1.02]"
                  style={{ background: `${accent}26`, color: accent }}
                >
                  <ChefHat className="h-4 w-4" />
                  Voir les recettes suggérées
                </Link>
              )}
              {state.data.suggestion.actionType === 'music' && (
                <Link
                  href="/dashboard"
                  className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-transform hover:scale-[1.02]"
                  style={{ background: `${accent}26`, color: accent }}
                >
                  <Music className="h-4 w-4" />
                  Lancer l'ambiance sonore
                </Link>
              )}
              {state.data.suggestion.actionType === 'note' && (
                <Link
                  href="/dashboard?view=messages"
                  className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-transform hover:scale-[1.02]"
                  style={{ background: `${accent}26`, color: accent }}
                >
                  <NotebookPen className="h-4 w-4" />
                  Écrire sur le mur du foyer
                </Link>
              )}
            </motion.div>

            {/* Recette suggérée (si disponible) */}
            {full?.recipe && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3, duration: 0.45 }}
                className="mb-4 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
              >
                <div className="mb-3 flex items-center gap-2">
                  <ChefHat className="h-4 w-4" style={{ color: accent }} />
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/50">
                    Recette du moment
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {full.recipe.imageUrl && (
                     
                    <img
                      src={full.recipe.imageUrl}
                      alt={full.recipe.title}
                      className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{full.recipe.title}</p>
                    <p className="text-xs text-white/50">
                      {full.recipe.prepTimeMin ? `${full.recipe.prepTimeMin} min` : 'Recette maison'}
                    </p>
                  </div>
                </div>
                <Link
                  href="/dashboard?view=recipes"
                  className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-white/[0.06] text-xs font-semibold text-white/80 transition-colors hover:bg-white/[0.1]"
                >
                  Ouvrir la recette dans le dashboard
                </Link>
              </motion.div>
            )}

            {/* Ambiance sonore suggérée (si disponible) */}
            {full?.soundscape && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35, duration: 0.45 }}
                className="mb-4 flex items-center gap-3 rounded-3xl border p-5"
                style={{ borderColor: `${accent}33`, background: `${accent}0d` }}
              >
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ background: `${accent}1f` }}
                >
                  <Music className="h-5 w-5" style={{ color: accent }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: accent }}>
                    Ambiance suggérée
                  </p>
                  <p className="truncate text-sm font-semibold text-white">{full.soundscape.title}</p>
                  <p className="text-xs capitalize text-white/45">{full.soundscape.category}</p>
                </div>
                <Link
                  href="/dashboard"
                  className="flex h-10 shrink-0 items-center rounded-xl px-4 text-xs font-semibold transition-transform hover:scale-[1.03]"
                  style={{ background: `${accent}26`, color: accent }}
                >
                  Écouter
                </Link>
              </motion.div>
            )}

            {/* Météo */}
            {state.data.weather && state.data.weather.condition !== 'N/A' && (
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35, duration: 0.45 }}
                className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-5 backdrop-blur-xl"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl">{state.data.weather.icon}</span>
                    <div>
                      <p className="text-xl font-bold text-white">
                        {Math.round(state.data.weather.temperature)}°C
                      </p>
                      <p className="text-xs text-white/55">{state.data.weather.condition}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-xs text-white/50">
                    <span className="inline-flex items-center gap-1.5">
                      <Droplets className="h-3.5 w-3.5" />
                      {state.data.weather.humidity}%
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Wind className="h-3.5 w-3.5" />
                      {Math.round(state.data.weather.windSpeed)} km/h
                    </span>
                  </div>
                </div>
                {weatherTip && (
                  <p className="mt-3 border-t border-white/[0.06] pt-3 text-center text-xs text-white/55">
                    {weatherTip}
                  </p>
                )}
              </motion.div>
            )}

            {/* Footer */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="mt-6 text-center text-xs text-white/35"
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
