'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { useAppStore, type AppView } from '@/store/app-store';
import { ViewRouter } from '@/components/layout/view-router';

function DashboardWithViewParam() {
  const setView = useAppStore((s) => s.setView);
  const searchParams = useSearchParams();
  const { isAuthenticated, user } = useAuthStore();
  const onboardingCheckedRef = useRef(false);

  // Support des liens entrants du type /dashboard?view=zones|recipes|messages…
  // Sans paramètre → retour à la vue dashboard (ex: clic « Dashboard » de la sidebar)
  useEffect(() => {
    const viewParam = searchParams.get('view') as AppView | null;
    setView(viewParam ?? 'dashboard');
  }, [searchParams, setView]);

  // Onboarding « Pièces + QR codes » : déclenché une seule fois si non complété
  useEffect(() => {
    if (!isAuthenticated || onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;

    // Lien direct vers une vue précise → ne pas intercepter
    if (searchParams.get('view')) return;

    // Seuls les propriétaires peuvent créer des zones
    if (user?.role !== 'owner' && user?.role !== 'superadmin') return;

    // Respect des choix précédents de l'utilisateur
    let localState: string | null = null;
    try {
      localState = window.localStorage.getItem('maellis-onboarding');
    } catch {
      localState = null;
    }
    if (localState === 'skipped' || localState === 'done') return;

    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.onboardingCompleted === false) {
          setView('onboarding');
        }
      })
      .catch(() => {
        // silencieux
      });
  }, [isAuthenticated, user, searchParams, setView]);

  // ViewRouter gère le changement de vue côté client
  // (Dashboard, Zones/QR, Scanner, Messages, Interactions, etc.)
  return <ViewRouter />;
}

export default function DashboardPage() {
  const { setAuth, isAuthenticated, user } = useAuthStore();

  useEffect(() => {
    // Si le store est incomplet (pas authentifié, ou user hydraté par le
    // shell SANS userId/householdId), charger les infos depuis le serveur.
    // Le layout a déjà validé la session, donc le cookie est valide.
    if (isAuthenticated && user?.userId && user?.householdId) return;
    fetch('/api/auth/me')
      .then((res) => {
        if (!res.ok) throw new Error('Not authenticated');
        return res.json();
      })
      .then((data) => {
        if (data.success && data.user) {
          setAuth({
            userId: data.user.id,
            email: data.user.email,
            role: data.user.role,
            householdId: data.user.householdId,
            name: data.user.name,
            avatar: data.user.avatar,
            householdName: data.household?.name,
            householdType: data.household?.type,
          } as any);
        }
      })
      .catch(() => {
        // Session invalid, le layout va redirect automatiquement
      });
  }, [isAuthenticated, user, setAuth]);

  return (
    <Suspense fallback={<ViewRouter />}>
      <DashboardWithViewParam />
    </Suspense>
  );
}
