'use client';

/* ═══════════════════════════════════════════════════════════════
   PANIC BUTTON — « Panique / Assistance discrète » (QR Entrée / Chambre)

   Un APPUI LONG discret (1,2 s, aucun son, aucune notification)
   ouvre le voile d'assistance :
   • message WhatsApp PRÉ-REMPLI (wa.me) vers les contacts de
     confiance du foyer (contacts d'urgence du dashboard)
   • position GPS réelle jointe au message (Google Maps) — la
     géolocalisation fonctionne car le portail est servi en HTTPS ;
     si le GPS est refusé, la ville du foyer est indiquée à la place
   • bouton d'appel direct (tel:)

   Le message part d'un appui supplémentaire (WhatsApp s'ouvre avec
   le texte déjà écrit) — zéro friction, mais un contact choisi
   consciemment pour éviter les fausses alertes.
   ═══════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Loader2, MessageCircle, Phone, ShieldQuestion, Siren, X } from 'lucide-react';

export interface PanicContact {
  id: string;
  name: string;
  phone: string;
  type: string;
}

interface GeoFix {
  lat: number;
  lon: number;
  acc: number;
}

const HOLD_MS = 1200;

export function PanicButton({
  zoneName,
  householdName,
  contacts,
  memberName,
  accent,
  cityName,
  zoneSlug,
  variant = 'corner',
  panicMessage,
}: {
  zoneName: string;
  householdName: string;
  contacts: PanicContact[];
  memberName: string;
  accent: string;
  cityName: string | null;
  /** Slug du QR — sert à la notification email du foyer (SOS). */
  zoneSlug?: string;
  /** corner = bouton discret fixé en bas-gauche · panel = gros bouton ROUGE dans l'onglet Panique */
  variant?: 'corner' | 'panel';
  /** Message d'urgence pré-rempli configuré dans le module Panique du dashboard
   *  (défaut : « Je suis en urgence — venez chez moi ou appelez la police. ») */
  panicMessage?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [geo, setGeo] = useState<GeoFix | null>(null);
  const [geoState, setGeoState] = useState<'pending' | 'ok' | 'denied'>('pending');
  const holdTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const triggered = useRef(false);

  /* ── Position GPS (silencieuse, en arrière-plan) ── */
  const requestGeo = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoState('denied');
      return;
    }
    setGeoState('pending');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({ lat: pos.coords.latitude, lon: pos.coords.longitude, acc: Math.round(pos.coords.accuracy) });
        setGeoState('ok');
      },
      () => setGeoState('denied'),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  }, []);

  /* GPS demandé au montage : prêt AU moment de l'appui long
     (reporté hors du corps d'effet pour éviter tout setState synchrone) */
  useEffect(() => {
    const t = setTimeout(requestGeo, 0);
    return () => clearTimeout(t);
  }, [requestGeo]);

  const cancelHold = useCallback(() => {
    if (holdTimer.current) {
      clearInterval(holdTimer.current);
      holdTimer.current = null;
    }
    setHolding(false);
    setProgress(0);
  }, []);

  const trigger = useCallback(() => {
    if (triggered.current) return;
    triggered.current = true;
    setTimeout(() => {
      triggered.current = false;
    }, 800);
    cancelHold();
    // Retour haptique discret (Android uniquement, silencieux)
    try {
      navigator.vibrate?.(120);
    } catch {
      /* non supporté */
    }
    requestGeo();
    // 🚨 Notification email du foyer (immédiate, prioritaire) —
    // fire & forget : ne bloque jamais l'ouverture du voile.
    if (zoneSlug) {
      fetch('/api/portal-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneSlug,
          kind: 'panic',
          payload: { memberName: memberName || undefined },
        }),
        keepalive: true,
      }).catch(() => {
        /* silencieux */
      });
    }
    setOpen(true);
  }, [cancelHold, requestGeo, zoneSlug, memberName]);

  const startHold = useCallback(() => {
    if (contacts.length === 0) return;
    setHolding(true);
    const started = Date.now();
    holdTimer.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - started) / HOLD_MS);
      setProgress(p);
      if (p >= 1) trigger();
    }, 40);
  }, [contacts.length, trigger]);

  useEffect(() => cancelHold, [cancelHold]);

  /* ── Message pré-rempli ── */
  const buildMessage = () => {
    // 1ʳᵉ ligne : message du foyer (module Panique du dashboard),
    // sinon message par défaut demandé par le foyer.
    const urgency =
      panicMessage && panicMessage.trim().length > 0
        ? panicMessage.trim()
        : 'Je suis en urgence — venez chez moi ou appelez la police.';
    const who = memberName ? `${memberName} a besoin d'aide` : "Quelqu'un a besoin d'aide";
    const lines = [
      `🚨 ${urgency}`,
      `${who} — ${householdName} (QR : ${zoneName})`,
      '',
    ];
    if (geoState === 'ok' && geo) {
      lines.push(
        `📍 Ma position : https://maps.google.com/?q=${geo.lat.toFixed(6)},${geo.lon.toFixed(6)} (±${geo.acc} m)`,
      );
    } else if (geoState === 'pending') {
      lines.push('📍 Position GPS en cours d\u2019acquisition — elle sera jointe au prochain message.');
    } else {
      lines.push(
        `📍 Position GPS indisponible${cityName ? ` — Ville : ${cityName}` : ''}`,
      );
    }
    lines.push('', `⏰ ${new Date().toLocaleString('fr-FR')}`);
    return lines.join('\n');
  };

  const waLink = (phone: string) =>
    `https://wa.me/${phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(buildMessage())}`;

  const emergency = contacts.filter((c) => c.type === 'emergency');
  const others = contacts.filter((c) => c.type !== 'emergency');
  const list = [...emergency, ...others];

  return (
    <>
      {variant === 'panel' ? (
        /* ── PANNEAU ONGLET « PANIQUE » — gros bouton rouge (demande du foyer) ── */
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.06, duration: 0.4 }}
          className="rounded-3xl border border-red-500/30 bg-[#180c11]/85 p-5 text-center backdrop-blur-xl"
        >
          <div className="mb-1 flex items-center justify-center gap-2">
            <Siren className="h-5 w-5 text-red-400" />
            <p className="text-sm font-black tracking-wide text-red-300">Bouton Panique</p>
          </div>
          <p className="mx-auto max-w-md text-[11px] leading-relaxed text-white/55">
            Maintenez le bouton rouge <span className="font-bold text-white/80">1,2 seconde</span> —
            sans son ni alerte. Un message WhatsApp pré-rempli (position GPS jointe) sera prêt
            à être envoyé à vos contacts de confiance.
          </p>

          {contacts.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-xs text-white/60">
              Aucun contact de confiance configuré. Ajoutez des contacts d&apos;urgence
              dans le dashboard — Vie pratique, onglet Urgence.
            </p>
          ) : (
            <div className="relative mx-auto mt-5 flex h-44 w-44 items-center justify-center">
              {holding && (
                <svg className="absolute inset-0" viewBox="0 0 176 176" aria-hidden="true">
                  <circle
                    cx="88"
                    cy="88"
                    r="84"
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth="5"
                    strokeDasharray={`${progress * 527.8} 527.8`}
                    strokeLinecap="round"
                    transform="rotate(-90 88 88)"
                  />
                </svg>
              )}
              <button
                type="button"
                onPointerDown={startHold}
                onPointerUp={cancelHold}
                onPointerLeave={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                aria-label="Bouton panique — maintenir 1,2 seconde"
                title="Maintenir 1,2 s"
                className="flex h-40 w-40 flex-col items-center justify-center gap-0.5 rounded-full bg-gradient-to-b from-red-500 to-red-700 shadow-[0_0_44px_rgba(239,68,68,0.5)] transition-transform active:scale-95"
              >
                <Siren className="h-12 w-12 text-white drop-shadow" />
                <span className="text-2xl font-black tracking-[0.2em] text-white">SOS</span>
              </button>
            </div>
          )}

          {contacts.length > 0 && (
            <p className="mt-4 text-[11px] text-white/45">
              {contacts.length} contact{contacts.length > 1 ? 's' : ''} de confiance
              prêt{contacts.length > 1 ? 's' : ''} à être alerté{contacts.length > 1 ? 's' : ''}
            </p>
          )}
        </motion.section>
      ) : (
        /* ── Bouton discret (coin bas-gauche, opposé à l'orbe vocal) ── */
        <div className="fixed bottom-5 left-5 z-40 sm:bottom-6 sm:left-6">
          <div className="relative h-12 w-12">
            {holding && (
              <svg className="absolute inset-0" viewBox="0 0 48 48" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r="21"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="3"
                  strokeDasharray={`${progress * 132} 132`}
                  strokeLinecap="round"
                  transform="rotate(-90 24 24)"
                />
              </svg>
            )}
            <button
              type="button"
              onPointerDown={startHold}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Assistance discrète — maintenir appuyé"
              title="Assistance — maintenir 1 s"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/35 bg-[#180c11]/75 text-red-400/80 backdrop-blur-xl transition-all hover:text-red-300 active:scale-95"
            >
              <ShieldQuestion className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* ── Voile d'assistance ── */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="panic-veil"
            role="dialog"
            aria-modal="true"
            aria-label="Assistance"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ duration: 0.25 }}
              className="w-full max-w-md rounded-3xl border border-red-400/25 bg-[#151020] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-1 flex items-center justify-between">
                <p className="text-sm font-black text-red-300">🚨 Assistance discrète</p>
                <button
                  onClick={() => setOpen(false)}
                  aria-label="Fermer"
                  className="rounded-lg p-1.5 text-white/50 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-white/55">
                Un appui sur WhatsApp ouvre la conversation avec le message déjà écrit
                {geoState === 'ok' && geo ? ' et votre position jointe' : ''} — il ne reste qu&apos;à appuyer sur « envoyer ».
                {geoState === 'pending' && (
                  <span className="mt-1 flex items-center gap-1.5 text-white/40">
                    <Loader2 className="h-3 w-3 animate-spin" /> Position GPS en cours…
                  </span>
                )}
                {geoState === 'denied' && (
                  <span className="mt-1 block text-amber-300/70">
                    GPS non disponible{cityName ? ` — la ville (${cityName}) sera indiquée` : ''}.
                  </span>
                )}
              </p>

              {list.length === 0 ? (
                <p className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-center text-xs text-white/60">
                  Aucun contact de confiance configuré. Ajoutez des contacts d&apos;urgence
                  dans le dashboard — Vie pratique, onglet Urgence.
                </p>
              ) : (
                <div className="space-y-2">
                  {list.map((c, i) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">
                          {c.name}
                          {i === 0 && c.type === 'emergency' ? (
                            <span className="ml-1.5 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[9px] font-black text-red-300">
                              PRINCIPAL
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[11px] text-white/50">{c.phone}</p>
                      </div>
                      <a
                        href={waLink(c.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-full bg-[#25D366] px-3.5 py-2 text-[12px] font-black text-white shadow-lg"
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </a>
                      <a
                        href={`tel:${c.phone.replace(/\s+/g, '')}`}
                        aria-label={`Appeler ${c.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/70"
                      >
                        <Phone className="h-4 w-4" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
