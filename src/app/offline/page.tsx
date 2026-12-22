'use client';

/* ═══════════════════════════════════════════════════════════════
   PAGE DE REPLI HORS-LIGNE — servie par le service worker
   (maellis-v9) quand aucune navigation n'est disponible en cache.

   Statique, sans aucune dépendance réseau : le HTML est pré-caché
   à l'installation du SW, les icônes sont des SVG inline (lucide
   est bundlé) et le bouton « Réessayer » ne fait qu'un reload.
   ═══════════════════════════════════════════════════════════════ */

import { WifiOff } from 'lucide-react';

export default function OfflinePage() {
  return (
    <main
      className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07050f] p-6 text-white antialiased"
      aria-labelledby="offline-title"
    >
      {/* Halos décoratifs — violet de marque + accent teal */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(900px 600px at 50% -10%, rgba(107,70,193,0.28), transparent 60%), radial-gradient(700px 500px at 85% 110%, rgba(34,227,192,0.10), transparent 55%)',
        }}
      />

      <section className="relative z-10 w-full max-w-md">
        {/* Logo Maellis (SVG pré-caché par le service worker) */}
        <div className="mb-7 flex flex-col items-center gap-3">
          <img
            src="/logo.svg"
            alt="Logo Maellis"
            width={56}
            height={56}
            className="h-14 w-14"
          />
          <span className="text-[11px] font-bold uppercase tracking-[0.35em] text-white/60">
            Maellis — Maison Consciente
          </span>
        </div>

        {/* Carte glassmorphism */}
        <div className="rounded-3xl border border-white/[0.08] bg-white/[0.04] p-8 text-center backdrop-blur-xl">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#6B46C1]/40 bg-[#6B46C1]/15">
            <WifiOff className="h-8 w-8 text-[#22e3c0]" aria-hidden />
          </div>

          <h1 id="offline-title" className="mb-3 text-2xl font-bold tracking-tight text-white">
            Vous êtes hors ligne
          </h1>
          <p className="mb-2 text-sm leading-relaxed text-white/60">
            Maellis n&apos;arrive pas à joindre la maison pour le moment.
          </p>
          <p className="mb-7 text-sm leading-relaxed text-white/60">
            Certaines fonctionnalités restent accessibles depuis vos QR déjà visités :
            menus, recettes et informations de la pièce s&apos;affichent avec les dernières
            données connues.
          </p>

          <button
            onClick={() => window.location.reload()}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#6B46C1]/25 text-sm font-semibold text-[#22e3c0] transition-colors hover:bg-[#6B46C1]/40"
          >
            Réessayer
          </button>

          <p className="mt-6 text-[11px] leading-relaxed text-white/35">
            Vérifiez votre connexion Wi-Fi ou vos données mobiles, puis réessayez.
          </p>
        </div>
      </section>
    </main>
  );
}
