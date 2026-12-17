'use client';

/* ═══════════════════════════════════════════════════════════════
   TABLETTE — /display/[token]
   La tablette affiche le MÊME portail familial que le QR de la
   pièce (même design, mêmes widgets, mêmes onglets) :
   1. le token identifie le foyer (Household.displayToken) ;
   2. /api/display/[token] renvoie la zone à afficher
      (displayConfig.zoneSlug ou la première zone du foyer) ;
   3. <ScanPortalView slug=… /> rend la vue partagée avec /scan.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Loader2, MonitorPlay, Home } from 'lucide-react';
import { ScanPortalView } from '@/components/scan/portal-view';

type DisplayState =
  | { status: 'loading' }
  | { status: 'ready'; slug: string; householdName: string }
  | { status: 'error'; message: string };

export default function DisplayPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<DisplayState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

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
        if (!data.zoneSlug) {
          setState({
            status: 'error',
            message:
              "Aucune pièce à afficher — ajoutez une pièce (zone) dans le dashboard, puis rechargez l'écran.",
          });
          return;
        }
        setState({ status: 'ready', slug: data.zoneSlug, householdName: data.householdName ?? '' });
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

  // Écran prêt : le portail de la pièce, identique au QR
  return <ScanPortalView slug={state.slug} />;
}
