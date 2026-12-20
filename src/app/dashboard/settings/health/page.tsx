'use client';

/* ═══════════════════════════════════════════════════════
   ANCIENNE PAGE SANTÉ → redirigée vers le Module maison

   La gestion Santé & rappels a été déplacée dans le
   module maison (/dashboard?view=maison — section Santé).
   ═══════════════════════════════════════════════════════ */

import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';

export default function HealthRedirect() {
  useEffect(() => {
    window.location.replace('/dashboard?view=maison');
  }, []);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
      <p className="text-sm">La page Santé a déménagé dans le module maison…</p>
    </div>
  );
}
