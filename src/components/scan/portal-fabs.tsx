'use client';

/* ═══════════════════════════════════════════════════════════════
   V49 — SIGLES DISCRETS ÉTENDUS (pattern CallFab v48)

   Demande utilisateur : « mettre les mêmes icônes discrètes sur
   d'autres modules ». Même grammaire visuelle que le sigle
   téléphone : rond 48 px verre dépoli, icône couleur accent,
   rangée du bas à GAUCHE de l'orbe vocal Maellis :

        [📞 48px] [✉️ 48px] [📶 48px] [🎤 64px]

   • MessageFab  — sigle ✉️ « Laisser un message vocal » :
     ouvre une modale portant le module existant (VoiceRecordButton
     épinglé sur le portail INVITÉ entrée · FamilyVoiceRecorder sur
     les zones famille). Remplace les boutons texte du héros entrée.
   • WifiFab     — sigle 📶 « Se connecter au WiFi » : ouvre
     l'onglet WiFi (WifiCard). Monté UNIQUEMENT quand le foyer
     expose un secret WiFi public.
   • NightVeil   — MODE NUIT du portail ACTIF (22 h–7 h, même hook
     use-night-mode que la veille) : voile sombre z-[70] qui assombrit
     tout le portail en usage actif, PASTILLE LUNE discrète, ne
     bloque aucun clic (pointer-events-none), reste SOUS les modales
     (z-90+) et SOUS l'écran de veille (z-100) — un appel entrant ou
     une urgence reste parfaitement visible. Override localStorage
     mc-night-mode-override (night|day|auto) inchangé.
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquareHeart, Wifi, X } from 'lucide-react';
import { FamilyVoiceRecorder } from '@/components/scan/family-voice-recorder';
import { VoiceRecordButton } from '@/components/scan/family-widgets';

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/* ── Socle commun des sigles : rond verre dépoli 48 px ── */
function FabShell({
  accent,
  label,
  hint,
  onClick,
  position,
  children,
}: {
  accent: string;
  label: string;
  hint: string;
  onClick: () => void;
  position: string;
  children: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.28, duration: 0.45, ease: EASE }}
      className={`fixed bottom-5 z-40 sm:bottom-6 ${position}`}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={hint}
        className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/15 bg-[#12101c]/80 backdrop-blur-xl transition-all duration-300 hover:border-white/30 hover:bg-[#1a1528]/90 active:scale-95"
        style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
      >
        {children}
      </button>
      {/* halo accent discret au survol/focus (même langage que CallFab) */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full opacity-0 transition-opacity duration-300 hover:opacity-100"
        style={{ boxShadow: `0 0 22px ${accent}55` }}
      />
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ✉️ MessageFab — « Laisser un message vocal » (toutes zones)
   Rangée : [📞 right-24] [✉️ right-[156px]] [📶 right-[216px]]
   La modale réutilise le module EXISTANT (aucune logique dupliquée) :
   • portail invité entrée → VoiceRecordButton épinglé (message
     transmis à la famille, jamais de donnée privée) ;
   • zones famille → FamilyVoiceRecorder (destinataire avatar,
     prévisualisation, écran de confirmation v49).
   ═══════════════════════════════════════════════════════════════ */
export function MessageFab({
  accent,
  zoneSlug,
  isEntrance,
}: {
  accent: string;
  zoneSlug: string;
  /** portail invité (entrée/hall) : module épinglé, aucune donnée famille */
  isEntrance: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <FabShell
        accent={accent}
        label="Laisser un message vocal"
        hint="Laisser un message vocal à la famille"
        onClick={() => setOpen(true)}
        position="right-[156px]"
      >
        <MessageSquareHeart className="h-5 w-5" style={{ color: accent }} />
      </FabShell>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                key="message-fab-modal"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: EASE }}
                className="fixed inset-0 z-[88] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
                onClick={() => setOpen(false)}
              >
                <motion.div
                  initial={{ scale: 0.94, y: 18, opacity: 0 }}
                  animate={{ scale: 1, y: 0, opacity: 1 }}
                  exit={{ scale: 0.95, y: 14, opacity: 0 }}
                  transition={{ duration: 0.32, ease: EASE }}
                  className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/10 bg-[#0e0b18] p-5 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p
                        className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em]"
                        style={{ color: accent }}
                      >
                        <MessageSquareHeart className="h-3.5 w-3.5" />
                        {isEntrance ? 'Laisser un message' : 'Message vocal personnalisé'}
                      </p>
                      <p className="mt-1.5 text-sm font-bold text-white">
                        {isEntrance
                          ? 'Parlez, Maellis transmettra à la famille.'
                          : 'À un membre ou à toute la famille.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Fermer"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/70 transition-colors hover:bg-white/[0.12]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {isEntrance ? (
                    <VoiceRecordButton zoneSlug={zoneSlug} pinned accent={accent} />
                  ) : (
                    <FamilyVoiceRecorder accent={accent} zoneSlug={zoneSlug} embedded />
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

/* ═══════════════════════════════════════════════════════════════
   📶 WifiFab — « Se connecter au WiFi » (secret public uniquement)
   Simple navigation vers l'onglet WiFi existant (WifiCard avec
   bouton de connexion + mot de passe) : aucune donnée dupliquée.
   ═══════════════════════════════════════════════════════════════ */
export function WifiFab({ accent, onOpen }: { accent: string; onOpen: () => void }) {
  return (
    <FabShell
      accent={accent}
      label="Se connecter au WiFi"
      hint="Se connecter au WiFi du foyer"
      onClick={onOpen}
      position="right-[216px]"
    >
      <Wifi className="h-5 w-5" style={{ color: accent }} />
    </FabShell>
  );
}

/* ═══════════════════════════════════════════════════════════════
   🌙 NightVeil — mode nuit du portail ACTIF (22 h–7 h)
   Le hook use-night-mode (v40, partagé avec la veille) renvoie
   `active` ; ce voile assombrit l'ensemble du portail sans jamais
   intercepter un clic. Sous la veille (z-100) et les modales
   (z-90+) : appels, urgences et écran « envoyé » restent éclatants.
   ═══════════════════════════════════════════════════════════════ */
export function NightVeil({ active }: { active: boolean }) {
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="night-veil"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.4, ease: 'easeInOut' }}
          aria-hidden
          data-testid="night-veil"
          className="pointer-events-none fixed inset-0 z-[70]"
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(115% 90% at 50% 42%, rgba(4,3,14,0.30) 0%, rgba(2,1,8,0.55) 100%)',
            }}
          />
          {/* Pastille lune : explique l'assombrissement, n'attrape pas les clics */}
          <div className="absolute left-1/2 top-3 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-3 py-1 text-[10px] font-bold text-white/70 backdrop-blur-md">
            🌙 Mode nuit — écran apaisé (22 h – 7 h)
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
