'use client';

/* ═══════════════════════════════════════════════════════════════
   PAGE MAISON — /maison/[code]
   Destination publique du QR maître (QR Maison, chevalet) : la
   vue est partagée avec la TABLETTE (/display/[token]) via
   <MaisonHubView /> — même design, navigation par pièce.
   ═══════════════════════════════════════════════════════════════ */

import { use } from 'react';
import { MaisonHubView } from '@/components/maison/maison-hub-view';

export default function MaisonPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  return <MaisonHubView code={code} />;
}
