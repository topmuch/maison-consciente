'use client';

/* ═══════════════════════════════════════════════════════════════
   PAGE SCAN QR — /scan/[slug]
   Portail familial de la pièce : la vue est partagée avec la
   TABLETTE (/display/[token]) via <ScanPortalView /> — même
   design, mêmes widgets, mêmes onglets (Divert., Infos, Agenda,
   Courses, Famille, Photos).
   ═══════════════════════════════════════════════════════════════ */

import { use } from 'react';
import { ScanPortalView } from '@/components/scan/portal-view';

export default function ScanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ScanPortalView slug={slug} />;
}
