'use client';

/* ═══════════════════════════════════════════════════════════════
   APPS GRID — grandes tuiles du QR salon (Netflix, TikTok, Spotify…)

   Un clic ouvre l'APPLI native du téléphone via le lien profond
   (nflx://, spotify://…) ; si l'appli n'est pas installée, le site
   web s'ouvre automatiquement (détection de disparition de la page).
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { AppWindow } from 'lucide-react';
import { motion } from 'framer-motion';
import type { AppShortcut } from '@/lib/apps-shortcuts';

export function AppsGrid({ apps, accent }: { apps: AppShortcut[]; accent: string }) {
  const [hint, setHint] = useState<string | null>(null);

  /** Ouvre l'appli (scheme) avec repli automatique sur le site web. */
  const openApp = (a: AppShortcut) => {
    let left = false;
    const onHide = () => {
      left = true;
    };
    window.addEventListener('pagehide', onHide, { once: true });
    window.addEventListener('blur', onHide, { once: true });
    try {
      window.location.assign(a.scheme);
    } catch {
      left = true; // scheme invalide — repli direct
    }
    setTimeout(() => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('blur', onHide);
      // La page est toujours visible → l'appli n'existe pas → site web
      if (!left && typeof document !== 'undefined' && document.visibilityState === 'visible') {
        window.open(a.fallbackUrl, '_blank', 'noopener');
        setHint(`${a.name} n'est pas installé — le site web s'est ouvert.`);
        setTimeout(() => setHint(null), 4000);
      }
    }, 1400);
  };

  if (apps.length === 0) {
    return (
      <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-6 text-center">
        <AppWindow className="mx-auto mb-2 h-6 w-6 text-white/40" />
        <p className="text-sm text-white/60">Aucune appli configurée.</p>
        <p className="mt-1 text-xs text-white/40">
          Ajoutez vos applis depuis le dashboard — Module maison, onglet Apps du salon.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {hint && (
        <motion.p
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-center text-xs text-white/70"
        >
          {hint}
        </motion.p>
      )}
      <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3">
        {apps.map((a, i) => (
          <motion.button
            key={a.id}
            type="button"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.05, 0.4), duration: 0.4 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => openApp(a)}
            className="flex flex-col items-center justify-center gap-2.5 rounded-3xl border border-white/10 p-5 backdrop-blur-xl transition-transform active:scale-95"
            style={{ background: `linear-gradient(160deg, ${a.color}2e, ${a.color}12)` }}
            aria-label={`Ouvrir ${a.name}`}
          >
            {/* Tuile « logo » : image du foyer si configurée, sinon initiale de marque */}
            {a.imageUrl ? (
              <img
                src={a.imageUrl}
                alt=""
                loading="lazy"
                className="h-14 w-14 rounded-2xl object-cover shadow-lg"
              />
            ) : (
              <span
                className="flex h-14 w-14 items-center justify-center rounded-2xl text-2xl font-black text-white shadow-lg"
                style={{ background: a.color, textShadow: '0 1px 3px rgba(0,0,0,0.35)' }}
              >
                {a.name.charAt(0).toUpperCase()}
              </span>
            )}
            <span className="text-[13px] font-bold leading-tight text-white">{a.name}</span>
          </motion.button>
        ))}
      </div>
      <p className="px-2 text-center text-[11px] leading-relaxed text-white/40">
        Ouvre l'appli sur ce téléphone — si elle n'est pas installée, le site web s'ouvre.
        Personnalisable dans le dashboard (Module maison → Apps).
      </p>
      <style>{`button:focus-visible{outline:2px solid ${accent};outline-offset:2px}`}</style>
    </div>
  );
}
