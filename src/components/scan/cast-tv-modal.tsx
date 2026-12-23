'use client';

/* ═══════════════════════════════════════════════════════════════
   DIFFUSER SUR TV — Association QR + Google Cast + Mode TV

   1. ASSOCIATION INSTANTANÉE (QRdomotik, recommandé) :
      la TV (navigateur intégré) affiche l'écran « Associer cette
      TV » (/tv/pair?zone=…) avec un QR + un code à 12 chiffres
      valables 10 minutes (usage unique). Le téléphone :
      • scanne le QR de la TV (caméra intégrée à cette modale) ;
      • ou saisit le code manuellement.
      → la TV passe au lecteur piloté (/tv?pair=token) et cette
        modale devient la TÉLÉCOMMANDE (vidéo, lecture, pause,
        suivant, volume, déconnexion).
   2. Chromecast / Google TV / TV avec Cast intégré : le bouton
      « Sélecteur Cast » charge le framework Google Cast et ouvre
      la détection des TV du même Wi-Fi.
   3. Samsung TV (Tizen, sans Cast) : « Mode TV » → ouvre
      /tv?v=<id> PLEIN ÉCRAN dans le navigateur Internet de la TV.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Cast,
  Check,
  Copy,
  Info,
  Keyboard,
  Link2Off,
  MonitorPlay,
  Pause,
  Play,
  QrCode,
  ScanLine,
  SkipBack,
  SkipForward,
  Smartphone,
  Tv2,
  Volume2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

interface TvVideo {
  id: string;
  title: string;
  youtubeId: string | null;
}

interface CastFramework {
  ready: boolean;
  available: boolean;
  requestSession: () => Promise<boolean>;
}

/* Charge le framework Google Cast une seule fois (Web Sender) */
const castLoader: { promise: Promise<CastFramework> | null } = { promise: null };

function loadCastFramework(): Promise<CastFramework> {
  if (castLoader.promise) return castLoader.promise;
  castLoader.promise = new Promise((resolve) => {
    if (typeof window === 'undefined' || !(window as unknown as Record<string, unknown>).chrome) {
      resolve({ ready: false, available: false, requestSession: async () => false });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.onerror = () =>
      resolve({ ready: false, available: false, requestSession: async () => false });
    script.onload = () => {
      const w = window as unknown as {
        cast?: { framework?: { CastContext?: new () => CastContextLike } };
        __onGCastApiAvailable?: (available: boolean) => void;
      };
      const done = (frameworkAvailable: boolean) => {
        if (!frameworkAvailable || !w.cast?.framework?.CastContext) {
          resolve({ ready: false, available: false, requestSession: async () => false });
          return;
        }
        try {
          const ctx = new w.cast.framework.CastContext();
          ctx.setOptions({
            receiverApplicationId: 'CC1AD845', // Default Media Receiver
            autoJoinPolicy: 'origin_scoped',
          });
          resolve({
            ready: true,
            available: true,
            requestSession: async () => {
              try {
                const result = await ctx.requestCast();
                return result === 'ok';
              } catch {
                return false;
              }
            },
          });
        } catch {
          resolve({ ready: false, available: false, requestSession: async () => false });
        }
      };
      const registerGCast = w.__onGCastApiAvailable as unknown as
        | ((cb: (ok: boolean) => void) => void)
        | undefined;
      if (registerGCast) {
        registerGCast(done);
      } else {
        setTimeout(() => done(Boolean(w.cast?.framework)), 2500);
      }
    };
    document.head.appendChild(script);
  });
  return castLoader.promise;
}

interface CastContextLike {
  setOptions: (opts: Record<string, unknown>) => void;
  requestCast: () => Promise<string>;
}

/* ── Session TV YouTube mémorisée (localStorage) ──
   Le loungeToken EST la session : on le conserve pour ne jamais
   retaper le code TV en revenant sur « Diffuser sur TV ». Si la
   session a expiré côté YouTube (TV éteinte longtemps), la première
   commande renvoie 410 → on efface et on redemande le code. */
const YT_SESSION_KEY = 'maellis-tv-youtube';

interface StoredYtSession {
  screenId: string;
  loungeToken: string;
  screenName: string;
  savedAt: number;
}

function loadStoredYtSession(): StoredYtSession | null {
  try {
    const raw = window.localStorage.getItem(YT_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredYtSession>;
    if (parsed.screenId && parsed.loungeToken) {
      return {
        screenId: parsed.screenId,
        loungeToken: parsed.loungeToken,
        screenName: parsed.screenName || 'YouTube on TV',
        savedAt: parsed.savedAt || 0,
      };
    }
  } catch {
    /* localStorage indisponible ou JSON invalide */
  }
  return null;
}

function saveStoredYtSession(session: {
  screenId: string;
  loungeToken: string;
  screenName: string;
}) {
  try {
    window.localStorage.setItem(YT_SESSION_KEY, JSON.stringify({ ...session, savedAt: Date.now() }));
  } catch {
    /* localStorage indisponible */
  }
}

function clearStoredYtSession() {
  try {
    window.localStorage.removeItem(YT_SESSION_KEY);
  } catch {
    /* localStorage indisponible */
  }
}

/* ═══════════ Scanner QR interne (html5-qrcode, QR uniquement) ═══════════ */
function TvQrScanner({ onResult, onError }: { onResult: (text: string) => void; onError: (msg: string) => void }) {
  const containerId = useRef(`tv-qr-scan-${Math.random().toString(36).slice(2, 9)}`);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let scanner: { stop: () => Promise<void>; clear: () => void } | null = null;
    let cancelled = false;
    const onResultRef = onResult;
    const onErrorRef = onError;

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            window.isSecureContext
              ? "La caméra n'est pas disponible dans ce navigateur."
              : 'La caméra nécessite une connexion sécurisée (HTTPS).',
          );
        }
        const { Html5Qrcode } = await import('html5-qrcode');
        const instance = new Html5Qrcode(containerId.current);
        scanner = instance;
        // Config extraite en variable (évite l'« excess property check » du
        // littéral inline : formatsToSupport n'existe pas sur
        // Html5QrcodeCameraScanConfig dans les types du paquet)
        const scanConfig = {
          fps: 10,
          qrbox: { width: 220, height: 220 },
          formatsToSupport: [0], // QR_CODE
        };
        await instance.start(
          { facingMode: 'environment' },
          scanConfig,
          (decodedText: string) => {
            scanner
              ?.stop()
              .then(() => scanner?.clear())
              .catch(() => {});
            scanner = null;
            if (!cancelled) onResultRef(decodedText);
          },
          () => {
            /* aucune frame lisible — silencieux */
          },
        );
        if (!cancelled) setStarting(false);
      } catch (err) {
        const raw =
          err instanceof DOMException || err instanceof Error
            ? err.message
            : typeof err === 'string'
              ? err
              : '';
        const lower = raw.toLowerCase();
        let message: string;
        if (lower.includes('notallowed') || lower.includes('permission') || lower.includes('denied')) {
          message = 'Caméra refusée — autorisez-la dans les réglages du navigateur.';
        } else if (lower.includes('notfound') || lower.includes('no camera')) {
          message = 'Aucune caméra détectée sur cet appareil.';
        } else if (lower.includes('notreadable') || lower.includes('track')) {
          message = 'La caméra est déjà utilisée par une autre application.';
        } else {
          message = raw || 'Impossible d’accéder à la caméra.';
        }
        if (!cancelled) onErrorRef(message);
      }
    })();

    return () => {
      cancelled = true;
      if (scanner) {
        scanner
          .stop()
          .then(() => scanner?.clear())
          .catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative overflow-hidden rounded-2xl bg-black">
      <div id={containerId.current} className="mx-auto w-full [& video]:rounded-xl" />
      {starting && (
        <div className="absolute inset-0 flex items-center justify-center">
          <p className="rounded-full bg-black/70 px-4 py-2 text-xs font-semibold text-white/80">
            Ouverture de la caméra…
          </p>
        </div>
      )}
      <div className="pointer-events-none absolute inset-0 border-2 border-[var(--accent-primary)]/60 rounded-2xl" />
    </div>
  );
}

/* ═══════════════════════════════ Modal principal ═══════════════════════════════ */

type PairPhase = 'idle' | 'scanning' | 'manual' | 'connecting' | 'connected' | 'pairError';

export function CastTvModal({
  open,
  onClose,
  videos,
  zoneSlug,
  zoneName,
}: {
  open: boolean;
  onClose: () => void;
  videos: TvVideo[];
  zoneSlug?: string;
  zoneName?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [castAvailable, setCastAvailable] = useState<boolean | null>(null);
  const [casting, setCasting] = useState(false);
  const [tvQrSvg, setTvQrSvg] = useState<string | null>(null);

  /* ── Association QR ── */
  const [pairPhase, setPairPhase] = useState<PairPhase>('idle');
  const [codeInput, setCodeInput] = useState('');
  const [pairError, setPairError] = useState<string | null>(null);
  const [pairToken, setPairToken] = useState<string | null>(null);
  const [connectedZone, setConnectedZone] = useState<string | null>(null);
  const [myName, setMyName] = useState('');
  const [volume, setVolume] = useState(60);
  const [pendingVideo, setPendingVideo] = useState(false);
  // App YouTube officielle de la TV (protocole lounge) — la plupart des TV
  // n'affichent PAS notre QR : le code à 12 chiffres de l'app YouTube
  // (Paramètres → « Associer avec un code TV ») suffit alors à piloter la
  // vraie app YouTube. Session mémorisée en localStorage : en rouvrant
  // « Diffuser sur TV », la TV est déjà connectée — plus de code à retaper.
  const [ytSession, setYtSession] = useState<{
    screenId: string;
    loungeToken: string;
    screenName: string;
  } | null>(null);
  const [ytStep, setYtStep] = useState<string | null>(null);

  const selected = useMemo(
    () => videos.find((v) => v.id === selectedId) ?? videos[0] ?? null,
    [videos, selectedId],
  );
  const tvUrl = selected?.youtubeId
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/tv?v=${selected.youtubeId}&title=${encodeURIComponent(selected.title)}`
    : null;
  const pairScreenUrl =
    typeof window !== 'undefined' && zoneSlug
      ? `${window.location.origin}/tv/pair?zone=${encodeURIComponent(zoneSlug)}`
      : null;

  useEffect(() => {
    if (!open) return;
    void loadCastFramework().then((fw) => setCastAvailable(fw.available));
  }, [open]);

  /* Réinitialisation à l'ouverture */
  useEffect(() => {
    if (open) {
      setPairError(null);
      const savedYt = loadStoredYtSession();
      if (savedYt) {
        // TV déjà appairée lors d'une visite précédente → télécommande
        // directe, sans retaper le code (toast volontairement omis).
        setYtSession({
          screenId: savedYt.screenId,
          loungeToken: savedYt.loungeToken,
          screenName: savedYt.screenName,
        });
        setConnectedZone('app YouTube');
        setPairPhase('connected');
      } else {
        setPairPhase((p) => (p === 'connected' ? p : 'idle'));
      }
      try {
        const saved = window.localStorage.getItem('maellis-my-name');
        if (saved) setMyName(saved);
      } catch {
        /* localStorage indisponible */
      }
    }
  }, [open]);

  /* QR du Mode TV : scanné depuis le téléphone → ouvre /tv plein écran. */
  useEffect(() => {
    if (!open || !tvUrl) {
      setTvQrSvg(null);
      return;
    }
    let cancelled = false;
    void fetch(`/api/qrcode/tv?url=${encodeURIComponent(tvUrl)}`)
      .then((r) => r.json())
      .then((json: { success?: boolean; svg?: string }) => {
        if (!cancelled && json.success && json.svg) setTvQrSvg(json.svg);
      })
      .catch(() => {
        /* QR indisponible — la saisie manuelle de l'URL reste affichée */
      });
    return () => {
      cancelled = true;
    };
  }, [open, tvUrl]);

  /* Connexion locale : écran TV QRdomotik (/tv/pair?zone=…) */
  const connectLocalTv = useCallback(
    async (
      payload: { token?: string; code?: string; via: 'qr' | 'manual' },
    ): Promise<{ token: string; zoneName?: string | null }> => {
      const res = await fetch('/api/tv/pairing/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          zoneSlug, // vérification foyer : le portail pièce doit correspondre à la TV
          connectedBy: myName.trim() || undefined,
        }),
      });
      const json = (await res.json()) as {
        success?: boolean;
        token?: string;
        zoneName?: string | null;
        error?: string;
      };
      if (!json.success || !json.token) {
        throw new Error(json.error || 'Connexion impossible');
      }
      return { token: json.token, zoneName: json.zoneName };
    },
    [zoneSlug, myName],
  );

  const markConnected = useCallback(
    (zone: string | null, isYoutube: boolean) => {
      setConnectedZone(zone);
      setPairPhase('connected');
      try {
        if (myName.trim()) window.localStorage.setItem('maellis-my-name', myName.trim());
      } catch {
        /* localStorage indisponible */
      }
      toast.success(
        isYoutube
          ? 'TV YouTube connectée 📺 — le téléphone est la télécommande'
          : 'TV connectée 📺 — le téléphone est la télécommande',
      );
    },
    [myName],
  );

  /* Code refusé par YouTube → dernier repli : écran TV QRdomotik.
     Si l'écran QRdomotik répond aussi « inconnu », on explique les deux
     sources de code possibles (app YouTube OU écran /tv/pair). */
  const fallbackLocalConnect = useCallback(
    async (code: string, youtubeError: string | null) => {
      try {
        const local = await connectLocalTv({ code, via: 'manual' });
        setPairToken(local.token);
        markConnected(local.zoneName ?? zoneName ?? null, false);
      } catch (localErr) {
        const localMsg =
          localErr instanceof Error ? localErr.message : 'Connexion impossible';
        setPairError(
          localMsg.includes('inconnu')
            ? `${youtubeError || 'Code inconnu.'} Vérifiez sur la TV : app YouTube → Paramètres → « Associer avec un code TV » pour un code neuf — ou affichez l'écran TV QRdomotik (/tv/pair?zone=${zoneSlug || 'salon'}).`
            : localMsg,
        );
        setPairPhase('pairError');
      }
    },
    [connectLocalTv, markConnected, zoneName, zoneSlug],
  );

  /* Connexion :
     • QR scanné (via "qr") → écran TV QRdomotik uniquement ;
     • code à 12 chiffres (via "manual") → l'app YouTube de la TV D'ABORD
       (c'est le code que la TV affiche sans aucun QR), puis repli sur
       l'écran TV QRdomotik si YouTube refuse le code. */
  const connectTv = useCallback(
    async (payload: { token?: string; code?: string; via: 'qr' | 'manual' }) => {
      setPairPhase('connecting');
      setPairError(null);
      setYtStep(null);

      if (payload.via === 'manual' && payload.code) {
        setYtStep('Connexion à l’app YouTube de la TV…');
        try {
          const res = await fetch('/api/tv/youtube/pair', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              code: payload.code,
              connectedBy: myName.trim() || undefined,
            }),
          });
          const json = (await res.json()) as {
            success?: boolean;
            screenId?: string;
            loungeToken?: string;
            screenName?: string;
            error?: string;
          };
          if (json.success && json.screenId && json.loungeToken) {
            const session = {
              screenId: json.screenId,
              loungeToken: json.loungeToken,
              screenName: json.screenName || 'YouTube on TV',
            };
            setYtSession(session);
            saveStoredYtSession(session);
            setYtStep(null);
            markConnected('app YouTube', true);
            return;
          }
          setYtStep(null);
          await fallbackLocalConnect(payload.code, json.error || null);
          return;
        } catch {
          setYtStep(null);
          await fallbackLocalConnect(payload.code, null);
          return;
        }
      }

      // QR scanné (ou code déjà consommé par le flux YouTube) → local
      try {
        const local = await connectLocalTv(payload);
        setPairToken(local.token);
        markConnected(local.zoneName ?? zoneName ?? null, false);
      } catch (err) {
        setPairError(err instanceof Error ? err.message : 'Erreur réseau');
        setPairPhase('pairError');
      }
    },
    [connectLocalTv, markConnected, fallbackLocalConnect, myName],
  );

  /* QR de la TV scanné → extraction du token */
  const handleScanResult = useCallback(
    (text: string) => {
      try {
        const url = new URL(text);
        if (url.pathname.endsWith('/tv/pair') && url.searchParams.get('token')) {
          void connectTv({ token: url.searchParams.get('token')!, via: 'qr' });
          return;
        }
      } catch {
        /* pas une URL — fallback ci-dessous */
      }
      setPairError('Ce QR n’est pas celui d’une TV QRdomotik — affichez « Associer cette TV » sur la TV.');
      setPairPhase('pairError');
    },
    [connectTv],
  );

  const handleScanError = useCallback((msg: string) => {
    setPairError(msg);
    setPairPhase('pairError');
  }, []);

  /* Commandes téléphone → TV (écran QRdomotik OU app YouTube lounge).
     Rend true si la commande est réellement partie (le toast de
     succès n'est affiché QUE dans ce cas — v18.6 affichait le vert
     même en échec). */
  const sendCommand = useCallback(
    async (command: { type: string; youtubeId?: string; title?: string; value?: number }): Promise<boolean> => {
      try {
        if (ytSession) {
          // App YouTube officielle — protocole lounge, sans état serveur
          const map: Record<
            string,
            { command: string; extra?: Record<string, unknown> }
          > = {
            video: {
              command: 'setPlaylist',
              extra: { videoId: command.youtubeId, currentIndex: 0, currentTime: 0 },
            },
            play: { command: 'play' },
            pause: { command: 'pause' },
            next: { command: 'next' },
            previous: { command: 'previous' },
            volume: { command: 'setVolume', extra: { volume: command.value ?? 60 } },
          };
          const m = map[command.type];
          if (!m) return false;
          const res = await fetch('/api/tv/youtube/command', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              screenId: ytSession.screenId,
              loungeToken: ytSession.loungeToken,
              command: m.command,
              ...m.extra,
            }),
          });
          const json = (await res.json()) as { success?: boolean; error?: string };
          if (!json.success) {
            if (res.status === 410) {
              // Session TV expirée (loungeToken périmé, TV éteinte trop
              // longtemps) → on efface la session mémorisée et on affiche
              // à nouveau la saisie du code.
              clearStoredYtSession();
              setYtSession(null);
              setConnectedZone(null);
              setPairPhase('idle');
              toast.error(
                json.error || 'Session TV expirée — entrez à nouveau le code affiché par la TV.',
              );
            } else {
              toast.error(json.error || 'Commande refusée — TV déconnectée ?');
            }
            return false;
          }
          return true;
        }
        if (!pairToken) return false;
        const res = await fetch('/api/tv/pairing/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: pairToken, command }),
        });
        const json = (await res.json()) as { success?: boolean; error?: string };
        if (!json.success) {
          toast.error(json.error || 'Commande refusée — TV déconnectée ?');
          return false;
        }
        return true;
      } catch {
        toast.error('Réseau indisponible — commande non envoyée');
        return false;
      }
    },
    [pairToken, ytSession],
  );

  const playSelectedOnTv = useCallback(async () => {
    if (!selected?.youtubeId) {
      toast.info('Choisissez d’abord une vidéo YouTube dans la liste');
      return;
    }
    setPendingVideo(true);
    const ok = await sendCommand({ type: 'video', youtubeId: selected.youtubeId, title: selected.title });
    setTimeout(() => setPendingVideo(false), 1500);
    if (ok) {
      toast.success(`« ${selected.title} » lancé sur la TV 📺`);
    }
  }, [selected, sendCommand]);

  const disconnectTv = useCallback(async () => {
    if (ytSession) {
      // App YouTube : pause (silencieux) + oubli de la session sur le téléphone
      try {
        await sendCommand({ type: 'pause' });
      } catch {
        /* best effort */
      }
      setYtSession(null);
      clearStoredYtSession();
      setConnectedZone(null);
      setPairPhase('idle');
      toast.info('TV YouTube déconnectée — tapez un nouveau code TV pour reprendre la main');
      return;
    }
    if (!pairToken) return;
    try {
      await fetch('/api/tv/pairing/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pairToken }),
      });
    } catch {
      /* la TV se déconnectera d'elle-même à l'expiration */
    }
    setPairToken(null);
    setConnectedZone(null);
    setPairPhase('idle');
    toast.info('TV déconnectée — un nouveau QR est affiché sur l’écran TV');
  }, [pairToken, ytSession, sendCommand]);

  const requestCastSession = async () => {
    setCasting(true);
    try {
      const fw = await loadCastFramework();
      if (!fw.available) return; // bouton masqué quand Cast indisponible
      const ok = await fw.requestSession();
      if (ok) {
        toast.success('Diffusion lancée 📺 — choisissez « Caster l’onglet » si votre TV le demande');
      } else {
        toast.info('Diffusion annulée ou aucun appareil sélectionné');
      }
    } finally {
      setCasting(false);
    }
  };

  const copyLink = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(`${label} copié 📋`);
    } catch {
      toast.error('Copie impossible — sélectionnez le texte manuellement');
    }
  };

  /* Saisie code : groupes de 3 chiffres */
  const formatCode = (raw: string) =>
    raw
      .replace(/\D/g, '')
      .slice(0, 12)
      .replace(/(\d{3})(?=\d)/g, '$1 ')
      .trim();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/[0.1] bg-[#181226] p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <p className="flex items-center gap-2 text-base font-bold text-white">
                <Tv2 className="h-5 w-5 text-[var(--accent-primary)]" />
                Diffuser sur la TV
              </p>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-white/50 hover:bg-white/[0.06] hover:text-white"
                aria-label="Fermer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* ═══ 1. ASSOCIATION INSTANTANÉE PAR CODE TV ═══ */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">
              1. Connexion instantanée par code TV (recommandé)
            </p>

            {pairPhase !== 'connected' && (
              <>
                {pairPhase !== 'scanning' && pairPhase !== 'manual' && pairPhase !== 'connecting' && pairPhase !== 'pairError' && (
                  <div className="mb-3 grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => {
                        setPairPhase('manual');
                        setPairError(null);
                      }}
                      className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12 px-3 py-4 text-center transition-colors hover:bg-[var(--accent-primary)]/20"
                    >
                      <Keyboard className="h-6 w-6 text-[var(--accent-primary)]" />
                      <span className="text-[13px] font-bold leading-tight text-white">
                        Entrer le code TV
                      </span>
                      <span className="text-[10px] leading-tight text-white/45">
                        Affiché par l&apos;app YouTube
                      </span>
                    </button>
                    <button
                      onClick={() => {
                        setPairPhase('scanning');
                        setPairError(null);
                      }}
                      className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-4 text-center transition-colors hover:bg-white/[0.09]"
                    >
                      <ScanLine className="h-6 w-6 text-white/60" />
                      <span className="text-[13px] font-bold leading-tight text-white">
                        Scanner le QR
                      </span>
                      <span className="text-[10px] leading-tight text-white/45">
                        Écran TV QRdomotik
                      </span>
                    </button>
                  </div>
                )}

                {pairPhase === 'scanning' && (
                  <div className="mb-3">
                    <TvQrScanner onResult={handleScanResult} onError={handleScanError} />
                    <button
                      onClick={() => setPairPhase('idle')}
                      className="mt-2 w-full rounded-xl bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-white/70 hover:bg-white/[0.1]"
                    >
                      Annuler le scan
                    </button>
                  </div>
                )}

                {(pairPhase === 'manual' || pairPhase === 'pairError' || pairPhase === 'connecting') && (
                  <div className="mb-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                    {pairPhase !== 'connecting' && (
                      <>
                        <label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-white/45">
                          Code affiché par la TV (12 chiffres)
                        </label>
                        <input
                          value={formatCode(codeInput)}
                          onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 12))}
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          placeholder="123 456 789 012"
                          className="mb-2 w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-center font-mono text-xl tracking-[0.15em] text-white placeholder:text-white/25 focus:border-[var(--accent-primary)]/60 focus:outline-none"
                        />
                        <p className="mb-3 text-[11px] leading-relaxed text-white/50">
                          Sur la TV : ouvrez l&apos;app{' '}
                          <strong className="text-white/75">YouTube</strong> →{' '}
                          <strong className="text-white/75">Paramètres</strong> →{' '}
                          <strong className="text-white/75">« Associer avec un code TV »</strong>,
                          puis tapez le code affiché. Un écran TV QRdomotik est aussi accepté.
                        </p>
                        <input
                          value={myName}
                          onChange={(e) => setMyName(e.target.value)}
                          placeholder="Votre prénom (facultatif)"
                          maxLength={40}
                          className="mb-3 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
                        />
                        <button
                          onClick={() => void connectTv({ code: codeInput, via: 'manual' })}
                          disabled={codeInput.length !== 12}
                          className="w-full rounded-2xl px-4 py-3 text-sm font-black text-[#0a0712] disabled:opacity-35"
                          style={{ background: 'linear-gradient(135deg, #d4a853, #f0c987)' }}
                        >
                          Connecter la TV
                        </button>
                      </>
                    )}
                    {pairPhase === 'connecting' && (
                      <p className="py-4 text-center text-sm text-white/60">
                        {ytStep || 'Connexion à la TV…'}
                      </p>
                    )}
                    {pairPhase === 'pairError' && pairError && (
                      <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#f87171]/30 bg-[#f87171]/10 p-3">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#f87171]" />
                        <p className="text-xs leading-relaxed text-[#fecaca]">{pairError}</p>
                      </div>
                    )}
                    {pairPhase !== 'connecting' && (
                      <button
                        onClick={() => {
                          setPairPhase('idle');
                          setPairError(null);
                        }}
                        className="mt-2 w-full rounded-xl bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-white/70 hover:bg-white/[0.1]"
                      >
                        Retour
                      </button>
                    )}
                  </div>
                )}

                {/* Aide : afficher l'écran d'association sur la TV */}
                {pairScreenUrl && (
                  <div className="mb-3 flex items-stretch gap-2.5 rounded-xl bg-black/40 p-2.5">
                    <QrCode className="mx-auto my-auto h-4 w-4 shrink-0 text-white/40" />
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                        Écran TV QRdomotik « Associer cette TV »
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate text-[11px] text-white/65">
                          {pairScreenUrl.replace(/^https?:\/\//, '')}
                        </code>
                        <button
                          onClick={() => void copyLink(pairScreenUrl, 'Lien d’association TV')}
                          className="shrink-0 rounded-lg border border-white/10 p-1.5 text-white/60 hover:bg-white/[0.06]"
                          aria-label="Copier le lien d'association"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => window.open(pairScreenUrl, '_blank')}
                          className="shrink-0 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white/70 hover:bg-white/[0.06]"
                        >
                          Ouvrir
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                <p className="mb-2 text-[11px] leading-relaxed text-white/45">
                  Le code TV est valable <strong className="text-white/70">10 minutes</strong> et à{' '}
                  <strong className="text-white/70">usage unique</strong> — régénérez-le sur la TV
                  (app YouTube ou écran QRdomotik) s&apos;il est refusé.
                </p>
              </>
            )}

            {/* ═══ TÉLÉCOMMANDE (TV connectée) ═══ */}
            {pairPhase === 'connected' && (
              <div className="mb-3 rounded-2xl border border-[#4ade80]/30 bg-[#4ade80]/[0.07] p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#4ade80]/20">
                    <Check className="h-3.5 w-3.5 text-[#4ade80]" />
                  </span>
                  {ytSession
                    ? `YouTube TV connectée — ${ytSession.screenName}`
                    : `TV connectée${connectedZone ? ` — ${connectedZone}` : ''}`}
                </p>

                {/* Lecture directe de la vidéo sélectionnée */}
                <button
                  onClick={() => void playSelectedOnTv()}
                  disabled={pendingVideo}
                  className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-black text-[#0a0712] disabled:opacity-50"
                  style={{ background: 'linear-gradient(135deg, #d4a853, #f0c987)' }}
                >
                  {pendingVideo ? (
                    <Smartphone className="h-4 w-4" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {pendingVideo ? 'Envoi en cours…' : 'Lire la vidéo sélectionnée sur la TV'}
                </button>

                {/* Choix rapide de la vidéo */}
                {videos.length > 0 && (
                  <div className="mb-3 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {videos.slice(0, 10).map((v) => {
                      const on = selected?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          onClick={() => setSelectedId(v.id)}
                          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] transition-colors ${
                            on
                              ? 'bg-[var(--accent-primary)]/15 text-white'
                              : 'bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                          }`}
                        >
                          {on ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                          ) : (
                            <MonitorPlay className="h-3.5 w-3.5 shrink-0 text-white/40" />
                          )}
                          <span className="truncate">{v.title}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Transport : précédent / pause / lecture / suivant */}
                <div className="mb-3 grid grid-cols-4 gap-2">
                  <button
                    onClick={() => void sendCommand({ type: 'previous' })}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[0.12]"
                  >
                    <SkipBack className="h-4 w-4" /> Préc.
                  </button>
                  <button
                    onClick={() => void sendCommand({ type: 'pause' })}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[0.12]"
                  >
                    <Pause className="h-4 w-4" /> Pause
                  </button>
                  <button
                    onClick={() => void sendCommand({ type: 'play' })}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[0.12]"
                  >
                    <Play className="h-4 w-4" /> Lecture
                  </button>
                  <button
                    onClick={() => void sendCommand({ type: 'next' })}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-2.5 text-xs font-bold text-white hover:bg-white/[0.12]"
                  >
                    <SkipForward className="h-4 w-4" /> Suivant
                  </button>
                </div>

                {/* Volume */}
                <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.04] px-3 py-2.5">
                  <Volume2 className="h-4 w-4 shrink-0 text-white/50" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    onPointerUp={() => void sendCommand({ type: 'volume', value: volume })}
                    onTouchEnd={() => void sendCommand({ type: 'volume', value: volume })}
                    onKeyUp={(e) => {
                      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                        void sendCommand({ type: 'volume', value: volume });
                      }
                    }}
                    className="min-w-0 flex-1 accent-[var(--accent-primary)]"
                    aria-label="Volume de la TV"
                  />
                  <span className="w-9 shrink-0 text-right text-xs font-bold text-white/60">
                    {volume}
                  </span>
                </div>

                {/* Déconnexion */}
                <button
                  onClick={() => void disconnectTv()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#f87171]/30 bg-[#f87171]/10 px-4 py-2.5 text-xs font-bold text-[#fca5a5] hover:bg-[#f87171]/20"
                >
                  <Link2Off className="h-4 w-4" />
                  Déconnecter la TV
                </button>
                <p className="mt-2 text-center text-[10px] text-white/35">
                  {ytSession
                    ? 'Télécommande YouTube en direct — lecture, pause et volume agissent immédiatement sur l’app YouTube de la TV.'
                    : 'La TV affiche à nouveau un QR d’association — les commandes agissent sous ~2 s.'}
                </p>
              </div>
            )}

            {/* ═══ 2. MODE TV (toutes TV, navigateur intégré) ═══ */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">
              2. TV — Mode d&apos;emploi pas à pas
            </p>
            <button
              onClick={() => {
                if (tvUrl) window.open(tvUrl, '_blank');
              }}
              disabled={!tvUrl}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-white/[0.07] px-4 py-3 text-sm font-bold text-white disabled:opacity-40"
            >
              <MonitorPlay className="h-4 w-4" />
              Ouvrir le Mode TV plein écran
            </button>
            {tvUrl && (
              <ol className="mb-3 space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-[12px] leading-relaxed text-white/65">
                <li className="flex gap-2">
                  <span className="font-bold text-[var(--accent-primary)]">1.</span>
                  <span>
                    Sur la TV : appuie sur le bouton <strong className="text-white/85">Home</strong> puis
                    ouvre l&apos;app <strong className="text-white/85">Internet</strong> (navigateur de la
                    TV).
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-[var(--accent-primary)]">2.</span>
                  <span>
                    Tape l&apos;adresse affichée ci-dessous — ou plus simple :
                    <strong className="text-white/85"> scanne le QR ci-contre</strong> avec l&apos;appareil
                    photo du téléphone, puis appuie sur le lien.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="font-bold text-[var(--accent-primary)]">3.</span>
                  <span>
                    La vidéo / playlist démarre en plein écran sur la TV — ton téléphone reste la
                    télécommande pour changer de vidéo.
                  </span>
                </li>
              </ol>
            )}
            {tvUrl && (
              <div className="mb-3 flex items-stretch gap-2.5 rounded-xl bg-black/40 p-2.5">
                {tvQrSvg && (
                  <div
                    className="flex w-20 shrink-0 items-center justify-center rounded-lg bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
                    role="img"
                    aria-label="QR code du lien Mode TV"
                    dangerouslySetInnerHTML={{ __html: tvQrSvg }}
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    <QrCode className="h-3 w-3" /> Scanne avec l&apos;appareil photo
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-[11px] text-white/70">{tvUrl}</code>
                    <button
                      onClick={() => void copyLink(tvUrl, 'Lien Mode TV')}
                      className="shrink-0 rounded-lg border border-white/10 p-2 text-white/70 hover:bg-white/[0.06]"
                      aria-label="Copier le lien"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
            <p className="text-[11px] leading-relaxed text-white/45">
              Ce mode marche avec toutes les TV (Samsung, LG, Philips…). Pour une TV récente, tu peux
              aussi utiliser AirPlay (iPhone) ou « Diffuser » (Android) depuis l&apos;app YouTube.
            </p>

            {/* ═══ 3. GOOGLE CAST ═══ */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">
              3. Chromecast / TV compatible Cast (même Wi-Fi)
            </p>
            {castAvailable === false ? (
              <div className="mb-2 flex items-start gap-2.5 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-white/40" />
                <p className="text-[11px] leading-relaxed text-white/55">
                  Cast non disponible dans ce navigateur (normal sur iPhone/Safari). Pour le Cast,
                  ouvrez cette page dans <strong className="text-white/75">Chrome</strong> (Android ou
                  ordinateur) connecté au même Wi-Fi qu&apos;une Chromecast / TV Google TV — ou
                  utilisez le Mode TV ci-dessus, qui marche avec toutes les TV.
                </p>
              </div>
            ) : (
              <>
                <button
                  onClick={() => void requestCastSession()}
                  disabled={!selected?.youtubeId || casting || castAvailable === null}
                  className="mb-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-primary)]/15 px-4 py-3 text-sm font-bold text-[var(--accent-primary)] disabled:opacity-40"
                >
                  <Cast className="h-4 w-4" />
                  {casting
                    ? 'Détection des TV…'
                    : castAvailable === null
                      ? 'Recherche du Cast…'
                      : 'Sélecteur Cast — détecter les TV'}
                </button>
                <p className="mb-4 text-[11px] leading-relaxed text-white/45">
                  Le téléphone et la TV doivent être sur le même Wi-Fi. Sélectionnez votre TV dans la
                  liste détectée.
                </p>
              </>
            )}

            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-white/40">
              <Smartphone className="h-3 w-3" /> Le téléphone reste la télécommande : scannez le QR de
              la pièce pour changer de vidéo.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
