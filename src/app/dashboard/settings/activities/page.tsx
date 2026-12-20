'use client';

/* ═══════════════════════════════════════════════════════
   ANCIENNE PAGE ACTIVITÉS → redirigée vers le Module maison

   La gestion des activités & sorties a été déplacée dans le
   module maison (/dashboard?view=maison — section Activités).
   ═══════════════════════════════════════════════════════ */

import { useEffect } from 'react';
import { Loader2 } from 'lucide-react';

export default function ActivitiesRedirect() {
  useEffect(() => {
    window.location.replace('/dashboard?view=maison');
  }, []);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-muted-foreground">
      <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
      <p className="text-sm">La page Activités a déménagé dans le module maison…</p>
    </div>
  );
}
