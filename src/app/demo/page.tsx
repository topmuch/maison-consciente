'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { DemoParticulier } from '@/components/demo/DemoParticulier';

/* ═══════════════════════════════════════════════════════
   MAELLIS — Demo Page

   Rend directement la démo Particulier (assistant
   intelligent familial). Le bouton retour ramène à
   la page d'accueil.
   ═══════════════════════════════════════════════════════ */

export default function DemoPage() {
  const router = useRouter();

  const handleBack = useCallback(() => {
    router.push('/');
  }, [router]);

  return <DemoParticulier onBack={handleBack} />;
}
