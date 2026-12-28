'use client';

/* ═══════════════════════════════════════════════════════════════
   ZONE 9 — BARRE D'APPELS EN ATTENTE (v42 veille premium)

   Visible UNIQUEMENT si des appels internes (v39) attendent une
   réponse sur cette tablette. Fond corail pulsant. Un tap
   dissout la veille : le portail s'affiche avec la card
   « APPELER UN MEMBRE » et l'appel arrive par SSE.
   ═══════════════════════════════════════════════════════════════ */

import { Bell } from 'lucide-react';

export function PendingCallsBar({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  if (count <= 0) return null;
  return (
    <button type="button" className="idle-pending idle-anim idle-anim-2" onClick={onOpen}>
      <Bell style={{ width: 18, height: 18 }} />
      {count} appel{count > 1 ? 's' : ''} en attente
    </button>
  );
}
