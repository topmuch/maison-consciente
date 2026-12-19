'use client';

/* ═══════════════════════════════════════════════════════════════
   TABLETTE — /display/[token]

   Deux modes coexistent (bouton de bascule à l'écran) :

   1. PORTAIL (par défaut) — la tablette affiche le QR MAÎTRE (hub
      Maison) : la liste des pièces du foyer, navigable au doigt —
      exactement la même vue que le QR Maison posé sur le chevalet.
      Si une pièce est épinglée (displayConfig.zoneSlug), la tablette
      rend directement le portail de cette pièce (vue partagée avec
      le QR /scan/[slug]) : même design, mêmes widgets, mêmes onglets.

   2. KIOSQUE (hérité, v3.0) — tableau de bord tablette doré avec
      grille de widgets dynamique (horloge, météo, famille, actu,
      voix…), fond animé, voile saisonnier et bouton d'urgence.
      Les widgets se configurent dans /dashboard/widgets.

   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState, useCallback, useRef } from 'react';
import { useParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, MonitorPlay, Home, LayoutGrid, Bell, X } from 'lucide-react';
import { ScanPortalView } from '@/components/scan/portal-view';
import { MaisonHubView } from '@/components/maison/maison-hub-view';
import SeasonalWrapper from '@/components/tablet/SeasonalWrapper';
import DynamicBackground from '@/components/tablet/DynamicBackground';
import EventOverlay from '@/components/tablet/EventOverlay';
import { SleepProvider } from '@/components/tablet/SleepProvider';
import { WidgetGrid } from '@/components/tablet/WidgetGrid';
import { useVoiceCommand } from '@/hooks/useVoiceCommand';
import { useTimePhase } from '@/hooks/useTimePhase';
import { createDefaultWidgets, type WidgetConfig } from '@/lib/widget-types';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

type DisplayState =
  | { status: 'loading' }
  | { status: 'maison'; code: string }
  | { status: 'zone'; slug: string }
  | { status: 'error'; message: string };

/* ═══════════════════════════════════════════════════════
   KIOSQUE — types & helpers (mode tablette historique)
   ═══════════════════════════════════════════════════════ */

interface HouseholdData {
  success: boolean;
  householdName: string;
  weather: {
    current_weather: {
      temperature: number;
      weathercode: number;
      windspeed: number;
    };
  } | null;
  config: {
    widgets?: Record<string, boolean>;
    guestMode?: {
      maskPresence?: boolean;
      maskMessages?: boolean;
    };
  };
  whatsappNumber?: string;
}

interface KiosqueNewsItem {
  title: string;
  source: string;
  link?: string;
}

function weatherCodeToEmoji(code: number): string {
  if (code <= 1) return "☀️";
  if (code <= 3) return "⛅";
  if (code <= 48) return "🌫️";
  if (code <= 57) return "🌧️";
  if (code <= 67) return "🌧️";
  if (code <= 77) return "🌨️";
  if (code <= 82) return "🌧️";
  if (code >= 95) return "⛈️";
  return "⛅";
}

function weatherCodeToDesc(code: number): string {
  if (code <= 1) return "Ciel dégagé";
  if (code <= 3) return "Nuageux";
  if (code <= 48) return "Brouillard";
  if (code <= 57) return "Bruine";
  if (code <= 67) return "Pluie";
  if (code <= 77) return "Neige";
  if (code <= 82) return "Averses";
  if (code >= 95) return "Orage";
  return "Conditions variables";
}

/* ═══════════════════════════════════════════════════════
   MODE KIOSQUE — tablette dorée à widgets dynamiques
   ═══════════════════════════════════════════════════════ */

function KiosqueView({ token, onExit }: { token: string; onExit: () => void }) {
  /* ─── State ─── */
  const [household, setHousehold] = useState<HouseholdData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<{
    temp: number;
    code: number;
    desc: string;
    emoji: string;
  } | null>(null);
  const [news, setNews] = useState<KiosqueNewsItem[]>([]);
  const [widgets, setWidgets] = useState<WidgetConfig[]>(createDefaultWidgets());
  const [notifications, setNotifications] = useState<
    { id: string; message: string }[]
  >([]);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [modalContent, setModalContent] = useState<React.ReactNode>(null);

  const fetchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* ─── Hooks ─── */
  const timePhase = useTimePhase();

  /* ─── Voice Hook ─── */
  const voice = useVoiceCommand({
    enabled: online && !!token,
    displayToken: token,
    onCommandResult: (result) => {
      if (result.success && result.message) {
        voice.speak(result.message);
      }
    },
  });

  /* ─── Online / Offline ─── */
  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  /* ─── Fetch widget configuration ─── */
  const fetchWidgetConfig = useCallback(async () => {
    try {
      const res = await fetch(`/api/display/${token}/widgets`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.widgets) {
          setWidgets(data.widgets);
        }
      }
    } catch {
      // Fallback to defaults is already set
    }
  }, [token]);

  /* ─── Fetch household data ─── */
  const fetchHouseholdData = useCallback(async () => {
    try {
      const res = await fetch(`/api/display/${token}`);
      if (!res.ok) {
        setError("Affichage désactivé ou token invalide");
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Token invalide");
        setLoading(false);
        return;
      }
      setHousehold(data);

      // Parse weather
      if (data.weather?.current_weather) {
        const cw = data.weather.current_weather;
        setWeather({
          temp: Math.round(cw.temperature),
          code: cw.weathercode,
          desc: weatherCodeToDesc(cw.weathercode),
          emoji: weatherCodeToEmoji(cw.weathercode),
        });
      }

      setLoading(false);
    } catch {
      setError("Erreur de connexion au serveur");
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      fetchWidgetConfig();
      fetchHouseholdData();
    }, 0);
    // Refresh every 5 minutes
    fetchTimerRef.current = setInterval(() => {
      fetchWidgetConfig();
      fetchHouseholdData();
    }, 300_000);
    return () => {
      clearTimeout(timeout);
      if (fetchTimerRef.current) clearInterval(fetchTimerRef.current);
    };
  }, [fetchWidgetConfig, fetchHouseholdData]);

  /* ─── Fetch news (RSS proxy) ─── */
  const fetchNews = useCallback(async () => {
    try {
      const res = await fetch("/api/enrichment?XTransformPort=3000");
      if (!res.ok) return;
      const data = await res.json();
      if (data.news?.items) {
        setNews(
          data.news.items.slice(0, 5).map((item: { title: string; source?: string; link?: string }) => ({
            title: item.title,
            source: item.source || "Actualités",
            link: item.link,
          }))
        );
      }
    } catch {
      // Silently fail — news is optional
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(fetchNews, 0);
    const timer = setInterval(fetchNews, 600_000);
    return () => {
      clearTimeout(timeout);
      clearInterval(timer);
    };
  }, [fetchNews]);

  /* ─── Wake Lock ─── */
  useEffect(() => {
    let wakeLock: WakeLockSentinel | null = null;
    const request = async () => {
      if (!("wakeLock" in navigator)) return;
      try {
        wakeLock = await navigator.wakeLock.request("screen");
      } catch { /* silent */ }
    };
    request();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") request();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      wakeLock?.release();
    };
  }, []);

  /* ═══════════════════════════════════════════════════════
     RENDER — LOADING / ERROR
     ═══════════════════════════════════════════════════════ */

  if (loading) {
    return (
      <div className="min-h-screen bg-[#020617] flex flex-col items-center justify-center text-amber-400 gap-4">
        <Loader2 className="animate-spin w-12 h-12" />
        <p className="text-xl font-serif font-light">Connexion à la maison…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#020617] flex flex-col items-center justify-center text-red-400 gap-4 px-6">
        <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center">
          <X className="w-8 h-8" />
        </div>
        <p className="text-xl font-serif">{error}</p>
        <p className="text-sm text-slate-500">
          Vérifiez le lien d&apos;affichage ou contactez l&apos;administrateur
        </p>
        <button
          onClick={fetchHouseholdData}
          className="mt-4 px-6 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm hover:bg-red-500/20 transition-colors min-h-[48px]"
        >
          Réessayer
        </button>
      </div>
    );
  }

  /* ═══════════════════════════════════════════════════════
     RENDER — MAIN (grille de widgets dynamique)
     ═══════════════════════════════════════════════════════ */

  return (
    <SleepProvider timeoutMs={180_000}>
      <SeasonalWrapper>
        <div className="min-h-screen text-white relative overflow-hidden">
          {/* System: Dynamic Background */}
          <DynamicBackground weatherCondition={weather?.desc ?? ""} phase={timePhase.phase} />

          {/* System: Event Overlay */}
          <EventOverlay token={token} />

          {/* Ambient glow orbs */}
          <div className="absolute inset-0 pointer-events-none z-0">
            <div className="absolute top-[-20%] left-[-10%] w-[60vw] h-[60vw] bg-amber-500/[0.04] rounded-full blur-[140px]" />
            <div className="absolute bottom-[-20%] right-[-10%] w-[50vw] h-[50vw] bg-violet-500/[0.03] rounded-full blur-[120px]" />
          </div>

          {/* Retour au portail (hub Maison / pièce épinglée) */}
          <button
            onClick={onExit}
            className="fixed top-4 right-4 z-40 flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs font-semibold text-white/70 backdrop-blur-md transition-colors hover:bg-black/60 hover:text-white"
            aria-label="Revenir au portail de la maison"
          >
            <MonitorPlay className="h-4 w-4" />
            Portail maison
          </button>

          <div className="relative z-10 max-w-2xl mx-auto px-4 md:px-6 pb-8">
            {/* ═══════════════════════════════════════════
                SYSTEM: NOTIFICATION BANNER
                ═══════════════════════════════════════════ */}
            <AnimatePresence>
              {notifications.length > 0 && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="py-3">
                    {notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className="glass-gold rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2">
                          <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                          <p className="text-sm text-amber-100">{notif.message}</p>
                        </div>
                        <button
                          onClick={() =>
                            setNotifications((prev) =>
                              prev.filter((n) => n.id !== notif.id)
                            )
                          }
                          className="p-1 rounded-lg hover:bg-white/10 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
                          aria-label="Fermer"
                        >
                          <X className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* ═══════════════════════════════════════════
                DYNAMIC: WIDGET GRID
                ═══════════════════════════════════════════ */}
            <WidgetGrid
              widgets={widgets}
              displayToken={token}
              householdName={household?.householdName}
              weather={weather}
              news={news}
              online={online}
              onRefresh={fetchHouseholdData}
              voiceHook={voice}
            />

            {/* ═══════════════════════════════════════════
                SYSTEM: FOOTER
                ═══════════════════════════════════════════ */}
            <motion.footer
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.8, duration: 0.5 }}
              className="pt-8 pb-4"
            >
              <div className="divider-gold mb-6" />
              <div className="flex flex-col items-center gap-2">
                <div className="flex items-center gap-2">
                  <motion.span
                    animate={{ rotate: [0, 360] }}
                    transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                    className="text-amber-400/30 text-xs"
                  >
                    ◆
                  </motion.span>
                  <span className="font-serif text-gradient-gold text-sm tracking-widest">
                    Maison Consciente
                  </span>
                  <motion.span
                    animate={{ rotate: [360, 0] }}
                    transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                    className="text-amber-400/30 text-xs"
                  >
                    ◆
                  </motion.span>
                </div>
                <p className="text-[10px] text-slate-700 tracking-wider">
                  Propulsé par Maellis &middot; v3.0
                </p>
              </div>
            </motion.footer>
          </div>

          {/* System: Quick Access Modal Sheet (used by quick actions widget) */}
          <Sheet open={!!activeModal} onOpenChange={(open) => !open && setActiveModal(null)}>
            <SheetContent className="bg-[#0a0f1e]/95 backdrop-blur-xl border-white/10 text-white overflow-y-auto">
              <SheetHeader>
                <SheetTitle className="sr-only">Détail</SheetTitle>
              </SheetHeader>
              <div className="mt-6">{modalContent}</div>
            </SheetContent>
          </Sheet>
        </div>
      </SeasonalWrapper>
    </SleepProvider>
  );
}

/* ═══════════════════════════════════════════════════════
   MAIN PAGE — routeur portail ↔ kiosque
   ═══════════════════════════════════════════════════════ */

export default function DisplayPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<DisplayState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [kiosque, setKiosque] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/display/${token}`, { cache: 'no-store' });
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data.success) {
          setState({
            status: 'error',
            message:
              data?.error === 'Display désactivé ou token invalide'
                ? "Cet écran n'est pas activé — activez le Mode tablette dans les réglages du dashboard (Affichage → Tablette), puis réessayez."
                : data?.error || 'Écran indisponible pour le moment.',
          });
          return;
        }
        // Pièce épinglée → portail de la pièce ; sinon hub Maison (QR maître)
        if (data.zoneSlug) {
          setState({ status: 'zone', slug: data.zoneSlug });
        } else if (data.maisonCode) {
          setState({ status: 'maison', code: data.maisonCode });
        } else {
          setState({
            status: 'error',
            message:
              "Aucune pièce à afficher — ajoutez une pièce (zone) dans le dashboard, puis rechargez l'écran.",
          });
        }
      } catch {
        if (!cancelled) {
          setState({ status: 'error', message: 'Connexion impossible. Vérifiez le réseau de la tablette.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  /* Mode kiosque (hérité) — grille de widgets dorée */
  if (kiosque) {
    return <KiosqueView token={token} onExit={() => setKiosque(false)} />;
  }

  if (state.status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0817]">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-9 w-9 animate-spin text-[#00e5d0]" />
          <p className="text-sm text-white/55">Préparation de l&apos;écran…</p>
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b0817] p-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-sm rounded-3xl border border-white/[0.08] bg-white/[0.04] p-7 text-center"
        >
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#00e5d0]/15">
            <MonitorPlay className="h-7 w-7 text-[#00e5d0]" />
          </div>
          <h1 className="mb-2 text-lg font-semibold text-white">Mode tablette</h1>
          <p className="mb-5 text-sm leading-relaxed text-white/60">{state.message}</p>
          <button
            onClick={() => {
              setState({ status: 'loading' });
              setReloadKey((k) => k + 1);
            }}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#00e5d0]/15 text-sm font-semibold text-[#00e5d0] transition-colors hover:bg-[#00e5d0]/25"
          >
            <Home className="h-4 w-4" />
            Réessayer
          </button>
        </motion.div>
      </div>
    );
  }

  // Écran prêt : hub Maison (QR maître) ou portail de la pièce épinglée,
  // avec bascule optionnelle vers le mode kiosque historique.
  if (state.status === 'maison') {
    return (
      <div className="relative">
        <MaisonHubView code={state.code} />
        <button
          onClick={() => setKiosque(true)}
          className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-xs font-semibold text-white/75 backdrop-blur-md transition-colors hover:bg-black/70 hover:text-white"
          aria-label="Passer en mode kiosque (grille de widgets)"
        >
          <LayoutGrid className="h-4 w-4" />
          Mode kiosque
        </button>
      </div>
    );
  }
  return <ScanPortalView slug={state.slug} />;
}
