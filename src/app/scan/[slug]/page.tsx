'use client';

/* ═══════════════════════════════════════════════════════════════
   PAGE SCAN QR — /scan/[slug]
   Portail familial de la pièce : la vue est partagée avec la
   TABLETTE (/display/[token]) via <ScanPortalView /> — même
   design, mêmes widgets, mêmes onglets (Divert., Infos, Agenda,
   Courses, Famille, Photos).

   Orbe vocale : la page QR utilise l'overlay Maellis (Web Speech,
   STT + TTS local) via voiceOrb="maellis" ; la tablette garde
   l'orbe SSE intégrée au portail.
   ═══════════════════════════════════════════════════════════════ */

import { use } from 'react';
import { ScanPortalView } from '@/components/scan/portal-view';

export default function ScanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ScanPortalView slug={slug} voiceOrb="maellis" />;
}
