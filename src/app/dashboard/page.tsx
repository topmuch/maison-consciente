'use client';

import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { useAppStore, type AppView } from '@/store/app-store';
import { ViewRouter } from '@/components/layout/view-router';

function DashboardWithViewParam() {
  const setView = useAppStore((s) => s.setView);
  const searchParams = useSearchParams();

  // Support des liens entrants du type /dashboard?view=zones|recipes|messages…
  useEffect(() => {
    const viewParam = searchParams.get('view') as AppView | null;
    if (viewParam) {
      setView(viewParam);
    }
  }, [searchParams, setView]);

  // ViewRouter gère le changement de vue côté client
  // (Dashboard, Zones/QR, Scanner, Messages, Interactions, etc.)
  return <ViewRouter />;
}

export default function DashboardPage() {
  const { setAuth, isAuthenticated } = useAuthStore();

  useEffect(() => {
    // Si pas encore authentifié côté client, charger les infos depuis le serveur
    // Le layout a déjà validé la session, donc on est sûr que le cookie est valide
    if (!isAuthenticated) {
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
    }
  }, [isAuthenticated, setAuth]);

  return (
    <Suspense fallback={<ViewRouter />}>
      <DashboardWithViewParam />
    </Suspense>
  );
}
