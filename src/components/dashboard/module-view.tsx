'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Diamond } from 'lucide-react';
import { useAppStore, type AppView } from '@/store/app-store';
import { ViewRouter } from '@/components/layout/view-router';

/* ═══════════════════════════════════════════════════════
   MODULE VIEW — pont entre les VRAIES pages Next.js
   (/dashboard/<module>) et le ViewRouter historique.

   • À l'ouverture d'une page module, la vue du store est
     alignée sur la page (deep-links ?view=&zone= supportés).
   • La navigation interne (setView) continue de fonctionner
     instantanément, et l'URL est synchronisée via
     history.replaceState (aucun rechargement, aucun flash).
   • La racine /dashboard conserve son mode SPA historique
     (?view=…) — comportement legacy inchangé.
   ═══════════════════════════════════════════════════════ */

/* Vue du store → route réelle (sync d'URL) */
const VIEW_ROUTES: Partial<Record<AppView, string>> = {
  zones: '/dashboard/zones',
  'zone-detail': '/dashboard/zones',
  'zone-edit': '/dashboard/zones',
  maison: '/dashboard/maison',
  youtube: '/dashboard/youtube',
  radio: '/dashboard/radio',
  infos: '/dashboard/infos',
  agenda: '/dashboard/agenda',
  messages: '/dashboard/messages',
  recipes: '/dashboard/recipes',
  'smart-shop': '/dashboard/smart-shop',
  scan: '/dashboard/smart-shop',
  frigo: '/dashboard/frigo',
  'life-hub': '/dashboard/life-hub',
  panic: '/dashboard/panic',
  stock: '/dashboard/stock',
  reminders: '/dashboard/reminders',
  interactions: '/dashboard/interactions',
  display: '/dashboard/display',
  pricing: '/dashboard/pricing',
  billing: '/dashboard/billing',
  media: '/dashboard/media',
  wizard: '/dashboard/wizard',
};

function ModuleLoader() {
  return (
    <div className="flex items-center justify-center min-h-[40vh]">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex flex-col items-center gap-4"
      >
        <Diamond className="w-8 h-8 text-[var(--accent-primary)] animate-pulse" />
        <span className="text-xs text-[oklch(0.50_0.02_260)] tracking-wide">Chargement…</span>
      </motion.div>
    </div>
  );
}

function ModuleViewInit({ defaultView }: { defaultView: AppView }) {
  const setView = useAppStore((s) => s.setView);
  const currentView = useAppStore((s) => s.currentView);
  const selectedZoneId = useAppStore((s) => s.selectedZoneId);
  const searchParams = useSearchParams();
  const pathname = usePathname();

  const viewParam = searchParams.get('view') as AppView | null;
  const zoneId = searchParams.get('zone');
  const expectedView = viewParam ?? defaultView;

  /* Aligne la vue du store sur la page ouverte (deep-link ?view=&zone=).
     setView = store externe (zustand) — synchronisation d'un système
     externe, pas un setState React. */
  useEffect(() => {
    setView(expectedView, zoneId || undefined);
  }, [expectedView, zoneId, setView]);

  /* Sync d'URL : l'adresse reflète la vue affichée (sans rechargement).
     La racine /dashboard reste en mode SPA legacy (aucune sync). */
  useEffect(() => {
    if (pathname === '/dashboard' || pathname === '/dashboard/') return;
    const route = VIEW_ROUTES[currentView];
    if (!route) return; // dashboard, settings, onboarding, admin — pas de sync

    let target = route;
    if (currentView === 'zone-detail' || currentView === 'zone-edit') {
      const params = new URLSearchParams();
      params.set('view', currentView);
      if (selectedZoneId) params.set('zone', selectedZoneId);
      target = `${route}?${params.toString()}`;
    }

    const here = window.location.pathname + window.location.search;
    if (here !== target) {
      window.history.replaceState(null, '', target);
    }
  }, [currentView, selectedZoneId, pathname]);

  /* Garde anti-flash : le routeur n'est rendu que quand le store est aligné */
  if (currentView !== expectedView) return <ModuleLoader />;
  return <ViewRouter />;
}

export function ModuleView({ defaultView }: { defaultView: AppView }) {
  return (
    <Suspense fallback={<ModuleLoader />}>
      <ModuleViewInit defaultView={defaultView} />
    </Suspense>
  );
}
