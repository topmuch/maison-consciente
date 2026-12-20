'use client';

/* ═══════════════════════════════════════════════════════════════
   DIFFUSER SUR TV — Google Cast + Mode TV (Samsung, LG…)

   1. Chromecast / Google TV / TV avec Cast intégré : le bouton
      « Sélecteur Cast » charge le framework Google Cast et ouvre
      la détection des TV du même Wi-Fi — la sélection lance la
      diffusion (clic ou onglet).
   2. Samsung TV (Tizen, sans Cast) : bouton « Mode TV » → ouvre
      /tv?v=<id> PLEIN ÉCRAN dans le navigateur Internet de la TV ;
      l'URL + QR sont affichés pour la saisir facilement.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cast, Check, Copy, Info, MonitorPlay, QrCode, Smartphone, Tv2, X } from 'lucide-react';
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

export function CastTvModal({
  open,
  onClose,
  videos,
}: {
  open: boolean;
  onClose: () => void;
  videos: TvVideo[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [castAvailable, setCastAvailable] = useState<boolean | null>(null);
  const [casting, setCasting] = useState(false);
  const [tvQrSvg, setTvQrSvg] = useState<string | null>(null);

  const selected = useMemo(
    () => videos.find((v) => v.id === selectedId) ?? videos[0] ?? null,
    [videos, selectedId],
  );
  const tvUrl = selected?.youtubeId
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/tv?v=${selected.youtubeId}&title=${encodeURIComponent(selected.title)}`
    : null;

  useEffect(() => {
    if (!open) return;
    void loadCastFramework().then((fw) => setCastAvailable(fw.available));
  }, [open]);

  /* QR du Mode TV : scanné depuis le téléphone → ouvre /tv plein écran.
     L'endpoint /api/qrcode/tv est public et prévu pour cette modale. */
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

  const copyLink = async () => {
    if (!tvUrl) return;
    try {
      await navigator.clipboard.writeText(tvUrl);
      toast.success('Lien Mode TV copié 📋');
    } catch {
      toast.error('Copie impossible — sélectionnez le texte manuellement');
    }
  };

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

            {/* Choix de la vidéo */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">
              1. Choisissez la vidéo
            </p>
            {videos.length === 0 ? (
              <p className="mb-4 rounded-xl border border-dashed border-white/15 p-4 text-center text-sm text-white/50">
                Aucune vidéo disponible pour cette pièce.
              </p>
            ) : (
              <div className="mb-4 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {videos.slice(0, 12).map((v) => {
                  const on = selected?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      onClick={() => setSelectedId(v.id)}
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                        on
                          ? 'bg-[var(--accent-primary)]/15 text-white'
                          : 'bg-white/[0.04] text-white/70 hover:bg-white/[0.08]'
                      }`}
                    >
                      {on ? (
                        <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      ) : (
                        <MonitorPlay className="h-4 w-4 shrink-0 text-white/40" />
                      )}
                      <span className="truncate">{v.title}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Méthode 1 : TV Samsung — Mode TV (recommandé) — MODE D'EMPLOI */}
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/50">
              2. TV — Mode d&apos;emploi pas à pas (recommandé)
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
                      onClick={() => void copyLink()}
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

            {/* Méthode 2 : Google Cast — bouton actif seulement si disponible */}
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
