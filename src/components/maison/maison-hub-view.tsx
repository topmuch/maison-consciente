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
  Loader2,
  AlertCircle,
  Sparkles,
  Home,
  RefreshCw,
  ChevronRight,
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════════════
   HUB MAISON — vue partagée /maison/[code] (QR maître) et TABLETTE
   (/display/[token] par défaut).

   Destination publique du QRcode "Maison" (chevalet de table).
   Liste toutes les zones du foyer : au clic, on arrive sur la
   page de scan de la zone (/scan/{slug}) avec sa suggestion.
   Fonctionne sans compte — 100 % public.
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

const ZONE_COLORS: Record<string, string> = {
  gold: '#00e5d0',
  copper: '#ff6b4a',
  violet: '#8b5cf6',
  emerald: '#34d399',
  rose: '#fb7185',
  sky: '#38bdf8',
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

type MaisonState =
  | { status: 'loading' }
  | { status: 'success'; householdName: string; zones: MaisonZone[] }
  | { status: 'error'; message: string };

export function MaisonHubView({ code }: { code: string }) {
  const [state, setState] = useState<MaisonState>({ status: 'loading' });

  const applyData = (data: {
    success: boolean;
    error?: string;
    household?: { name: string };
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
        className="flex items-center gap-2 mb-6"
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
                style={{ borderColor: 'rgba(0,229,208,0.35)', background: 'rgba(0,229,208,0.08)' }}
              />
              <Loader2 className="h-8 w-8 absolute inset-0 m-auto animate-spin" style={{ color: '#00e5d0' }} />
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
            <h1 className="mb-2 text-lg font-semibold text-white">Maison introuvable</h1>
            <p className="mb-6 text-sm leading-relaxed text-white/60">{state.message}</p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={retryMaison}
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
            {/* Hero */}
            <div className="mb-5 rounded-3xl border border-white/[0.08] bg-white/[0.04] p-7 text-center backdrop-blur-xl">
              <motion.div
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.1 }}
                className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-3xl"
                style={{
                  background: 'rgba(0,229,208,0.12)',
                  boxShadow: '0 0 32px rgba(0,229,208,0.25), inset 0 0 18px rgba(0,229,208,0.15)',
                }}
              >
                <Home className="h-9 w-9" style={{ color: '#00e5d0' }} />
              </motion.div>
              <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.25em] text-white/40">
                Bienvenue dans
              </p>
              <h1
                className="text-3xl font-bold text-white"
                style={{ textShadow: '0 0 24px rgba(0,229,208,0.4)' }}
              >
                {state.householdName}
              </h1>
              <p className="mt-2 text-sm text-white/55">
                Choisissez une zone pour découvrir ses infos et suggestions
              </p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs text-white/60">
                <MapPin className="h-3 w-3" style={{ color: '#00e5d0' }} />
                {state.zones.length} zone{state.zones.length > 1 ? 's' : ''} à explorer
              </p>
            </div>

            {/* Zone navigation list */}
            <div className="space-y-2.5">
              {state.zones.length > 0 ? (
                state.zones.map((zone, i) => {
                  const accent = ZONE_COLORS[zone.color] || '#00e5d0';
                  const Icon = ZONE_ICONS[zone.icon] || MapPin;
                  return (
                    <motion.div
                      key={zone.id}
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.15 + i * 0.06, duration: 0.4 }}
                    >
                      <Link
                        href={`/scan/${zone.qrCode}`}
                        className="group flex items-center gap-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4 backdrop-blur-xl transition-all duration-300 hover:bg-white/[0.08] hover:border-white/[0.16] active:scale-[0.98]"
                        style={{ touchAction: 'manipulation' }}
                      >
                        <div
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
                          style={{
                            background: `${accent}1f`,
                            boxShadow: `0 0 18px ${accent}30, inset 0 0 12px ${accent}18`,
                          }}
                        >
                          <Icon className="h-5 w-5" style={{ color: accent }} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-base font-semibold text-white">{zone.name}</p>
                          {zone.displayMessage ? (
                            <p className="truncate text-xs text-white/55">{zone.displayMessage}</p>
                          ) : (
                            <p className="text-xs text-white/40">
                              {zone.interactionCount > 0
                                ? `${zone.interactionCount} interaction${zone.interactionCount > 1 ? 's' : ''}`
                                : 'Scanner pour découvrir'}
                            </p>
                          )}
                        </div>
                        <ChevronRight
                          className="h-5 w-5 shrink-0 text-white/25 transition-all duration-300 group-hover:translate-x-1"
                          style={{ color: `${accent}88` }}
                        />
                      </Link>
                    </motion.div>
                  );
                })
              ) : (
                <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8 text-center backdrop-blur-xl">
                  <MapPin className="mx-auto mb-3 h-8 w-8 text-white/25" />
                  <p className="text-sm text-white/55">Aucune zone configurée pour le moment</p>
                  <p className="mt-1 text-xs text-white/35">
                    Les zones apparaîtront ici dès leur création dans le dashboard
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.5 }}
              className="mt-6 text-center text-xs text-white/35"
            >
              Maellis — L'Assistant Intelligent · Point d'entrée de la maison
            </motion.p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
